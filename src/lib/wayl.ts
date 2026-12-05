import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Wayl (https://wayl.io/docs) — hosted checkout links for Iraqi cards and wallets.
 *
 *   POST /api/v1/links                               create a checkout link → data.url
 *   GET  /api/v1/links/{referenceId}                 current status (the source of truth)
 *   POST /api/v1/links/{referenceId}/invalidate-if-pending
 *
 * Every request carries the merchant token in X-WAYL-AUTHENTICATION.
 * Webhooks are signed: x-wayl-signature-256 = hex(HMAC-SHA256(webhookSecret, raw body)).
 */
export const WAYL_API = "https://api.thewayl.com";
export const WAYL_MIN_TOTAL = 1000;

export type PaymentResult = "paid" | "pending" | "failed" | "refunded";

export interface WaylLineItem { label: string; amount: number; type: "increase" | "decrease" }

export interface WaylLink {
  referenceId: string;
  id?: string;
  code?: string;
  total: string | number;
  currency?: string;
  status: string;
  paymentMethod?: string | null;
  completedAt?: string | null;
  url?: string;
}

export class WaylError extends Error {
  constructor(message: string, readonly status: number, readonly body?: unknown) {
    super(message);
    this.name = "WaylError";
  }
}

export function waylConfig() {
  const token = process.env.PAYMENT_PROVIDER_SECRET ?? "";
  return {
    token,
    env: (process.env.WAYL_ENV === "test" ? "test" : "live") as "test" | "live",
    // A secret of our own that Wayl signs webhooks with. Set WAYL_WEBHOOK_SECRET, or it is
    // derived from the merchant token (stable, never sent anywhere but to Wayl).
    webhookSecret: process.env.WAYL_WEBHOOK_SECRET || (token ? createHmac("sha256", token).update("tpac:wayl-webhook").digest("hex") : ""),
    linkExpiresIn: process.env.WAYL_LINK_EXPIRES_IN || "1h",
  };
}

/** Wayl link status → what it means for the order. */
export function mapWaylStatus(status: string | null | undefined): PaymentResult {
  switch ((status ?? "").toLowerCase()) {
    case "complete":
    case "delivered":
      return "paid";
    case "cancelled":
    case "rejected":
      return "failed";
    case "returned":
      return "refunded";
    default: // Created, Pending, Processing
      return "pending";
  }
}

/**
 * The receipt Wayl shows: items, delivery, discount. Falls back to one line when the parts
 * don't add up exactly (Wayl rejects a breakdown that differs from the total).
 */
export function buildLineItems(
  o: { order_number: string; subtotal: number; delivery_fee: number; discount_total: number; total: number },
  locale: "ar" | "en",
): WaylLineItem[] {
  const ar = locale === "ar";
  const lines: WaylLineItem[] = [];
  if (o.subtotal > 0) lines.push({ label: ar ? `طلب ${o.order_number}` : `Order ${o.order_number}`, amount: o.subtotal, type: "increase" });
  if (o.delivery_fee > 0) lines.push({ label: ar ? "التوصيل" : "Delivery", amount: o.delivery_fee, type: "increase" });
  if (o.discount_total > 0) lines.push({ label: ar ? "الخصم" : "Discount", amount: o.discount_total, type: "decrease" });
  const net = lines.reduce((a, l) => a + (l.type === "increase" ? l.amount : -l.amount), 0);
  if (net === o.total && lines.length) return lines;
  return [{ label: ar ? `طلب ${o.order_number}` : `Order ${o.order_number}`, amount: o.total, type: "increase" }];
}

/** Constant-time check of x-wayl-signature-256 against the exact raw body. */
export function verifyWaylSignature(rawBody: string, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const sig = signature.trim().replace(/^sha256=/i, "");
  if (!/^[0-9a-f]+$/i.test(sig)) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"), "hex");
  const given = Buffer.from(sig, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function call<T>(path: string, init: { method: "GET" | "POST"; body?: unknown } = { method: "GET" }): Promise<T> {
  const { token } = waylConfig();
  const res = await fetch(`${WAYL_API}${path}`, {
    method: init.method,
    headers: { "X-WAYL-AUTHENTICATION": token, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
  if (!res.ok) throw new WaylError((json as { message?: string } | null)?.message ?? `Wayl HTTP ${res.status}`, res.status, json ?? text.slice(0, 500));
  return json as T;
}

export async function createWaylLink(input: {
  referenceId: string;
  total: number;
  lineItem: WaylLineItem[];
  webhookUrl: string;
  redirectionUrl: string;
  customParameter?: string;
}): Promise<WaylLink & { url: string }> {
  const cfg = waylConfig();
  const res = await call<{ data: WaylLink & { url: string } }>("/api/v1/links", {
    method: "POST",
    body: {
      env: cfg.env,
      referenceId: input.referenceId,
      total: input.total,
      currency: "IQD",
      customParameter: input.customParameter ?? "",
      lineItem: input.lineItem,
      webhookUrl: input.webhookUrl,
      webhookSecret: cfg.webhookSecret,
      redirectionUrl: input.redirectionUrl,
      linkExpiresIn: cfg.linkExpiresIn,
    },
  });
  if (!res?.data?.url) throw new WaylError("Wayl returned no checkout url", 502, res);
  return res.data;
}

/** null when Wayl has no link with this referenceId. */
export async function getWaylLink(referenceId: string): Promise<WaylLink | null> {
  try {
    return (await call<{ data: WaylLink }>(`/api/v1/links/${encodeURIComponent(referenceId)}`)).data ?? null;
  } catch (e) {
    if (e instanceof WaylError && e.status === 404) return null;
    throw e;
  }
}

export async function invalidateWaylLinkIfPending(referenceId: string): Promise<void> {
  try {
    await call(`/api/v1/links/${encodeURIComponent(referenceId)}/invalidate-if-pending`, { method: "POST" });
  } catch (e) {
    if (!(e instanceof WaylError && e.status === 404)) throw e;
  }
}

/** TP100123 for the first link, then TP100123-2, TP100123-3 … (Wayl wants a unique referenceId per link). */
export function nextPaymentReference(orderNumber: string, current: string | null | undefined): string {
  if (!current) return orderNumber;
  const m = current.match(/-(\d+)$/);
  return `${orderNumber}-${m ? Number(m[1]) + 1 : 2}`;
}

/** The order number a referenceId belongs to. */
export function orderNumberFromReference(reference: string): string | null {
  const m = reference.match(/^(TP\d{4,10})(?:-\d+)?$/);
  return m ? m[1]! : null;
}
