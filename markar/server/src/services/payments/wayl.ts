import { createHmac } from "node:crypto";
import { config } from "../../config.js";
import type { Gateway, Verified } from "./index.js";

/**
 * Wayl (Iraq) payment links — api.thewayl.com, header X-WAYL-AUTHENTICATION:
 *   1. POST /api/v1/links { referenceId: our payment id, total, webhookUrl, redirectionUrl } → data.url
 *   2. send the customer to data.url (cards, wallets…)
 *   3. Wayl redirects back with ?referenceId and calls our webhook.
 * Neither the redirect nor the webhook is trusted: both only trigger GET /api/v1/links/{referenceId}, whose
 * referenceId, status and total decide the result.
 */
const w = config.wayl;
const headers = () => ({ "X-WAYL-AUTHENTICATION": w.apiKey, accept: "application/json", "content-type": "application/json" });
/** Wayl stores it (encrypted) and signs its webhooks with it; we look the link up instead, but it must be set. */
const webhookSecret = () => createHmac("sha256", config.jwtSecret).update("wayl-webhook").digest("hex").slice(0, 40);

export const waylGateway: Gateway = {
  key: "wayl",
  available: () => !!w.apiKey,
  async createCheckout(p) {
    if (p.amount < 1000) throw new Error("wayl: amount below 1,000 IQD");
    const res = await fetch(`${w.apiUrl}/api/v1/links`, {
      method: "POST", headers: headers(),
      body: JSON.stringify({
        env: w.env, referenceId: p.id, total: p.amount, currency: "IQD", customParameter: p.description.slice(0, 120),
        lineItem: [{ label: p.description.slice(0, 120).padEnd(3, "."), amount: p.amount, type: "increase" }],
        webhookUrl: `${config.apiPublicUrl}/api/payments/wayl/webhook`, webhookSecret: webhookSecret(),
        redirectionUrl: `${config.apiPublicUrl}/api/payments/wayl/return`, linkExpiresIn: "1h",
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const j: any = await res.json().catch(() => ({}));
    const url = j?.data?.url;
    if (!res.ok || !url) throw new Error(`wayl create failed: ${res.status} ${JSON.stringify(j).slice(0, 200)}`);
    return { redirectUrl: String(url), gatewayRef: j.data.id != null ? String(j.data.id) : p.id };
  },
};

const PAID = new Set(["complete", "completed", "delivered"]);
const FAILED = new Set(["cancelled", "canceled", "rejected", "returned", "expired", "failed"]);

/** The authoritative state of a Wayl link, looked up server-to-server by our payment id (its referenceId). */
export async function waylLookup(paymentId: string): Promise<Verified> {
  const res = await fetch(`${w.apiUrl}/api/v1/links/${encodeURIComponent(paymentId)}`, { headers: headers(), signal: AbortSignal.timeout(20_000) });
  const j: any = await res.json().catch(() => ({}));
  const d = j?.data;
  if (!res.ok || !d?.referenceId) throw new Error(`wayl lookup failed: ${res.status}`);
  const st = String(d.status ?? "").toLowerCase();
  return {
    gateway: "wayl",
    paymentId: String(d.referenceId),
    gatewayRef: d.id != null ? String(d.id) : null,
    status: PAID.has(st) ? "succeeded" : FAILED.has(st) ? "failed" : "pending",
    amount: d.total != null ? Number(d.total) : null,
    raw: { status: d.status, paymentMethod: d.paymentMethod, completedAt: d.completedAt, currency: d.currency, env: w.env },
  };
}
