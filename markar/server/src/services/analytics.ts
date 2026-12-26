import type { Request } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { q } from "../db/pool.js";
import { getSettings } from "../lib/settings.js";

/**
 * «الإحصائيات»: where customers stop on the way to an order. Orders, payments, sign-ups and login codes are
 * read from their own tables; app_events keeps only what nothing else records: the app being opened, the
 * order steps reached, a location the service doesn't cover, and every refusal the server gave a customer.
 */

export type EventCtx = { userId: string | null; device: string | null; platform: string | null };
type Ev = { name: string; props?: Record<string, unknown>; lat?: number | null; lng?: number | null };

const DEVICE = /^[A-Za-z0-9-]{8,64}$/;
const PLATFORMS = new Set(["ios", "android", "web"]);

/** Who is asking, without failing: the signed-in customer (signature checked, no database read) and the phone's random id. */
export function ctxOf(req: Request): EventCtx {
  let userId: string | null = req.auth?.type === "customer" ? req.auth.id : null;
  const h = req.headers.authorization;
  if (!userId && h?.startsWith("Bearer ")) {
    try {
      const t = jwt.verify(h.slice(7), config.jwtSecret, { algorithms: ["HS256"], ignoreExpiration: true }) as jwt.JwtPayload;
      if (t?.typ === "customer" && typeof t.sub === "string") userId = t.sub;
    } catch { /* not ours */ }
  }
  const d = String(req.headers["x-device"] ?? "");
  const p = String(req.headers["x-platform"] ?? "");
  return { userId, device: DEVICE.test(d) ? d : null, platform: PLATFORMS.has(p) ? p : null };
}

// The same thing seen again soon after (a map dragged around, a request retried) is counted once.
const seen = new Map<string, number>();
function fresh(key: string, minutes: number) {
  const now = Date.now(), last = seen.get(key);
  if (last && now - last < minutes * 60_000) return false;
  if (seen.size > 20_000) for (const [k, t] of seen) if (now - t > 6 * 3600_000) seen.delete(k);
  seen.set(key, now);
  return true;
}

export async function track(ctx: EventCtx, ev: Ev, dedupe?: { key: string; minutes: number }) {
  try {
    if ((await getSettings()).analytics?.enabled === false) return;
    if (dedupe && !fresh(`${ctx.userId ?? ctx.device ?? "?"}|${ev.name}|${dedupe.key}`, dedupe.minutes)) return;
    await q(`INSERT INTO app_events(name, user_id, device, platform, props, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [ev.name, ctx.userId, ctx.device, ctx.platform, JSON.stringify(ev.props ?? {}), ev.lat ?? null, ev.lng ?? null]);
  } catch { /* statistics never break a request */ }
}

/** A location the service can't take right now (called from /coverage). */
export function trackCoverage(req: Request, lat: number, lng: number, c: { code: string; reason?: string; zone?: { id: number; name_ar: string } | null; branch?: { id: number } | null }) {
  const reason = c.reason ?? c.code;
  void track(ctxOf(req), { name: "coverage_fail", lat, lng, props: { code: c.code, reason, zone: c.zone?.name_ar ?? null, branch: c.branch?.id ?? null } },
    { key: `${reason}|${lat.toFixed(3)}|${lng.toFixed(3)}`, minutes: 360 });
}

/** Every refusal the server gives a customer while ordering, paying or signing in (called from the error handler). */
export function trackError(req: Request, status: number, code: string, message: string, details?: any) {
  if (req.method === "GET" || status === 401 || code === "rate_limited") return;
  const url = req.originalUrl.split("?")[0];
  const customer = url.startsWith("/api/customer/") || (url.startsWith("/api/auth/otp/") && req.body?.audience === "customer");
  if (!customer) return;
  const route = `${req.method} ${url.replace(/^\/api/, "").replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:id")}`;
  const lat = Number(req.body?.lat), lng = Number(req.body?.lng);
  void track(ctxOf(req), { name: "error", lat: Number.isFinite(lat) ? lat : null, lng: Number.isFinite(lng) ? lng : null,
    props: { code, message: String(message).slice(0, 160), route, reason: details?.reason ?? null, status } }, { key: `${code}|${route}`, minutes: 1 });
}

// What the app itself may report (POST /api/events).
export const CLIENT_EVENTS = new Set(["app_open", "screen", "order_step", "signin_prompt"]);
export function cleanProps(p: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!p || typeof p !== "object") return out;
  for (const [k, v] of Object.entries(p as Record<string, unknown>).slice(0, 10)) {
    if (!/^[a-z_]{1,24}$/.test(k)) continue;
    if (typeof v === "string") out[k] = v.slice(0, 120);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

export async function purgeOldEvents(batch = 5000) {
  const days = Number((await getSettings()).analytics?.retention_days ?? 180);
  if (!Number.isFinite(days) || days <= 0) return 0;
  const r = await q(`DELETE FROM app_events WHERE id IN (SELECT id FROM app_events WHERE at < now() - make_interval(days => $1) LIMIT $2) RETURNING id`, [days, batch]);
  return r.length;
}

// ------------------------------------------------------------------ the statistics page

/** One person: the customer, or the phone's id (moved to its customer once they sign in on it). */
const EV = `WITH dm AS (SELECT DISTINCT ON (device) device, user_id FROM app_events WHERE device IS NOT NULL AND user_id IS NOT NULL ORDER BY device, at DESC),
  ev AS (SELECT e.*, COALESCE(e.user_id, dm.user_id) AS uid, COALESCE(COALESCE(e.user_id, dm.user_id)::text, 'd:' || e.device, 'e:' || e.id) AS person
           FROM app_events e LEFT JOIN dm ON e.user_id IS NULL AND dm.device = e.device WHERE e.at >= $1 AND e.at < $2)`;

/** Which «why they didn't order» row an event belongs to. */
const BUCKET = `CASE
  WHEN ev.name = 'coverage_fail' THEN 'coverage:' || COALESCE(ev.props->>'reason', ev.props->>'code')
  WHEN ev.name = 'signin_prompt' THEN 'signin_prompt'
  WHEN ev.name <> 'error' THEN NULL
  WHEN ev.props->>'code' IN ('out_of_coverage','zone_closed','branch_soon') THEN 'coverage:' || COALESCE(ev.props->>'reason', CASE ev.props->>'code' WHEN 'out_of_coverage' THEN 'no_zone' WHEN 'branch_soon' THEN 'branch_soon' ELSE 'hours' END)
  WHEN ev.props->>'code' = 'instant_off' THEN 'instant_off'
  WHEN ev.props->>'code' LIKE 'slot\\_%' THEN 'slot'
  WHEN ev.props->>'code' LIKE 'promo\\_%' THEN 'promo'
  WHEN ev.props->>'code' IN ('insufficient_balance','points_insufficient') THEN 'balance'
  WHEN ev.props->>'code' IN ('otp_invalid','otp_expired','otp_locked') THEN 'otp_invalid'
  WHEN ev.props->>'code' IN ('otp_send_failed','otp_limit','otp_too_soon','phone_invalid') THEN 'otp_send'
  WHEN ev.props->>'code' IN ('gateway_error','gateway_unavailable','method_disabled') THEN 'gateway'
  ELSE 'other' END`;

export const REASONS: Record<string, { ar: string; en: string; hint_ar: string }> = {
  "coverage:no_zone": { ar: "موقعه خارج مناطق الخدمة", en: "Outside service areas", hint_ar: "حدد موقع ما تغطيه أي منطقة. شوف الخريطة تحت حتى تعرف وين الطلب." },
  "coverage:blocked": { ar: "موقعه بمنطقة محظورة", en: "Blocked area", hint_ar: "الموقع داخل منطقة مسويها «محظورة» بصفحة المناطق." },
  "coverage:hours": { ar: "خارج أوقات العمل", en: "Outside working hours", hint_ar: "حاول يطلب والمنطقة مسدودة بهالوقت." },
  "coverage:not_accepting": { ar: "استقبال الطلبات متوقف بالمنطقة", en: "Zone not accepting orders", hint_ar: "مطفي «يستقبل طلبات» بالمنطقة." },
  "coverage:branch_soon": { ar: "فرع بعده «قريباً»", en: "Branch coming soon", hint_ar: "موقعه بفرع ما انفتح بعد." },
  "coverage:branch_paused": { ar: "الفرع متوقف", en: "Branch paused", hint_ar: "موقعه بفرع متوقف مؤقتاً." },
  instant_off: { ar: "الطلب الفوري متوقف", en: "Instant orders off", hint_ar: "حاول يطلب هسه وزر «إيقاف الطلب الفوري» شغّال." },
  slot: { ar: "الموعد ممتلئ أو ما متاح", en: "Slot full or unavailable", hint_ar: "الموعد اللي اختاره انحجز أو صار قريب أو خارج الدوام." },
  no_captain: { ar: "ما لگينا كابتن", en: "No captain found", hint_ar: "انتهى البحث ومحد قبل الطلب." },
  gateway: { ar: "بوابة الدفع ما اشتغلت", en: "Payment gateway error", hint_ar: "صار خطأ وقت فتح صفحة الدفع، أو الطريقة متوقفة." },
  payment_failed: { ar: "الدفع الإلكتروني فشل أو انلغى", en: "Online payment failed or cancelled", hint_ar: "فتح صفحة الدفع ورجع بدون ما يدفع، أو البطاقة انرفضت." },
  payment_abandoned: { ar: "فتح صفحة الدفع وما كمل", en: "Left the payment page", hint_ar: "صارله أكثر من نص ساعة وما رجع من صفحة الدفع." },
  promo: { ar: "كود الخصم ما اشتغل", en: "Promo code rejected", hint_ar: "كود غلط أو منتهي أو مستخدم." },
  balance: { ar: "الرصيد ما يكفي", en: "Not enough balance", hint_ar: "رصيد المحفظة أو النقاط أقل من المطلوب." },
  signin_prompt: { ar: "زائر حاول يطلب وطلعتله صفحة الدخول", en: "Guest hit the sign-in wall", hint_ar: "فتح التطبيق بدون حساب وداس «اطلب» أو صفحة تحتاج حساب." },
  otp_unfinished: { ar: "طلب رمز الدخول وما كمل", en: "Requested a code, never signed in", hint_ar: "دز رقمه وما كتب الرمز، أو الرمز ما وصله." },
  otp_invalid: { ar: "كتب رمز الدخول غلط", en: "Wrong login code", hint_ar: "رمز غلط أو منتهي أو انقفل بعد محاولات." },
  otp_send: { ar: "رمز الدخول ما انرسل", en: "Code not sent", hint_ar: "رقم غلط، أو هواي طلبات، أو مشكلة بمزود الرسائل." },
  cancelled: { ar: "الزبون لغى الطلب", en: "Customer cancelled", hint_ar: "لغى بنفسه بعد ما طلب." },
  other: { ar: "أخطاء ثانية", en: "Other errors", hint_ar: "رفض ثاني من السيرفر. افتحه حتى تشوف الرسالة." },
};

export type Range = { from: Date; to: Date };

export async function analyticsSummary({ from, to }: Range) {
  const P = [from, to];
  const [kpi] = await q(`${EV}
    SELECT (SELECT count(DISTINCT person) FROM ev WHERE name='app_open')::int AS visitors,
           (SELECT count(DISTINCT person) FROM ev WHERE name='coverage_fail' OR (name='error' AND props->>'code'='out_of_coverage'))::int AS outside,
           (SELECT count(*) FROM users WHERE created_at >= $1 AND created_at < $2)::int AS signups,
           (SELECT count(*) FROM orders WHERE created_at >= $1 AND created_at < $2 AND status <> 'awaiting_payment')::int AS orders,
           (SELECT count(DISTINCT user_id) FROM orders WHERE created_at >= $1 AND created_at < $2 AND status <> 'awaiting_payment')::int AS buyers,
           (SELECT count(*) FROM orders WHERE created_at >= $1 AND created_at < $2 AND status IN ('completed','closed'))::int AS completed,
           (SELECT count(*) FROM orders WHERE created_at >= $1 AND created_at < $2 AND status = 'cancelled')::int AS cancelled`, P);

  const [f] = await q(`${EV}
    SELECT count(DISTINCT person) FILTER (WHERE name='app_open')::int AS opened,
           count(DISTINCT person) FILTER (WHERE name='order_step' AND props->>'step'='vehicle')::int AS started,
           count(DISTINCT person) FILTER (WHERE name='order_step' AND props->>'step'='service')::int AS service,
           count(DISTINCT person) FILTER (WHERE name='order_step' AND props->>'step'='location')::int AS location,
           count(DISTINCT person) FILTER (WHERE name='order_step' AND props->>'step'='payment')::int AS payment
      FROM ev`, P);
  const funnel = [
    { key: "opened", ar: "فتحوا التطبيق", en: "Opened the app", people: f.opened },
    { key: "started", ar: "بدوا طلب", en: "Started an order", people: f.started },
    { key: "service", ar: "اختاروا الخدمة", en: "Chose a service", people: f.service },
    { key: "location", ar: "حددوا الموقع", en: "Set the location", people: f.location },
    { key: "payment", ar: "وصلوا للدفع", en: "Reached payment", people: f.payment },
    { key: "placed", ar: "أرسلوا الطلب", en: "Placed the order", people: kpi.buyers },
    { key: "completed", ar: "اكتملت غسلتهم", en: "Wash completed",
      people: (await q(`SELECT count(DISTINCT user_id)::int AS n FROM orders WHERE created_at >= $1 AND created_at < $2 AND status IN ('completed','closed')`, P))[0].n },
  ];

  const evReasons = await q(`${EV}
    SELECT b AS key, count(*)::int AS count, count(DISTINCT person)::int AS people FROM (SELECT ${BUCKET} AS b, person FROM ev) x WHERE b IS NOT NULL GROUP BY b`, P);
  const dbReasons = await q(`
    SELECT 'no_captain' AS key, count(DISTINCT e.order_id)::int AS count, count(DISTINCT o.user_id)::int AS people
      FROM order_events e JOIN orders o ON o.id = e.order_id WHERE e.status='no_captain' AND e.created_at >= $1 AND e.created_at < $2
    UNION ALL
    SELECT 'payment_failed', count(*)::int, count(DISTINCT user_id)::int FROM payments WHERE status IN ('failed','cancelled') AND created_at >= $1 AND created_at < $2
    UNION ALL
    SELECT 'payment_abandoned', count(*)::int, count(DISTINCT user_id)::int FROM payments
     WHERE status IN ('created','pending') AND created_at >= $1 AND created_at < $2 AND created_at < now() - interval '30 minutes'
    UNION ALL
    SELECT 'cancelled', count(*)::int, count(DISTINCT user_id)::int FROM orders WHERE status='cancelled' AND cancelled_by='customer' AND cancelled_at >= $1 AND cancelled_at < $2
    UNION ALL
    SELECT 'otp_unfinished', count(*)::int, count(*)::int FROM (
      SELECT phone FROM otp_codes WHERE audience='customer' AND created_at >= $1 AND created_at < $2
       GROUP BY phone HAVING bool_and(consumed_at IS NULL)) x`, P);
  const reasons = [...evReasons, ...dbReasons].filter((r) => r.count > 0).map((r) => ({ ...r, ...(REASONS[r.key] ?? REASONS.other) }))
    .sort((a, b) => b.people - a.people || b.count - a.count);

  const days = await q(`${EV}, d AS (SELECT generate_series(date_trunc('day', $1::timestamptz AT TIME ZONE 'Asia/Baghdad'),
                                  date_trunc('day', ($2::timestamptz - interval '1 second') AT TIME ZONE 'Asia/Baghdad'), interval '1 day') AS day)
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
           (SELECT count(DISTINCT person) FROM ev WHERE name='app_open' AND date_trunc('day', at AT TIME ZONE 'Asia/Baghdad') = d.day)::int AS visitors,
           (SELECT count(*) FROM orders o WHERE o.status <> 'awaiting_payment' AND date_trunc('day', o.created_at AT TIME ZONE 'Asia/Baghdad') = d.day)::int AS orders,
           (SELECT count(DISTINCT person) FROM ev WHERE (name='coverage_fail' OR (name='error' AND props->>'code'='out_of_coverage'))
              AND date_trunc('day', at AT TIME ZONE 'Asia/Baghdad') = d.day)::int AS outside
      FROM d ORDER BY d.day`, P);

  const platforms = await q(`${EV} SELECT COALESCE(platform, 'web') AS platform, count(DISTINCT person)::int AS people FROM ev WHERE name='app_open' GROUP BY 1 ORDER BY 2 DESC`, P);
  const screens = await q(`${EV} SELECT props->>'path' AS path, count(*)::int AS views, count(DISTINCT person)::int AS people
      FROM ev WHERE name='screen' AND props->>'path' IS NOT NULL GROUP BY 1 ORDER BY 3 DESC, 2 DESC LIMIT 12`, P);

  const since = (await q(`SELECT min(at) AS at FROM app_events`))[0]?.at ?? null;
  return { since, kpi: { ...kpi, conversion: kpi.visitors ? Math.round((kpi.buyers / kpi.visitors) * 1000) / 10 : null }, funnel, reasons, days, platforms, screens };
}

const WHO = `u.name AS customer_name, u.phone AS customer_phone`;

/** The people behind one row of «why they didn't order», newest first. */
export async function reasonList(key: string, { from, to }: Range, offset = 0, limit = 50) {
  const P = [from, to, limit, offset];
  if (key === "no_captain") return q(`SELECT e.created_at AS at, o.id AS order_id, o.order_no, o.lat, o.lng, ${WHO}, o.address_text AS detail
      FROM order_events e JOIN orders o ON o.id=e.order_id LEFT JOIN users u ON u.id=o.user_id
     WHERE e.status='no_captain' AND e.created_at >= $1 AND e.created_at < $2 ORDER BY e.created_at DESC LIMIT $3 OFFSET $4`, P);
  if (key === "payment_failed" || key === "payment_abandoned") return q(`SELECT p.created_at AS at, p.purpose AS detail, p.amount, p.gateway, p.status,
       p.raw->>'error' AS message, ${WHO}, (SELECT order_no FROM orders WHERE id::text = p.ref_id) AS order_no, CASE WHEN p.purpose='order' THEN p.ref_id END AS order_id
      FROM payments p LEFT JOIN users u ON u.id=p.user_id
     WHERE ${key === "payment_failed" ? "p.status IN ('failed','cancelled')" : "p.status IN ('created','pending') AND p.created_at < now() - interval '30 minutes'"}
       AND p.created_at >= $1 AND p.created_at < $2 ORDER BY p.created_at DESC LIMIT $3 OFFSET $4`, P);
  if (key === "cancelled") return q(`SELECT o.cancelled_at AS at, o.id AS order_id, o.order_no, o.cancel_reason AS message, o.lat, o.lng, ${WHO}
      FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.status='cancelled' AND o.cancelled_by='customer' AND o.cancelled_at >= $1 AND o.cancelled_at < $2
     ORDER BY o.cancelled_at DESC LIMIT $3 OFFSET $4`, P);
  if (key === "otp_unfinished") return q(`SELECT max(c.created_at) AS at, c.phone AS customer_phone, count(*)::int AS detail, u.name AS customer_name
      FROM otp_codes c LEFT JOIN users u ON u.phone = c.phone WHERE c.audience='customer' AND c.created_at >= $1 AND c.created_at < $2
     GROUP BY c.phone, u.name HAVING bool_and(c.consumed_at IS NULL) ORDER BY max(c.created_at) DESC LIMIT $3 OFFSET $4`, P);
  return q(`${EV} SELECT ev.at, ev.platform, ev.lat, ev.lng, ev.props->>'code' AS code, COALESCE(ev.props->>'message', ev.props->>'zone') AS message, ev.props->>'reason' AS reason,
       ev.props->>'route' AS detail, ev.uid IS NULL AS guest, ${WHO}
      FROM ev LEFT JOIN users u ON u.id = ev.uid WHERE (${BUCKET}) = $5 ORDER BY ev.at DESC LIMIT $3 OFFSET $4`, [...P, key]);
}

/** Attempts from places we don't serve, for the map (where to open next). */
export async function outsidePoints({ from, to }: Range) {
  return q(`${EV} SELECT ev.at, ev.lat, ev.lng, COALESCE(ev.props->>'reason', ev.props->>'code') AS reason, ev.uid IS NULL AS guest, ${WHO}
      FROM ev LEFT JOIN users u ON u.id = ev.uid
     WHERE ev.lat IS NOT NULL AND (ev.name='coverage_fail' OR (ev.name='error' AND ev.props->>'code' IN ('out_of_coverage','zone_closed','branch_soon')))
     ORDER BY ev.at DESC LIMIT 1000`, [from, to]);
}

/** The latest things customers did, for the live feed. */
export async function recentEvents(limit = 60) {
  return q(`WITH last AS (SELECT * FROM app_events WHERE name <> 'screen' ORDER BY at DESC LIMIT $1)
    SELECT e.at, e.name, e.platform, e.props, u.id IS NULL AS guest, u.name AS customer_name, u.phone AS customer_phone
      FROM last e LEFT JOIN LATERAL (SELECT user_id FROM app_events x WHERE e.user_id IS NULL AND x.device = e.device AND x.user_id IS NOT NULL ORDER BY x.at DESC LIMIT 1) d ON true
      LEFT JOIN users u ON u.id = COALESCE(e.user_id, d.user_id) ORDER BY e.at DESC`, [limit]);
}
