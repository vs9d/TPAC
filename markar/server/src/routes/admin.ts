import { dateRange, financePeriod, inRange } from "../services/finance.js";
import { cancelDay, dayBookings } from "../services/dayCancel.js";
import { captainThanks } from "../services/thanks.js";
import { customerCars } from "../services/customerCars.js";
import { announceAreasSafely, waitingAreas } from "../services/areaWaitlist.js";
import { familySummary } from "../services/family.js";
import { reminderStats } from "../services/reminders.js";
import { captainsForOrder } from "../services/assign.js";
import { ALERT_EVENTS, alertChannels, alertStatus, forwardAlert, orderAlerts, recentAlerts, telegramToken } from "../services/alerts.js";
import { Router, type Request } from "express";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { one, pool, q, tx } from "../db/pool.js";
import { can, requireAuth, requirePerm } from "../lib/auth.js";
import { hashPassword } from "../lib/crypto.js";
import { bad, forbidden, notFound } from "../lib/errors.js";
import { bbox } from "../lib/geo.js";
import { page, verifyUpload } from "../lib/http.js";
import { SECURITY_KINDS } from "../services/security.js";
import { normalizeIraqiPhone } from "../lib/phone.js";
import { getSettings, invalidateSettings, VEHICLE_FIELDS } from "../lib/settings.js";
import { parse, z, zHours, zId } from "../lib/validate.js";
import { audit } from "../services/audit.js";
import { countAudience, sendCampaign } from "../services/campaigns.js";
import { grantReward, processWithdrawal, settleCash } from "../services/captainFinance.js";
import { mapCaptain, setOnline } from "../services/captains.js";
import { adminAdjustWallet, grantSubscription, setSubscriptionStatus, SUB_COUNTS, syncPlanCoverage } from "../services/commerce.js";
import { captainAcc, captainBalances, statement, sys, walletBalance, walletOf } from "../services/ledger.js";
import { addPoints } from "../services/loyalty.js";
import { notify } from "../services/notify.js";
import { forAudience, loadOrder, orderEvents } from "../services/orderView.js";
import { adminReassign, adminRefund, cancelOrder, listOrderTrail, rescheduleOrder, retrySearch } from "../services/orders.js";
import { addDays, availabilityBoard, lateOrders, todayLocal } from "../services/booking.js";
import { adminSetHelper, dropSecondCaptain } from "../services/helpers.js";
import { BUILTIN_SOUNDS, orderPhotos } from "../services/media.js";
import { listMessages } from "../services/chat.js";
import { adminSupportRouter } from "../services/support.js";
import { buildSummary } from "../services/summary.js";
import { knownTelegramChats, telegramWebhook } from "../services/telegramReplies.js";
import multer from "multer";
import { mkdirSync } from "node:fs";
import { extname } from "node:path";
import { adminDashboard, captainStats, salesSeries } from "../services/stats.js";
import { emit, emitStaff, rooms } from "../realtime/bus.js";
import { wheelStats } from "../services/wheel.js";
import { decideCashback, listCashbacks } from "../services/cashback.js";
import { analyticsSummary, outsidePoints, reasonList, recentEvents } from "../services/analytics.js";
import { adminCompanyRouter, adminInvoiceRouter } from "../services/company.js";
import { searchPlaces } from "../services/places.js";
import { branchGate, branchOf, hqBranchRouter, myBranchRouter, scopeCaptain, scopeCustomer, scopeDocument, scopeOrder, scopeWithdrawal, scopeZone,
  scopeZoneIds, syncCaptainBranch } from "../services/branches.js";

export const adminRouter = Router();
adminRouter.use(requireAuth("admin"));
// A branch's staff reach only their branch's routes; each of those filters by branch below.
adminRouter.use(branchGate);
adminRouter.use("/branches", hqBranchRouter());
adminRouter.use("/branch", myBranchRouter());
adminRouter.use("/companies", adminCompanyRouter());
adminRouter.use("/company-invoices", adminInvoiceRouter());
// «المحادثات»: customers writing to mrcar (operations and support roles; branch accounts are refused by branchGate).
adminRouter.use("/support", requirePerm("orders.manage"), adminSupportRouter((req, action, userId) => audit(pool, req, action, "users", userId)));
const aid = (req: Request) => req.auth!.id;
const bid = (req: Request) => branchOf(req);

adminRouter.get("/me", async (req, res) => {
  const a = await one(`SELECT a.id, a.name, a.email, r.key AS role, r.name_ar AS role_name_ar, r.name_en AS role_name_en,
                              a.branch_id, b.name_ar AS branch_name_ar, b.name_en AS branch_name_en, b.status AS branch_status
                         FROM admins a JOIN admin_roles r ON r.id=a.role_id LEFT JOIN branches b ON b.id=a.branch_id WHERE a.id=$1`, [aid(req)]);
  // What this account may actually do (a branch account is limited to its branch's work).
  res.json({ ...a, permissions: req.auth!.perms ?? [] });
});

// --------------------------------------------------------------- dashboard
adminRouter.get("/dashboard", requirePerm("dashboard.view"), async (req, res) => res.json(await adminDashboard(bid(req))));
// «الإحصائيات»: where customers stop on the way to an order (head office only: branchGate refuses branches).
const analyticsRange = (req: Request) => {
  const r = String(req.query.range ?? "7");
  const days = r === "today" ? 1 : Math.min(365, Math.max(1, Number(r) || 7));
  const DAY = 86_400_000, B = 3 * 3600_000; // Baghdad is UTC+3 all year
  const today = Math.floor((Date.now() + B) / DAY) * DAY - B;
  return { from: new Date(today - (days - 1) * DAY), to: new Date() };
};
// Names and phone numbers only for staff who may see customers.
const hideContacts = (req: Request, rows: any[]) => (can(req.auth, "customers.view") ? rows
  : rows.map((r) => ({ ...r, customer_name: r.customer_name ? "•••" : r.customer_name, customer_phone: r.customer_phone ? "•••" : r.customer_phone })));
adminRouter.get("/analytics", requirePerm("dashboard.view"), async (req, res) => res.json(await analyticsSummary(analyticsRange(req))));
adminRouter.get("/analytics/reasons/:key", requirePerm("dashboard.view"), async (req, res) => {
  const key = parse(z.string().max(40).regex(/^[a-z_:]+$/), req.params.key);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  res.json(hideContacts(req, await reasonList(key, analyticsRange(req), offset, 50)));
});
adminRouter.get("/analytics/outside", requirePerm("dashboard.view"), async (req, res) => res.json(hideContacts(req, await outsidePoints(analyticsRange(req)))));
adminRouter.get("/analytics/live", requirePerm("dashboard.view"), async (req, res) => res.json(hideContacts(req, await recentEvents(60))));
adminRouter.get("/dashboard/series", requirePerm("dashboard.view"), async (req, res) => {
  const p = parse(z.enum(["daily", "weekly", "monthly"]), req.query.period ?? "daily");
  res.json(await salesSeries(p, bid(req)));
});
const NOTIF_SCOPE = "recipient_type='admin' AND ($1::int IS NULL OR (data->>'branch_id')::int = $1)";
adminRouter.get("/notifications", async (req, res) => {
  const rows = await q(`SELECT * FROM notifications WHERE ${NOTIF_SCOPE} ORDER BY created_at DESC LIMIT 100`, [bid(req)]);
  const unread = await one(`SELECT count(*)::int n FROM notifications WHERE ${NOTIF_SCOPE} AND read_at IS NULL`, [bid(req)]);
  res.json({ items: rows, unread: unread.n });
});
adminRouter.post("/notifications/read", async (req, res) => {
  await q(`UPDATE notifications SET read_at=now() WHERE ${NOTIF_SCOPE} AND read_at IS NULL`, [bid(req)]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- live map
adminRouter.get("/map", requirePerm("map.view"), async (req, res) => {
  const b = bid(req);
  const captains = await q(
    `SELECT c.id, c.name, c.phone, c.photo_url, c.status, c.is_online, c.lat, c.lng, c.heading, c.speed, c.accuracy, c.location_at, c.rating_avg, c.vehicle,
            o.id AS order_id, o.order_no, o.status AS order_status, o.lat AS order_lat, o.lng AS order_lng, o.accepted_at, o.eta_seconds,
            u.name AS customer_name,
            (SELECT f.order_id FROM dispatch_offers f WHERE f.captain_id=c.id AND f.status='pending' LIMIT 1) AS offer_order_id
       FROM captains c
       LEFT JOIN orders o ON (o.captain_id=c.id OR o.helper_id=c.id) AND o.status IN ('accepted','en_route','arrived','washing')
       LEFT JOIN users u ON u.id=o.user_id
      WHERE c.status <> 'pending_review' AND c.lat IS NOT NULL AND ($1::int IS NULL OR c.branch_id = $1)`, [b]);
  const orders = await q(
    `SELECT o.id, o.order_no, o.status, o.lat, o.lng, o.address_text, o.captain_id, o.created_at, o.eta_seconds, u.name AS customer_name, s.name_ar AS service_name_ar
       FROM orders o JOIN users u ON u.id=o.user_id JOIN services s ON s.id=o.service_id
      WHERE o.status IN ('received','searching','no_captain','accepted','en_route','arrived','washing') AND ($1::int IS NULL OR o.branch_id = $1)`, [b]);
  const zones = await q("SELECT id, name_ar, name_en, kind, polygon, areas, color, is_active, accepting_orders FROM zones WHERE is_active AND ($1::int IS NULL OR branch_id = $1)", [b]);
  res.json({ captains, orders, zones, server_time: new Date().toISOString() });
});
/** One day's scheduled bookings for the map, and how many each of the next days has. */
adminRouter.get("/map/bookings", requirePerm("map.view"), async (req, res) => {
  const asked = String(req.query.date ?? "");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) && addDays(asked, 0) === asked ? asked : todayLocal();   // a day that doesn't exist means today
  const shown = "o.scheduled_at IS NOT NULL AND o.status NOT IN ('cancelled','awaiting_payment') AND ($1::int IS NULL OR o.branch_id = $1)";
  const [bookings, days, zones] = await Promise.all([
    q(`SELECT o.id, o.order_no, o.status, o.lat, o.lng, o.address_text, o.scheduled_at, o.duration_min, o.captain_id, c.name AS captain_name, c.photo_url AS captain_photo,
              u.name AS customer_name, s.name_ar AS service_name_ar, s.name_en AS service_name_en, z.name_ar AS zone_name_ar, z.name_en AS zone_name_en
         FROM orders o JOIN users u ON u.id=o.user_id JOIN services s ON s.id=o.service_id LEFT JOIN captains c ON c.id=o.captain_id LEFT JOIN zones z ON z.id=o.zone_id
        WHERE ${shown} AND o.scheduled_at >= ($2::date)::timestamp AT TIME ZONE 'Asia/Baghdad' AND o.scheduled_at < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Baghdad'
        ORDER BY o.scheduled_at, o.order_no LIMIT 500`, [bid(req), date]),
    q(`SELECT to_char(o.scheduled_at AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD') AS day, count(*)::int AS count FROM orders o
        WHERE ${shown} AND o.scheduled_at >= ($2::date)::timestamp AT TIME ZONE 'Asia/Baghdad' GROUP BY 1`, [bid(req), todayLocal()]),
    q("SELECT id, name_ar, name_en, kind, polygon, areas, color FROM zones WHERE is_active AND ($1::int IS NULL OR branch_id = $1)", [bid(req)]),
  ]);
  res.json({ date, bookings, days: Object.fromEntries(days.map((d) => [d.day, d.count])), zones });
});
adminRouter.get("/map/captains/:id", requirePerm("map.view"), async (req, res) => {
  await scopeCaptain(req, String(req.params.id));
  const c = await mapCaptain(String(req.params.id));
  if (!c) throw notFound();
  const recent = await q(`SELECT o.id, o.order_no, o.status, o.created_at, o.total, u.name AS customer_name FROM orders o JOIN users u ON u.id=o.user_id
                           WHERE o.captain_id=$1 ORDER BY o.created_at DESC LIMIT 10`, [String(req.params.id)]);
  const trail = c.order_id ? await listOrderTrail(pool, c.order_id) : [];
  res.json({ captain: c, recent, trail });
});

// ------------------------------------------------------------------ orders
adminRouter.get("/orders", requirePerm("orders.view"), async (req, res) => {
  const { limit, offset } = page(req);
  const f = req.query;
  const where: string[] = ["true"];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
  if (bid(req)) add("o.branch_id = ?", bid(req));
  else if (f.branch === "hq") where.push("o.branch_id IS NULL");
  else if (f.branch) add("o.branch_id = ?", Number(f.branch));
  if (f.q) {
    params.push(`%${String(f.q).trim()}%`);
    const i = params.length;
    where.push(`(o.order_no ILIKE $${i} OR u.name ILIKE $${i} OR u.phone ILIKE $${i} OR c.name ILIKE $${i} OR c.phone ILIKE $${i})`);
  }
  if (f.status) add("o.status = ANY(string_to_array(?, ','))", String(f.status));
  if (f.method) add("o.payment_method = ?", String(f.method));
  if (f.captain) add("o.captain_id = ?", String(f.captain));
  if (f.customer) add("o.user_id = ?", String(f.customer));
  if (f.from) add("o.created_at >= ?::date", String(f.from));
  if (f.to) add("o.created_at < (?::date + 1)", String(f.to));
  if (f.issue === "1") where.push("o.issue_flag IS NOT NULL");
  const perk = { discount: "(o.promo_discount + o.tier_discount + o.points_discount + o.company_discount) > 0", cashback: "cb.id IS NOT NULL",
    balance: "o.payment_method = 'wallet'", free: "o.payment_method IN ('credit','subscription')" } as Record<string, string>;
  if (f.perk === "any") where.push(`(${Object.values(perk).join(" OR ")})`);
  else if (Object.hasOwn(perk, String(f.perk))) where.push(perk[String(f.perk)]!);
  const sql = `FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN captains c ON c.id=o.captain_id JOIN services s ON s.id=o.service_id
                 LEFT JOIN cashbacks cb ON cb.order_id=o.id LEFT JOIN promo_codes pc ON pc.id=o.promo_id LEFT JOIN wash_credits wc ON wc.id=o.credit_id WHERE ${where.join(" AND ")}`;
  const [rows, total] = await Promise.all([
    q(`SELECT o.id, o.order_no, o.status, o.payment_method, o.payment_status, o.total, o.created_at, o.issue_flag, o.rating,
              u.name AS customer_name, u.phone AS customer_phone, o.captain_id, c.name AS captain_name, s.name_ar AS service_name_ar, o.vehicle_snapshot, o.scheduled_at,
              o.subtotal, o.promo_discount, o.tier_discount, o.points_discount, o.company_discount, pc.code AS promo_code, wc.source AS credit_source, cb.amount AS cashback_amount, cb.status AS cashback_status
         ${sql} ORDER BY o.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params),
    one(`SELECT count(*)::int n ${sql}`, params),
  ]);
  res.json({ items: rows, total: total.n });
});
// Every action on one order: the order must be the caller's branch's.
adminRouter.use("/orders/:id", async (req, _res, next) => {
  try { if (!/^[0-9a-f-]{36}$/.test(String(req.params.id))) throw notFound(); await scopeOrder(req, String(req.params.id)); next(); } catch (e) { next(e); }
});
adminRouter.get("/orders/:id", requirePerm("orders.view"), async (req, res) => {
  const o = await loadOrder(pool, String(req.params.id));
  if (!o) throw notFound();
  const [events, trail, offers, ledger] = await Promise.all([
    orderEvents(pool, o.id), listOrderTrail(pool, o.id),
    q(`SELECT f.*, c.name AS captain_name FROM dispatch_offers f JOIN captains c ON c.id=f.captain_id WHERE f.order_id=$1 ORDER BY f.created_at`, [o.id]),
    can(req.auth, "finance.view") ? q(`SELECT t.id, t.kind, t.description, t.created_at, json_agg(json_build_object('kind', a.kind, 'owner_type', a.owner_type, 'amount', e.amount)) AS entries
                                         FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id JOIN ledger_accounts a ON a.id=e.account_id
                                        WHERE t.order_id=$1 GROUP BY t.id ORDER BY t.created_at`, [o.id]) : Promise.resolve([]),
  ]);
  res.json({ order: forAudience(o, "admin"), events, trail, offers, ledger, photos: await orderPhotos(pool, o, "admin"), messages: await listMessages(o.id),
    family: o.group_id ? await familySummary(pool, o.group_id) : null,
    // Where the alert went is head office's business: a branch doesn't run these settings.
    alerts: can(req.auth, "settings.manage") && !bid(req) ? await orderAlerts(o.id, !!o.scheduled_at) : null });
});
adminRouter.post("/orders/:id/reschedule", requirePerm("orders.manage"), async (req, res) => {
  const b = parse(z.object({ scheduledAt: z.string().datetime({ offset: true }) }), req.body);
  await rescheduleOrder(String(req.params.id), { type: "admin", id: aid(req) }, new Date(b.scheduledAt));
  await audit(pool, req, "order.reschedule", "order", String(req.params.id), null, { scheduled_at: b.scheduledAt });
  res.json(forAudience(await loadOrder(pool, String(req.params.id)), "admin"));
});

// ------------------------------------------------------- bookings & availability
/** Capacity per slot, each captain's day and the closures, for one date (and optionally one zone). */
adminRouter.get("/availability", requirePerm("orders.view"), async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date ?? "")) ? String(req.query.date) : todayLocal();
  const zone = req.query.zone ? Number(req.query.zone) : null;
  if (zone && Number.isFinite(zone)) await scopeZone(req, zone);
  res.json(await availabilityBoard(pool, date, Number.isFinite(zone) ? zone : null, bid(req)));
});
/** Calling off a day: what it would cancel, then the cancellation with one apology and personal discount code per customer. */
const dayOnly = z.string().refine((s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s && s >= addDays(todayLocal(), -14) && s <= addDays(todayLocal(), 60), "اليوم غير صحيح");
adminRouter.get("/day-cancel", requirePerm("orders.manage"), async (req, res) => {
  const b = parse(z.object({ date: dayOnly, zone: z.coerce.number().int().optional() }), req.query);
  res.json(await dayBookings(b.date, b.zone ?? null));
});
adminRouter.post("/day-cancel", requirePerm("orders.manage"), requirePerm("notifications.send"), async (req, res) => {
  const b = parse(z.object({ date: dayOnly, zoneId: z.coerce.number().int().nullable().optional(), includeCancelled: z.boolean().default(true), closeDay: z.boolean().default(true),
    discount: z.coerce.number().int().min(0).max(100), maxDiscount: z.coerce.number().int().min(250).nullable().optional(), validDays: z.coerce.number().int().min(1).max(365).default(30),
    title: t(2, 80), body: t(5, 500) }), req.body);
  if (b.discount > 0 && !can(req.auth, "catalog.manage")) throw forbidden("ما عندك صلاحية إنشاء أكواد خصم");
  const r = await cancelDay(aid(req), { ...b, day: b.date, zoneId: b.zoneId ?? null, maxDiscount: b.maxDiscount ?? null });
  await audit(pool, req, "booking.day_cancel", "orders", b.date, null, { ...b, cancelled: r.cancelled, customers: r.customers, codes: r.codes, failed: r.failed });
  res.json(r);
});
adminRouter.get("/late-orders", requirePerm("orders.view"), async (req, res) => res.json(await lateOrders(pool, bid(req))));
adminRouter.post("/booking-blocks", requirePerm("orders.manage"), async (req, res) => {
  const b = parse(z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(), zoneId: z.coerce.number().int().nullable().optional(), reason: z.string().max(200).optional(),
    kind: z.enum(["closed", "full"]).default("closed") }), req.body);
  if (!!b.startTime !== !!b.endTime || (b.startTime && b.endTime! <= b.startTime)) throw bad("range_invalid", "حدد وقت البداية والنهاية بشكل صحيح");
  if (bid(req) && !b.zoneId) throw bad("zone_required", "اختر منطقة من مناطق فرعك");
  if (b.zoneId) await scopeZone(req, b.zoneId);
  const row = await one(`INSERT INTO booking_blocks(day, start_time, end_time, zone_id, reason, created_by, kind) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [b.day, b.startTime ?? null, b.endTime ?? null, b.zoneId ?? null, b.reason ?? null, aid(req), b.kind]);
  await audit(pool, req, "booking.block", "booking_blocks", String(row.id), null, row);
  res.status(201).json(row);
});
adminRouter.delete("/booking-blocks/:id", requirePerm("orders.manage"), async (req, res) => {
  if (bid(req)) {
    const blk = await one("SELECT zone_id FROM booking_blocks WHERE id=$1", [Number(req.params.id)]);
    if (!blk?.zone_id) throw notFound();
    await scopeZone(req, blk.zone_id);
  }
  const row = await one("DELETE FROM booking_blocks WHERE id=$1 RETURNING *", [Number(req.params.id)]);
  if (!row) throw notFound();
  await audit(pool, req, "booking.unblock", "booking_blocks", String(row.id), row, null);
  res.json({ ok: true });
});

// ------------------------------------------------------------ notification tones
const soundDir = join(config.uploadDir, "public", "sounds");
const soundUpload = multer({
  storage: multer.diskStorage({ destination: (_r, _f, cb) => { mkdirSync(soundDir, { recursive: true }); cb(null, soundDir); },
    filename: (_r, f, cb) => cb(null, `${randomUUID()}${extname(f.originalname).toLowerCase()}`) }),
  limits: { fileSize: 1024 * 1024, files: 1 },
  fileFilter: (_r, f, cb) => ([".mp3", ".wav", ".m4a", ".ogg", ".aac"].includes(extname(f.originalname).toLowerCase()) && /^audio\//.test(f.mimetype)
    ? cb(null, true) : cb(bad("file_type", "ارفع ملف صوت (mp3 أو wav أو m4a) حتى 1 ميغابايت"))),
});
// ------------------------------------------------------------ app pictures (home picture)
const imageDir = join(config.uploadDir, "public", "images");
const imageUpload = multer({
  storage: multer.diskStorage({ destination: (_r, _f, cb) => { mkdirSync(imageDir, { recursive: true }); cb(null, imageDir); },
    filename: (_r, f, cb) => cb(null, `${randomUUID()}${extname(f.originalname).toLowerCase()}`) }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_r, f, cb) => ([".jpg", ".jpeg", ".png", ".webp"].includes(extname(f.originalname).toLowerCase()) && /^image\/(jpeg|png|webp)$/.test(f.mimetype)
    ? cb(null, true) : cb(bad("file_type", "ارفع صورة (jpg أو png أو webp) حتى 5 ميغابايت"))),
});
adminRouter.post("/images", requirePerm("settings.manage"), imageUpload.single("file"), async (req, res) => {
  if (!req.file) throw bad("file_required", "اختر صورة");
  await verifyUpload(req.file, ["image"], "ارفع صورة (jpg أو png أو webp) حتى 5 ميغابايت");
  await audit(pool, req, "images.upload", "settings", "images", null, { file: req.file.filename });
  res.status(201).json({ url: `/uploads/public/images/${req.file.filename}` });
});
adminRouter.get("/sounds", async (_req, res) => res.json({ builtin: BUILTIN_SOUNDS }));
adminRouter.post("/sounds", requirePerm("settings.manage"), soundUpload.single("file"), async (req, res) => {
  if (!req.file) throw bad("file_required", "اختر ملف صوت");
  await verifyUpload(req.file, ["audio"], "ارفع ملف صوت (mp3 أو wav أو m4a) حتى 1 ميغابايت");
  await audit(pool, req, "sounds.upload", "settings", "sounds", null, { file: req.file.filename });
  res.status(201).json({ url: `/uploads/public/sounds/${req.file.filename}` });
});
adminRouter.post("/orders/:id/cancel", requirePerm("orders.manage"), async (req, res) => {
  const reason = parse(z.string().trim().min(3).max(300), req.body?.reason);
  await cancelOrder(String(req.params.id), { type: "admin", id: aid(req) }, reason);
  await audit(pool, req, "order.cancel", "order", String(req.params.id), null, null, reason);
  res.json({ ok: true });
});
adminRouter.post("/orders/:id/refund", requirePerm("orders.refund"), async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int().positive(), reason: z.string().trim().min(3).max(300) }), req.body);
  const r = await adminRefund(String(req.params.id), b.amount, b.reason, aid(req));
  await audit(pool, req, "order.refund", "order", String(req.params.id), null, { amount: b.amount }, b.reason);
  res.json(r);
});
// «توجيه لكابتن»: who can take this order, and what to know about each captain.
adminRouter.get("/orders/:id/captains", requirePerm("orders.manage"), async (req, res) => {
  res.json(await captainsForOrder(String(req.params.id)));
});
adminRouter.post("/orders/:id/reassign", requirePerm("orders.manage"), async (req, res) => {
  const b = parse(z.object({ captainId: zId.nullable().optional(), reason: z.string().trim().max(300).optional() }), req.body);
  b.reason ||= "توجيه من الإدارة";
  if (b.captainId) await scopeCaptain(req, b.captainId);
  await adminReassign(String(req.params.id), aid(req), b.captainId ?? null, b.reason);
  await audit(pool, req, "order.reassign", "order", String(req.params.id), null, { captainId: b.captainId ?? null }, b.reason);
  res.json({ ok: true });
});
// VIP «كابتن ثاني»: pick the helper (null = remove and invite again), or run the job with one captain.
adminRouter.post("/orders/:id/helper", requirePerm("orders.manage"), async (req, res) => {
  const b = parse(z.object({ captainId: zId.nullable() }), req.body);
  if (b.captainId) await scopeCaptain(req, b.captainId);
  await adminSetHelper(String(req.params.id), aid(req), b.captainId);
  await audit(pool, req, "order.helper", "order", String(req.params.id), null, { captainId: b.captainId });
  res.json({ ok: true });
});
adminRouter.post("/orders/:id/solo", requirePerm("orders.manage"), async (req, res) => {
  await dropSecondCaptain(String(req.params.id), { type: "admin", id: aid(req) });
  await audit(pool, req, "order.solo", "order", String(req.params.id), null, null);
  res.json({ ok: true });
});
adminRouter.post("/orders/:id/retry", requirePerm("orders.manage"), async (req, res) => {
  await retrySearch(String(req.params.id), { type: "admin", id: aid(req) });
  res.json({ ok: true });
});
adminRouter.post("/orders/:id/resolve-issue", requirePerm("orders.manage"), async (req, res) => {
  await q("UPDATE orders SET issue_flag=NULL WHERE id=$1", [String(req.params.id)]);
  await audit(pool, req, "order.resolve_issue", "order", String(req.params.id), null, null, String(req.body?.note ?? ""));
  res.json({ ok: true });
});

// --------------------------------------------------------------- customers
adminRouter.get("/customers", requirePerm("customers.view"), async (req, res) => {
  const { limit, offset } = page(req);
  const term = req.query.q ? `%${String(req.query.q).trim()}%` : null;
  const where = `($1::text IS NULL OR u.name ILIKE $1 OR u.phone ILIKE $1 OR u.email ILIKE $1)
    AND ($2::int IS NULL OR u.branch_id = $2 OR EXISTS (SELECT 1 FROM orders bo WHERE bo.user_id=u.id AND bo.branch_id=$2))`;
  const rows = await q(
    `SELECT u.id, u.name, u.phone, u.email, u.status, u.points_balance, u.created_at, t.name_ar AS tier_name_ar, t.color AS tier_color,
            COALESCE(a.balance,0) AS wallet_balance,
            (SELECT count(*)::int FROM orders o WHERE o.user_id=u.id AND o.status='closed') AS orders_count,
            (SELECT COALESCE(sum(total - refunded_amount),0)::bigint FROM orders o WHERE o.user_id=u.id AND o.status='closed') AS total_spent
       FROM users u LEFT JOIN loyalty_tiers t ON t.id=u.tier_id
       LEFT JOIN ledger_accounts a ON a.owner_type='customer' AND a.owner_id=u.id AND a.kind='wallet'
      WHERE ${where} ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`, [term, bid(req)]);
  const total = await one(`SELECT count(*)::int n FROM users u WHERE ${where}`, [term, bid(req)]);
  res.json({ items: rows, total: total.n });
});
// Before /customers/:id. How many cars of each kind the customers have.
adminRouter.get("/customers/cars", requirePerm("customers.view"), async (req, res) => { res.json(await customerCars(bid(req))); });
adminRouter.get("/customers/:id", requirePerm("customers.view"), async (req, res) => {
  const id = String(req.params.id);
  await scopeCustomer(req, id);
  const b = bid(req);
  const u = await one(`SELECT u.*, t.name_ar AS tier_name_ar, t.color AS tier_color FROM users u LEFT JOIN loyalty_tiers t ON t.id=u.tier_id WHERE u.id=$1`, [id]);
  if (!u) throw notFound();
  const [vehicles, orders, subs, points, gifts, wallet, totals, credits] = await Promise.all([
    q(`SELECT v.*, t.name_ar AS type_ar FROM customer_vehicles v JOIN vehicle_types t ON t.id=v.vehicle_type_id WHERE v.user_id=$1 AND v.deleted_at IS NULL`, [id]),
    q(`SELECT o.id, o.order_no, o.status, o.total, o.payment_method, o.created_at, o.rating, o.rating_comment, s.name_ar AS service_name_ar, c.name AS captain_name
         FROM orders o JOIN services s ON s.id=o.service_id LEFT JOIN captains c ON c.id=o.captain_id
        WHERE o.user_id=$1 AND ($2::int IS NULL OR o.branch_id = $2) ORDER BY o.created_at DESC LIMIT 100`, [id, b]),
    q(`SELECT *, washes_total - washes_used AS remaining FROM customer_subscriptions WHERE user_id=$1 ORDER BY created_at DESC`, [id]),
    q(`SELECT * FROM loyalty_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 100`, [id]),
    q(`SELECT g.id, g.kind, g.amount, g.status, g.created_at, g.recipient_phone, g.sender_id, (g.sender_id=$1) AS sent FROM gifts g
        WHERE g.sender_id=$1 OR g.recipient_phone=$2 ORDER BY g.created_at DESC LIMIT 50`, [id, u.phone]),
    (async () => statement(pool, await walletOf(pool, id), 100))(),
    one(`SELECT COALESCE(sum(total - refunded_amount),0)::bigint AS spent, count(*)::int AS orders FROM orders WHERE user_id=$1 AND status='closed'`, [id]),
    q(`SELECT w.*, s.name_ar AS service_name_ar FROM wash_credits w JOIN services s ON s.id=w.service_id WHERE w.user_id=$1 ORDER BY w.created_at DESC`, [id]),
  ]);
  // A branch sees the customer's washes with it, not their money or rewards.
  if (b) return void res.json({ customer: u, wallet_balance: null, vehicles, orders, subscriptions: [], points: [], gifts: [], wallet: [], totals, credits: [] });
  res.json({ customer: u, wallet_balance: await walletBalance(pool, id), vehicles, orders, subscriptions: subs, points, gifts, wallet, totals, credits });
});
adminRouter.post("/customers/:id/wallet-adjust", requirePerm("wallets.adjust"), async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int(), reason: z.string().trim().min(3).max(300), requestKey: z.string().min(8).max(80) }), req.body);
  await tx((c) => adminAdjustWallet(c, "customer", String(req.params.id), b.amount, b.reason, aid(req), `admin-adjust:${b.requestKey}`));
  await audit(pool, req, "wallet.adjust", "customer", String(req.params.id), null, { amount: b.amount }, b.reason);
  await notify({ to: { type: "customer", id: String(req.params.id) }, kind: "wallet", title: b.amount > 0 ? "تمت إضافة رصيد إلى محفظتك" : "تم خصم مبلغ من محفظتك",
    body: `${Math.abs(b.amount).toLocaleString("en")} د.ع — ${b.reason}`, data: {} });
  res.json({ balance: await walletBalance(pool, String(req.params.id)) });
});
adminRouter.post("/customers/:id/points-adjust", requirePerm("customers.manage"), async (req, res) => {
  const b = parse(z.object({ points: z.coerce.number().int(), reason: z.string().trim().min(3).max(300) }), req.body);
  await tx((c) => addPoints(c, String(req.params.id), b.points, b.points > 0 ? "admin_bonus" : "admin", randomUUID(), b.reason));
  await audit(pool, req, "points.adjust", "customer", String(req.params.id), null, { points: b.points }, b.reason);
  res.json({ ok: true });
});
adminRouter.post("/customers/:id/subscription", requirePerm("customers.manage"), async (req, res) => {
  const b = parse(z.object({ planId: z.coerce.number().int(), reason: z.string().trim().min(3), vehicleTypeId: z.coerce.number().int().optional() }), req.body);
  const r = await tx(async (c) => grantSubscription(c, String(req.params.id), b.planId, "admin", await sys(c, "promo_expense"), `admin-sub:${randomUUID()}`, undefined, b.vehicleTypeId));
  await audit(pool, req, "subscription.grant", "customer", String(req.params.id), null, { planId: b.planId }, b.reason);
  res.json(r.sub);
});
adminRouter.post("/customers/:id/status", requirePerm("customers.manage"), async (req, res) => {
  await scopeCustomer(req, String(req.params.id));
  const b = parse(z.object({ status: z.enum(["active", "suspended"]), reason: z.string().trim().min(3).max(300) }), req.body);
  const before = await one("SELECT status FROM users WHERE id=$1", [String(req.params.id)]);
  if (!before) throw notFound();
  if (before.status === "deleted") throw bad("deleted", "حذف الزبون حسابه ولا يمكن إعادة تفعيله");
  await q("UPDATE users SET status=$2, suspended_reason=$3 WHERE id=$1", [String(req.params.id), b.status, b.status === "suspended" ? b.reason : null]);
  if (b.status === "suspended") await q("UPDATE sessions SET revoked_at=now() WHERE subject_type='customer' AND subject_id=$1 AND revoked_at IS NULL", [String(req.params.id)]);
  await audit(pool, req, "customer.status", "customer", String(req.params.id), before, { status: b.status }, b.reason);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- captains
adminRouter.get("/captains", requirePerm("captains.view"), async (req, res) => {
  const term = req.query.q ? `%${String(req.query.q).trim()}%` : null;
  const status = req.query.status ? String(req.query.status) : null;
  res.json(await q(
    `SELECT c.id, c.name, c.phone, c.photo_url, c.status, c.is_online, c.location_at, c.rating_avg, c.rating_count, c.created_at, c.vehicle,
            (SELECT o.order_no FROM orders o WHERE (o.captain_id=c.id OR o.helper_id=c.id) AND o.status IN ('accepted','en_route','arrived','washing') LIMIT 1) AS current_order,
            (SELECT count(*)::int FROM orders o WHERE o.captain_id=c.id AND o.status='closed') AS completed,
            (SELECT COALESCE(sum(balance),0)::bigint FROM ledger_accounts a WHERE a.owner_type='captain' AND a.owner_id=c.id) AS balance,
            (SELECT count(*)::int FROM captain_documents d WHERE d.captain_id=c.id AND d.status='pending') AS pending_docs,
            (SELECT count(*)::int FROM captain_thanks k WHERE k.captain_id=c.id) AS thanks,
            c.branch_id, (SELECT name_ar FROM branches b WHERE b.id=c.branch_id) AS branch_name_ar
       FROM captains c
      WHERE ($1::text IS NULL OR c.name ILIKE $1 OR c.phone ILIKE $1) AND (CASE WHEN $2::text IS NULL THEN c.status<>'deleted' ELSE c.status=$2 END)
        AND ($3::int IS NULL OR c.branch_id = $3)
      ORDER BY c.created_at DESC LIMIT 500`, [term, status, bid(req)]));
});
const captainSchema = z.object({
  name: z.string().trim().min(2).max(80), phone: z.string(), nationalId: z.string().max(30).nullable().optional(),
  vehicle: z.object({ kind: z.string().optional(), make: z.string().optional(), model: z.string().optional(), plate: z.string().optional(), color: z.string().optional() }).optional(),
  commissionType: z.enum(["percent", "fixed"]).nullable().optional(), commissionValue: z.coerce.number().min(0).nullable().optional(),
  schedule: zHours.optional(), zoneIds: z.array(z.coerce.number().int()).optional(), status: z.enum(["pending_review", "active", "suspended"]).optional(),
});
adminRouter.post("/captains", requirePerm("captains.manage"), async (req, res) => {
  const b = parse(captainSchema, req.body);
  const phone = normalizeIraqiPhone(b.phone);
  if (!phone) throw bad("phone_invalid", "رقم الهاتف غير صحيح");
  await scopeZoneIds(req, b.zoneIds);
  const c = await tx(async (c) => {
    const k = await one(`INSERT INTO captains(phone, name, national_id, vehicle, commission_type, commission_value, schedule, status, branch_id)
                         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [phone, b.name, b.nationalId ?? null, JSON.stringify(b.vehicle ?? {}), b.commissionType ?? null, b.commissionValue ?? null,
        b.schedule ? JSON.stringify(b.schedule) : null, b.status ?? "active", bid(req)], c).catch((e) => { if (e.code === "23505") throw bad("phone_taken", "رقم الهاتف مسجل لكابتن آخر"); throw e; });
    for (const z of b.zoneIds ?? []) await q("INSERT INTO captain_zones VALUES ($1,$2) ON CONFLICT DO NOTHING", [k.id, z], c);
    if (b.zoneIds?.length) await syncCaptainBranch(c, k.id);
    await audit(c, req, "captain.create", "captain", k.id, null, b);
    return k;
  });
  res.status(201).json(c);
});
// Every action on one captain: the captain must be the caller's branch's.
adminRouter.use("/captains/:id", async (req, _res, next) => {
  try { if (!/^[0-9a-f-]{36}$/.test(String(req.params.id))) throw notFound(); await scopeCaptain(req, String(req.params.id)); next(); } catch (e) { next(e); }
});
adminRouter.get("/captains/:id", requirePerm("captains.view"), async (req, res) => {
  const id = String(req.params.id);
  const c = await one("SELECT * FROM captains WHERE id=$1", [id]);
  if (!c) throw notFound();
  const [docs, zones, orders, stats, balances, withdrawals, grants, shifts, entries] = await Promise.all([
    q("SELECT id, kind, status, note, mime, uploaded_at, reviewed_at FROM captain_documents WHERE captain_id=$1 ORDER BY uploaded_at DESC", [id]),
    q("SELECT zone_id FROM captain_zones WHERE captain_id=$1", [id]),
    q(`SELECT o.id, o.order_no, o.status, o.total, o.captain_earning, o.commission, o.payment_method, o.accepted_at, o.rating, u.name AS customer_name
         FROM orders o JOIN users u ON u.id=o.user_id WHERE o.captain_id=$1 ORDER BY o.accepted_at DESC NULLS LAST LIMIT 100`, [id]),
    captainStats(id), captainBalances(pool, id),
    q("SELECT * FROM withdrawals WHERE captain_id=$1 ORDER BY requested_at DESC LIMIT 50", [id]),
    q("SELECT g.*, r.name_ar FROM captain_reward_grants g LEFT JOIN captain_reward_rules r ON r.id=g.rule_id WHERE g.captain_id=$1 ORDER BY g.created_at DESC LIMIT 50", [id]),
    q("SELECT started_at, ended_at FROM captain_shifts WHERE captain_id=$1 ORDER BY started_at DESC LIMIT 60", [id]),
    (async () => statement(pool, await captainAcc(pool, id, "available"), 100))(),
  ]);
  const docDefs = (await getSettings()).captain_documents?.docs ?? [];
  const doc_labels = Object.fromEntries(docDefs.map((d) => [d.key, [d.ar, d.en]]));
  const need = docDefs.filter((d) => d.required);
  const missing_docs = need.filter((d) => !docs.some((x: any) => x.kind === d.key && x.status !== "rejected")).map((d) => ({ key: d.key, ar: d.ar, en: d.en }));
  res.json({ captain: c, documents: docs, missing_docs, doc_labels, zone_ids: zones.map((z) => z.zone_id), thanks: await captainThanks(id), orders, stats, balances, withdrawals, grants, shifts, entries });
});
adminRouter.patch("/captains/:id", requirePerm("captains.manage"), async (req, res) => {
  const b = parse(captainSchema.partial(), req.body);
  const before = await one("SELECT * FROM captains WHERE id=$1", [String(req.params.id)]);
  if (!before) throw notFound();
  if (b.commissionType !== undefined && !can(req.auth, "captains.finance")) throw forbidden("تعديل العمولة يتطلب صلاحية مالية");
  await scopeZoneIds(req, b.zoneIds);
  const phone = b.phone ? normalizeIraqiPhone(b.phone) : null;
  if (b.phone && !phone) throw bad("phone_invalid", "رقم الهاتف غير صحيح");
  await tx(async (c) => {
    await q(`UPDATE captains SET name=COALESCE($2,name), phone=COALESCE($3,phone), national_id=COALESCE($4,national_id),
                    vehicle=COALESCE($5::jsonb, vehicle),
                    commission_type = CASE WHEN $6 THEN $7 ELSE commission_type END,
                    commission_value = CASE WHEN $6 THEN $8 ELSE commission_value END,
                    schedule = CASE WHEN $9 THEN $10::jsonb ELSE schedule END WHERE id=$1`,
      [String(req.params.id), b.name ?? null, phone, b.nationalId ?? null, b.vehicle ? JSON.stringify(b.vehicle) : null,
        b.commissionType !== undefined, b.commissionType ?? null, b.commissionValue ?? null,
        b.schedule !== undefined, b.schedule ? JSON.stringify(b.schedule) : null], c);
    if (b.zoneIds) {
      await q("DELETE FROM captain_zones WHERE captain_id=$1", [String(req.params.id)], c);
      for (const z of b.zoneIds) await q("INSERT INTO captain_zones VALUES ($1,$2) ON CONFLICT DO NOTHING", [String(req.params.id), z], c);
      if (b.zoneIds.length) await syncCaptainBranch(c, String(req.params.id));
    }
    await audit(c, req, "captain.update", "captain", String(req.params.id), before, b);
  });
  res.json(await one("SELECT * FROM captains WHERE id=$1", [String(req.params.id)]));
});
adminRouter.post("/captains/:id/status", requirePerm("captains.manage"), async (req, res) => {
  const b = parse(z.object({ status: z.enum(["active", "suspended", "pending_review"]), reason: z.string().trim().min(3).max(300) }), req.body);
  const before = await one("SELECT status, is_online FROM captains WHERE id=$1", [String(req.params.id)]);
  if (!before) throw notFound();
  if (b.status !== "active" && before.is_online) await setOnline(String(req.params.id), false).catch(() => {});
  await q("UPDATE captains SET status=$2, status_reason=$3 WHERE id=$1", [String(req.params.id), b.status, b.reason]);
  if (b.status === "suspended") await q("UPDATE sessions SET revoked_at=now() WHERE subject_type='captain' AND subject_id=$1 AND revoked_at IS NULL", [String(req.params.id)]);
  await audit(pool, req, "captain.status", "captain", String(req.params.id), before, { status: b.status }, b.reason);
  await notify({ to: { type: "captain", id: String(req.params.id) }, kind: "account", title: b.status === "active" ? "تم تفعيل حسابك ✅" : b.status === "suspended" ? "تم إيقاف حسابك" : "حسابك قيد المراجعة",
    body: b.status === "active" ? "يمكنك الآن التحول إلى «متاح للعمل» واستقبال الطلبات" : b.reason, data: {} });
  const mc = await mapCaptain(String(req.params.id));
  emitStaff(mc?.branch_id, "map:captain", mc);
  res.json({ ok: true });
});
adminRouter.post("/captains/:id/force-offline", requirePerm("captains.manage"), async (req, res) => {
  await setOnline(String(req.params.id), false);
  await audit(pool, req, "captain.force_offline", "captain", String(req.params.id));
  res.json({ ok: true });
});
adminRouter.post("/captains/:id/wallet-adjust", requirePerm("captains.finance"), async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int(), reason: z.string().trim().min(3).max(300), requestKey: z.string().min(8).max(80) }), req.body);
  await tx((c) => adminAdjustWallet(c, "captain", String(req.params.id), b.amount, b.reason, aid(req), `admin-adjust:${b.requestKey}`));
  await audit(pool, req, "wallet.adjust", "captain", String(req.params.id), null, { amount: b.amount }, b.reason);
  emit(rooms.captain(String(req.params.id)), "wallet:update", {});
  res.json(await captainBalances(pool, String(req.params.id)));
});
adminRouter.post("/captains/:id/settle", requirePerm("captains.finance"), async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int().positive(), note: z.string().trim().min(3).max(300), requestKey: z.string().min(8).max(80) }), req.body);
  const r = await settleCash(String(req.params.id), b.amount, aid(req), b.note, `settle:${b.requestKey}`);
  await audit(pool, req, "captain.settle", "captain", String(req.params.id), null, { amount: b.amount }, b.note);
  res.json(r);
});
adminRouter.post("/captains/:id/reward", requirePerm("rewards.manage"), async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int().positive(), note: z.string().trim().min(3).max(200), ruleId: z.coerce.number().int().nullable().optional() }), req.body);
  const g = await grantReward(b.ruleId ?? null, String(req.params.id), `manual:${randomUUID()}`, b.amount, null, b.note, aid(req));
  await audit(pool, req, "captain.reward", "captain", String(req.params.id), null, { amount: b.amount, ruleId: b.ruleId }, b.note);
  res.json(g);
});
adminRouter.post("/documents/:id/review", requirePerm("captains.manage"), async (req, res) => {
  const b = parse(z.object({ status: z.enum(["approved", "rejected"]), note: z.string().max(300).optional() }), req.body);
  await scopeDocument(req, String(req.params.id));
  const d = await one("UPDATE captain_documents SET status=$2, note=$3, reviewed_by=$4, reviewed_at=now() WHERE id=$1 RETURNING *", [String(req.params.id), b.status, b.note ?? null, aid(req)]);
  if (!d) throw notFound();
  await audit(pool, req, "document.review", "captain_document", d.id, null, b);
  await notify({ to: { type: "captain", id: d.captain_id }, kind: "document", title: b.status === "approved" ? "تم قبول المستند" : "تم رفض المستند", body: b.note ?? "", data: {} });
  res.json(d);
});
adminRouter.get("/documents/:id/file", requirePerm("captains.view"), async (req, res) => {
  await scopeDocument(req, String(req.params.id));
  const d = await one("SELECT file_path, mime FROM captain_documents WHERE id=$1", [String(req.params.id)]);
  if (!d) throw notFound();
  res.type(d.mime ?? "application/octet-stream").sendFile(resolve(join(config.uploadDir, "private", d.file_path)));
});

// ------------------------------------------------------------- withdrawals
adminRouter.get("/withdrawals", requirePerm("captains.finance"), async (req, res) => {
  res.json(await q(`SELECT w.*, c.name AS captain_name, c.phone AS captain_phone FROM withdrawals w JOIN captains c ON c.id=w.captain_id
                     WHERE ($1::text IS NULL OR w.status=$1) AND ($2::int IS NULL OR c.branch_id = $2)
                     ORDER BY w.requested_at DESC LIMIT 200`, [req.query.status ? String(req.query.status) : null, bid(req)]));
});
adminRouter.post("/withdrawals/:id/process", requirePerm("captains.finance"), async (req, res) => {
  const b = parse(z.object({ action: z.enum(["paid", "rejected"]), note: z.string().max(300).optional() }), req.body);
  await scopeWithdrawal(req, String(req.params.id));
  const w = await processWithdrawal(String(req.params.id), aid(req), b.action, b.note);
  await audit(pool, req, `withdrawal.${b.action}`, "withdrawal", String(req.params.id), null, { amount: w.amount }, b.note);
  res.json(w);
});

// ------------------------------------------------------------------- zones
const zRing = z.array(z.tuple([z.number(), z.number()])).min(3).max(500);
const zoneSchema = z.object({
  name_ar: z.string().trim().min(2), name_en: z.string().trim().min(2), governorate: z.string().trim().min(2),
  kind: z.enum(["service", "blocked"]), polygon: zRing,
  areas: z.array(z.object({ name: z.string().trim().max(120), polygon: zRing })).max(60).optional(), // left out: unchanged
  is_active: z.boolean(), accepting_orders: z.boolean(), hours: zHours.optional(), required_captains: z.coerce.number().int().min(0), color: z.string().max(20).optional(),
  branch_id: z.coerce.number().int().positive().nullable().optional(),
});
adminRouter.get("/zones", async (req, res) => {
  res.json(await q(`SELECT z.*, (SELECT count(*)::int FROM captain_zones cz WHERE cz.zone_id=z.id) AS captains_count,
                           (SELECT array_agg(captain_id) FROM captain_zones cz WHERE cz.zone_id=z.id) AS captain_ids,
                           (SELECT name_ar FROM branches b WHERE b.id=z.branch_id) AS branch_name_ar
                      FROM zones z WHERE ($1::int IS NULL OR z.branch_id = $1) ORDER BY z.id`, [bid(req)]));
});
// Places outside the service area where customers asked to be told («بلّغني»).
adminRouter.get("/zones/waiting", requirePerm("zones.manage"), async (req, res) => {
  // They belong to no branch yet: only the head office sees them.
  res.json(bid(req) == null ? await waitingAreas() : []);
});
// Neighbourhoods by name, with their boundary, to make a zone of.
adminRouter.get("/zones/search", requirePerm("zones.manage"), async (req, res) => {
  const b = parse(z.object({ q: z.string().trim().min(2).max(80), lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() }), req.query);
  res.json(await searchPlaces(b.q, b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : undefined));
});
async function saveZone(req: Request, id: number | null) {
  const b = parse(zoneSchema, req.body);
  // A branch account works inside its branch: its zones stay its own. The head office picks the branch.
  if (id) await scopeZone(req, id);
  const now = id ? await one("SELECT branch_id, areas FROM zones WHERE id=$1", [id]) : null;
  const keep = now?.branch_id ?? null, areas = b.areas ?? now?.areas ?? [];
  const branchId = bid(req) ?? (b.branch_id !== undefined ? b.branch_id : keep);
  if (bid(req) && Array.isArray(req.body.captain_ids) && req.body.captain_ids.length) {
    const n = await one<{ n: number }>("SELECT count(*)::int n FROM captains WHERE id = ANY($1::uuid[]) AND branch_id = $2", [req.body.captain_ids, bid(req)]);
    if (n!.n !== new Set(req.body.captain_ids).size) throw forbidden("اختر من كباتن فرعك فقط");
  }
  const bb = bbox([...b.polygon, ...areas.flatMap((a: { polygon: [number, number][] }) => a.polygon)]);
  const vals = [b.name_ar, b.name_en, b.governorate, b.kind, JSON.stringify(b.polygon), bb.minLat, bb.maxLat, bb.minLng, bb.maxLng, b.is_active,
    b.accepting_orders, b.hours ? JSON.stringify(b.hours) : null, b.required_captains, b.color ?? "#12B5CB", branchId, JSON.stringify(areas)];
  return tx(async (c) => {
    const before = id ? await one("SELECT * FROM zones WHERE id=$1", [id], c) : null;
    const z = id
      ? await one(`UPDATE zones SET name_ar=$1,name_en=$2,governorate=$3,kind=$4,polygon=$5,min_lat=$6,max_lat=$7,min_lng=$8,max_lng=$9,is_active=$10,
                     accepting_orders=$11,hours=$12,required_captains=$13,color=$14,branch_id=$15,areas=$16 WHERE id=$17 RETURNING *`, [...vals, id], c)
      : await one(`INSERT INTO zones(name_ar,name_en,governorate,kind,polygon,min_lat,max_lat,min_lng,max_lng,is_active,accepting_orders,hours,required_captains,color,branch_id,areas)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`, vals, c);
    if (!z) throw notFound();
    if (Array.isArray(req.body.captain_ids)) {
      await q("DELETE FROM captain_zones WHERE zone_id=$1", [z.id], c);
      for (const cid of req.body.captain_ids) await q("INSERT INTO captain_zones VALUES ($1,$2) ON CONFLICT DO NOTHING", [cid, z.id], c);
    }
    // Captains follow their zones' branch.
    if (Array.isArray(req.body.captain_ids) || (before && before.branch_id !== z.branch_id)) {
      const caps = await q<{ captain_id: string }>("SELECT captain_id FROM captain_zones WHERE zone_id=$1", [z.id], c);
      for (const k of caps) await syncCaptainBranch(c, k.captain_id);
    }
    await audit(c, req, id ? "zone.update" : "zone.create", "zone", z.id, before, b);
    return z;
  });
}
adminRouter.post("/zones", requirePerm("zones.manage"), async (req, res) => {
  const z = await saveZone(req, null);
  res.status(201).json({ ...z, notified: await announceAreasSafely() });
});
adminRouter.put("/zones/:id", requirePerm("zones.manage"), async (req, res) => {
  const z = await saveZone(req, Number(String(req.params.id)));
  res.json({ ...z, notified: await announceAreasSafely() });
});
adminRouter.delete("/zones/:id", requirePerm("zones.manage"), async (req, res) => {
  await scopeZone(req, Number(String(req.params.id)));
  const used = await one("SELECT 1 FROM orders WHERE zone_id=$1 LIMIT 1", [String(req.params.id)]);
  if (used) { await q("UPDATE zones SET is_active=false WHERE id=$1", [String(req.params.id)]); }
  else await q("DELETE FROM zones WHERE id=$1", [String(req.params.id)]);
  await audit(pool, req, "zone.delete", "zone", String(req.params.id));
  // Taking away a blocked area can open the place under it.
  res.json({ ok: true, deactivated: !!used, notified: await announceAreasSafely() });
});

// ------------------------------------------------- generic managed content
type Field = { name: string; schema: z.ZodTypeAny; json?: boolean };
function crud(path: string, table: string, perm: string, fields: Field[], opts: { orderBy?: string; softDelete?: boolean; where?: string; check?: (row: any) => void; updated?: (row: any) => Promise<unknown> } = {}) {
  const shape = Object.fromEntries(fields.map((f) => [f.name, f.schema]));
  const schema = z.object(shape);
  const cols = fields.map((f) => f.name);
  const val = (f: Field, v: unknown) => (f.json && v != null ? JSON.stringify(v) : v);
  adminRouter.get(`/${path}`, async (_req, res) => {
    const where = [opts.softDelete ? "deleted_at IS NULL" : "", opts.where ?? ""].filter(Boolean).join(" AND ");
    res.json(await q(`SELECT * FROM ${table} ${where ? `WHERE ${where}` : ""} ORDER BY ${opts.orderBy ?? "id"}`));
  });
  adminRouter.post(`/${path}`, requirePerm(perm), async (req, res) => {
    const b: any = parse(schema, req.body);
    opts.check?.(b);
    const r = await one(`INSERT INTO ${table}(${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`, fields.map((f) => val(f, b[f.name])))
      .catch((e) => { if (e.code === "23505") throw bad("duplicate", "القيمة مستخدمة مسبقاً"); throw e; });
    await audit(pool, req, `${path}.create`, table, r.id, null, b);
    res.status(201).json(r);
  });
  adminRouter.put(`/${path}/:id`, requirePerm(perm), async (req, res) => {
    const b: any = parse(schema.partial(), req.body);
    const present = fields.filter((f) => b[f.name] !== undefined);
    if (!present.length) throw bad("empty", "لا توجد تغييرات");
    const before = await one(`SELECT * FROM ${table} WHERE id=$1`, [String(req.params.id)]);
    if (!before) throw notFound();
    opts.check?.({ ...before, ...Object.fromEntries(present.map((f) => [f.name, b[f.name]])) });
    const r = await one(`UPDATE ${table} SET ${present.map((f, i) => `${f.name}=$${i + 2}`).join(",")} WHERE id=$1 RETURNING *`,
      [String(req.params.id), ...present.map((f) => val(f, b[f.name]))]);
    await audit(pool, req, `${path}.update`, table, String(req.params.id), before, b);
    await opts.updated?.(r);
    res.json(r);
  });
  adminRouter.delete(`/${path}/:id`, requirePerm(perm), async (req, res) => {
    const before = await one(`SELECT * FROM ${table} WHERE id=$1`, [String(req.params.id)]);
    if (opts.softDelete) await q(`UPDATE ${table} SET deleted_at=now(), is_active=false WHERE id=$1`, [String(req.params.id)]);
    else {
      try { await q(`DELETE FROM ${table} WHERE id=$1`, [String(req.params.id)]); }
      catch (e: any) {
        if (e.code === "23503" && "is_active" in (before ?? {})) { await q(`UPDATE ${table} SET is_active=false WHERE id=$1`, [String(req.params.id)]); }
        else throw bad("in_use", "لا يمكن الحذف لأنه مستخدم، يمكنك إيقافه بدلاً من ذلك");
      }
    }
    await audit(pool, req, `${path}.delete`, table, String(req.params.id), before, null);
    res.json({ ok: true });
  });
}
const t = (min = 1, max = 200) => z.string().trim().min(min).max(max);
const opt = (s: z.ZodTypeAny) => s.nullable().optional();
const ts = z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}/));

crud("vehicle-types", "vehicle_types", "catalog.manage", [
  { name: "key", schema: t(2, 30) }, { name: "name_ar", schema: t() }, { name: "name_en", schema: t() }, { name: "icon", schema: t(1, 30) },
  { name: "sort", schema: z.coerce.number().int() }, { name: "is_active", schema: z.boolean() },
  { name: "examples_ar", schema: opt(t(0, 200)) }, { name: "examples_en", schema: opt(t(0, 200)) }], { orderBy: "sort, id" });
crud("services", "services", "catalog.manage", [
  { name: "key", schema: t(2, 30) }, { name: "kind", schema: z.enum(["main", "addon"]) }, { name: "name_ar", schema: t() }, { name: "name_en", schema: t() },
  { name: "description_ar", schema: opt(t(0, 1000)) }, { name: "description_en", schema: opt(t(0, 1000)) }, { name: "duration_min", schema: z.coerce.number().int().min(1) },
  { name: "image_url", schema: opt(t(0, 500)) }, { name: "badge_ar", schema: opt(t(0, 40)) }, { name: "badge_en", schema: opt(t(0, 40)) },
  { name: "extra_captain_fee", schema: opt(z.coerce.number().int().min(0).max(10_000_000)) },
  { name: "sort", schema: z.coerce.number().int() }, { name: "is_active", schema: z.boolean() }], { orderBy: "sort, id" });
crud("promo-codes", "promo_codes", "catalog.manage", [
  { name: "code", schema: t(3, 30).transform((s) => s.toUpperCase()) }, { name: "title_ar", schema: opt(t(0)) }, { name: "title_en", schema: opt(t(0)) },
  { name: "kind", schema: z.enum(["percent", "fixed"]) }, { name: "value", schema: z.coerce.number().positive() }, { name: "max_discount", schema: opt(z.coerce.number().int()) },
  { name: "min_order", schema: z.coerce.number().int().min(0) }, { name: "max_uses", schema: opt(z.coerce.number().int().min(1)) },
  { name: "per_user_limit", schema: z.coerce.number().int().min(1) }, { name: "starts_at", schema: opt(ts) }, { name: "ends_at", schema: opt(ts) },
  { name: "is_active", schema: z.boolean() }, { name: "reward", schema: z.enum(["discount", "cashback"]).default("discount") },
  { name: "first_order_only", schema: z.boolean().optional() }], {
  where: "owner_user_id IS NULL",
  check: (r) => {
    if (r.kind === "percent" && Number(r.value) > 100) throw bad("promo_value", "النسبة لازم تكون من 1 إلى 100");
    if (r.kind === "fixed" && Number(r.value) < 250) throw bad("promo_value", "المبلغ الثابت بالدينار، ولازم يكون 250 أو أكثر. إذا تريد الغسلة كاملة اختار «نسبة %» والقيمة 100");
  } }); // codes won on the wheel stay out of the list
crud("wheel-prizes", "wheel_prizes", "loyalty.manage", [
  { name: "label_ar", schema: t(1, 40) }, { name: "label_en", schema: t(1, 40) }, { name: "kind", schema: z.enum(["wash", "percent", "wallet", "points", "none"]) },
  { name: "value", schema: z.coerce.number().min(0).max(1_000_000) }, { name: "max_discount", schema: opt(z.coerce.number().int().min(0)) },
  { name: "service_id", schema: opt(z.coerce.number().int()) }, { name: "weight", schema: z.coerce.number().int().min(0).max(10000) },
  { name: "daily_limit", schema: opt(z.coerce.number().int().min(0)) }, { name: "color", schema: t(4, 20) },
  { name: "sort", schema: z.coerce.number().int() }, { name: "is_active", schema: z.boolean() }], { orderBy: "sort, id" });
adminRouter.get("/wheel/stats", requirePerm("loyalty.manage"), async (_req, res) => res.json(await wheelStats()));
crud("plans", "subscription_plans", "subscriptions.manage", [
  { name: "name_ar", schema: t() }, { name: "name_en", schema: t() }, { name: "description_ar", schema: opt(t(0, 1000)) }, { name: "description_en", schema: opt(t(0, 1000)) },
  { name: "price", schema: z.coerce.number().int().min(0) }, { name: "washes", schema: z.coerce.number().int().min(1).max(100) },
  { name: "duration_days", schema: z.coerce.number().int().min(1).max(366) }, { name: "vehicle_type_ids", schema: z.array(z.coerce.number().int()) },
  { name: "service_ids", schema: z.array(z.coerce.number().int()).min(1) }, { name: "terms_ar", schema: opt(t(0, 2000)) }, { name: "terms_en", schema: opt(t(0, 2000)) },
  { name: "is_featured", schema: z.boolean() }, { name: "is_active", schema: z.boolean() }, { name: "is_renewable", schema: z.boolean() },
  { name: "is_giftable", schema: z.boolean() }, { name: "sort", schema: z.coerce.number().int() },
  { name: "prices", schema: z.record(z.string().regex(/^\d+$/), z.coerce.number().int().min(0).max(100_000_000)).default({}), json: true },
  { name: "tier", schema: z.enum(["silver", "gold", "platinum"]).nullable().optional() },
  { name: "features", schema: z.array(z.tuple([z.string().trim().min(1).max(80), z.string().trim().max(80)])).max(12).default([]), json: true }], { orderBy: "sort, id", softDelete: true, updated: (p) => syncPlanCoverage(p.id) });
crud("loyalty-tiers", "loyalty_tiers", "loyalty.manage", [
  { name: "key", schema: t(2, 30) }, { name: "name_ar", schema: t() }, { name: "name_en", schema: t() }, { name: "min_points", schema: z.coerce.number().int().min(0) },
  { name: "discount_percent", schema: z.coerce.number().min(0).max(50) }, { name: "points_multiplier", schema: z.coerce.number().min(1).max(5) },
  { name: "color", schema: t(3, 20) }, { name: "perks_ar", schema: opt(t(0, 500)) }, { name: "perks_en", schema: opt(t(0, 500)) }, { name: "sort", schema: z.coerce.number().int() }],
  { orderBy: "min_points" });
crud("loyalty-rewards", "loyalty_rewards", "loyalty.manage", [
  { name: "name_ar", schema: t() }, { name: "name_en", schema: t() }, { name: "kind", schema: z.enum(["wash", "wallet"]) },
  { name: "points_cost", schema: z.coerce.number().int().min(1) }, { name: "service_id", schema: opt(z.coerce.number().int()) },
  { name: "vehicle_type_id", schema: opt(z.coerce.number().int()) }, { name: "amount", schema: z.coerce.number().int().min(0) },
  { name: "min_tier_id", schema: opt(z.coerce.number().int()) }, { name: "is_active", schema: z.boolean() }, { name: "sort", schema: z.coerce.number().int() }]);
crud("reward-rules", "captain_reward_rules", "rewards.manage", [
  { name: "name_ar", schema: t() }, { name: "name_en", schema: t() }, { name: "kind", schema: z.enum(["orders_count", "rating", "online_hours", "campaign"]) },
  { name: "period", schema: z.enum(["daily", "weekly", "monthly", "campaign"]) }, { name: "threshold", schema: z.coerce.number().min(0) },
  { name: "min_orders", schema: z.coerce.number().int().min(0) }, { name: "amount", schema: z.coerce.number().int().positive() },
  { name: "starts_at", schema: opt(ts) }, { name: "ends_at", schema: opt(ts) }, { name: "is_active", schema: z.boolean() }]);
crud("banners", "banners", "content.manage", [
  { name: "placement", schema: z.enum(["home", "offers"]) }, { name: "title_ar", schema: t() }, { name: "title_en", schema: t() },
  { name: "subtitle_ar", schema: opt(t(0, 300)) }, { name: "subtitle_en", schema: opt(t(0, 300)) }, { name: "image_url", schema: opt(t(0, 500)) },
  { name: "cta_ar", schema: opt(t(0, 40)) }, { name: "cta_en", schema: opt(t(0, 40)) }, { name: "link", schema: opt(t(0, 200)) }, { name: "promo_code", schema: opt(t(0, 30)) },
  { name: "theme", schema: z.enum(["ink", "aqua", "sand"]) }, { name: "sort", schema: z.coerce.number().int() }, { name: "starts_at", schema: opt(ts) },
  { name: "ends_at", schema: opt(ts) }, { name: "is_active", schema: z.boolean() }], { orderBy: "sort, id" });
crud("faqs", "faqs", "content.manage", [
  { name: "q_ar", schema: t() }, { name: "a_ar", schema: t(1, 2000) }, { name: "q_en", schema: t() }, { name: "a_en", schema: t(1, 2000) },
  { name: "sort", schema: z.coerce.number().int() }, { name: "is_active", schema: z.boolean() }], { orderBy: "sort, id" });

adminRouter.put("/prices", requirePerm("catalog.manage"), async (req, res) => {
  const rows = parse(z.array(z.object({ service_id: z.number().int(), vehicle_type_id: z.number().int(), price: z.number().int().min(0).nullable() })).max(500), req.body);
  await tx(async (c) => {
    const before = await q("SELECT * FROM service_prices", [], c);
    for (const r of rows) {
      if (r.price === null) await q("DELETE FROM service_prices WHERE service_id=$1 AND vehicle_type_id=$2", [r.service_id, r.vehicle_type_id], c);
      else await q(`INSERT INTO service_prices VALUES ($1,$2,$3) ON CONFLICT (service_id, vehicle_type_id) DO UPDATE SET price=EXCLUDED.price`, [r.service_id, r.vehicle_type_id, r.price], c);
    }
    await audit(c, req, "prices.update", "service_prices", null, before, rows);
  });
  res.json(await q("SELECT * FROM service_prices"));
});
// ------------------------------------------------------------ captain share (by car type / service)
adminRouter.get("/captain-share", async (_req, res) => {
  const s = await getSettings(pool);
  res.json({ rules: await q("SELECT id, vehicle_type_id, service_id, share_type, share_value::float8 AS share_value FROM captain_share_rules ORDER BY service_id NULLS FIRST, vehicle_type_id NULLS FIRST"),
    commission: s.commission });
});
adminRouter.put("/captain-share", requirePerm("settings.manage"), async (req, res) => {
  const rows = parse(z.array(z.object({
    vehicle_type_id: z.coerce.number().int().positive().nullable(), service_id: z.coerce.number().int().positive().nullable(),
    share_type: z.enum(["percent", "fixed"]), share_value: z.coerce.number().min(0).max(100_000_000),
  })).max(200), req.body?.rules);
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.vehicle_type_id == null && r.service_id == null) throw bad("share_scope", "اختار نوع سيارة أو خدمة لكل قاعدة");
    if (r.share_type === "percent" && r.share_value > 100) throw bad("share_range", "النسبة لازم تكون من 0 إلى 100");
    const k = `${r.vehicle_type_id ?? 0}:${r.service_id ?? 0}`;
    if (seen.has(k)) throw bad("share_duplicate", "اكو قاعدتين لنفس السيارة والخدمة");
    seen.add(k);
  }
  await tx(async (c) => {
    const before = await q("SELECT * FROM captain_share_rules", [], c);
    await q("DELETE FROM captain_share_rules", [], c);
    for (const r of rows) await q("INSERT INTO captain_share_rules(vehicle_type_id, service_id, share_type, share_value) VALUES ($1,$2,$3,$4)",
      [r.vehicle_type_id, r.service_id, r.share_type, r.share_value], c);
    await audit(c, req, "captain_share.update", "captain_share_rules", null, before, rows);
  });
  res.json(await q("SELECT id, vehicle_type_id, service_id, share_type, share_value::float8 AS share_value FROM captain_share_rules"));
});
adminRouter.get("/prices", async (_req, res) => res.json(await q("SELECT * FROM service_prices")));

adminRouter.get("/content-pages", async (_req, res) => res.json(await q("SELECT * FROM content_pages ORDER BY key")));
adminRouter.put("/content-pages/:key", requirePerm("content.manage"), async (req, res) => {
  const b = parse(z.object({ title_ar: t(), title_en: t(), body_ar: z.string().max(20000), body_en: z.string().max(20000) }), req.body);
  const before = await one("SELECT * FROM content_pages WHERE key=$1", [String(req.params.key)]);
  const r = await one(`INSERT INTO content_pages(key,title_ar,title_en,body_ar,body_en) VALUES ($1,$2,$3,$4,$5)
                       ON CONFLICT (key) DO UPDATE SET title_ar=$2,title_en=$3,body_ar=$4,body_en=$5,updated_at=now() RETURNING *`,
    [String(req.params.key), b.title_ar, b.title_en, b.body_ar, b.body_en]);
  await audit(pool, req, "content.update", "content_pages", String(req.params.key), before, b);
  res.json(r);
});

// --------------------------------------------------------- subscriptions sold
const SUBS_SELECT = `SELECT s.*, ${SUB_COUNTS}, u.name AS customer_name, u.phone AS customer_phone,
    v.make AS car_make, v.model AS car_model, v.plate AS car_plate, vt.name_ar AS vehicle_type_ar, vt.name_en AS vehicle_type_en
  FROM customer_subscriptions s JOIN users u ON u.id=s.user_id
  LEFT JOIN customer_vehicles v ON v.id=s.vehicle_id
  LEFT JOIN vehicle_types vt ON vt.id = COALESCE(v.vehicle_type_id, (s.plan_snapshot->>'vehicle_type_id')::int)`;
adminRouter.get("/subscriptions", requirePerm("subscriptions.manage"), async (req, res) => {
  const st = req.query.status ? String(req.query.status) : null;
  const term = req.query.q ? String(req.query.q).trim() : "";
  const plan = req.query.plan ? Number(req.query.plan) : null;
  const digits = term.replace(/\D/g, "");
  const rows = await q(`${SUBS_SELECT}
     WHERE ($1::text IS NULL OR s.status=$1) AND ($2::int IS NULL OR s.plan_id=$2)
       AND ($3 = '' OR u.name ILIKE '%' || $3 || '%' OR s.code ILIKE '%' || $3 || '%' OR ($4 <> '' AND u.phone LIKE '%' || $4 || '%'))
     ORDER BY s.created_at DESC LIMIT ${req.query.format === "csv" ? 20000 : 500}`,
    [st, Number.isFinite(plan) ? plan : null, term, digits.length >= 3 ? digits.replace(/^0/, "") : ""]);
  if (req.query.format !== "csv") return void res.json(rows);
  const STATUS: Record<string, string> = { active: "فعّال", expired: "منتهي", exhausted: "مستنفد", cancelled: "ملغى", suspended: "موقوف" };
  const cell = (v: unknown) => { const t = v == null ? "" : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const head = ["رقم الاشتراك", "الزبون", "الهاتف", "الباقة", "حجم السيارة", "السيارة", "السعر", "تاريخ الشراء", "تاريخ الانتهاء", "الغسلات", "المستخدمة", "المحجوزة", "المتبقية", "الحالة", "المصدر"];
  const lines = rows.map((r: any) => [r.code, r.customer_name, r.customer_phone, r.plan_snapshot?.name_ar, r.vehicle_type_ar,
    [r.car_make, r.car_model, r.car_plate].filter(Boolean).join(" "), r.plan_snapshot?.price, new Date(r.created_at).toISOString().slice(0, 10),
    new Date(r.expires_at).toISOString().slice(0, 10), r.washes_total, r.washes_done, r.washes_held, r.remaining, STATUS[r.status] ?? r.status, r.source].map(cell).join(","));
  res.type("text/csv; charset=utf-8").setHeader("content-disposition", `attachment; filename="subscriptions-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send("\uFEFF" + [head.join(","), ...lines].join("\n"));
});
adminRouter.get("/subscriptions/summary", requirePerm("subscriptions.manage"), async (_req, res) => {
  res.json(await one(`SELECT
      count(*) FILTER (WHERE status='active' AND expires_at > now())::int AS active,
      count(*) FILTER (WHERE status='expired')::int AS expired,
      count(*) FILTER (WHERE status='exhausted')::int AS exhausted,
      count(*) FILTER (WHERE status='suspended')::int AS suspended,
      COALESCE(sum((plan_snapshot->>'price')::bigint) FILTER (WHERE source IN ('purchase','renewal')), 0)::bigint AS revenue,
      COALESCE(sum((plan_snapshot->>'price')::bigint) FILTER (WHERE source IN ('purchase','renewal') AND created_at >= date_trunc('month', now())), 0)::bigint AS revenue_month,
      (SELECT count(*)::int FROM subscription_usages WHERE reversed_at IS NULL AND completed_at IS NOT NULL) AS washes_done
    FROM customer_subscriptions`));
});
adminRouter.get("/subscriptions/:id", requirePerm("subscriptions.manage"), async (req, res) => {
  const sub = await one(`${SUBS_SELECT} WHERE s.id=$1`, [String(req.params.id)]);
  if (!sub) throw notFound("الاشتراك غير موجود");
  const usages = await q(`SELECT su.order_id, su.used_at, su.completed_at, su.reversed_at, o.order_no, o.status FROM subscription_usages su
                           JOIN orders o ON o.id=su.order_id WHERE su.subscription_id=$1 ORDER BY su.used_at DESC`, [sub.id]);
  const log = await q(`SELECT a.action, a.reason, a.before, a.after, a.created_at, ad.name AS admin_name FROM audit_log a LEFT JOIN admins ad ON ad.id=a.admin_id
                        WHERE a.entity='customer_subscription' AND a.entity_id=$1 ORDER BY a.created_at DESC`, [sub.id]);
  res.json({ subscription: sub, usages, log });
});
adminRouter.post("/subscriptions/:id/status", requirePerm("subscriptions.manage"), async (req, res) => {
  const b = parse(z.object({ status: z.enum(["active", "suspended"]), reason: z.string().trim().min(3).max(300) }), req.body);
  const r = await setSubscriptionStatus(String(req.params.id), b.status);
  await audit(pool, req, b.status === "active" ? "subscription.activate" : "subscription.suspend", "customer_subscription", String(req.params.id),
    { status: r.before }, { status: r.after.status }, b.reason);
  await notify({ to: { type: "customer", id: r.after.user_id }, kind: "subscription",
    title: b.status === "active" ? "رجع اشتراكك فعّال ✅" : "توقف اشتراكك مؤقتاً",
    body: b.status === "active" ? r.after.plan_snapshot.name_ar : `${r.after.plan_snapshot.name_ar}. للاستفسار تواصل ويا الدعم`, data: { url: "/subscriptions" } });
  res.json(r.after);
});
adminRouter.get("/cashbacks", requirePerm("wallets.adjust"), async (req, res) => {
  const st = req.query.status ? String(req.query.status) : null;
  res.json(await listCashbacks(st && ["pending", "ready", "approved", "rejected", "cancelled"].includes(st) ? st : null));
});
adminRouter.post("/cashbacks/:id/:decision", requirePerm("wallets.adjust"), async (req, res) => {
  const b = parse(z.object({ note: z.string().trim().max(300).optional() }), req.body ?? {});
  const decision = parse(z.enum(["approve", "reject"]), req.params.decision);
  const id = parse(zId, req.params.id);
  const before = await one("SELECT status, amount FROM cashbacks WHERE id=$1", [id]);
  const row = await decideCashback(id, aid(req), decision, b.note ?? null);
  await audit(pool, req, `cashback.${decision}`, "cashback", id, before, { status: row?.status, amount: row?.amount }, b.note ?? null);
  res.json(row);
});
adminRouter.get("/gifts", requirePerm("customers.view"), async (_req, res) => {
  res.json(await q(`SELECT g.id, g.kind, g.amount, g.quantity, g.status, g.recipient_phone, g.created_at, g.claimed_at, g.expires_at, u.name AS sender_name
                     FROM gifts g JOIN users u ON u.id=g.sender_id ORDER BY g.created_at DESC LIMIT 500`));
});

// ------------------------------------------------------------------ finance
adminRouter.get("/finance/summary", requirePerm("finance.view"), async (req, res) => {
  // Balances are always the current ones; `period` is what moved between ?from= and ?to=.
  const period = await financePeriod(dateRange(req.query));
  const system = await q("SELECT id, kind, balance FROM ledger_accounts WHERE owner_type='system' ORDER BY kind");
  const totals = await one(`SELECT
      (SELECT COALESCE(sum(balance),0)::bigint FROM ledger_accounts WHERE owner_type='customer') AS customer_wallets,
      (SELECT COALESCE(sum(balance),0)::bigint FROM ledger_accounts WHERE owner_type='captain' AND kind='available') AS captain_available,
      (SELECT COALESCE(sum(balance),0)::bigint FROM ledger_accounts WHERE owner_type='captain' AND kind='pending') AS captain_pending,
      (SELECT COALESCE(sum(balance),0)::bigint FROM ledger_accounts WHERE owner_type='captain' AND kind='withdrawal_hold') AS captain_hold,
      (SELECT COALESCE(sum(-balance),0)::bigint FROM ledger_accounts WHERE owner_type='captain' AND kind='available' AND balance < 0) AS captain_cash_debt,
      (SELECT count(*)::int FROM ledger_integrity) AS integrity_issues`);
  res.json({ system, totals, period });
});
adminRouter.get("/finance/transactions", requirePerm("finance.view"), async (req, res) => {
  const { limit, offset } = page(req, 200);
  const kind = req.query.kind ? String(req.query.kind) : null;
  const term = req.query.q ? `%${String(req.query.q)}%` : null;
  const r = dateRange(req.query);
  res.json(await q(
    `SELECT t.id, t.kind, t.description, t.reason, t.actor_type, t.created_at, o.order_no, ad.name AS admin_name,
            json_agg(json_build_object('owner_type', a.owner_type, 'owner_id', a.owner_id, 'kind', a.kind, 'amount', e.amount, 'balance_after', e.balance_after) ORDER BY e.id) AS entries
       FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id JOIN ledger_accounts a ON a.id=e.account_id
       LEFT JOIN orders o ON o.id=t.order_id LEFT JOIN admins ad ON ad.id=t.actor_id AND t.actor_type='admin'
      WHERE ($1::text IS NULL OR t.kind=$1) AND ($2::text IS NULL OR t.description ILIKE $2 OR o.order_no ILIKE $2 OR t.reason ILIKE $2)
        AND ${inRange("t.created_at", 3, 4)}
      GROUP BY t.id, o.order_no, ad.name ORDER BY t.created_at DESC LIMIT ${limit} OFFSET ${offset}`, [kind, term, r.from, r.to]));
});
adminRouter.get("/payments", requirePerm("finance.view"), async (req, res) => {
  const r = dateRange(req.query);
  res.json(await q(`SELECT p.id, p.purpose, p.ref_id, p.gateway, p.amount, p.status, p.gateway_ref, p.created_at, p.verified_at, p.raw->>'error' AS error, u.name AS customer_name, u.phone AS customer_phone
                     FROM payments p JOIN users u ON u.id=p.user_id WHERE ${inRange("p.created_at", 1, 2)} ORDER BY p.created_at DESC LIMIT 300`, [r.from, r.to]));
});
adminRouter.get("/gateways", requirePerm("payments.manage"), async (_req, res) => {
  const { gateway } = await import("../services/payments/index.js");
  res.json((await q("SELECT * FROM payment_gateways ORDER BY sort")).map((g) => ({ ...g, configured: !!gateway(g.key)?.available() })));
});
adminRouter.put("/gateways/:key", requirePerm("payments.manage"), async (req, res) => {
  const b = parse(z.object({ is_enabled: z.boolean() }), req.body);
  const before = await one("SELECT * FROM payment_gateways WHERE key=$1", [String(req.params.key)]);
  if (!before) throw notFound();
  await q("UPDATE payment_gateways SET is_enabled=$2 WHERE key=$1", [String(req.params.key), b.is_enabled]);
  await audit(pool, req, "gateway.toggle", "payment_gateways", String(req.params.key), before, b);
  res.json({ ok: true });
});

// ---------------------------------------------------- notification campaigns
adminRouter.get("/campaigns", requirePerm("notifications.send"), async (_req, res) => {
  res.json(await q("SELECT c.*, a.name AS created_by_name FROM notification_campaigns c LEFT JOIN admins a ON a.id=c.created_by ORDER BY c.created_at DESC LIMIT 200"));
});
const campaignSchema = z.object({
  audience: z.enum(["all_customers", "all_captains", "customers", "captains", "segment"]), target_ids: z.array(zId).max(5000).optional(),
  segment: z.object({ tier: z.string().optional(), has_subscription: z.boolean().optional(), inactive_days: z.coerce.number().int().optional(), min_orders: z.coerce.number().int().optional() }).optional(),
  title: t(2, 80), body: t(2, 500), link: z.string().max(200).optional(), scheduled_at: ts.nullable().optional(),
});
adminRouter.post("/campaigns/count", requirePerm("notifications.send"), async (req, res) => {
  const b = parse(campaignSchema.partial({ title: true, body: true }), req.body);
  res.json({ count: await countAudience({ audience: b.audience, target_ids: b.target_ids ?? [], segment: b.segment }) });
});
adminRouter.post("/campaigns", requirePerm("notifications.send"), async (req, res) => {
  const b = parse(campaignSchema, req.body);
  const c = await one(`INSERT INTO notification_campaigns(audience, target_ids, segment, title, body, data, scheduled_at, created_by)
                       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz, now()),$8) RETURNING *`,
    [b.audience, b.target_ids ?? [], b.segment ? JSON.stringify(b.segment) : null, b.title, b.body, JSON.stringify(b.link ? { link: b.link } : {}), b.scheduled_at ?? null, aid(req)]);
  await audit(pool, req, "campaign.create", "notification_campaigns", c.id, null, b);
  if (!b.scheduled_at || new Date(b.scheduled_at) <= new Date()) await sendCampaign(c.id);
  res.status(201).json(await one("SELECT * FROM notification_campaigns WHERE id=$1", [c.id]));
});
adminRouter.post("/campaigns/:id/cancel", requirePerm("notifications.send"), async (req, res) => {
  await q("UPDATE notification_campaigns SET status='cancelled' WHERE id=$1 AND status='scheduled'", [String(req.params.id)]);
  await audit(pool, req, "campaign.cancel", "notification_campaigns", String(req.params.id));
  res.json({ ok: true });
});

// ----------------------------------------------------------------- settings
adminRouter.get("/settings", async (_req, res) => res.json(await getSettings(pool)));
// Staff alerts on Telegram / email: what's set up, a test message, and finding the Telegram chats that wrote to the bot.
adminRouter.get("/alerts/status", requirePerm("settings.manage"), async (_req, res) => {
  res.json({ ...alertStatus(), replies: telegramWebhook(), events: ALERT_EVENTS, recent: await recentAlerts() });
});
adminRouter.post("/alerts/test", requirePerm("settings.manage"), async (req, res) => {
  const b = parse(z.object({ channel: z.enum(["telegram", "email"]) }), req.body);
  const ready = alertChannels();
  if (!ready[b.channel]) throw bad("not_configured", b.channel === "telegram" ? "ضيف TELEGRAM_BOT_TOKEN بـ Render أولاً" : "ضيف GMAIL_USER و GMAIL_APP_PASSWORD بـ Render أولاً");
  await forwardAlert("order_new", "رسالة تجربة من مركار ✅", "إذا وصلتك هاي الرسالة، فالإشعارات شغالة", {}, [b.channel]);
  const last = alertStatus().last[b.channel];
  if (!last?.ok) throw bad("send_failed", last?.error ? `ما وصلت: ${last.error}` : "ما وصلت — تأكد إن القناة مفعّلة وبيها محادثة أو إيميل");
  res.json({ ok: true });
});
/** Sends today's summary now, to see it before its hour comes. */
adminRouter.post("/alerts/summary", requirePerm("settings.manage"), async (_req, res) => {
  if (!telegramToken()) throw bad("not_configured", "ضيف TELEGRAM_BOT_TOKEN بـ Render أولاً");
  const since = Date.now(), s = await buildSummary("today");
  await forwardAlert("daily_summary", s.title, s.body, { url: "/admin/orders" }, ["telegram"]);
  const last = alertStatus().last.telegram;
  if (!last?.ok || new Date(last.at).getTime() < since) throw bad("send_failed", last && !last.ok ? `ما وصل: ${last.error}` : "ما وصل — تأكد إن التيليكرام مفعّل وبيه محادثة");
  res.json({ ok: true });
});
adminRouter.get("/alerts/telegram/chats", requirePerm("settings.manage"), async (_req, res) => {
  if (!telegramToken()) throw bad("not_configured", "ضيف TELEGRAM_BOT_TOKEN بـ Render أولاً");
  if (telegramWebhook()?.ok) { res.json(await knownTelegramChats()); return; } // the webhook collects them; getUpdates is off then
  const r = await fetch(`https://api.telegram.org/bot${telegramToken()}/getUpdates?limit=100&allowed_updates=%5B%22message%22%2C%22my_chat_member%22%2C%22channel_post%22%5D`,
    { signal: AbortSignal.timeout(10_000) }).then((x) => x.json()).catch(() => null) as any;
  if (!r?.ok) throw bad("telegram_error", r?.description ? `تيليكرام: ${r.description}` : "ما گدرنا نوصل لتيليكرام");
  const chats = new Map<string, { id: string; title: string; type: string }>();
  for (const u of r.result ?? []) {
    const c = u.message?.chat ?? u.my_chat_member?.chat ?? u.channel_post?.chat;
    if (c?.id) chats.set(String(c.id), { id: String(c.id), title: c.title ?? [c.first_name, c.last_name].filter(Boolean).join(" ") ?? c.username ?? "", type: c.type });
  }
  res.json([...chats.values()]);
});
adminRouter.get("/reminders/stats", requirePerm("settings.manage"), async (req, res) => {
  res.json(await reminderStats(Math.min(Math.max(Number(req.query.days) || 30, 1), 365)));
});
adminRouter.put("/settings/:key", requirePerm("settings.manage"), async (req, res) => {
  const current = await one("SELECT value FROM settings WHERE key=$1", [String(req.params.key)]);
  if (!current) throw notFound();
  const value = parse(z.record(z.string(), z.any()), req.body);
  // Keep the shape: only known keys, same primitive types.
  for (const [k, v] of Object.entries(value)) {
    if (!(k in current.value)) throw bad("unknown_setting", `إعداد غير معروف: ${k}`);
    if (typeof v !== typeof current.value[k]) throw bad("setting_type", `نوع القيمة غير صحيح: ${k}`);
  }
  const merged = { ...current.value, ...value };
  checkSetting(String(req.params.key), merged);
  await q("UPDATE settings SET value=$2, updated_at=now(), updated_by=$3 WHERE key=$1", [String(req.params.key), JSON.stringify(merged), aid(req)]);
  invalidateSettings();
  await audit(pool, req, "settings.update", "settings", String(req.params.key), current.value, merged);
  res.json(merged);
});

// -------------------------------------------------------------------- staff
adminRouter.get("/roles", async (_req, res) => res.json(await q("SELECT * FROM admin_roles ORDER BY id")));
export const ALL_PERMISSIONS = ["dashboard.view", "map.view", "orders.view", "orders.manage", "orders.refund", "customers.view", "customers.manage",
  "wallets.adjust", "captains.view", "captains.manage", "captains.finance", "rewards.manage", "zones.manage", "catalog.manage", "subscriptions.manage",
  "loyalty.manage", "payments.manage", "finance.view", "notifications.send", "content.manage", "settings.manage", "staff.manage", "audit.view", "companies.manage",
  "branches.manage", "branch.prices", "branch.statements"];
adminRouter.get("/permissions", (_req, res) => res.json(ALL_PERMISSIONS));
adminRouter.post("/roles", requirePerm("staff.manage"), async (req, res) => {
  const b = parse(z.object({ key: t(2, 40), name_ar: t(), name_en: t(), permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])) }), req.body);
  const r = await one("INSERT INTO admin_roles(key,name_ar,name_en,permissions) VALUES ($1,$2,$3,$4) RETURNING *", [b.key, b.name_ar, b.name_en, b.permissions]);
  await audit(pool, req, "role.create", "admin_roles", r.id, null, b);
  res.status(201).json(r);
});
adminRouter.put("/roles/:id", requirePerm("staff.manage"), async (req, res) => {
  const b = parse(z.object({ name_ar: t(), name_en: t(), permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])) }), req.body);
  const before = await one("SELECT * FROM admin_roles WHERE id=$1", [String(req.params.id)]);
  if (!before) throw notFound();
  if (before.key === "super_admin") throw bad("locked", "لا يمكن تعديل صلاحيات المدير العام");
  const r = await one("UPDATE admin_roles SET name_ar=$2, name_en=$3, permissions=$4 WHERE id=$1 RETURNING *", [String(req.params.id), b.name_ar, b.name_en, b.permissions]);
  await audit(pool, req, "role.update", "admin_roles", r.id, before, b);
  res.json(r);
});
/** Optional phone linking a staff account to the customer app ("" clears it). */
function staffPhone(input?: string): string | null {
  if (!input?.trim()) return null;
  const p = normalizeIraqiPhone(input);
  if (!p) throw bad("phone", "رقم الهاتف غير صحيح");
  return p;
}
const dupStaff = (e: any): never => {
  if (e.code === "23505") throw bad("duplicate", String(e.constraint ?? "").includes("phone") ? "رقم الهاتف مرتبط بحساب آخر" : "البريد مستخدم");
  throw e;
};
adminRouter.get("/staff", requirePerm("staff.manage"), async (_req, res) => {
  res.json(await q(`SELECT a.id, a.name, a.email, a.phone, a.is_active, a.last_login_at, a.created_at, a.role_id, r.name_ar AS role_name_ar,
                           a.branch_id, b.name_ar AS branch_name_ar
                      FROM admins a JOIN admin_roles r ON r.id=a.role_id LEFT JOIN branches b ON b.id=a.branch_id ORDER BY a.created_at`));
});
adminRouter.post("/staff", requirePerm("staff.manage"), async (req, res) => {
  const b = parse(z.object({ name: t(2, 80), email: z.string().email(), password: z.string().min(10).max(200), role_id: z.coerce.number().int(),
    phone: z.string().max(30).optional(), branch_id: z.coerce.number().int().positive().nullable().optional() }), req.body);
  const phone = staffPhone(b.phone);
  const a = await one("INSERT INTO admins(name,email,password_hash,role_id,phone,branch_id) VALUES ($1,lower($2),$3,$4,$5,$6) RETURNING id, name, email, phone, role_id, branch_id",
    [b.name, b.email, await hashPassword(b.password), b.role_id, phone, b.branch_id ?? null]).catch(dupStaff);
  await audit(pool, req, "staff.create", "admins", a.id, null, { name: b.name, email: b.email, role_id: b.role_id, phone });
  res.status(201).json(a);
});
adminRouter.put("/staff/:id", requirePerm("staff.manage"), async (req, res) => {
  const b = parse(z.object({ name: t(2, 80).optional(), role_id: z.coerce.number().int().optional(), is_active: z.boolean().optional(),
    password: z.string().min(10).max(200).optional(), phone: z.string().max(30).optional(),
    branch_id: z.coerce.number().int().positive().nullable().optional() }), req.body);
  if (String(req.params.id) === aid(req) && b.branch_id !== undefined) throw bad("self", "لا يمكنك تغيير فرعك بنفسك");
  if (String(req.params.id) === aid(req) && (b.is_active === false || b.role_id)) throw bad("self", "لا يمكنك تعطيل حسابك أو تغيير دورك بنفسك");
  const before = await one("SELECT id, name, role_id, is_active, phone, branch_id FROM admins WHERE id=$1", [String(req.params.id)]);
  if (!before) throw notFound();
  const phone = b.phone === undefined ? before.phone : staffPhone(b.phone);
  await q(`UPDATE admins SET name=COALESCE($2,name), role_id=COALESCE($3,role_id), is_active=COALESCE($4,is_active),
                  password_hash=COALESCE($5,password_hash), phone=$6, branch_id = CASE WHEN $7 THEN $8::int ELSE branch_id END WHERE id=$1`,
    [String(req.params.id), b.name ?? null, b.role_id ?? null, b.is_active ?? null, b.password ? await hashPassword(b.password) : null, phone,
      b.branch_id !== undefined, b.branch_id ?? null]).catch(dupStaff);
  // Moving an account between branches (or to the head office) signs it out, so its next session has the new scope.
  if (b.is_active === false || b.password || (b.branch_id !== undefined && (b.branch_id ?? null) !== before.branch_id)) await q("UPDATE sessions SET revoked_at=now() WHERE subject_type='admin' AND subject_id=$1 AND revoked_at IS NULL", [String(req.params.id)]);
  await audit(pool, req, "staff.update", "admins", String(req.params.id), before, { ...b, password: b.password ? "••••" : undefined });
  res.json({ ok: true });
});
adminRouter.get("/audit", requirePerm("audit.view"), async (req, res) => {
  const { limit, offset } = page(req, 200);
  res.json(await q(`SELECT l.*, a.name AS admin_name FROM audit_log l LEFT JOIN admins a ON a.id=l.admin_id
                     WHERE ($1::text IS NULL OR l.entity=$1) AND ($2::text IS NULL OR l.entity_id=$2)
                     ORDER BY l.id DESC LIMIT ${limit} OFFSET ${offset}`, [req.query.entity ? String(req.query.entity) : null, req.query.entity_id ? String(req.query.entity_id) : null]));
});

/** Suspicious activity (failed staff logins, wrong codes, refused permissions, rate limits, forged payments) and a 24-hour summary. */
adminRouter.get("/security-events", requirePerm("audit.view"), async (req, res) => {
  const { limit, offset } = page(req, 200);
  const kind = req.query.kind ? String(req.query.kind) : null;
  const [events, summary] = await Promise.all([
    q(`SELECT id, kind, ip, subject, path, detail, created_at FROM security_events WHERE ($1::text IS NULL OR kind=$1)
        ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`, [kind]),
    q(`SELECT kind, count(*)::int n, count(DISTINCT ip)::int ips FROM security_events WHERE created_at > now() - interval '24 hours' GROUP BY kind ORDER BY n DESC`),
  ]);
  res.json({ events, summary, kinds: Object.fromEntries(Object.entries(SECURITY_KINDS).map(([k, v]) => [k, v.ar])) });
});

/** Range checks for settings whose wrong value would break operations. */
function checkSetting(key: string, v: any) {
  const num = (k: string, min: number, max: number, label: string) => {
    if (typeof v[k] !== "number" || !Number.isFinite(v[k]) || v[k] < min || v[k] > max) throw bad("setting_range", `${label}: من ${min} إلى ${max}`);
  };
  if (key === "dispatch") {
    if (!["nearest", "zone_pool"].includes(v.mode)) throw bad("setting_range", "طريقة التوزيع غير معروفة");
    num("offer_timeout_sec", 10, 600, "مدة قبول الطلب (ثانية)");
  }
  if (key === "wheel") num("expiry_days", 1, 90, "صلاحية جوائز العجلة (يوم)");
  if (key === "photos") num("retention_days", 0, 3650, "مدة حفظ الصور (يوم، 0 = دائماً)");
  if (key === "two_captains") num("helper_share_percent", 0, 100, "نصيب الكابتن الثاني (%)");
  if (key === "family") {
    num("max_cars", 2, 20, "أكثر عدد سيارات بالطلب");
    num("max_captains", 1, 10, "أكثر عدد كباتن بالطلب");
    const fees = v.captain_fees;
    if (!Array.isArray(fees) || fees.length > 10 || fees.some((x: unknown) => typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1_000_000))
      throw bad("setting_range", "سعر كل كابتن: رقم من 0 إلى 1,000,000");
    v.captain_fees = fees.map((x: number) => Math.round(x));
  }
  if (key === "alerts") {
    num("rejects_count", 2, 50, "عدد الرفض اللي يطلع تنبيه"); num("rejects_window_min", 5, 1440, "خلال كم دقيقة"); num("summary_hour", 0, 23, "ساعة الملخص اليومي");
    if (String(v.telegram_chats).length > 500 || String(v.email_to).length > 500) throw bad("setting_range", "القائمة طويلة");
    const mails = String(v.email_to).split(/[\s,;،]+/).filter(Boolean);
    if (mails.some((m) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) || mails.length > 10) throw bad("setting_range", "اكتب إيميلات صحيحة (لحد 10) وافصل بينهن بفارزة");
    const chats = String(v.telegram_chats).split(/[\s,;،]+/).filter(Boolean);
    if (chats.some((c) => !/^(-?\d{3,20}|@[A-Za-z0-9_]{4,64})$/.test(c)) || chats.length > 10) throw bad("setting_range", "رقم محادثة تيليكرام غير صحيح");
    const ev: Record<string, { telegram: boolean; email: boolean }> = {};
    for (const [k, x] of Object.entries(v.events ?? {})) {
      if (!ALERT_EVENTS.some((e) => e.key === k)) continue;
      ev[k] = { telegram: !!(x as any)?.telegram, email: !!(x as any)?.email };
    }
    v.events = ev;
  }
  if (key === "reminders") {
    num("min_days", 1, 60, "أقل مدة بين الغسلات (يوم)"); num("max_days", 2, 120, "أكثر مدة بين الغسلات (يوم)");
    num("default_days", 1, 120, "المدة الافتراضية (يوم)"); num("hour_from", 0, 23, "يبدأ الإرسال الساعة"); num("hour_to", 1, 24, "ينتهي الإرسال الساعة");
    if (v.min_days > v.max_days) throw bad("setting_range", "أقل مدة لازم تكون أصغر من أكثر مدة");
    if (v.hour_from >= v.hour_to) throw bad("setting_range", "ساعة البداية لازم تكون قبل ساعة النهاية");
    for (const k of ["title_ar", "body_ar", "title_en", "body_en"]) if (typeof v[k] !== "string" || !v[k].trim() || v[k].length > 200) throw bad("setting_range", "نص الإشعار: من 1 إلى 200 حرف");
  }
  if (key === "stamps") { num("washes_needed", 1, 20, "عدد الغسلات للحصول على غسلة مجانية"); num("expiry_days", 1, 365, "صلاحية الغسلة المجانية (يوم)"); }
  if (key === "vehicle_fields") {
    for (const k of Object.keys(v)) {
      if (!(VEHICLE_FIELDS as readonly string[]).includes(k)) throw bad("setting_range", `حقل غير معروف: ${k}`);
      const f = v[k];
      if (typeof f?.show !== "boolean" || typeof f?.required !== "boolean") throw bad("setting_range", "قيمة غير صحيحة");
      if (f.required && !f.show) f.required = false;   // a hidden field can't be required
    }
  }
  if (key === "captain_documents") {
    const docs = v.docs;
    if (!Array.isArray(docs) || docs.length > 20) throw bad("setting_range", "قائمة المستمسكات غير صحيحة (20 كحد أقصى)");
    const seen = new Set<string>();
    for (const d of docs) {
      if (typeof d?.key !== "string" || !/^[a-z0-9_]{2,40}$/.test(d.key)) throw bad("setting_range", "معرّف المستمسك: حروف إنكليزية صغيرة وأرقام و _ فقط");
      if (seen.has(d.key)) throw bad("setting_range", `المستمسك مكرر: ${d.key}`);
      seen.add(d.key);
      if (typeof d.ar !== "string" || !d.ar.trim() || d.ar.length > 80 || (d.en != null && String(d.en).length > 80)) throw bad("setting_range", "اسم المستمسك مطلوب (80 حرف كحد أقصى)");
      d.ar = d.ar.trim(); d.en = String(d.en ?? "").trim() || d.ar; d.required = !!d.required; d.selfie = !!d.selfie;
    }
  }
  if (key === "order_note" && (String(v.text_ar ?? "").length > 300 || String(v.text_en ?? "").length > 300)) throw bad("setting_range", "الملاحظة لازم تكون أقل من 300 حرف");
  if (key === "welcome_offer") {
    v.code = String(v.code ?? "").trim().toUpperCase();
    if (v.enabled && !v.code) throw bad("setting_range", "اكتب كود الخصم اللي يطلع بالنافذة");
    for (const k of ["title_ar", "title_en"]) if (String(v[k] ?? "").length > 60) throw bad("setting_range", "العنوان لازم يكون أقل من 60 حرف");
    for (const k of ["text_ar", "text_en"]) if (String(v[k] ?? "").length > 200) throw bad("setting_range", "النص لازم يكون أقل من 200 حرف");
  }
  if (key === "home_hero") {
    const words = (x: any) => { for (const k of ["title_ar", "title_en", "subtitle_ar", "subtitle_en"]) if (x[k] != null && (typeof x[k] !== "string" || x[k].length > 80)) throw bad("setting_range", "النص لازم يكون أقل من 80 حرف"); };
    const picture = (u: unknown) => typeof u === "string" && (/^\/(uploads\/public\/images|img)\/[\w-]+\.(jpe?g|png|webp)$/.test(u) || /^https:\/\/\S+$/.test(u));
    if (v.image_url && !picture(v.image_url)) throw bad("setting_range", "رابط الصورة غير صحيح");
    words(v);
    if (v.seconds != null && (!Number.isFinite(v.seconds) || v.seconds < 3 || v.seconds > 30)) throw bad("setting_range", "مدة الصورة لازم تكون من 3 إلى 30 ثانية");
    if (v.slides != null) {
      if (!Array.isArray(v.slides) || v.slides.length > 7) throw bad("setting_range", "8 صور كحد أقصى");
      v.slides = v.slides.map((x: any) => {
        if (!picture(x?.image_url)) throw bad("setting_range", "كل صورة إضافية لازم ترفع إلها صورة");
        words(x);
        if (x.link && !/^\/[a-z][\w/-]{0,60}$/.test(x.link)) throw bad("setting_range", "رابط الصورة غير صحيح");
        return { image_url: x.image_url, title_ar: x.title_ar ?? "", title_en: x.title_en ?? "", subtitle_ar: x.subtitle_ar ?? "", subtitle_en: x.subtitle_en ?? "", link: x.link || "/order" };
      });
    }
  }
  if (key === "store") for (const [k, u] of Object.entries(v)) {
    if (typeof u !== "string" || (u.trim() && !/^https:\/\/(apps\.apple\.com|play\.google\.com)\/\S+$/.test(u.trim()))) throw bad("setting_range", `رابط المتجر لازم يبدي بـ https://apps.apple.com أو https://play.google.com (${k})`);
    v[k] = u.trim();
  }
  if (key === "companies" && typeof v.auto_invoice !== "boolean") throw bad("setting_range", "الفوترة الشهرية: تشغيل أو إيقاف");
  if (key === "booking") {
    num("days_ahead", 0, 60, "أيام الحجز المسبق"); num("slot_min", 10, 240, "طول الفترة (دقيقة)"); num("lead_min", 0, 1440, "أقل مدة قبل الموعد");
    num("buffer_min", 0, 120, "استراحة الكابتن بين الطلبات"); num("start_lead_min", 5, 240, "بدء التوجه قبل الموعد");
    const t = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (v.zone_min && (typeof v.zone_min !== "object" || Object.values(v.zone_min).some((n: any) => typeof n !== "number" || n < 0 || n > 500))) throw bad("setting_range", "عدد الكباتن المطلوب لكل منطقة غير صحيح");
    if ((v.break_from || v.break_to) && !(t.test(v.break_from) && t.test(v.break_to))) throw bad("setting_range", "وقت الاستراحة بصيغة 13:00");
    for (const ranges of Object.values(v.hours ?? {}) as any[]) {
      if (!Array.isArray(ranges) || ranges.some((r) => !Array.isArray(r) || !t.test(r[0]) || !t.test(r[1]))) throw bad("setting_range", "ساعات العمل بصيغة 08:00 – 20:00");
    }
  }
}
