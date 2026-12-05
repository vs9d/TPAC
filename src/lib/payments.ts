import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import {
  WAYL_MIN_TOTAL, WaylError, buildLineItems, createWaylLink, getWaylLink, invalidateWaylLinkIfPending, mapWaylStatus, nextPaymentReference,
  type PaymentResult,
} from "@/lib/wayl";

/**
 * Online payments through Wayl (https://wayl.io/docs).
 *
 * Flow: place_order (stock held, payment_status = pending) → startOnlinePayment() creates a Wayl
 * link and the customer is sent to it → Wayl calls /api/payments/wayl/webhook and redirects the
 * customer to /api/payments/wayl/return → both ask Wayl for the link's status (never trusting
 * the request alone) and record it with record_online_payment(). Unpaid orders are released by
 * the cron (/api/cron/notifications) once their link has expired.
 *
 * Enabled when PAYMENT_PROVIDER=wayl and PAYMENT_PROVIDER_SECRET (the Wayl merchant token) are set.
 */
export function onlinePaymentAvailable(): boolean {
  return process.env.PAYMENT_PROVIDER === "wayl" && !!process.env.PAYMENT_PROVIDER_SECRET;
}

export type { PaymentResult };

export interface PayableOrder {
  id: string;
  order_number: string;
  total: number;
  subtotal: number;
  delivery_fee: number;
  discount_total: number;
  locale: "ar" | "en" | null;
  payment_method: "cod" | "online";
  payment_status: "unpaid" | "pending" | "paid" | "refunded" | "failed";
  payment_reference: string | null;
  status: string;
}

export const PAYABLE_COLUMNS = "id, order_number, total, subtotal, delivery_fee, discount_total, locale, payment_method, payment_status, payment_reference, status";

export async function loadPayableOrder(by: { id?: string; order_number?: string }): Promise<PayableOrder | null> {
  let query = createAdminClient().from("orders").select(PAYABLE_COLUMNS);
  if (by.id) query = query.eq("id", by.id);
  else if (by.order_number) query = query.eq("order_number", by.order_number);
  else return null;
  const { data } = await query.maybeSingle();
  return (data as PayableOrder | null) ?? null;
}

/** The order's payment as the customer should see it (from our database). */
export function paymentState(o: Pick<PayableOrder, "payment_method" | "payment_status">): PaymentResult | null {
  if (o.payment_method !== "online") return null;
  if (o.payment_status === "paid") return "paid";
  if (o.payment_status === "refunded") return "refunded";
  if (o.payment_status === "failed") return "failed";
  return "pending";
}

/** Creates a fresh Wayl link for the order and returns the checkout URL to send the customer to. */
export async function startOnlinePayment(o: PayableOrder): Promise<string> {
  if (o.total < WAYL_MIN_TOTAL) throw new WaylError("below_minimum_total", 400);
  const locale = o.locale === "en" ? "en" : "ar";
  // a retry gets a new referenceId (Wayl requires them unique); the old link is closed first
  if (o.payment_reference) await invalidateWaylLinkIfPending(o.payment_reference);
  const reference = nextPaymentReference(o.order_number, o.payment_reference);
  const site = publicEnv.siteUrl;
  const link = await createWaylLink({
    referenceId: reference,
    total: o.total,
    lineItem: buildLineItems(o, locale),
    webhookUrl: `${site}/api/payments/wayl/webhook`,
    redirectionUrl: `${site}/api/payments/wayl/return?locale=${locale}`,
    customParameter: o.order_number,
  });
  const { error } = await createAdminClient().from("orders").update({ payment_reference: reference }).eq("id", o.id);
  if (error) throw error;
  return link.url;
}

/** Records a payment outcome; returns true when the order's payment status changed. */
export async function recordOnlinePayment(orderId: string, result: Exclude<PaymentResult, "pending">, reference: string | null, note?: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("record_online_payment", {
    p_order_id: orderId, p_result: result, p_reference: reference, p_note: note ?? null,
  });
  if (error) throw error;
  const changed = !!(data as { changed?: boolean } | null)?.changed;
  if (changed && result === "paid") {
    // the customer + team "new order" messages wait for the money (see placeOrder)
    const { notifyOrder } = await import("@/lib/notifications");
    await notifyOrder(orderId, "created");
  }
  return changed;
}

/**
 * Asks Wayl where the order's payment stands and records the answer.
 * giveUp: the link has had its time — close it if nobody paid, and release the order.
 */
export async function syncOnlinePayment(o: PayableOrder, opts: { reference?: string; giveUp?: boolean } = {}): Promise<PaymentResult> {
  const current = paymentState(o);
  if (current === null) return "pending";
  const reference = opts.reference ?? o.payment_reference;
  if (!reference || current === "refunded") return current;

  let link = await getWaylLink(reference);
  let result: PaymentResult = link ? mapWaylStatus(link.status) : "pending";
  if (current === "paid" && result !== "refunded") return "paid";

  if (result === "pending" && opts.giveUp && (link?.status ?? "").toLowerCase() !== "processing") {
    await invalidateWaylLinkIfPending(reference);
    link = await getWaylLink(reference); // paid in the meantime?
    result = link && mapWaylStatus(link.status) === "paid" ? "paid" : "failed";
  }
  if (result === "pending") return current;
  if (result === "paid" && link && Number(link.total) !== o.total) {
    console.error(`Wayl: ${reference} paid ${link.total} IQD but order ${o.order_number} totals ${o.total} IQD`);
  }
  // a stale link of a retried order can't fail the order: only its current link can
  if (result === "failed" && reference !== o.payment_reference) return current;
  await recordOnlinePayment(o.id, result, reference, result === "failed" ? "Online payment not completed (Wayl)" : undefined);
  return result;
}

/** Cron: release online orders whose payment link has expired unpaid. */
export async function expireOnlinePayments(limit = 30): Promise<{ checked: number; paid: number; released: number; errors: number }> {
  const out = { checked: 0, paid: 0, released: 0, errors: 0 };
  if (!onlinePaymentAvailable()) return out;
  const graceMin = Number(process.env.WAYL_RELEASE_AFTER_MINUTES) || 75;
  const { data } = await createAdminClient()
    .from("orders")
    .select(PAYABLE_COLUMNS)
    .eq("payment_method", "online")
    .eq("payment_status", "pending")
    .lt("updated_at", new Date(Date.now() - graceMin * 60_000).toISOString())
    .order("updated_at")
    .limit(limit);
  for (const o of (data ?? []) as PayableOrder[]) {
    out.checked++;
    try {
      const r = o.payment_reference
        ? await syncOnlinePayment(o, { giveUp: true })
        : (await recordOnlinePayment(o.id, "failed", null, "Online payment was never started"), "failed");
      if (r === "paid") out.paid++;
      else if (r === "failed") out.released++;
    } catch (e) {
      out.errors++;
      console.error("expireOnlinePayments", o.order_number, e);
    }
  }
  return out;
}
