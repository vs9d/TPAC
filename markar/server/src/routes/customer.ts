import { orderThanks, STICKER_KEYS, thankCaptain } from "../services/thanks.js";
import { applyVehicleRules } from "../services/vehicles.js";
import { Router } from "express";
import { unlink } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { uploader, verifyUpload } from "../lib/http.js";
import { newDeviceKey } from "../services/liveActivity.js";
import { one, pool, q, tx } from "../db/pool.js";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { config } from "../config.js";
import { issueSession, requireAuth } from "../lib/auth.js";
import { verifyPassword } from "../lib/crypto.js";
import { bad, notFound } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { homeReminder } from "../services/reminders.js";
import { parse, z, zId, zLat, zLng } from "../lib/validate.js";
import { activeSubscriptions, buySubscriptionWithWallet, claimGift, giftLabel, planPrice, priceGift, redeemReward, sendGift, setAutoRenew, SUB_COUNTS, subscriptionCar } from "../services/commerce.js";
import { statement, walletBalance, walletOf } from "../services/ledger.js";
import { forAudience, loadOrder, orderEvents } from "../services/orderView.js";
import { cancelOrder, createOrder, listOrderTrail, rateOrder, reportIssue, rescheduleOrder, retrySearch } from "../services/orders.js";
import { bookingDays, daySlots, jobMinutes } from "../services/booking.js";
import { orderPhotos } from "../services/media.js";
import { chatRouter } from "../services/chat.js";
import { customerSupportRouter, forgetSupport } from "../services/support.js";
import { spin, wheelState } from "../services/wheel.js";
import { customerCompanyRouter, MY_VEHICLE } from "../services/company.js";
import { branchAt, coverageAt } from "../services/zones.js";
import { joinWaitlist } from "../services/branches.js";
import { joinArea, myAreas } from "../services/areaWaitlist.js";
import { refreshPayment, startPayment, startTopup } from "../services/payments/index.js";
import { quote } from "../services/pricing.js";
import { cancelFamily, createFamily, familyFor, quoteFamily } from "../services/family.js";

export const customerRouter = Router();
customerRouter.use(requireAuth("customer"));
const uid = (req: any) => req.auth.id as string;

async function profile(userId: string) {
  const u = await one(
    `SELECT u.id, u.phone, u.name, u.email, u.avatar_url, u.locale, u.wash_reminders, u.referral_code, u.points_balance, u.lifetime_points, u.created_at,
            t.key AS tier_key, t.name_ar AS tier_name_ar, t.name_en AS tier_name_en, t.color AS tier_color, t.discount_percent AS tier_discount,
            (SELECT row_to_json(n) FROM (SELECT key, name_ar, name_en, min_points FROM loyalty_tiers WHERE min_points > u.lifetime_points ORDER BY min_points LIMIT 1) n) AS next_tier
       FROM users u LEFT JOIN loyalty_tiers t ON t.id = u.tier_id WHERE u.id=$1`, [userId]);
  const [wallet, ctl] = await Promise.all([walletBalance(pool, userId),
    one("SELECT 1 FROM admins WHERE phone=$1 AND is_active", [u.phone])]);
  // `ctl` is only ever true for a phone linked to an active staff account; everyone else never sees the field set.
  return { ...u, wallet_balance: wallet, ...(ctl ? { ctl: true } : {}) };
}

customerRouter.get("/me", async (req, res) => res.json(await profile(uid(req))));

/** A key for this iPhone to send its Live Activity (lock screen tracking) tokens with. */
customerRouter.post("/live-activity/device", async (req, res) => res.json({ key: await newDeviceKey(uid(req)) }));

/** Staff whose phone is linked to their account unlock the control panel from inside the app with their staff password. */
const ctlLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 10_000 : 8, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req: any) => `ctl:${req.auth?.id ?? ipKeyGenerator(req.ip ?? "")}`,
  message: { error: { code: "rate_limited", message: "محاولات كثيرة، حاول بعد قليل" } } });
customerRouter.post("/ctl/unlock", ctlLimiter, async (req, res) => {
  const b = parse(z.object({ password: z.string().min(1).max(200) }), req.body);
  const u = await one("SELECT phone FROM users WHERE id=$1", [uid(req)]);
  const a = u && await one("SELECT id, password_hash FROM admins WHERE phone=$1 AND is_active", [u.phone]);
  if (!a || !(await verifyPassword(b.password, a.password_hash))) throw bad("wrong_password", "كلمة المرور غير صحيحة");
  const tokens = await issueSession(pool, "admin", a.id, req);
  await q("UPDATE admins SET last_login_at=now() WHERE id=$1", [a.id]);
  await q(`INSERT INTO audit_log(admin_id, action, entity, entity_id, ip) VALUES ($1,'staff.login_app','admins',$2,$3)`, [a.id, String(a.id), req.ip ?? null]);
  res.json(tokens);
});

/** Deletes the account: personal data is erased and the phone number is freed; past orders stay for accounting, unnamed. */
customerRouter.post("/me/delete", async (req, res) => {
  const id = uid(req);
  const removeFiles = await tx(async (c) => {
    const u = await one("SELECT id FROM users WHERE id=$1 AND status<>'deleted' FOR UPDATE", [id], c);
    if (!u) throw notFound();
    const busy = await one("SELECT 1 FROM orders WHERE user_id=$1 AND status NOT IN ('closed','cancelled') LIMIT 1", [id], c);
    if (busy) throw bad("active_order", "لديك طلب جارٍ. يمكنك حذف الحساب بعد انتهائه أو إلغائه.");
    await q(`UPDATE users SET status='deleted', deleted_at=now(), phone='deleted:' || id::text, name=NULL, email=NULL, avatar_url=NULL,
                    referral_code='X' || replace(id::text, '-', '') WHERE id=$1`, [id], c);
    await q("UPDATE customer_vehicles SET deleted_at=now(), is_default=false, plate=NULL WHERE user_id=$1 AND deleted_at IS NULL", [id], c);
    await q("UPDATE addresses SET deleted_at=now() WHERE user_id=$1 AND deleted_at IS NULL", [id], c);
    await q("DELETE FROM push_subscriptions WHERE subject_type='customer' AND subject_id=$1", [id], c);
    await q("DELETE FROM area_waitlist WHERE user_id=$1", [id], c);
    await q("UPDATE customer_subscriptions SET auto_renew=false WHERE user_id=$1", [id], c);
    await q("UPDATE sessions SET revoked_at=now() WHERE subject_type='customer' AND subject_id=$1 AND revoked_at IS NULL", [id], c);
    await q("UPDATE app_events SET user_id=NULL, device=NULL, lat=NULL, lng=NULL WHERE user_id=$1", [id], c);
    return forgetSupport(c, id);
  });
  await removeFiles();
  res.json({ ok: true });
});

customerRouter.patch("/me", async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(80).optional(), email: z.string().email().or(z.literal("")).optional(),
    locale: z.enum(["ar", "en"]).optional(), washReminders: z.boolean().optional() }), req.body);
  await q(`UPDATE users SET name=COALESCE($2,name), email=CASE WHEN $3::text IS NULL THEN email ELSE NULLIF($3,'') END, locale=COALESCE($4,locale),
             wash_reminders=COALESCE($5,wash_reminders) WHERE id=$1`,
    [uid(req), b.name ?? null, b.email ?? null, b.locale ?? null, b.washReminders ?? null]);
  res.json(await profile(uid(req)));
});

// ------------------------------------------------------------- profile photo
const removeAvatarFile = (url?: string | null) => url?.startsWith("/uploads/public/")
  ? unlink(resolve(join(config.uploadDir, "public", basename(url)))).catch(() => {}) : Promise.resolve();

customerRouter.post("/me/avatar", uploader("public").single("file"), async (req, res) => {
  if (!req.file) throw bad("file_required", "اختر صورة");
  await verifyUpload(req.file, ["image"], "اختر صورة (JPG أو PNG)");
  const old = await one("SELECT avatar_url FROM users WHERE id=$1", [uid(req)]);
  await q("UPDATE users SET avatar_url=$2 WHERE id=$1", [uid(req), `/uploads/public/${req.file.filename}`]);
  await removeAvatarFile(old?.avatar_url);
  res.json(await profile(uid(req)));
});
customerRouter.delete("/me/avatar", async (req, res) => {
  const old = await one("SELECT avatar_url FROM users WHERE id=$1", [uid(req)]);
  await q("UPDATE users SET avatar_url=NULL WHERE id=$1", [uid(req)]);
  await removeAvatarFile(old?.avatar_url);
  res.json(await profile(uid(req)));
});

customerRouter.get("/home", async (req, res) => {
  const id = uid(req);
  const [me, active, recent, subs, credits, gifts, unread, last] = await Promise.all([
    profile(id),
    q(`SELECT o.id FROM orders o WHERE o.user_id=$1 AND o.status NOT IN ('closed','cancelled') ORDER BY created_at DESC`, [id]),
    q(`SELECT o.id, o.order_no, o.status, o.total, o.created_at, o.vehicle_id, o.service_id, o.addon_ids, o.vehicle_snapshot, o.rating, o.rated_at,
              o.lat, o.lng, o.address_text, s.key AS service_key, s.name_ar AS service_name_ar, s.name_en AS service_name_en
         FROM orders o JOIN services s ON s.id=o.service_id WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 5`, [id]),
    activeSubscriptions(pool, id),
    q("SELECT count(*)::int n FROM wash_credits WHERE user_id=$1 AND status='available' AND (expires_at IS NULL OR expires_at > now())", [id]),
    q("SELECT count(*)::int n FROM gifts g JOIN users u ON u.phone=g.recipient_phone WHERE u.id=$1 AND g.status='pending'", [id]),
    q("SELECT count(*)::int n FROM notifications WHERE recipient_type='customer' AND recipient_id=$1 AND read_at IS NULL", [id]),
    q("SELECT max(completed_at) FILTER (WHERE status='closed') AS at, (count(*) FILTER (WHERE status='closed'))::int AS n, (count(*) FILTER (WHERE status<>'cancelled'))::int AS placed FROM orders WHERE user_id=$1", [id]),
  ]);
  const activeOrders = await Promise.all(active.map(async (a) => forAudience(await loadOrder(pool, a.id), "customer")));
  const st = (await getSettings()).stamps;
  const stampRow = st?.enabled ? await one(`SELECT u.stamps, s.name_ar, s.name_en,
      (SELECT count(*)::int FROM wash_credits w WHERE w.user_id=u.id AND w.source='stamps' AND w.status='available' AND (w.expires_at IS NULL OR w.expires_at > now())) AS ready
      FROM users u LEFT JOIN services s ON s.id=$2 WHERE u.id=$1`, [id, st.service_id]) : null;
  const stamps = st?.enabled && stampRow ? { needed: Math.max(1, Math.trunc(st.washes_needed || 4)), have: stampRow.stamps, ready: stampRow.ready,
    service_name_ar: stampRow.name_ar, service_name_en: stampRow.name_en } : null;
  const reminder = activeOrders.length ? null : await homeReminder(id).catch(() => null);
  res.json({ me, activeOrders, stamps, recent, subscriptions: subs, credits: credits[0].n, pendingGifts: gifts[0].n, unread: unread[0].n,
    lastWashAt: last[0].at, washesDone: last[0].n, ordersPlaced: last[0].placed, reminder });
});

// ---------------------------------------------------------------- vehicles
const vehicleSchema = z.object({
  vehicleTypeId: z.coerce.number().int(), make: z.string().trim().max(40).optional(), model: z.string().trim().max(40).optional(),
  year: z.coerce.number().int().min(1960).max(new Date().getFullYear() + 1).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(), plate: z.string().trim().max(20).nullable().optional(),
  nickname: z.string().trim().max(40).nullable().optional(), isDefault: z.boolean().optional(),
});

// Your own cars, then (for company people) the company's cars, marked with company_id / company_name.
customerRouter.get("/vehicles", async (req, res) => {
  res.json(await q(`SELECT v.*, t.name_ar AS type_ar, t.name_en AS type_en, t.icon, co.name AS company_name
                      FROM customer_vehicles v JOIN vehicle_types t ON t.id=v.vehicle_type_id LEFT JOIN companies co ON co.id=v.company_id
                     WHERE v.deleted_at IS NULL AND ${MY_VEHICLE.replaceAll("$2", "$1")}
                     ORDER BY (v.company_id IS NOT NULL), v.is_default DESC, v.created_at`, [uid(req)]));
});

customerRouter.post("/vehicles", async (req, res) => {
  const b = await applyVehicleRules(parse(vehicleSchema, req.body));
  if (!(await one("SELECT 1 FROM vehicle_types WHERE id=$1 AND is_active", [b.vehicleTypeId]))) throw bad("vehicle_type", "نوع السيارة غير متاح");
  const count = await one("SELECT count(*)::int n FROM customer_vehicles WHERE user_id=$1 AND company_id IS NULL AND deleted_at IS NULL", [uid(req)]);
  if (count.n >= 10) throw bad("vehicle_limit", "يمكنك حفظ 10 سيارات كحد أقصى");
  const isDefault = b.isDefault || count.n === 0;
  if (isDefault) await q("UPDATE customer_vehicles SET is_default=false WHERE user_id=$1 AND company_id IS NULL", [uid(req)]);
  const v = await one(`INSERT INTO customer_vehicles(user_id, vehicle_type_id, make, model, year, color, plate, nickname, is_default)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [uid(req), b.vehicleTypeId, b.make, b.model, b.year ?? null, b.color ?? null, b.plate ?? null, b.nickname ?? null, isDefault]);
  res.status(201).json(v);
});

customerRouter.patch("/vehicles/:id", async (req, res) => {
  const cur = await one("SELECT * FROM customer_vehicles WHERE id=$1 AND user_id=$2 AND company_id IS NULL AND deleted_at IS NULL", [String(req.params.id), uid(req)]);
  if (!cur) throw notFound();
  const b = await applyVehicleRules(parse(vehicleSchema.partial(), req.body), cur);
  if (b.isDefault) await q("UPDATE customer_vehicles SET is_default=false WHERE user_id=$1 AND company_id IS NULL", [uid(req)]);
  const v = await one(
    `UPDATE customer_vehicles SET vehicle_type_id=COALESCE($3,vehicle_type_id), make=COALESCE(NULLIF($4,''),make), model=COALESCE($5,model),
            year=COALESCE($6,year), color=COALESCE($7,color), plate=COALESCE($8,plate), nickname=COALESCE($9,nickname), is_default=COALESCE($10,is_default)
      WHERE id=$1 AND user_id=$2 AND company_id IS NULL AND deleted_at IS NULL RETURNING *`,
    [String(req.params.id), uid(req), b.vehicleTypeId ?? null, b.make ?? null, b.model ?? null, b.year ?? null, b.color ?? null, b.plate ?? null, b.nickname ?? null, b.isDefault ?? null]);
  if (!v) throw notFound();
  res.json(v);
});

customerRouter.delete("/vehicles/:id", async (req, res) => {
  await q("UPDATE customer_vehicles SET deleted_at=now(), is_default=false WHERE id=$1 AND user_id=$2 AND company_id IS NULL", [String(req.params.id), uid(req)]);
  res.json({ ok: true });
});

// --------------------------------------------------------------- addresses
customerRouter.get("/addresses", async (req, res) => {
  res.json(await q("SELECT * FROM addresses WHERE user_id=$1 AND deleted_at IS NULL ORDER BY label, created_at", [uid(req)]));
});
customerRouter.post("/addresses", async (req, res) => {
  const b = parse(z.object({ label: z.enum(["home", "work", "other"]), title: z.string().trim().min(1).max(60), lat: zLat, lng: zLng,
    addressText: z.string().max(200).nullable().optional(), notes: z.string().max(300).nullable().optional() }), req.body);
  if (b.label !== "other") await q("UPDATE addresses SET deleted_at=now() WHERE user_id=$1 AND label=$2 AND deleted_at IS NULL", [uid(req), b.label]);
  res.status(201).json(await one(`INSERT INTO addresses(user_id, label, title, lat, lng, address_text, notes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [uid(req), b.label, b.title, b.lat, b.lng, b.addressText ?? null, b.notes ?? null]));
});
customerRouter.delete("/addresses/:id", async (req, res) => {
  await q("UPDATE addresses SET deleted_at=now() WHERE id=$1 AND user_id=$2", [String(req.params.id), uid(req)]);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ orders
const orderBase = {
  serviceId: z.coerce.number().int(), addonIds: z.array(z.coerce.number().int()).max(10).optional(),
  paymentMethod: z.enum(["cash", "wallet", "gateway", "subscription", "credit", "company"]),
  promoCode: z.string().trim().max(30).nullable().optional(), pointsToUse: z.coerce.number().int().min(0).optional(),
  subscriptionId: zId.nullable().optional(), creditId: zId.nullable().optional(), secondCaptain: z.boolean().optional(),
};

// «سجلني»: tell me when mrcar opens in my city.
customerRouter.post("/branches/:id/waitlist", async (req, res) => {
  res.json(await joinWaitlist(uid(req), parse(z.coerce.number().int().positive(), req.params.id)));
});

// «بلّغني إذا وصلتوا لمنطقتي»: tell me when this place is covered.
customerRouter.get("/areas/waitlist", async (req, res) => { res.json(await myAreas(uid(req))); });
customerRouter.post("/areas/waitlist", async (req, res) => {
  const b = parse(z.object({ lat: zLat, lng: zLng }), req.body);
  res.json(await joinArea(uid(req), b.lat, b.lng));
});

customerRouter.post("/quote", async (req, res) => {
  const b = parse(z.object({ vehicleId: zId, ...orderBase, lat: zLat.optional(), lng: zLng.optional() }), req.body);
  const v = await one(`SELECT v.vehicle_type_id, v.company_id FROM customer_vehicles v WHERE v.id=$1 AND v.deleted_at IS NULL AND ${MY_VEHICLE}`, [b.vehicleId, uid(req)]);
  if (!v) throw bad("vehicle_not_found", "اختر سيارة");
  const branchId = b.lat != null && b.lng != null ? await branchAt(pool, b.lat, b.lng) : null;
  res.json(await quote(pool, uid(req), { ...b, vehicleTypeId: v.vehicle_type_id, branchId }));
});

customerRouter.post("/orders", async (req, res) => {
  const b = parse(z.object({ vehicleId: zId, lat: zLat, lng: zLng, addressText: z.string().max(200).nullable().optional(),
    notes: z.string().max(500).nullable().optional(), gateway: z.string().max(30).nullable().optional(),
    scheduledAt: z.string().datetime({ offset: true }).nullable().optional(), ...orderBase }), req.body);
  const clientKey = String(req.headers["idempotency-key"] ?? "").slice(0, 80) || null;
  const r = await createOrder(uid(req), { ...b, clientKey });
  const order = forAudience(await loadOrder(pool, r.orderId), "customer");
  let checkoutUrl: string | null = null;
  if (order.status === "awaiting_payment" && !r.duplicate) {
    const p = await startPayment(uid(req), "order", order.id, order.total, b.gateway ?? "", `طلب غسيل ${order.order_no}`);
    checkoutUrl = p.checkoutUrl;
  }
  res.status(r.duplicate ? 200 : 201).json({ order, checkoutUrl });
});

// ------------------------------------------------------------------ family order («طلب للعائلة»)
const familyBody = z.object({
  vehicleIds: z.array(zId).min(2).max(20), serviceId: z.coerce.number().int(), addonIds: z.array(z.coerce.number().int()).max(10).optional(),
  captains: z.coerce.number().int().min(1).max(10), lat: zLat, lng: zLng, paymentMethod: z.enum(["cash", "wallet"]),
  addressText: z.string().max(200).nullable().optional(), notes: z.string().max(500).nullable().optional(),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
});
customerRouter.post("/family/quote", async (req, res) => {
  res.json(await quoteFamily(uid(req), parse(familyBody, req.body)));
});
customerRouter.post("/family", async (req, res) => {
  const b = parse(familyBody, req.body);
  const key = String(req.headers["idempotency-key"] ?? "").slice(0, 60) || null;
  const r = await createFamily(uid(req), b, key);
  res.status(r.duplicate ? 200 : 201).json(await familyFor(uid(req), r.groupId));
});
customerRouter.get("/family/:id", async (req, res) => {
  res.json(await familyFor(uid(req), parse(zId, req.params.id)));
});
customerRouter.post("/family/:id/cancel", async (req, res) => {
  const b = parse(z.object({ reason: z.string().trim().max(300).optional() }), req.body ?? {});
  const results = await cancelFamily(uid(req), parse(zId, req.params.id), b.reason || "ألغى الزبون طلب العائلة");
  res.json({ results, family: await familyFor(uid(req), parse(zId, req.params.id)) });
});

customerRouter.get("/orders", async (req, res) => {
  const status = String(req.query.status ?? "");
  res.json(await q(
    `SELECT o.id, o.order_no, o.status, o.total, o.payment_method, o.created_at, o.closed_at, o.rating, o.vehicle_snapshot, o.vehicle_id, o.scheduled_at, o.duration_min,
            o.service_id, o.addon_ids, o.lat, o.lng, o.address_text, o.group_id, o.group_lane, o.group_seq, s.name_ar AS service_name_ar, s.name_en AS service_name_en, c.name AS captain_name
       FROM orders o JOIN services s ON s.id=o.service_id LEFT JOIN captains c ON c.id=o.captain_id
      WHERE o.user_id=$1 AND ($2 = '' OR ($2='active' AND o.status NOT IN ('closed','cancelled','scheduled') AND NOT (o.status='awaiting_payment' AND o.scheduled_at IS NOT NULL)) OR ($2='past' AND o.status IN ('closed','cancelled'))
             OR ($2='upcoming' AND o.scheduled_at IS NOT NULL AND o.status IN ('awaiting_payment','scheduled')))
      ORDER BY CASE WHEN $2='upcoming' THEN o.scheduled_at END ASC, o.created_at DESC LIMIT 100`, [uid(req), status]));
});

async function ownOrder(req: any) {
  const o = await loadOrder(pool, String(req.params.id));
  if (!o || o.user_id !== uid(req)) throw notFound("الطلب غير موجود");
  return o;
}

customerRouter.use("/orders/:id/messages", chatRouter("customer"));
customerRouter.use("/support", customerSupportRouter());
customerRouter.use("/company", customerCompanyRouter());

// One-tap rebook (from the wash reminder or «اطلب نفس الطلب»): what the last wash was, so the order screen can start filled in.
customerRouter.get("/rebook/:id", async (req, res) => {
  const o = await ownOrder(req);
  const [car, svc] = await Promise.all([
    o.vehicle_id ? one("SELECT id, make, model, year, color, plate FROM customer_vehicles WHERE id=$1 AND user_id=$2 AND company_id IS NULL AND deleted_at IS NULL", [o.vehicle_id, uid(req)]) : null,
    one("SELECT id, key, name_ar, name_en FROM services WHERE id=$1 AND is_active", [o.service_id]),
  ]);
  const addons = (o.addon_ids ?? []).length
    ? (await q<{ id: number }>("SELECT id FROM services WHERE id = ANY($1::int[]) AND is_active", [o.addon_ids])).map((a) => a.id) : [];
  await q("UPDATE wash_reminders SET opened_at=now() WHERE user_id=$1 AND last_order_id=$2 AND opened_at IS NULL", [uid(req), o.id]);
  const doneAt = o.completed_at ?? o.created_at;
  res.json({ orderId: o.id, status: o.status, daysSince: Math.max(0, Math.floor((Date.now() - new Date(doneAt).getTime()) / 86_400_000)),
    vehicle: car, service: svc, addonIds: addons, place: { lat: Number(o.lat), lng: Number(o.lng), addressText: o.address_text ?? "", notes: o.notes ?? "" } });
});

customerRouter.get("/orders/:id", async (req, res) => {
  const o = await ownOrder(req);
  const tracking = ["accepted", "en_route", "arrived", "washing"].includes(o.status);
  res.json({ order: forAudience(o, "customer"), events: await orderEvents(pool, o.id), trail: tracking ? await listOrderTrail(pool, o.id) : [],
    photos: await orderPhotos(pool, o, "customer"), thanks: await orderThanks(o.id) });
});
customerRouter.post("/orders/:id/reschedule", async (req, res) => {
  const b = parse(z.object({ scheduledAt: z.string().datetime({ offset: true }) }), req.body);
  const o = await ownOrder(req);
  await rescheduleOrder(o.id, { type: "customer", id: uid(req) }, new Date(b.scheduledAt));
  res.json(forAudience(await loadOrder(pool, o.id), "customer"));
});

/**
 * Bookable days and the free start times of one day for this job at this place.
 * `slots` are the ones to choose from; `taken` (full, or closed by staff) and `closedDays` are only shown, in grey.
 * `fullDays`: days staff marked full. `nearest`: the first free time from that day on (else before it), offered when the day is full.
 */
customerRouter.get("/slots", async (req, res) => {
  const b = parse(z.object({ lat: z.coerce.number(), lng: z.coerce.number(), serviceId: z.coerce.number().int(),
    addonIds: z.string().optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), excludeOrder: zId.optional(),
    captains: z.coerce.number().int().min(1).max(2).optional() }), req.query);
  const s = await getSettings();
  if (!s.booking.enabled) return res.json({ enabled: false, days: [], slots: [] });
  const cov = await coverageAt(pool, b.lat, b.lng, new Date(Date.now() + 86400_000));
  const zone = cov.ok ? cov.zone : (cov as any).zone ?? null;
  if (!cov.ok && !zone) return res.json({ enabled: true, days: [], slots: [], message: cov.message });
  const minutes = await jobMinutes(pool, b.serviceId, (b.addonIds ?? "").split(",").filter(Boolean).map(Number));
  const { open: days, closed: closedDays, full: fullDays } = await bookingDays(pool, zone?.id ?? null);
  const date = b.date && days.includes(b.date) ? b.date : days[0];
  if (!date) return res.json({ enabled: true, days, closedDays, fullDays, slots: [], taken: [], minutes });
  const gridOf = (d: string) => daySlots(pool, d, zone?.id ?? null, minutes, { zoneHours: zone?.hours, exceptOrder: b.excludeOrder ?? null });
  const grid = await gridOf(date);
  const need = b.captains ?? 1;
  let nearest: string | null = grid.slots.find((x) => x.free >= need)?.start ?? null;
  for (const d of [...days.filter((x) => x > date), ...days.filter((x) => x < date)]) {
    if (nearest) break;
    if (!fullDays.includes(d)) nearest = (await gridOf(d)).slots.find((x) => x.free >= need)?.start ?? null;
  }
  res.json({ enabled: true, days, closedDays, fullDays, nearest, date, minutes, slots: grid.slots.filter((x) => x.free >= need).map(({ start, time }) => ({ start, time })),
    taken: grid.slots.filter((x) => x.free < need && !x.past && !x.off).map(({ start, time, blocked, marked }) => ({ start, time, why: blocked && !marked ? "closed" : "full" })) });
});
customerRouter.post("/orders/:id/cancel", async (req, res) => {
  const o = await ownOrder(req);
  await cancelOrder(o.id, { type: "customer", id: uid(req) }, String(req.body?.reason ?? "ألغاه الزبون").slice(0, 300));
  res.json(forAudience(await loadOrder(pool, o.id), "customer"));
});
customerRouter.post("/orders/:id/retry", async (req, res) => {
  const o = await ownOrder(req);
  await retrySearch(o.id, { type: "customer", id: uid(req) });
  res.json(forAudience(await loadOrder(pool, o.id), "customer"));
});
customerRouter.post("/orders/:id/rate", async (req, res) => {
  const b = parse(z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().max(500).nullable().optional() }), req.body);
  await rateOrder(uid(req), String(req.params.id), b.rating, b.comment);
  res.json({ ok: true });
});
customerRouter.post("/orders/:id/thanks", async (req, res) => {
  const b = parse(z.object({ sticker: z.enum(STICKER_KEYS) }), req.body);
  await thankCaptain(uid(req), String(req.params.id), b.sticker);
  res.status(201).json({ ok: true });
});
customerRouter.post("/orders/:id/issue", async (req, res) => {
  const b = parse(z.object({ text: z.string().trim().min(3).max(300) }), req.body);
  await reportIssue({ type: "customer", id: uid(req) }, String(req.params.id), b.text);
  res.json({ ok: true });
});
customerRouter.post("/orders/:id/pay", async (req, res) => {
  const o = await ownOrder(req);
  if (o.status !== "awaiting_payment") throw bad("not_awaiting_payment", "الطلب لا ينتظر الدفع");
  res.json(await startPayment(uid(req), "order", o.id, o.total, String(req.body?.gateway ?? o.gateway ?? ""), `طلب غسيل ${o.order_no}`));
});

customerRouter.get("/payments/:id", async (req, res) => {
  const mine = await one("SELECT id, status FROM payments WHERE id=$1 AND user_id=$2", [String(req.params.id), uid(req)]);
  if (!mine) throw notFound();
  if (mine.status === "pending") await refreshPayment(mine.id).catch(() => {});
  const p = await one("SELECT id, purpose, ref_id, amount, status, gateway, created_at FROM payments WHERE id=$1", [mine.id]);
  res.json(p);
});

// ------------------------------------------------------------------ wallet
customerRouter.get("/wallet", async (req, res) => {
  const acc = await walletOf(pool, uid(req));
  res.json({ balance: await walletBalance(pool, uid(req)), entries: await statement(pool, acc, 100, req.query.before ? Number(req.query.before) : undefined) });
});
customerRouter.post("/wallet/topup", async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int(), gateway: z.string() }), req.body);
  res.json(await startTopup(uid(req), b.amount, b.gateway));
});

// ----------------------------------------------------------- subscriptions
customerRouter.get("/subscriptions", async (req, res) => {
  const subs = await q(`SELECT s.*, ${SUB_COUNTS}, v.make AS car_make, v.model AS car_model, v.plate AS car_plate, v.color AS car_color
                          FROM customer_subscriptions s LEFT JOIN customer_vehicles v ON v.id=s.vehicle_id
                         WHERE s.user_id=$1 ORDER BY s.created_at DESC`, [uid(req)]);
  const usages = await q(`SELECT u.subscription_id, u.order_id, u.used_at, u.reversed_at, o.order_no, o.status FROM subscription_usages u
                            JOIN orders o ON o.id=u.order_id JOIN customer_subscriptions s ON s.id=u.subscription_id
                           WHERE s.user_id=$1 ORDER BY u.used_at DESC LIMIT 200`, [uid(req)]);
  res.json({ subscriptions: subs.map((s) => ({ ...s, usages: usages.filter((u) => u.subscription_id === s.id) })) });
});
customerRouter.post("/subscriptions/buy", async (req, res) => {
  const b = parse(z.object({ planId: z.coerce.number().int(), method: z.enum(["wallet", "gateway"]), gateway: z.string().optional(),
    requestKey: z.string().min(8).max(80), vehicleTypeId: z.coerce.number().int().optional(), vehicleId: zId.optional() }), req.body);
  if (b.method === "wallet") return res.status(201).json({ subscription: await buySubscriptionWithWallet(uid(req), b.planId, b.requestKey, b.vehicleTypeId, b.vehicleId) });
  const plan = await one("SELECT * FROM subscription_plans WHERE id=$1 AND is_active AND deleted_at IS NULL", [b.planId]);
  if (!plan) throw bad("plan_unavailable", "الباقة غير متاحة");
  const car = await subscriptionCar(pool, uid(req), b.vehicleId, b.vehicleTypeId);
  const pp = planPrice(plan, car.vehicleTypeId);
  const ref = [plan.id, pp.vehicle_type_id ?? (car.vehicleId ? 0 : null), car.vehicleId].filter((x) => x !== null).join(":");
  res.json(await startPayment(uid(req), "subscription", ref, pp.price, b.gateway ?? "", `اشتراك ${plan.name_ar}`));
});
customerRouter.patch("/subscriptions/:id/auto-renew", async (req, res) => {
  await setAutoRenew(uid(req), String(req.params.id), !!req.body?.on);
  res.json({ ok: true });
});
customerRouter.get("/credits", async (req, res) => {
  res.json(await q(`SELECT w.*, s.name_ar AS service_name_ar, s.name_en AS service_name_en, vt.name_ar AS vehicle_type_ar FROM wash_credits w
                     JOIN services s ON s.id=w.service_id LEFT JOIN vehicle_types vt ON vt.id=w.vehicle_type_id
                    WHERE w.user_id=$1 AND w.status='available' AND (w.expires_at IS NULL OR w.expires_at > now()) ORDER BY w.expires_at NULLS LAST`, [uid(req)]));
});

// ------------------------------------------------------------ wheel of fortune
customerRouter.get("/wheel", async (req, res) => res.json(await wheelState(uid(req))));
customerRouter.post("/wheel/spin", async (req, res) => res.json(await spin(uid(req))));

// ------------------------------------------------------------------- gifts
customerRouter.get("/gifts", async (req, res) => {
  const me = await one("SELECT phone FROM users WHERE id=$1", [uid(req)]);
  const [sent, received] = await Promise.all([
    q("SELECT * FROM gifts WHERE sender_id=$1 ORDER BY created_at DESC LIMIT 100", [uid(req)]),
    q(`SELECT g.*, u.name AS sender_name FROM gifts g JOIN users u ON u.id=g.sender_id WHERE g.recipient_phone=$1 AND g.status <> 'awaiting_payment'
        ORDER BY g.created_at DESC LIMIT 100`, [me.phone]),
  ]);
  const label = async (g: any) => ({ ...g, label: await giftLabel(g), code: undefined });
  res.json({ sent: await Promise.all(sent.map(label)), received: await Promise.all(received.map(label)) });
});
const giftSchema = z.object({ kind: z.enum(["wash", "subscription", "balance", "package"]), recipientPhone: z.string().min(6).max(20),
  message: z.string().max(300).nullable().optional(), serviceId: z.coerce.number().int().optional(), vehicleTypeId: z.coerce.number().int().optional(),
  planId: z.coerce.number().int().optional(), amount: z.coerce.number().int().optional(), quantity: z.coerce.number().int().optional(),
  design: z.string().max(24).nullable().optional() });
customerRouter.post("/gifts/price", async (req, res) => {
  const b = parse(giftSchema.omit({ recipientPhone: true }), req.body);
  const p = await priceGift(pool, { ...b, recipientPhone: "" });
  res.json({ amount: p.amount, quantity: p.quantity });
});
customerRouter.post("/gifts", async (req, res) => {
  res.status(201).json(await sendGift(uid(req), parse(giftSchema, req.body)));
});
customerRouter.post("/gifts/:id/claim", async (req, res) => {
  res.json(await claimGift(uid(req), String(req.params.id)));
});

// ----------------------------------------------------------------- loyalty
customerRouter.get("/loyalty", async (req, res) => {
  const s = await getSettings();
  const [me, history, referrals] = await Promise.all([
    profile(uid(req)),
    q("SELECT points, reason, note, balance_after, created_at FROM loyalty_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 100", [uid(req)]),
    one("SELECT count(*)::int AS invited, count(rewarded_at)::int AS rewarded FROM referrals WHERE referrer_id=$1", [uid(req)]),
  ]);
  res.json({ me, history, referrals, rules: { points_per_1000: s.loyalty.points_per_1000, referral_referrer: s.loyalty.referral_referrer,
    referral_referee: s.loyalty.referral_referee, subscription_bonus: s.loyalty.subscription_bonus, point_value_iqd: s.loyalty.point_value_iqd } });
});
customerRouter.post("/loyalty/rewards/:id/redeem", async (req, res) => {
  res.json(await redeemReward(uid(req), Number(String(req.params.id))));
});
