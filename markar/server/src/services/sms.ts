import { config } from "../config.js";

/**
 * Message transport for login codes and the occasional notice (gift SMS).
 *  - `console`: prints to the server log (development, demo).
 *  - `otpiq`:   OTPIQ (otpiq.com), Iraqi OTP over WhatsApp/SMS. Login codes go as a
 *               `verification` message (no Sender ID needed); free text needs a registered
 *               Sender ID, so without OTPIQ_SENDER_ID notices are skipped.
 *  - `http`:    POSTs JSON {to, message} with a bearer token to SMS_HTTP_URL (any other gateway).
 */
export class SmsError extends Error {}

const OTPIQ_URL = "https://api.otpiq.com/api/sms";

/** OTPIQ wants the international number as digits only: +9647701234567 → 9647701234567. */
const otpiqPhone = (to: string) => to.replace(/\D/g, "");

async function otpiq(body: Record<string, unknown>) {
  if (!config.otpiq.apiKey) throw new SmsError("OTPIQ_API_KEY is not configured");
  const res = await fetch(OTPIQ_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.otpiq.apiKey}` },
    body: JSON.stringify({
      ...body,
      provider: config.otpiq.provider,
      ...(config.otpiq.senderId ? { senderId: config.otpiq.senderId } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; smsId?: string; remainingCredit?: number };
  if (!res.ok) throw new SmsError(`OTPIQ ${res.status}: ${data.error ?? "request failed"}`);
  if (!config.isTest) console.log(`[otpiq] sent ${data.smsId ?? ""} (credit left: ${data.remainingCredit ?? "?"})`);
}

/** Sends a login code. `text` is the full message for transports that send plain text. */
export async function sendOtp(to: string, code: string, text: string): Promise<void> {
  if (config.smsProvider === "otpiq") return otpiq({ phoneNumber: otpiqPhone(to), smsType: "verification", verificationCode: code });
  return sendSms(to, text);
}

/** Sends a free-text message. With OTPIQ this needs a registered Sender ID; without one it is skipped. */
export async function sendSms(to: string, message: string): Promise<void> {
  if (config.smsProvider === "console") {
    if (!config.isTest) console.log(`[sms → ${to}] ${message}`);
    return;
  }
  if (config.smsProvider === "otpiq") {
    if (!config.otpiq.senderId) return;
    return otpiq({ phoneNumber: otpiqPhone(to), smsType: "custom", customMessage: message });
  }
  if (config.smsProvider === "http") {
    if (!config.smsHttpUrl) throw new SmsError("SMS_HTTP_URL is not configured");
    const res = await fetch(config.smsHttpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.smsHttpToken}` },
      body: JSON.stringify({ to, message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new SmsError(`SMS provider responded ${res.status}`);
    return;
  }
  throw new SmsError(`Unknown SMS provider ${config.smsProvider}`);
}
