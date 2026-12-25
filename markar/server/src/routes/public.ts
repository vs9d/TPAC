import { familyConfig } from "../services/family.js";
import { vehicleFields } from "../services/vehicles.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../config.js";
import { one, pool, q, tx } from "../db/pool.js";
import { issueSession, refreshSession, requireAuth, revokeSession } from "../lib/auth.js";
import { hashPassword, humanCode, verifyPassword } from "../lib/crypto.js";
import { adminLoginFailures, logSecurity } from "../services/security.js";
import { AppError, bad, notFound, unauthorized } from "../lib/errors.js";
import { normalizeIraqiPhone } from "../lib/phone.js";
import { getSettings, type Settings } from "../lib/settings.js";
import { parse, z, zLat, zLng } from "../lib/validate.js";
import { linkPendingGifts } from "../services/commerce.js";
import { pushPublicKey } from "../services/notify.js";
import { requestOtp, verifyOtp } from "../services/otp.js";
import { enabledGateways } from "../services/payments/index.js";
import { branchAt, coverageAt } from "../services/zones.js";
import { CLIENT_EVENTS, cleanProps, ctxOf, track, trackCoverage } from "../services/analytics.js";
import { verifyMessagePhoto, verifySupportPhoto, verifyPhoto } from "../services/media.js";
import { supportPhoto } from "../services/support.js";
import { telegramWebhook } from "../services/telegramReplies.js";
import { apnsReady, fcmReady } from "../services/nativePush.js";
import { dropDeviceKey, saveToken } from "../services/liveActivity.js";
import { join, resolve } from "node:path";

export const publicRouter = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 10_000 : 30, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => { void logSecurity("rate_limited", req, null, { limiter: "auth" });
    res.status(429).json({ error: { code: "rate_limited", message: "محاولات كثيرة، حاول بعد قليل" } }); } });

publicRouter.get("/health", async (_req, res) => {
  await q("SELECT 1");
  // Which login-code channel is live and which commit is running: lets the owner check a deploy from a phone.
  res.json({ ok: true, time: new Date().toISOString(), sms: config.smsProvider, telegram_replies: telegramWebhook()?.ok, commit: (process.env.RENDER_GIT_COMMIT || "").slice(0, 7) || undefined });
});

/** Map tiles from the environment (a provider key is public in the browser anyway). */
function mapTiles() {
  // Keep only the URL itself: a value pasted with a line break and more text after it still works.
  const url = (process.env.MAP_TILE_URL || process.env.VITE_TILE_URL || "").trim().split(/\s/)[0];
  if (!/^https:\/\//.test(url)) return null;
  const attribution = (process.env.MAP_TILE_ATTRIBUTION || process.env.VITE_TILE_ATTRIBUTION || "").trim()
    || (url.includes("maptiler.com") ? "&copy; MapTiler &copy; OpenStreetMap contributors" : null);
  return { tile_url: url, attribution };
}

/** The first-wash pop-up. The discount comes from the code itself, and an expired or used-up code hides the pop-up. */
async function welcomeOffer(s: Settings) {
  const w = s.welcome_offer;
  if (!w?.enabled || !w.code.trim()) return null;
  const p = await one(`SELECT code, kind, value, max_discount, min_order, first_order_only FROM promo_codes
    WHERE upper(code)=upper($1) AND is_active AND owner_user_id IS NULL AND reward='discount' AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at > now()) AND (max_uses IS NULL OR used_count < max_uses)`, [w.code.trim()]);
  return p ? { code: p.code, kind: p.kind, value: Number(p.value), max_discount: p.max_discount, min_order: p.min_order, first_order_only: !!p.first_order_only,
    title_ar: w.title_ar, title_en: w.title_en, text_ar: w.text_ar, text_en: w.text_en } : null;
}

publicRouter.get("/config", async (_req, res) => {
  const s = await getSettings();
  res.json({
    vapidPublicKey: pushPublicKey(),
    gateways: await enabledGateways(),
    payment: { cash: s.orders.allow_cash, wallet: s.orders.allow_wallet, gateway: s.orders.allow_gateway },
    support: s.support,
    store: s.store ?? null,
    order_note: s.order_note?.enabled && (s.order_note.text_ar || s.order_note.text_en) ? { text_ar: s.order_note.text_ar, text_en: s.order_note.text_en } : null,
    home_hero: s.home_hero ?? null,
    welcome_offer: await welcomeOffer(s),
    thanks: { enabled: !!s.thanks?.enabled },
    vehicle_fields: await vehicleFields(),
    captain_documents: s.captain_documents?.docs ?? [],
    loyalty: { point_value_iqd: s.loyalty.point_value_iqd, max_redeem_percent: s.loyalty.max_redeem_percent, min_redeem_points: s.loyalty.min_redeem_points, enabled: s.loyalty.enabled },
    wallet: { min_topup: s.wallet.min_topup, max_topup: s.wallet.max_topup },
    gifts: s.gifts,
    captain_wallet: { min_withdrawal: s.captain_wallet.min_withdrawal },
    booking: { enabled: s.booking?.enabled ?? false, days_ahead: s.booking?.days_ahead ?? 0, change_until_min: s.booking?.customer_change_until_min, cancel_until_min: s.booking?.customer_cancel_until_min },
    instant: { enabled: s.orders.instant_enabled !== false, message_ar: s.orders.instant_off_ar ?? "", message_en: s.orders.instant_off_en ?? "" },
    family: familyConfig(s),
    dispatch_mode: s.dispatch.mode ?? "nearest",
    photos: s.photos,
    wheel: { enabled: !!s.wheel?.enabled },
    reminders: { enabled: !!s.reminders?.enabled },
    sounds: s.sounds,
    push: { apns: apnsReady(), fcm: fcmReady() },
    map: mapTiles(),
  });
});

/** Signed, expiring links to car photos (see services/media.ts). */
publicRouter.get("/files/photos/:id", async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/.test(id) || !verifyPhoto(id, String(req.query.exp ?? ""), String(req.query.sig ?? ""))) throw notFound();
  const p = await one("SELECT file_path, mime FROM order_photos WHERE id=$1", [id]);
  if (!p) throw notFound();
  res.setHeader("cache-control", "private, max-age=3600");
  res.type(p.mime ?? "image/jpeg").sendFile(resolve(join(config.uploadDir, "private", p.file_path)));
});

publicRouter.get("/files/messages/:id", async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/.test(id) || !verifyMessagePhoto(id, String(req.query.exp ?? ""), String(req.query.sig ?? ""))) throw notFound();
  const p = await one("SELECT file_path, mime FROM order_messages WHERE id=$1 AND kind='photo'", [id]);
  if (!p?.file_path) throw notFound(); // removed after the retention period
  res.setHeader("cache-control", "private, max-age=3600");
  res.type(p.mime ?? "image/jpeg").sendFile(resolve(join(config.uploadDir, "private", p.file_path)));
});

publicRouter.get("/files/support/:id", async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/.test(id) || !verifySupportPhoto(id, String(req.query.exp ?? ""), String(req.query.sig ?? ""))) throw notFound();
  const p = await supportPhoto(id);
  if (!p?.file_path) throw notFound();
  res.setHeader("cache-control", "private, max-age=3600");
  res.type(p.mime ?? "image/jpeg").sendFile(resolve(join(config.uploadDir, "private", p.file_path)));
});

/** Work areas, for captains choosing where they work while registering. */
publicRouter.get("/zones", async (_req, res) => {
  res.json(await q("SELECT id, name_ar, name_en, governorate, color FROM zones WHERE is_active AND kind='service' ORDER BY name_ar"));
});

publicRouter.get("/catalog", async (req, res) => {
  // With the customer's place: the serving branch's own prices, without the services it doesn't offer.
  const lat = Number(req.query.lat), lng = Number(req.query.lng);
  const branchId = req.query.lat != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? await branchAt(pool, lat, lng) : null;
  const [vehicleTypes, services, prices, plans, banners, tiers, rewards, faqs, own, off] = await Promise.all([
    q("SELECT id, key, name_ar, name_en, icon, examples_ar, examples_en FROM vehicle_types WHERE is_active ORDER BY sort, id"),
    q("SELECT id, key, kind, name_ar, name_en, description_ar, description_en, duration_min, image_url, badge_ar, badge_en, extra_captain_fee FROM services WHERE is_active ORDER BY sort, id"),
    q("SELECT service_id, vehicle_type_id, price FROM service_prices"),
    q(`SELECT id, name_ar, name_en, description_ar, description_en, price, prices, washes, duration_days, vehicle_type_ids, service_ids, terms_ar, terms_en,
              is_featured, is_renewable, is_giftable, tier, features FROM subscription_plans WHERE is_active AND deleted_at IS NULL ORDER BY sort, id`),
    q(`SELECT * FROM banners WHERE is_active AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()) ORDER BY sort, id`),
    q("SELECT id, key, name_ar, name_en, min_points, discount_percent, points_multiplier, color, perks_ar, perks_en FROM loyalty_tiers ORDER BY min_points"),
    q("SELECT id, name_ar, name_en, kind, points_cost, service_id, amount, min_tier_id FROM loyalty_rewards WHERE is_active ORDER BY sort, points_cost"),
    q("SELECT id, q_ar, a_ar, q_en, a_en FROM faqs WHERE is_active ORDER BY sort, id"),
    branchId ? q("SELECT service_id, vehicle_type_id, price FROM branch_prices WHERE branch_id=$1", [branchId]) : Promise.resolve([]),
    branchId ? q("SELECT service_id FROM branch_services_off WHERE branch_id=$1", [branchId]) : Promise.resolve([]),
  ]);
  // The wash comes first in a plan's services: the app compares prices and filters by it, not by an add-on.
  const main = new Set(services.filter((s: any) => s.kind === "main").map((s: any) => s.id));
  for (const p of plans) p.service_ids = [...p.service_ids.filter((x: number) => main.has(x)), ...p.service_ids.filter((x: number) => !main.has(x))];
  const offIds = new Set(off.map((r: any) => r.service_id));
  const priceMap = (sid: number) => {
    const m: Record<number, number> = Object.fromEntries(prices.filter((p) => p.service_id === sid).map((p) => [p.vehicle_type_id, p.price]));
    for (const p of own) if (p.service_id === sid) m[p.vehicle_type_id] = p.price;
    return m;
  };
  res.json({ vehicleTypes, services: services.filter((s) => !offIds.has(s.id)).map((s) => ({ ...s, prices: priceMap(s.id) })),
    plans, banners, tiers, rewards, faqs, branch_id: branchId });
});

publicRouter.get("/content/:key", async (req, res) => {
  const p = await one("SELECT * FROM content_pages WHERE key=$1", [String(req.params.key)]);
  if (!p) throw notFound();
  res.json(p);
});

publicRouter.post("/coverage", async (req, res) => {
  const b = parse(z.object({ lat: zLat, lng: zLng }), req.body);
  const c = await coverageAt(pool, b.lat, b.lng);
  if (!c.ok) trackCoverage(req, b.lat, b.lng, { code: c.code, reason: c.reason, zone: c.zone ?? null, branch: c.branch ?? null });
  const bid = c.zone?.branch_id ?? null;
  const branch = bid ? await one(`SELECT id, name_ar, name_en, status, support_phone, support_whatsapp FROM branches WHERE id=$1`, [bid]) : null;
  res.json(c.ok ? { ok: true, zone: c.zone ? { id: c.zone.id, name_ar: c.zone.name_ar, name_en: c.zone.name_en } : null, branch }
    : { ok: false, code: c.code, reason: c.reason, message: c.message, branch });
});

// What the customer app reports for «الإحصائيات» (app opened, screens, order steps). Up to 20 at a time.
publicRouter.post("/events", async (req, res) => {
  const b = parse(z.object({ events: z.array(z.object({ name: z.string().max(30), props: z.record(z.string(), z.unknown()).optional() })).max(20) }), req.body);
  const ctx = ctxOf(req);
  for (const e of b.events) {
    if (!CLIENT_EVENTS.has(e.name)) continue;
    const props = cleanProps(e.props);
    await track(ctx, { name: e.name, props }, e.name === "app_open" ? { key: "", minutes: 20 } : e.name === "screen" ? { key: String(props.path), minutes: 0.2 } : undefined);
  }
  res.status(204).end();
});

// ------------------------------------------------------------------- auth
const phoneSchema = z.string().min(6).max(20);

publicRouter.post("/auth/otp/request", authLimiter, async (req, res) => {
  const b = parse(z.object({ phone: phoneSchema, audience: z.enum(["customer", "captain"]) }), req.body);
  const phone = normalizeIraqiPhone(b.phone);
  if (!phone) throw bad("phone_invalid", "أدخل رقم هاتف عراقي صحيح مثل 07XX XXX XXXX");
  const r = await requestOtp(phone, b.audience, req.ip);
  res.json({ phone, ...r });
});

publicRouter.post("/auth/otp/verify", authLimiter, async (req, res) => {
  const b = parse(z.object({ phone: phoneSchema, audience: z.enum(["customer", "captain"]), code: z.string().min(4).max(8),
    name: z.string().trim().max(80).optional(), referralCode: z.string().trim().max(20).optional(), device: z.string().max(80).optional() }), req.body);
  const phone = normalizeIraqiPhone(b.phone);
  if (!phone) throw bad("phone_invalid", "رقم الهاتف غير صحيح");
  await verifyOtp(phone, b.audience, b.code);

  const out = await tx(async (c) => {
    if (b.audience === "customer") {
      let u = await one("SELECT * FROM users WHERE phone=$1", [phone], c);
      let isNew = false;
      if (!u) {
        isNew = true;
        const referrer = b.referralCode ? await one("SELECT id FROM users WHERE upper(referral_code)=upper($1)", [b.referralCode], c) : null;
        u = await one(`INSERT INTO users(phone, name, referral_code, referred_by, tier_id)
                       VALUES ($1,$2,$3,$4,(SELECT id FROM loyalty_tiers ORDER BY min_points LIMIT 1)) RETURNING *`,
          [phone, b.name || null, `MK${humanCode(6)}`, referrer?.id ?? null], c);
        if (referrer) await q("INSERT INTO referrals(referee_id, referrer_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [u.id, referrer.id], c);
      }
      if (u.status !== "active") throw bad("account_suspended", "تم إيقاف حسابك. تواصل مع خدمة العملاء");
      await q("UPDATE users SET last_seen_at=now() WHERE id=$1", [u.id], c);
      const tokens = await issueSession(c, "customer", u.id, req);
      return { ...tokens, isNew, profile: { id: u.id, name: u.name, phone: u.phone } };
    }
    let k = await one("SELECT * FROM captains WHERE phone=$1", [phone], c);
    let isNew = false;
    if (!k) {
      isNew = true;
      k = await one("INSERT INTO captains(phone, name) VALUES ($1,$2) RETURNING *", [phone, b.name ?? ""], c);
    }
    if (k.status === "suspended") throw bad("account_suspended", "تم إيقاف حسابك. تواصل مع الدعم");
    const tokens = await issueSession(c, "captain", k.id, req);
    return { ...tokens, isNew, profile: { id: k.id, name: k.name, phone: k.phone, status: k.status } };
  });
  if (b.audience === "customer") await linkPendingGifts(out.profile.id, phone);
  if (out.isNew && b.audience === "captain") {
    const { notifyAdmins } = await import("../services/notify.js");
    await notifyAdmins("captain_signup", "تسجيل كابتن جديد", `${phone} بانتظار المراجعة`, { captain_id: out.profile.id });
  }
  res.json(out);
});

publicRouter.post("/auth/refresh", authLimiter, async (req, res) => {
  const b = parse(z.object({ refreshToken: z.string().min(10) }), req.body);
  res.json(await refreshSession(b.refreshToken));
});

// Run for unknown emails too, so a wrong email takes as long as a wrong password and reveals nothing.
const DUMMY_HASH = hashPassword("not-a-real-password");

publicRouter.post("/admin/auth/login", authLimiter, async (req, res) => {
  const b = parse(z.object({ email: z.string().trim().email().max(120), password: z.string().min(1).max(200) }), req.body);
  const email = b.email.toLowerCase();
  // 5 wrong passwords for one email, or 10 from one IP, within 15 minutes lock staff login for 15 minutes.
  const f = await adminLoginFailures(email, req.ip);
  if (f.byEmail >= 5 || f.byIp >= 10) {
    await logSecurity("admin_login_locked", req, email, { by_email: f.byEmail, by_ip: f.byIp });
    throw new AppError(429, "login_locked", "محاولات دخول خاطئة كثيرة. انتظر 15 دقيقة وحاول مجدداً");
  }
  const a = await one("SELECT * FROM admins WHERE lower(email)=$1", [email]);
  const ok = await verifyPassword(b.password, a?.password_hash ?? (await DUMMY_HASH));
  if (!a || !a.is_active || !ok) {
    await logSecurity("admin_login_failed", req, email, { reason: !a ? "unknown_email" : !a.is_active ? "inactive" : "wrong_password" });
    throw unauthorized("البريد الإلكتروني أو كلمة المرور غير صحيحة");
  }
  const tokens = await issueSession(pool, "admin", a.id, req);
  await q("UPDATE admins SET last_login_at=now() WHERE id=$1", [a.id]);
  res.json(tokens);
});

const tokenLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 10_000 : 200, standardHeaders: true, legacyHeaders: false });
/**
 * Live Activity tokens from the iPhone app itself (it may run in the background without its web view, so it signs
 * with the per-phone key from POST /customer/live-activity/device instead of a session).
 */
publicRouter.post("/live-activity/token", tokenLimiter, async (req, res) => {
  const b = parse(z.object({ key: z.string().regex(/^[0-9a-f]{64}$/), kind: z.enum(["start", "activity"]),
    token: z.string().regex(/^[0-9a-f]{16,512}$/), orderId: z.string().uuid().optional() }), req.body);
  await saveToken(b.key, b.kind, b.token, b.orderId);
  res.json({ ok: true });
});

/** Sessions & devices: list and revoke, for every kind of account. */
for (const type of ["customer", "captain", "admin"] as const) {
  const base = type === "admin" ? "/admin" : `/${type}`;
  publicRouter.post(`${base}/logout`, requireAuth(type), async (req, res) => {
    await revokeSession(req.auth!.sid);
    await q("DELETE FROM push_subscriptions WHERE subject_type=$1 AND subject_id=$2 AND endpoint=$3", [type, req.auth!.id, String(req.body?.endpoint ?? "")]);
    if (req.body?.nativeToken) await q("DELETE FROM native_push_tokens WHERE token=$1", [String(req.body.nativeToken)]);
    if (type === "customer" && typeof req.body?.liveKey === "string") await dropDeviceKey(req.body.liveKey);
    res.json({ ok: true });
  });
  publicRouter.get(`${base}/sessions`, requireAuth(type), async (req, res) => {
    const rows = await q(`SELECT id, device_name, user_agent, ip, created_at, last_used_at, (id = $3) AS current FROM sessions
                           WHERE subject_type=$1 AND subject_id=$2 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC`,
      [type, req.auth!.id, req.auth!.sid]);
    res.json(rows);
  });
  publicRouter.delete(`${base}/sessions/:id`, requireAuth(type), async (req, res) => {
    await q("UPDATE sessions SET revoked_at=now() WHERE id=$1 AND subject_type=$2 AND subject_id=$3", [String(req.params.id), type, req.auth!.id]);
    res.json({ ok: true });
  });
  publicRouter.post(`${base}/push/subscribe`, requireAuth(type), async (req, res) => {
    const b = parse(z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }), req.body);
    await q(`INSERT INTO push_subscriptions(subject_type, subject_id, endpoint, keys) VALUES ($1,$2,$3,$4)
             ON CONFLICT (endpoint) DO UPDATE SET subject_type=EXCLUDED.subject_type, subject_id=EXCLUDED.subject_id, keys=EXCLUDED.keys`,
      [type, req.auth!.id, b.endpoint, JSON.stringify(b.keys)]);
    res.json({ ok: true });
  });
  /** Device token from the store apps (APNs on iPhone, FCM on Android). A device belongs to one account at a time. */
  publicRouter.post(`${base}/push/native`, requireAuth(type), async (req, res) => {
    const b = parse(z.object({ token: z.string().min(20).max(4096), platform: z.enum(["ios", "android"]), app: z.enum(["customer", "captain"]) }), req.body);
    await q(`INSERT INTO native_push_tokens(subject_type, subject_id, platform, app, token) VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (token) DO UPDATE SET subject_type=EXCLUDED.subject_type, subject_id=EXCLUDED.subject_id, platform=EXCLUDED.platform,
                                               app=EXCLUDED.app, last_seen_at=now()`, [type, req.auth!.id, b.platform, b.app, b.token]);
    res.json({ ok: true });
  });
  if (type !== "admin") {
    publicRouter.get(`${base}/notifications`, requireAuth(type), async (req, res) => {
      const rows = await q(`SELECT * FROM notifications WHERE recipient_type=$1 AND recipient_id=$2 ORDER BY created_at DESC LIMIT 100`, [type, req.auth!.id]);
      const unread = await one("SELECT count(*)::int n FROM notifications WHERE recipient_type=$1 AND recipient_id=$2 AND read_at IS NULL", [type, req.auth!.id]);
      res.json({ items: rows, unread: unread.n });
    });
    publicRouter.post(`${base}/notifications/read`, requireAuth(type), async (req, res) => {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
      await q(`UPDATE notifications SET read_at=now() WHERE recipient_type=$1 AND recipient_id=$2 AND read_at IS NULL AND ($3::uuid[] IS NULL OR id = ANY($3::uuid[]))`,
        [type, req.auth!.id, ids]);
      res.json({ ok: true });
    });
  }
}
