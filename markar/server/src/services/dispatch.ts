import { checkCaptainRejects } from "./alerts.js";
import { one, pool, q, tx, type Db } from "../db/pool.js";
import { conflict } from "../lib/errors.js";
import { radiusBox } from "../lib/geo.js";
import { getSettings } from "../lib/settings.js";
import { withinHours } from "../lib/time.js";
import { emit, getIo, rooms, emitStaff } from "../realtime/bus.js";
import { Effects, notify, notifyAdmins } from "./notify.js";
import { addEvent, broadcastOrder, forAudience, loadOrder } from "./orderView.js";
import { durationsTo, estimate } from "./routing.js";
import { holdOnDemand } from "./booking.js";

type Candidate = { id: string; name: string; lat: number; lng: number; distance_m: number; schedule: any; rank_s?: number };

/**
 * Eligible captains for an order, nearest first: online, approved, fresh GPS fix, inside the search radius,
 * not on a job, not holding another offer, not already tried in this dispatch round, allowed in the order's
 * zone, and (for cash jobs) not over the cash-debt limit.
 */
export async function findCandidates(db: Db, order: any, limit = 8, pool = false): Promise<Candidate[]> {
  const s = await getSettings(db);
  const radiusM = s.dispatch.search_radius_km * 1000;
  const box = radiusBox({ lat: order.lat, lng: order.lng }, radiusM);
  const rows = await q<Candidate>(
    `SELECT c.id, c.name, c.lat, c.lng, c.schedule, haversine_m(c.lat, c.lng, $1, $2) AS distance_m
       FROM captains c
      WHERE c.status = 'active' AND c.is_online
        AND c.location_at > now() - make_interval(secs => $3::int)
        AND c.lat BETWEEN $4 AND $5 AND c.lng BETWEEN $6 AND $7
        AND haversine_m(c.lat, c.lng, $1, $2) <= $8::float8
        AND NOT (c.id = ANY($11::uuid[]))
        AND c.branch_id IS NOT DISTINCT FROM (SELECT branch_id FROM orders WHERE id = $9)
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE (o.captain_id = c.id OR o.helper_id = c.id) AND o.status IN ('accepted','en_route','arrived','washing'))
        AND ($16::boolean OR NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.captain_id = c.id AND f.status = 'pending'))
        -- an appointment coming up soon keeps the captain free for it
        AND NOT EXISTS (SELECT 1 FROM captain_bookings b JOIN orders bo ON bo.id = b.order_id
                         WHERE b.captain_id = c.id AND bo.status = 'scheduled' AND bo.id <> $9
                           AND b.during && tstzrange(now(), now() + make_interval(mins => $17)))
        AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id = $9 AND f.captain_id = c.id AND f.round = $10)
        -- family order: a captain still busy with another lane's cars is not this lane's captain
        AND ($18::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM orders g WHERE g.group_id = $18 AND g.id <> $9 AND g.group_lane IS DISTINCT FROM $19::smallint
                                                AND g.captain_id = c.id AND g.status NOT IN ('completed','closed','cancelled')))
        AND ($12::int IS NULL
             OR NOT EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id = c.id)
             OR EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id = c.id AND cz.zone_id = $12))
        AND ($13::text <> 'cash' OR COALESCE((SELECT balance FROM ledger_accounts a
                                         WHERE a.owner_type='captain' AND a.owner_id=c.id AND a.kind='available'), 0) > -($14::bigint))
      ORDER BY distance_m ASC
      LIMIT $15`,
    [order.lat, order.lng, s.dispatch.location_fresh_sec, box.minLat, box.maxLat, box.minLng, box.maxLng, radiusM,
      order.id, order.dispatch_round, order.excluded_captains ?? [], order.zone_id, order.payment_method,
      s.captain_wallet.max_cash_debt, limit, pool, (order.duration_min ?? 45) + 45, order.group_id ?? null, order.group_lane ?? null], db);
  return s.captain.enforce_schedule ? rows.filter((c) => withinHours(c.schedule)) : rows;
}

/** Re-ranks the closest few by road travel time when a routing engine is reachable. */
async function rankByRoad(order: any, cands: Candidate[], useRoad: boolean): Promise<Candidate[]> {
  const dest = { lat: order.lat, lng: order.lng };
  const est = (c: Candidate) => ({ ...c, rank_s: estimate({ lat: c.lat, lng: c.lng }, dest).durationS });
  // Every offer carries an ETA: road time (OSRM) for the closest few when enabled, otherwise the speed-model estimate.
  if (!useRoad || cands.length === 0) return cands.map(est);
  const top = cands.slice(0, 5);
  const d = await durationsTo(top.map((c) => ({ lat: c.lat, lng: c.lng })), dest);
  const ranked = top.map((c, i) => ({ ...c, rank_s: d[i].durationS })).sort((a, b) => a.rank_s! - b.rank_s!);
  return [...ranked, ...cands.slice(5).map(est)];
}

/**
 * Offers a searching order to the nearest eligible captain. Safe to call repeatedly and concurrently:
 * the order row is locked, and partial unique indexes guarantee one pending offer per order and per captain.
 */
export async function dispatchOrder(orderId: string): Promise<{ offered?: string; state: string }> {
  const s = await getSettings();
  const pre = await one("SELECT * FROM orders WHERE id=$1", [orderId]);
  if (!pre || pre.status !== "searching") return { state: pre?.status ?? "missing" };
  const pending = await one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [orderId]);
  if (pending) return { state: "offer_pending" };

  const searchAgeMin = (Date.now() - new Date(pre.search_started_at ?? pre.created_at).getTime()) / 60000;
  if (pre.dispatch_attempts >= s.dispatch.max_attempts || searchAgeMin >= s.dispatch.search_timeout_min) {
    return markNoCaptain(orderId);
  }

  // Zone pool: for the first window every eligible captain in the zone sees the order and the first to accept wins.
  if (s.dispatch.mode === "zone_pool") {
    if (!pre.pool_until) return openPool(pre);
    if (new Date(pre.pool_until).getTime() > Date.now()) return { state: "pool" };
  }

  const ranked = await rankByRoad(pre, await findCandidates(pool, pre), s.dispatch.use_road_eta);
  if (ranked.length === 0) return { state: "waiting" };

  const fx = new Effects();
  const result = await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o || o.status !== "searching") return { state: o?.status ?? "missing" };
    if (await one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [orderId], c)) return { state: "offer_pending" };
    for (const cand of ranked) {
      await c.query("SAVEPOINT offer");
      try {
        const offer = await one(
          `INSERT INTO dispatch_offers(order_id, captain_id, attempt, round, distance_m, eta_seconds, expires_at)
           SELECT $1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7)
            WHERE NOT EXISTS (SELECT 1 FROM orders x WHERE (x.captain_id=$2 OR x.helper_id=$2) AND x.status IN ('accepted','en_route','arrived','washing'))
              AND EXISTS (SELECT 1 FROM captains k WHERE k.id=$2 AND k.is_online AND k.status='active')
           RETURNING *`,
          [orderId, cand.id, o.dispatch_attempts + 1, o.dispatch_round, Math.round(cand.distance_m), cand.rank_s ?? null,
            s.dispatch.offer_timeout_sec], c);
        await c.query("RELEASE SAVEPOINT offer");
        if (!offer) continue;
        await q("UPDATE orders SET dispatch_attempts = dispatch_attempts + 1, updated_at=now() WHERE id=$1", [orderId], c);
        await addEvent(c, orderId, "offer_sent", "system", null, cand.name, { captain_id: cand.id, distance_m: offer.distance_m, attempt: offer.attempt });
        fx.add(async () => {
          const view = forAudience(await loadOrder(pool, orderId), "captain");
          const payload = { offer: { id: offer.id, expires_at: offer.expires_at, distance_m: offer.distance_m, eta_seconds: offer.eta_seconds,
            timeout_sec: s.dispatch.offer_timeout_sec }, order: { ...view, customer_phone: null } };
          emit(rooms.captain(cand.id), "offer:new", payload);
          await notify({ to: { type: "captain", id: cand.id }, kind: "offer", title: "طلب غسيل جديد قريب منك",
            body: `${view.service_name_ar} • ${view.vehicle_type_ar} • على بعد ${(offer.distance_m / 1000).toFixed(1)} كم`,
            data: { offer_id: offer.id, order_id: orderId } });
          emitStaff(o.branch_id, "admin:offer", { order_id: orderId, captain_id: cand.id, offer_id: offer.id, expires_at: offer.expires_at });
        });
        return { offered: cand.id, state: "offered" };
      } catch (e: any) {
        await c.query("ROLLBACK TO SAVEPOINT offer");
        if (e?.code === "23505") continue; // captain just got another offer, try the next one
        throw e;
      }
    }
    return { state: "waiting" };
  });
  await fx.flush();
  return result;
}

async function markNoCaptain(orderId: string) {
  const fx = new Effects();
  const r = await tx(async (c) => {
    const o = await one(`UPDATE orders SET status='no_captain', updated_at=now() WHERE id=$1 AND status='searching' RETURNING *`, [orderId], c);
    if (!o) return { state: "unchanged" };
    await addEvent(c, orderId, "no_captain", "system", null, "انتهت محاولات البحث");
    fx.add(async () => {
      await broadcastOrder(pool, orderId);
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "لا يوجد كابتن متاح حالياً",
        body: "جميع الكباتن مشغولون الآن. يمكنك إعادة المحاولة أو إلغاء الطلب واسترداد المبلغ فوراً.", data: { order_id: orderId } });
      await notifyAdmins("order_unassigned", `لم يُعثر على كابتن للطلب ${o.order_no}`, "يحتاج الطلب إلى تعيين يدوي أو متابعة مع الزبون", { order_id: orderId });
    });
    return { state: "no_captain" };
  });
  await fx.flush();
  return r;
}

/** Captain accepts an offer. Exactly one acceptance can ever win for an order. */
export async function acceptOffer(captainId: string, offerId: string) {
  const fx = new Effects();
  const orderId = await tx(async (c) => {
    const offer = await one(
      `UPDATE dispatch_offers SET status='accepted', responded_at=now()
        WHERE id=$1 AND captain_id=$2 AND status='pending' AND expires_at > now() RETURNING *`, [offerId, captainId], c);
    if (!offer) throw conflict("offer_unavailable", "انتهت صلاحية هذا الطلب أو تم تحويله لكابتن آخر");
    const cap = await one("SELECT lat, lng FROM captains WHERE id=$1", [captainId], c);
    let o;
    try {
      o = await one(
        `UPDATE orders SET status='accepted', captain_id=$2, accepted_at=now(), eta_seconds=$3, distance_m=$4, updated_at=now()
          WHERE id=$1 AND status='searching' AND captain_id IS NULL RETURNING *`,
        [offer.order_id, captainId, offer.eta_seconds, offer.distance_m], c);
    } catch (e: any) {
      if (e?.code === "23505") throw conflict("captain_busy", "لديك طلب نشط بالفعل");
      throw e;
    }
    if (!o) throw conflict("offer_unavailable", "لم يعد هذا الطلب متاحاً");
    await addEvent(c, o.id, "accepted", "captain", captainId, null, null, cap ?? undefined);
    await holdOnDemand(c, o.id, captainId, Math.ceil((offer.eta_seconds ?? 1200) / 60) + (o.duration_min ?? 45));
    fx.add(async () => {
      const full = await broadcastOrder(pool, o.id);
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "تم قبول طلبك",
        body: `الكابتن ${full?.captain_name ?? ""} قبل طلبك وسيتوجه إليك قريباً`, data: { order_id: o.id } });
      await notifyAdmins("order_accepted", `تم قبول الطلب ${o.order_no}`, `الكابتن ${full?.captain_name ?? ""}`, { order_id: o.id });
      if (o.captains_needed === 2) await (await import("./helpers.js")).requestHelper(o.id);
    });
    return o.id as string;
  });
  await fx.flush();
  return orderId;
}

export async function declineOffer(captainId: string, offerId: string, reason?: string) {
  const offer = await one(
    `UPDATE dispatch_offers SET status='declined', responded_at=now(), decline_reason=$3
      WHERE id=$1 AND captain_id=$2 AND status='pending' RETURNING *`, [offerId, captainId, reason ?? null]);
  if (!offer) throw conflict("offer_unavailable", "هذا العرض لم يعد متاحاً");
  const cap = await one("SELECT name FROM captains WHERE id=$1", [captainId]);
  await addEvent(pool, offer.order_id, "offer_declined", "captain", captainId, cap?.name ?? null, { reason });
  const o = await one("SELECT order_no FROM orders WHERE id=$1", [offer.order_id]);
  await notifyAdmins("offer_declined", `رفض الكابتن ${cap?.name ?? ""} الطلب ${o?.order_no}`, "جاري تحويل الطلب لأقرب كابتن آخر", { order_id: offer.order_id });
  void checkCaptainRejects(captainId).catch(() => {});
  await dispatchOrder(offer.order_id);
  return offer;
}

/** Expires unanswered offers and moves those orders on to the next captain. */
export async function expireOffers() {
  const expired = await q(
    `UPDATE dispatch_offers SET status='expired', responded_at=now()
      WHERE id IN (SELECT id FROM dispatch_offers WHERE status='pending' AND expires_at <= now() FOR UPDATE SKIP LOCKED)
      RETURNING order_id, captain_id`);
  for (const e of expired) {
    emit(rooms.captain(e.captain_id), "offer:cancelled", { order_id: e.order_id, reason: "expired" });
    const cap = await one("SELECT name FROM captains WHERE id=$1", [e.captain_id]);
    await addEvent(pool, e.order_id, "offer_expired", "system", null, cap?.name ?? null, { captain_id: e.captain_id });
    const o = await one("SELECT order_no FROM orders WHERE id=$1", [e.order_id]);
    await notifyAdmins("offer_expired", `لم يستجب الكابتن ${cap?.name ?? ""} للطلب ${o?.order_no}`, "تم تحويل الطلب تلقائياً", { order_id: e.order_id });
    void checkCaptainRejects(e.captain_id).catch(() => {});
  }
  return expired.length;
}

/** Retry loop for orders still searching without a live offer (no captain was free a moment ago). */
export async function sweepSearching() {
  const rows = await q<{ id: string }>(
    `SELECT o.id FROM orders o WHERE o.status='searching'
        AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id=o.id AND f.status='pending')
      ORDER BY o.created_at LIMIT 50`);
  for (const r of rows) await dispatchOrder(r.id).catch((e) => console.error("dispatch failed", r.id, e));
  return rows.length;
}

/** Starts a fresh search (customer retry, admin re-dispatch). Captains who were skipped become eligible again. */
export async function restartSearch(db: Db, orderId: string, excludeCaptain?: string | null) {
  return one(
    `UPDATE orders SET status='searching', captain_id=NULL, accepted_at=NULL, en_route_at=NULL, dispatch_attempts=0,
            dispatch_round = dispatch_round + 1, search_started_at=now(), pool_until=NULL, updated_at=now(),
            excluded_captains = CASE WHEN $2::uuid IS NULL THEN excluded_captains ELSE array_append(excluded_captains, $2::uuid) END
      WHERE id=$1 RETURNING *`, [orderId, excludeCaptain ?? null], db);
}

// ---------------------------------------------------------------- zone pool

const poolView = async (orderId: string) => ({ ...forAudience(await loadOrder(pool, orderId), "captain"), customer_phone: null });

/** Opens the pool window and alerts every eligible captain in the zone at once. */
async function openPool(order: any) {
  const s = await getSettings();
  const o = await one(`UPDATE orders SET pool_until = now() + make_interval(secs => $2), updated_at=now()
                        WHERE id=$1 AND status='searching' AND pool_until IS NULL RETURNING *`, [order.id, s.dispatch.offer_timeout_sec]);
  if (!o) return { state: "pool" };
  const cands = await findCandidates(pool, o, 50, true);
  await addEvent(pool, o.id, "pool_open", "system", null, `عُرض على ${cands.length} كابتن في المنطقة`, { captains: cands.map((c) => c.id) });
  const view = await poolView(o.id);
  for (const c of cands) {
    emit(rooms.captain(c.id), "pool:new", { order: view, distance_m: Math.round(c.distance_m), eta_seconds: estimate({ lat: c.lat, lng: c.lng }, o).durationS,
      expires_at: o.pool_until, timeout_sec: s.dispatch.offer_timeout_sec });
    await notify({ to: { type: "captain", id: c.id }, kind: "pool", title: "طلب جديد في منطقتك",
      body: `${view.service_name_ar} • على بعد ${(c.distance_m / 1000).toFixed(1)} كم — أول من يقبل يحصل عليه`, data: { order_id: o.id } });
  }
  emitStaff(o.branch_id, "admin:pool", { order_id: o.id, captains: cands.length, until: o.pool_until });
  return { state: "pool", captains: cands.length };
}

/** Orders in the pool window this captain may take (their zone, inside the search radius, free now). */
export async function poolFor(captainId: string) {
  const s = await getSettings();
  if (s.dispatch.mode !== "zone_pool") return [];
  const open = await q("SELECT * FROM orders WHERE status='searching' AND captain_id IS NULL AND pool_until > now() ORDER BY created_at LIMIT 30");
  const out = [];
  for (const o of open) {
    const c = (await findCandidates(pool, o, 50, true)).find((x) => x.id === captainId);
    if (c) out.push({ order: await poolView(o.id), distance_m: Math.round(c.distance_m), eta_seconds: estimate({ lat: c.lat, lng: c.lng }, o).durationS,
      expires_at: o.pool_until, timeout_sec: s.dispatch.offer_timeout_sec });
  }
  return out;
}

/** First captain to accept wins; everybody else's card disappears. Refused once the window has closed. */
export async function acceptFromPool(captainId: string, orderId: string) {
  const fx = new Effects();
  const id = await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o || o.status !== "searching" || o.captain_id) throw conflict("offer_unavailable", "قبل كابتن آخر هذا الطلب");
    if (!o.pool_until || new Date(o.pool_until).getTime() <= Date.now()) throw conflict("offer_expired", "انتهت مهلة قبول هذا الطلب");
    const me = (await findCandidates(c, o, 50, true)).find((x) => x.id === captainId);
    if (!me) throw conflict("not_eligible", "هذا الطلب خارج منطقتك أو لديك طلب نشط");
    const eta = estimate({ lat: me.lat, lng: me.lng }, o).durationS;
    try {
      await q(`UPDATE orders SET status='accepted', captain_id=$2, accepted_at=now(), eta_seconds=$3, distance_m=$4, updated_at=now() WHERE id=$1`,
        [orderId, captainId, eta, Math.round(me.distance_m)], c);
    } catch (e: any) {
      if (e?.code === "23505") throw conflict("captain_busy", "لديك طلب نشط بالفعل");
      throw e;
    }
    await q(`INSERT INTO dispatch_offers(order_id, captain_id, attempt, round, distance_m, eta_seconds, status, expires_at, responded_at)
             VALUES ($1,$2,0,$3,$4,$5,'accepted',now(),now()) ON CONFLICT (order_id, captain_id, round) DO UPDATE SET status='accepted', responded_at=now()`,
      [orderId, captainId, o.dispatch_round, Math.round(me.distance_m), eta], c);
    await addEvent(c, orderId, "accepted", "captain", captainId, "من قائمة طلبات المنطقة", null, { lat: me.lat, lng: me.lng });
    await holdOnDemand(c, orderId, captainId, Math.ceil(eta / 60) + (o.duration_min ?? 45));
    fx.add(async () => {
      const full = await broadcastOrder(pool, orderId);
      emitPoolGone(orderId, "taken");
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "تم قبول طلبك",
        body: `الكابتن ${full?.captain_name ?? ""} قبل طلبك وسيتوجه إليك قريباً`, data: { order_id: orderId } });
      await notifyAdmins("order_accepted", `تم قبول الطلب ${o.order_no}`, `الكابتن ${full?.captain_name ?? ""} (من قائمة المنطقة)`, { order_id: orderId });
      if (o.captains_needed === 2) await (await import("./helpers.js")).requestHelper(orderId);
    });
    return orderId;
  });
  await fx.flush();
  return id;
}

/** Removes a pool card from every captain's list (accepted, cancelled or window over). */
export function emitPoolGone(orderId: string, reason: string) {
  getIo()?.emit("pool:gone", { order_id: orderId, reason });
}

/** Closes pools whose window ran out; those orders continue with one-by-one offers. */
export async function closeExpiredPools() {
  const rows = await q<{ id: string }>(
    `SELECT id FROM orders WHERE status='searching' AND pool_until IS NOT NULL AND pool_until <= now()
        AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id=orders.id AND f.status='pending')
        AND NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=orders.id AND e.status='pool_closed')`);
  for (const r of rows) {
    await addEvent(pool, r.id, "pool_closed", "system", null, "انتهت مهلة قائمة المنطقة — الإسناد لأقرب كابتن");
    emitPoolGone(r.id, "expired");
    await dispatchOrder(r.id);
  }
  return rows.length;
}
