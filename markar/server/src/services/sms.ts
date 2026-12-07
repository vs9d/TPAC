import { config } from "../config.js";

/**
 * SMS transport. `console` prints to the server log (development only).
 * `http` posts JSON {to, message} with a bearer token to SMS_HTTP_URL — point it at the
 * Iraqi SMS / WhatsApp OTP provider of your choice (or a small adapter in front of it).
 */
export async function sendSms(to: string, message: string): Promise<void> {
  if (config.smsProvider === "console") {
    if (!config.isTest) console.log(`[sms → ${to}] ${message}`);
    return;
  }
  if (config.smsProvider === "http") {
    if (!config.smsHttpUrl) throw new Error("SMS_HTTP_URL is not configured");
    const res = await fetch(config.smsHttpUrl, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.smsHttpToken}` },
      body: JSON.stringify({ to, message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`SMS provider responded ${res.status}`);
    return;
  }
  throw new Error(`Unknown SMS provider ${config.smsProvider}`);
}
