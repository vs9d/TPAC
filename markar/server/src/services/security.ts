import type { Request } from "express";
import { one, q } from "../db/pool.js";
import { notifyAdmins } from "./notify.js";

/** Kinds of suspicious activity, with how many from one IP in 15 minutes raise an alert to the admins. */
export const SECURITY_KINDS: Record<string, { ar: string; alertAt: number }> = {
  admin_login_failed: { ar: "دخول إدارة فاشل", alertAt: 5 },
  admin_login_locked: { ar: "قفل دخول الإدارة مؤقتاً", alertAt: 1 },
  otp_invalid: { ar: "رمز دخول غلط", alertAt: 15 },
  forbidden: { ar: "محاولة بدون صلاحية", alertAt: 10 },
  token_invalid: { ar: "توكن مزوّر", alertAt: 5 },
  refresh_invalid: { ar: "تجديد جلسة مرفوض", alertAt: 20 },
  rate_limited: { ar: "تجاوز حد الطلبات", alertAt: 3 },
  payment_forged: { ar: "محاولة تزوير دفع", alertAt: 1 },
  upload_rejected: { ar: "ملف مرفوض", alertAt: 10 },
  csp_violation: { ar: "مخالفة سياسة المحتوى", alertAt: 30 },
};

const WINDOW = "15 minutes";
const clip = (s: unknown, n: number) => (s == null ? null : String(s).slice(0, n));

/**
 * Records a suspicious event and, the moment one IP reaches the kind's threshold within 15 minutes, alerts the admins
 * (once per threshold crossing, not on every event). Never throws: logging must not break the request it describes.
 */
export async function logSecurity(kind: string, req?: Request | null, subject?: string | null, detail?: Record<string, unknown>, cap?: number) {
  try {
    const ip = clip(req?.ip, 64);
    if (cap && ip) { // noisy kinds: keep at most `cap` rows per IP per window
      const c = await one<{ n: number }>(`SELECT count(*)::int n FROM security_events WHERE kind=$1 AND ip=$2 AND created_at > now() - interval '${WINDOW}'`, [kind, ip]);
      if ((c?.n ?? 0) >= cap) return;
    }
    await q("INSERT INTO security_events(kind, ip, subject, path, detail) VALUES ($1,$2,$3,$4,$5)",
      [kind, ip, clip(subject, 120), clip(req?.originalUrl?.split("?")[0], 200), detail ? JSON.stringify(detail) : null]);
    const rule = SECURITY_KINDS[kind];
    if (!rule || !ip) return;
    const n = await one<{ n: number }>(`SELECT count(*)::int n FROM security_events WHERE kind=$1 AND ip=$2 AND created_at > now() - interval '${WINDOW}'`, [kind, ip]);
    if (n?.n === rule.alertAt) {
      await notifyAdmins("security", `⚠️ تنبيه أمني: ${rule.ar}`,
        `${rule.alertAt > 1 ? `${n.n} مرات خلال 15 دقيقة من ` : "من "}${ip}${subject ? ` • ${subject}` : ""}`, { kind, ip });
    }
  } catch (e) { console.error("security log failed", e); }
}

/** Failed staff logins in the last 15 minutes, for this email and for this IP. */
export async function adminLoginFailures(email: string, ip: string | undefined) {
  const r = await one<{ by_email: number; by_ip: number }>(
    `SELECT count(*) FILTER (WHERE subject=$1)::int by_email, count(*) FILTER (WHERE ip=$2)::int by_ip
       FROM security_events WHERE kind='admin_login_failed' AND created_at > now() - interval '${WINDOW}' AND (subject=$1 OR ip=$2)`,
    [email.toLowerCase().slice(0, 120), ip ?? ""]);
  return { byEmail: r?.by_email ?? 0, byIp: r?.by_ip ?? 0 };
}
