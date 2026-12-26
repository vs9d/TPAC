import { config } from "../../config.js";
import { hmac, safeEqual } from "../../lib/crypto.js";
import { bad } from "../../lib/errors.js";
import type { Gateway, Verified } from "./index.js";

/**
 * Test gateway for development and staging: a hosted checkout page served by this API with
 * "pay" / "decline" buttons. Its callback is HMAC-signed and verified exactly like a real gateway's.
 * In production it stays off unless ALLOW_SANDBOX_GATEWAY=true AND a real SANDBOX_GATEWAY_SECRET (16+ characters) is set,
 * so a forgotten flag alone can never open it.
 */
const prodSecretOk = () => (process.env.SANDBOX_GATEWAY_SECRET ?? "").length >= 16;
export const sandboxGateway: Gateway = {
  key: "sandbox",
  available: () => !config.isProd || (process.env.ALLOW_SANDBOX_GATEWAY === "true" && prodSecretOk()),
  async createCheckout(p) {
    return { redirectUrl: `${config.apiPublicUrl}/api/payments/sandbox/checkout/${p.id}`, gatewayRef: `sbx_${p.id.slice(0, 8)}` };
  },
};

export const sandboxSign = (paymentId: string, status: string, amount: number) =>
  hmac(config.sandboxGatewaySecret, `${paymentId}|${status}|${amount}`);

export function sandboxVerify(body: { payment_id: string; status: string; amount: number; signature: string }): Verified {
  const expected = sandboxSign(body.payment_id, body.status, Number(body.amount));
  if (!body.signature || !safeEqual(expected, body.signature)) throw bad("invalid_signature", "توقيع بوابة الدفع غير صالح");
  return { gateway: "sandbox", paymentId: body.payment_id, gatewayRef: null, status: body.status === "success" ? "succeeded" : "failed", amount: Number(body.amount), raw: body };
}
