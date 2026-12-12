import jwt from "jsonwebtoken";
import { config } from "../../config.js";
import type { Gateway, Verified } from "./index.js";

/**
 * ZainCash (Iraq) — hosted-page flow of the merchant API:
 *   1. POST {base}/transaction/init with a HS256 JWT {amount, serviceType, msisdn, orderId, redirectUrl, iat, exp}
 *   2. redirect the customer to {base}/transaction/pay?id=<transaction id>
 *   3. ZainCash redirects back with ?token=<JWT signed with the merchant secret> carrying {status, orderid, id}
 *   4. we verify that JWT and confirm the transaction server-to-server before crediting anything.
 * Requires ZAINCASH_MERCHANT_ID, ZAINCASH_SECRET, ZAINCASH_MSISDN. Validate against ZainCash's current merchant
 * documentation and their test environment before enabling it in the dashboard.
 */
const z = config.zaincash;

export const zaincashGateway: Gateway = {
  key: "zaincash",
  available: () => !!(z.merchantId && z.secret && z.msisdn),
  async createCheckout(p) {
    const now = Math.floor(Date.now() / 1000);
    const token = jwt.sign({ amount: p.amount, serviceType: p.description.slice(0, 60), msisdn: Number(z.msisdn), orderId: p.id,
      redirectUrl: p.returnUrl, iat: now, exp: now + 60 * 60 * 4 }, z.secret, { algorithm: "HS256" });
    const res = await fetch(`${z.baseUrl}/transaction/init`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token, merchantId: z.merchantId, lang: "ar" }), signal: AbortSignal.timeout(15_000),
    });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || !j.id) throw new Error(`zaincash init failed: ${res.status} ${JSON.stringify(j).slice(0, 200)}`);
    return { redirectUrl: `${z.baseUrl}/transaction/pay?id=${encodeURIComponent(j.id)}`, gatewayRef: String(j.id) };
  },
};

/** Verifies the redirect token, then asks ZainCash for the transaction's authoritative status and amount. */
export async function zaincashVerify(token: string): Promise<Verified> {
  const payload: any = jwt.verify(token, z.secret, { algorithms: ["HS256"] });
  const now = Math.floor(Date.now() / 1000);
  const lookup = jwt.sign({ id: payload.id, msisdn: Number(z.msisdn), iat: now, exp: now + 300 }, z.secret, { algorithm: "HS256" });
  const res = await fetch(`${z.baseUrl}/transaction/get`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: lookup, merchantId: z.merchantId }), signal: AbortSignal.timeout(15_000),
  });
  const t: any = await res.json().catch(() => ({}));
  const status = t.amount == null ? "unknown" : String(t.status ?? payload.status); // no authoritative amount → stay pending
  return {
    gateway: "zaincash",
    paymentId: String(payload.orderid ?? t.orderId),
    gatewayRef: String(payload.id),
    status: status === "completed" || status === "success" ? "succeeded" : status === "failed" || status === "cancel" ? "failed" : "pending",
    amount: t.amount != null ? Number(t.amount) : null,
    raw: { redirect: payload, lookup: t },
  };
}
