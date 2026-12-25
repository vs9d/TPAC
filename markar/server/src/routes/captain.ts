import { syncCaptainBranch } from "../services/branches.js";
import { Router } from "express";
import { one, pool, q, tx } from "../db/pool.js";
import { unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { config } from "../config.js";
import { requireAuth } from "../lib/auth.js";
import { bad, notFound } from "../lib/errors.js";
import { uploader, verifyUpload } from "../lib/http.js";
import { getSettings } from "../lib/settings.js";
import { parse, z, zLat, zLng } from "../lib/validate.js";
import { requestWithdrawal } from "../services/captainFinance.js";
import { setOnline, updateLocation } from "../services/captains.js";
import { acceptFromPool, acceptOffer, declineOffer, poolFor } from "../services/dispatch.js";
import { addDays, captainSchedule, todayLocal } from "../services/booking.js";
import { orderPhotos } from "../services/media.js";
import { chatRouter } from "../services/chat.js";
import { conflict, forbidden } from "../lib/errors.js";
import { captainAcc, captainBalances, statement } from "../services/ledger.js";
import { notifyAdmins } from "../services/notify.js";
import { forAudience, loadOrder, orderEvents } from "../services/orderView.js";
import { advanceOrder, completeOrder, reportIssue } from "../services/orders.js";
import { route } from "../services/routing.js";
import { acceptHelp, dropSecondCaptain, helperRequestsFor } from "../services/helpers.js";
import { captainStats } from "../services/stats.js";
import { captainThanks, markThanksSeen } from "../services/thanks.js";

export const captainRouter = Router();
captainRouter.use(requireAuth("captain"));
const cid = (req: any) => req.auth.id as string;

async function profile(id: string) {
  const c = await one(
    `SELECT id, phone, name, photo_url, status, status_reason, vehicle, national_id, rating_avg, rating_count, schedule, is_online, online_since,
            lat, lng, location_at, created_at, commission_type, commission_value FROM captains WHERE id=$1`, [id]);
  const [docs, zones, balances] = await Promise.all([
    q("SELECT id, kind, status, note, uploaded_at, reviewed_at FROM captain_documents WHERE captain_id=$1 ORDER BY uploaded_at DESC", [id]),
    q("SELECT z.id, z.name_ar, z.name_en FROM captain_zones cz JOIN zones z ON z.id=cz.zone_id WHERE cz.captain_id=$1", [id]),
    captainBalances(pool, id),
  ]);
  const s = await getSettings();
  return { ...c, documents: docs, zones, balances,
    commission: c.commission_type ? { type: c.commission_type, value: Number(c.commission_value) } : s.commission };
}

captainRouter.get("/me", async (req, res) => res.json(await profile(cid(req))));

captainRouter.patch("/me", async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(2).max(80).optional(), nationalId: z.string().trim().max(30).optional(),
    vehicle: z.object({ kind: z.string().max(30).optional(), make: z.string().max(40).optional(), model: z.string().max(40).optional(),
      plate: z.string().max(20).optional(), color: z.string().max(30).optional() }).optional(),
    zoneIds: z.array(z.coerce.number().int()).max(20).optional() }), req.body);
  const me = await one("SELECT status FROM captains WHERE id=$1", [cid(req)]);
  // Work areas are chosen while registering; afterwards the operator manages them.
  if (b.zoneIds) {
    if (me.status === "active") throw bad("locked", "لتغيير مناطق العمل تواصل مع الدعم");
    await q("DELETE FROM captain_zones WHERE captain_id=$1", [cid(req)]);
    if (b.zoneIds.length) await q(`INSERT INTO captain_zones(captain_id, zone_id) SELECT $1, z.id FROM zones z WHERE z.id = ANY($2::int[]) AND z.is_active ON CONFLICT DO NOTHING`, [cid(req), b.zoneIds]);
    await q("UPDATE captains SET requested_zone_ids=$2 WHERE id=$1", [cid(req), b.zoneIds]);
    // The branch of the chosen areas reviews the application.
    await syncCaptainBranch(pool, cid(req));
  }
  // Identity fields are locked once approved; changes then go through the admin.
  if (me.status === "active" && (b.nationalId || b.name)) throw bad("locked", "لتعديل الاسم أو الهوية تواصل مع الدعم");
  await q(`UPDATE captains SET name=COALESCE($2,name), national_id=COALESCE($3,national_id), vehicle = vehicle || COALESCE($4::jsonb, '{}'::jsonb) WHERE id=$1`,
    [cid(req), b.name ?? null, b.nationalId ?? null, b.vehicle ? JSON.stringify(b.vehicle) : null]);
  res.json(await profile(cid(req)));
});

/**
 * Deletes the captain's account: personal data, documents and location history are erased and the phone
 * number is freed; past orders and money records stay for accounting, unnamed. Refused while the captain
 * has a job or an appointment, or money left to settle, so nothing is lost.
 */
captainRouter.post("/me/delete", async (req, res) => {
  const id = cid(req);
  const files = await tx(async (c) => {
    const k = await one("SELECT id FROM captains WHERE id=$1 AND status<>'deleted' FOR UPDATE", [id], c);
    if (!k) throw notFound();
    const busy = await one(
      `SELECT 1 FROM orders WHERE captain_id=$1 AND status NOT IN ('completed','closed','cancelled')
       UNION ALL
       SELECT 1 FROM captain_bookings b JOIN orders o ON o.id=b.order_id
        WHERE b.captain_id=$1 AND upper(b.during) > now() AND o.status NOT IN ('completed','closed','cancelled')
       LIMIT 1`, [id], c);
    if (busy) throw bad("active_order", "لديك طلب أو موعد قادم. يمكنك حذف الحساب بعد انتهائه أو نقله لكابتن آخر.");
    const bal = await captainBalances(c, id);
    if (bal.available || bal.pending || bal.withdrawal_hold)
      throw bad("balance_not_settled", "لديك رصيد لم تتم تسويته بعد. اسحب رصيدك أو سوِّ المبلغ مع فريق مركار، ثم احذف الحساب.");
    const docs = await q<{ file_path: string }>("DELETE FROM captain_documents WHERE captain_id=$1 RETURNING file_path", [id], c);
    await q(`UPDATE captains SET status='deleted', deleted_at=now(), phone='deleted:' || id::text, name='', photo_url=NULL,
                    national_id=NULL, vehicle='{}', is_online=false, online_since=NULL, lat=NULL, lng=NULL, heading=NULL,
                    speed=NULL, accuracy=NULL, location_at=NULL WHERE id=$1`, [id], c);
    await q("UPDATE captain_shifts SET ended_at=now() WHERE captain_id=$1 AND ended_at IS NULL", [id], c);
    await q("DELETE FROM captain_zones WHERE captain_id=$1", [id], c);
    await q("DELETE FROM captain_location_history WHERE captain_id=$1", [id], c);
    await q("DELETE FROM push_subscriptions WHERE subject_type='captain' AND subject_id=$1", [id], c);
    await q("DELETE FROM native_push_tokens WHERE subject_type='captain' AND subject_id=$1", [id], c);
    await q("UPDATE sessions SET revoked_at=now() WHERE subject_type='captain' AND subject_id=$1 AND revoked_at IS NULL", [id], c);
    return docs.map((d) => d.file_path);
  });
  // Document scans are removed from disk once the account is gone (best effort).
  await Promise.all(files.map((f) => unlink(resolve(join(config.uploadDir, "private", f))).catch(() => {})));
  res.json({ ok: true });
});

captainRouter.post("/me/photo", uploader("public").single("file"), async (req, res) => {
  if (!req.file) throw bad("file_required", "اختر صورة");
  await verifyUpload(req.file, ["image"], "اختر صورة (JPG أو PNG)");
  await q("UPDATE captains SET photo_url=$2 WHERE id=$1", [cid(req), `/uploads/public/${req.file.filename}`]);
  res.json(await profile(cid(req)));
});

captainRouter.post("/documents", uploader("private").single("file"), async (req, res) => {
  // The documents the operator asks for (Settings → «مستمسكات الكابتن»), plus the older kinds still on file.
  const allowed = [...((await getSettings()).captain_documents?.docs ?? []).map((d) => d.key), "national_id", "driving_license", "vehicle_registration", "photo", "other"];
  const kind = String(req.body?.kind ?? "");
  if (!allowed.includes(kind)) throw bad("document_kind", "نوع المستمسك غير معروف");
  if (!req.file) throw bad("file_required", "اختر ملفاً");
  await verifyUpload(req.file, ["image", "pdf"], "يُسمح بالصور و PDF فقط");
  const d = await one(`INSERT INTO captain_documents(captain_id, kind, file_path, mime) VALUES ($1,$2,$3,$4) RETURNING id, kind, status, uploaded_at`,
    [cid(req), kind, req.file.filename, req.file.mimetype]);
  await notifyAdmins("captain_document", "مستند جديد بانتظار المراجعة", kind, { captain_id: cid(req) });
  res.status(201).json(d);
});

// ------------------------------------------------------------ availability
const fixSchema = z.object({ lat: zLat, lng: zLng, heading: z.number().nullable().optional(), speed: z.number().nullable().optional(),
  accuracy: z.number().nullable().optional(), at: z.number().nullable().optional() });

captainRouter.post("/availability", async (req, res) => {
  const b = parse(z.object({ online: z.boolean(), location: fixSchema.optional() }), req.body);
  res.json(await setOnline(cid(req), b.online, b.location));
});

/** HTTP fallback for location (sockets are primary). Accepts a batch queued while offline, oldest first. */
captainRouter.post("/location", async (req, res) => {
  const fixes = parse(z.array(fixSchema).min(1).max(50), Array.isArray(req.body) ? req.body : [req.body]);
  let last: unknown = null;
  for (const f of fixes) last = await updateLocation(cid(req), f);
  res.json(last);
});

captainRouter.get("/current", async (req, res) => {
  const active = await one(`SELECT id, CASE WHEN captain_id=$1 THEN 'main' ELSE 'helper' END AS role FROM orders
                             WHERE (captain_id=$1 OR helper_id=$1) AND status IN ('accepted','en_route','arrived','washing')
                             ORDER BY (captain_id=$1) DESC LIMIT 1`, [cid(req)]);
  const offer = await one(
    `SELECT f.id, f.order_id, f.expires_at, f.distance_m, f.eta_seconds, EXTRACT(epoch FROM (f.expires_at - f.created_at))::int AS timeout_sec
       FROM dispatch_offers f WHERE f.captain_id=$1 AND f.status='pending' AND f.expires_at > now()`, [cid(req)]);
  res.json({
    order: active ? { ...forAudience(await loadOrder(pool, active.id), "captain"), role: active.role } : null,
    offer: offer ? { offer, order: { ...forAudience(await loadOrder(pool, offer.order_id), "captain"), customer_phone: null } } : null,
  });
});

captainRouter.post("/offers/:id/accept", async (req, res) => {
  const orderId = await acceptOffer(cid(req), String(req.params.id));
  res.json(forAudience(await loadOrder(pool, orderId), "captain"));
});
captainRouter.post("/offers/:id/decline", async (req, res) => {
  await declineOffer(cid(req), String(req.params.id), typeof req.body?.reason === "string" ? req.body.reason.slice(0, 100) : undefined);
  res.json({ ok: true });
});

const steps = { "en-route": "en_route", arrive: "arrived", start: "washing" } as const;
for (const [path, to] of Object.entries(steps)) {
  captainRouter.post(`/orders/:id/${path}`, async (req, res) => {
    await advanceOrder(cid(req), String(req.params.id), to);
    res.json(forAudience(await loadOrder(pool, String(req.params.id)), "captain"));
  });
}
captainRouter.post("/orders/:id/complete", async (req, res) => {
  await completeOrder(cid(req), String(req.params.id));
  res.json(forAudience(await loadOrder(pool, String(req.params.id)), "captain"));
});
// VIP «كابتن ثاني»: requests to help, joining one, and going ahead alone.
captainRouter.get("/helper-requests", async (req, res) => { res.json(await helperRequestsFor(cid(req))); });
captainRouter.post("/orders/:id/help", async (req, res) => {
  await acceptHelp(cid(req), String(req.params.id));
  res.json({ ...forAudience(await loadOrder(pool, String(req.params.id)), "captain"), role: "helper" });
});
captainRouter.post("/orders/:id/solo", async (req, res) => {
  await dropSecondCaptain(String(req.params.id), { type: "captain", id: cid(req) });
  res.json(forAudience(await loadOrder(pool, String(req.params.id)), "captain"));
});
captainRouter.post("/orders/:id/issue", async (req, res) => {
  const b = parse(z.object({ text: z.string().trim().min(3).max(300) }), req.body);
  await reportIssue({ type: "captain", id: cid(req) }, String(req.params.id), b.text);
  res.json({ ok: true });
});

captainRouter.get("/orders", async (req, res) => {
  res.json(await q(
    `SELECT o.id, o.order_no, o.status, o.total, o.payment_method,
            CASE WHEN o.captain_id=$1 THEN o.captain_earning ELSE o.helper_earning END AS captain_earning,
            CASE WHEN o.captain_id=$1 THEN 'main' ELSE 'helper' END AS role, o.created_at, o.accepted_at, o.closed_at, o.rating,
            o.vehicle_snapshot, s.name_ar AS service_name_ar, s.name_en AS service_name_en, o.address_text
       FROM orders o JOIN services s ON s.id=o.service_id WHERE o.captain_id=$1 OR o.helper_id=$1 ORDER BY o.accepted_at DESC NULLS LAST LIMIT 200`, [cid(req)]));
});
captainRouter.use("/orders/:id/messages", chatRouter("captain"));

captainRouter.get("/orders/:id", async (req, res) => {
  const o = await loadOrder(pool, String(req.params.id));
  if (!o || (o.captain_id !== cid(req) && o.helper_id !== cid(req))) throw notFound();
  res.json({ order: { ...forAudience(o, "captain"), role: o.captain_id === cid(req) ? "main" : "helper" }, events: await orderEvents(pool, o.id), photos: await orderPhotos(pool, o, "captain") });
});

/** Optional photos of the car before and after the wash (the operator can switch this off). */
captainRouter.post("/orders/:id/photos", uploader("private").single("file"), async (req, res) => {
  const kind = parse(z.enum(["before", "after"]), req.body?.kind);
  if (!req.file) throw bad("file_required", "التقط صورة");
  await verifyUpload(req.file, ["image"], "يُسمح بالصور فقط");
  const s = await getSettings();
  if (!s.photos.enabled) throw forbidden("تصوير السيارة غير مفعّل");
  const o = await one("SELECT id, captain_id, status, completed_at FROM orders WHERE id=$1", [String(req.params.id)]);
  if (!o || o.captain_id !== cid(req)) throw notFound();
  const okStatus = kind === "before" ? ["arrived", "washing"] : ["washing", "completed", "closed"];
  if (!okStatus.includes(o.status) || (o.status === "closed" && o.completed_at && Date.now() - new Date(o.completed_at).getTime() > 3 * 3600_000)) {
    throw conflict("photo_not_allowed", kind === "before" ? "صورة «قبل» تُلتقط بعد الوصول وقبل الغسيل" : "صورة «بعد» تُلتقط عند انتهاء الغسيل");
  }
  const n = await one<{ n: number }>("SELECT count(*)::int n FROM order_photos WHERE order_id=$1 AND kind=$2", [o.id, kind]);
  if ((n?.n ?? 0) >= 6) throw bad("too_many_photos", "الحد الأقصى 6 صور لكل مرحلة");
  await q("INSERT INTO order_photos(order_id, kind, file_path, mime, captain_id) VALUES ($1,$2,$3,$4,$5)", [o.id, kind, req.file.filename, req.file.mimetype, cid(req)]);
  res.status(201).json(await orderPhotos(pool, o, "captain"));
});

/** «جدولي»: the captain's appointments and jobs, day by day. */
captainRouter.get("/schedule", async (req, res) => {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from ?? "")) ? String(req.query.from) : todayLocal();
  const days = Math.min(31, Math.max(1, Number(req.query.days ?? 7)));
  res.json(await captainSchedule(cid(req), from < addDays(todayLocal(), -60) ? todayLocal() : from, days));
});

/** Zone pool: open orders in the captain's area that anyone there may take. */
captainRouter.get("/pool", async (req, res) => res.json(await poolFor(cid(req))));
captainRouter.post("/pool/:orderId/accept", async (req, res) => {
  const me = await one("SELECT status, is_online FROM captains WHERE id=$1", [cid(req)]);
  if (me?.status !== "active" || !me.is_online) throw conflict("not_online", "كن متاحاً لاستقبال الطلبات أولاً");
  const id = await acceptFromPool(cid(req), String(req.params.orderId));
  res.json(forAudience(await loadOrder(pool, id), "captain"));
});
captainRouter.get("/orders/:id/route", async (req, res) => {
  const o = await loadOrder(pool, String(req.params.id));
  if (!o || o.captain_id !== cid(req)) throw notFound();
  const me = await one("SELECT lat, lng FROM captains WHERE id=$1", [cid(req)]);
  if (me?.lat == null) return res.json(null);
  res.json(await route({ lat: me.lat, lng: me.lng }, { lat: o.lat, lng: o.lng }, true));
});

captainRouter.get("/stats", async (req, res) => res.json(await captainStats(cid(req))));

captainRouter.get("/thanks", async (req, res) => res.json(await captainThanks(cid(req))));
captainRouter.post("/thanks/seen", async (req, res) => { await markThanksSeen(cid(req)); res.json({ ok: true }); });

captainRouter.get("/wallet", async (req, res) => {
  const [balances, entries, withdrawals, earnings] = await Promise.all([
    captainBalances(pool, cid(req)),
    (async () => {
      const ids = await Promise.all((["available", "pending", "withdrawal_hold"] as const).map((k) => captainAcc(pool, cid(req), k)));
      const all = (await Promise.all(ids.map((id, i) => statement(pool, id, 60).then((rows) => rows.map((r: any) => ({ ...r, bucket: ["available", "pending", "withdrawal_hold"][i] }))))))
        .flat().sort((a: any, b: any) => b.id - a.id);
      return all.slice(0, 100);
    })(),
    q("SELECT * FROM withdrawals WHERE captain_id=$1 ORDER BY requested_at DESC LIMIT 50", [cid(req)]),
    one(`SELECT COALESCE(sum(captain_earning),0)::bigint AS total_earnings, COALESCE(sum(commission),0)::bigint AS total_commission,
                (SELECT COALESCE(sum(amount),0)::bigint FROM captain_reward_grants WHERE captain_id=$1) AS total_rewards
           FROM orders WHERE captain_id=$1 AND status='closed'`, [cid(req)]),
  ]);
  const s = await getSettings();
  res.json({ balances, entries, withdrawals, totals: earnings, min_withdrawal: s.captain_wallet.min_withdrawal });
});
captainRouter.post("/withdrawals", async (req, res) => {
  const b = parse(z.object({ amount: z.coerce.number().int(), method: z.string(), details: z.record(z.string(), z.any()).optional() }), req.body);
  res.status(201).json(await requestWithdrawal(cid(req), b.amount, b.method, b.details ?? {}));
});

captainRouter.get("/rewards", async (req, res) => {
  const [rules, grants] = await Promise.all([
    q("SELECT id, name_ar, name_en, kind, period, threshold, min_orders, amount, starts_at, ends_at FROM captain_reward_rules WHERE is_active ORDER BY amount DESC"),
    q("SELECT g.*, r.name_ar, r.name_en FROM captain_reward_grants g LEFT JOIN captain_reward_rules r ON r.id=g.rule_id WHERE g.captain_id=$1 ORDER BY g.created_at DESC LIMIT 100", [cid(req)]),
  ]);
  res.json({ rules, grants });
});
