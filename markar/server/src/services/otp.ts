import { config } from "../config.js";
import { one, q } from "../db/pool.js";
import { hmac, otpCode, safeEqual } from "../lib/crypto.js";
import { AppError, bad } from "../lib/errors.js";
import { normalizeIraqiPhone } from "../lib/phone.js";
import { sendOtp } from "./sms.js";

const TTL_MIN = 5;
const MAX_ATTEMPTS = 5;

export async function requestOtp(phone: string, audience: "customer" | "captain", ip?: string) {
  const recent = await one<{ last_min: number; last_hour: number }>(
    `SELECT count(*) FILTER (WHERE created_at > now() - interval '60 seconds')::int AS last_min,
            count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS last_hour
       FROM otp_codes WHERE phone=$1 AND audience=$2`, [phone, audience]);
  if ((recent?.last_min ?? 0) >= 1) throw new AppError(429, "otp_too_soon", "يرجى الانتظار دقيقة قبل طلب رمز جديد");
  if ((recent?.last_hour ?? 0) >= 5) throw new AppError(429, "otp_limit", "تجاوزت عدد المحاولات المسموح. حاول بعد ساعة");
  const review = isReviewPhone(phone);
  const code = review ? config.reviewCode : otpCode();
  const row = await one<{ id: string }>(`INSERT INTO otp_codes(phone, audience, code_hash, expires_at, ip) VALUES ($1,$2,$3, now() + make_interval(mins => $4), $5) RETURNING id`,
    [phone, audience, hmac(config.otpSecret, `${phone}:${code}`), TTL_MIN, ip ?? null]);
  if (!review) {
    try {
      await sendOtp(phone, code, `رمز الدخول إلى مركار: ${code}\nصالح لمدة ${TTL_MIN} دقائق. لا تشاركه مع أحد.`);
    } catch (e) {
      // Do not count a code the customer never received against their limit.
      await q("DELETE FROM otp_codes WHERE id=$1", [row!.id]);
      console.error("[otp] send failed:", (e as Error).message);
      throw new AppError(502, "otp_send_failed", "تعذّر إرسال الرمز الآن، حاول بعد قليل");
    }
  }
  // The code is shown on screen only while no real provider is set up (demo / development).
  const echo = config.otpDevEcho && config.smsProvider === "console";
  return { expiresInSec: TTL_MIN * 60, devCode: echo ? code : undefined };
}

function isReviewPhone(phone: string) {
  return !!config.reviewPhone && normalizeIraqiPhone(config.reviewPhone) === phone;
}

export async function verifyOtp(phone: string, audience: "customer" | "captain", code: string) {
  const row = await one<{ id: string; code_hash: string; attempts: number }>(
    `UPDATE otp_codes SET attempts = attempts + 1
      WHERE id = (SELECT id FROM otp_codes WHERE phone=$1 AND audience=$2 AND consumed_at IS NULL AND expires_at > now()
                  ORDER BY created_at DESC LIMIT 1)
      RETURNING id, code_hash, attempts`, [phone, audience]);
  if (!row) throw bad("otp_expired", "انتهت صلاحية الرمز، اطلب رمزاً جديداً");
  if (row.attempts > MAX_ATTEMPTS) throw bad("otp_locked", "تجاوزت عدد المحاولات، اطلب رمزاً جديداً");
  // Arabic-Indic digits (٠-٩ / ۰-۹) from Arabic keyboards count as the same code.
  const clean = String(code).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/\D/g, "");
  if (!safeEqual(row.code_hash, hmac(config.otpSecret, `${phone}:${clean}`))) throw bad("otp_invalid", "الرمز غير صحيح");
  const consumed = await one("UPDATE otp_codes SET consumed_at=now() WHERE id=$1 AND consumed_at IS NULL RETURNING id", [row.id]);
  if (!consumed) throw bad("otp_expired", "تم استخدام هذا الرمز مسبقاً");
}
