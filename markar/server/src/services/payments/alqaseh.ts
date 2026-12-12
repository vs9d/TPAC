import { config } from "../../config.js";
import type { Gateway, Verified } from "./index.js";

/**
 * Al Qaseh (Iraq) card payments, hosted payment page ("PCI-DSS non-certified merchant") flow — docs.alqaseh.com:
 *   1. POST {api}/egw/payments/create (Basic auth: client id / secret) → { payment_id, token }
 *   2. send the customer to {pay}/pay/{token}
 *   3. Al Qaseh redirects back to our redirect_url with ?payment_id&order_id&status and POSTs our webhook_url.
 * Neither the redirect nor the webhook is trusted: both only trigger GET {api}/egw/payments/{payment_id}, whose
 * payment_status, order_id and amount decide the result.
 */
const a = config.alqaseh;
/** Al Qaseh keeps order_id in 32 characters: our payment UUID goes without its dashes, and comes back with them. */
export const toOrderId = (paymentId: string) => paymentId.replace(/-/g, "");
export const fromOrderId = (orderId: string) => {
  const h = orderId.replace(/-/g, "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(h) ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : orderId;
};
const auth = () => `Basic ${Buffer.from(`${a.clientId}:${a.secret}`).toString("base64")}`;

export const alqasehGateway: Gateway = {
  key: "alqaseh",
  available: () => !!(a.clientId && a.secret),
  async createCheckout(p) {
    const res = await fetch(`${a.apiUrl}/egw/payments/create`, {
      method: "POST",
      headers: { authorization: auth(), "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        amount: p.amount, currency: "IQD", description: p.description.slice(0, 120), order_id: toOrderId(p.id), transaction_type: "Retail",
        redirect_url: `${config.apiPublicUrl}/api/payments/alqaseh/return`,
        webhook_url: `${config.apiPublicUrl}/api/payments/alqaseh/webhook`,
        token_expiry_in_hour: 1,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || !j.payment_id || !j.token) throw new Error(`alqaseh create failed: ${res.status} ${JSON.stringify(j).slice(0, 200)}`);
    return { redirectUrl: `${a.payUrl}/pay/${encodeURIComponent(j.token)}`, gatewayRef: String(j.payment_id) };
  },
};

const FAILED = new Set(["failed", "declined", "expired", "revoked", "duplicated"]);

/** The authoritative state of an Al Qaseh payment, looked up server-to-server by its payment_id. */
export async function alqasehLookup(gatewayRef: string): Promise<Verified> {
  const res = await fetch(`${a.apiUrl}/egw/payments/${encodeURIComponent(gatewayRef)}`, {
    headers: { authorization: auth(), accept: "application/json" }, signal: AbortSignal.timeout(20_000),
  });
  const t: any = await res.json().catch(() => ({}));
  if (!res.ok || !t.order_id) throw new Error(`alqaseh lookup failed: ${res.status}`);
  const st = String(t.payment_status ?? "").toLowerCase();
  return {
    gateway: "alqaseh",
    paymentId: fromOrderId(String(t.order_id)),
    gatewayRef: String(t.payment_id ?? gatewayRef),
    status: st === "succeeded" ? "succeeded" : FAILED.has(st) ? "failed" : "pending",
    amount: t.amount != null ? Number(t.amount) : null,
    raw: { payment_status: t.payment_status, rc: t.rc, rrn: t.rrn, approval_code: t.approval_code, currency: t.currency, transaction_type: t.transaction_type, updated_at: t.updated_at },
  };
}
