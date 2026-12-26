import { forwardAlert } from "./alerts.js";
import { one, pool, q, tx } from "../db/pool.js";
import { AppError, bad, conflict } from "../lib/errors.js";
import { haversineM, validLatLng } from "../lib/geo.js";
import { getSettings } from "../lib/settings.js";
import { withinHours } from "../lib/time.js";
import { emit, rooms, emitStaff } from "../realtime/bus.js";
import { notify } from "./notify.js";
import { liveOnEta } from "./liveActivity.js";
import { loadOrder } from "./orderView.js";
import { route } from "./routing.js";

export type LocationInput = { lat: number; lng: number; heading?: number | null; speed?: number | null; accuracy?: number | null; at?: number | null };

/** Public shape of a captain for the admin live map. */
export async function mapCaptain(id: string) {
  return one(
    `SELECT c.id, c.name, c.phone, c.photo_url, c.status, c.is_online, c.lat, c.lng, c.heading, c.speed, c.accuracy, c.location_at,
            c.rating_avg, c.vehicle, c.branch_id,
            o.id AS order_id, o.order_no, o.status AS order_status, o.lat AS order_lat, o.lng AS order_lng, o.accepted_at, o.eta_seconds,
            u.name AS customer_name,
            (SELECT f.order_id FROM dispatch_offers f WHERE f.captain_id=c.id AND f.status='pending' LIMIT 1) AS offer_order_id
       FROM captains c
       LEFT JOIN orders o ON o.captain_id = c.id AND o.status IN ('accepted','en_route','arrived','washing')
       LEFT JOIN users u ON u.id = o.user_id
      WHERE c.id=$1`, [id]);
}

export async function setOnline(captainId: string, online: boolean, loc?: LocationInput, why?: "auto") {
  const s = await getSettings();
  const cap = await one("SELECT * FROM captains WHERE id=$1", [captainId]);
  if (!cap) throw bad("not_found", "الحساب غير موجود");
  if (online) {
    if (cap.status !== "active") throw new AppError(403, "account_not_active", cap.status === "pending_review"
      ? "حسابك قيد المراجعة. سنخبرك فور تفعيله" : "حسابك موقوف، تواصل مع الدعم");
    if (s.captain.enforce_schedule && !withinHours(cap.schedule)) throw new AppError(422, "outside_schedule", "أنت خارج أوقات العمل المحددة لك");
  } else {
    const active = await one("SELECT order_no FROM orders WHERE (captain_id=$1 OR helper_id=$1) AND status IN ('accepted','en_route','arrived','washing')", [captainId]);
    if (active) throw conflict("active_order", `أكمل الطلب ${active.order_no} قبل التحول إلى غير متاح`);
  }
  await tx(async (c) => {
    await q(`UPDATE captains SET is_online=$2, online_since = CASE WHEN $2 THEN COALESCE(online_since, now()) ELSE NULL END WHERE id=$1`, [captainId, online], c);
    if (online) await q("INSERT INTO captain_shifts(captain_id) VALUES ($1) ON CONFLICT DO NOTHING", [captainId], c);
    else {
      await q("UPDATE captain_shifts SET ended_at=now() WHERE captain_id=$1 AND ended_at IS NULL", [captainId], c);
      // Going offline hands back any offer the captain was holding.
      const offers = await q("UPDATE dispatch_offers SET status='declined', responded_at=now(), decline_reason='went_offline' WHERE captain_id=$1 AND status='pending' RETURNING order_id", [captainId], c);
      if (offers.length) setImmediate(async () => { const { dispatchOrder } = await import("./dispatch.js"); for (const o of offers) await dispatchOrder(o.order_id); });
    }
  });
  if (online && loc) await updateLocation(captainId, loc);
  if (cap.is_online !== online) void forwardAlert(online ? "captain_online" : "captain_offline",
    online ? `الكابتن ${cap.name ?? ""} صار متاح 🟢` : why === "auto" ? `انقطع موقع الكابتن ${cap.name ?? ""} 🔴` : `الكابتن ${cap.name ?? ""} طفّى وصار غير متاح 🔴`,
    online ? "شغّل الموقع وصار يستقبل طلبات" : why === "auto" ? "ما وصلنا موقعه من فترة، فتحول غير متاح تلقائياً" : "",
    { captain_id: captainId, ...(cap.branch_id ? { branch_id: cap.branch_id } : {}) });
  const mc = await mapCaptain(captainId);
  emitStaff(mc?.branch_id, "map:captain", mc);
  return { online };
}

// In-memory throttles (per process) for history points and road-ETA refreshes.
const lastHistory = new Map<string, { lat: number; lng: number; t: number }>();
const lastEta = new Map<string, { t: number; durationS: number; distanceM: number; fromLat: number; fromLng: number }>();

/**
 * Stores a captain GPS fix and fans it out in real time: to the customer whose order is in progress
 * (with remaining distance and ETA) and to the admin live map. Stale/out-of-order fixes are ignored.
 */
export async function updateLocation(captainId: string, loc: LocationInput) {
  if (!validLatLng(loc.lat, loc.lng)) throw bad("invalid_location", "إحداثيات غير صالحة");
  const at = loc.at && Math.abs(Date.now() - loc.at) < 10 * 60_000 ? new Date(loc.at) : new Date();
  const cap = await one(
    `UPDATE captains SET lat=$2, lng=$3, heading=$4, speed=$5, accuracy=$6, location_at=$7
      WHERE id=$1 AND (location_at IS NULL OR location_at < $7) AND status='active'
      RETURNING id, is_online, branch_id`,
    [captainId, loc.lat, loc.lng, loc.heading ?? null, loc.speed ?? null, loc.accuracy ?? null, at]);
  if (!cap) return { accepted: false };

  const order = await one(
    `SELECT id, user_id, status, lat, lng FROM orders WHERE captain_id=$1 AND status IN ('accepted','en_route','arrived','washing')`, [captainId]);

  const prev = lastHistory.get(captainId);
  const moved = prev ? haversineM(prev, loc) : Infinity;
  if (!prev || moved > 25 || at.getTime() - prev.t > 30_000) {
    lastHistory.set(captainId, { lat: loc.lat, lng: loc.lng, t: at.getTime() });
    await q("INSERT INTO captain_location_history(captain_id, order_id, lat, lng, recorded_at) VALUES ($1,$2,$3,$4,$5)",
      [captainId, order?.id ?? null, loc.lat, loc.lng, at]);
  }

  let eta: { distance_m: number; eta_seconds: number; source: string } | null = null;
  if (order) {
    const straight = haversineM(loc, order);
    const cached = lastEta.get(order.id);
    if (!cached || Date.now() - cached.t > 30_000 || haversineM({ lat: cached.fromLat, lng: cached.fromLng }, loc) > 400) {
      const r = await route(loc, order);
      lastEta.set(order.id, { t: Date.now(), durationS: r.durationS, distanceM: r.distanceM, fromLat: loc.lat, fromLng: loc.lng });
      eta = { distance_m: r.distanceM, eta_seconds: r.durationS, source: r.source };
    } else {
      // Scale the last road estimate by how much straight-line distance is left.
      const startStraight = haversineM({ lat: cached.fromLat, lng: cached.fromLng }, order) || 1;
      const k = Math.min(1.5, straight / startStraight);
      eta = { distance_m: Math.round(cached.distanceM * k), eta_seconds: Math.round(cached.durationS * k), source: "scaled" };
    }
    if (order.status === "arrived" || order.status === "washing") eta = { distance_m: Math.round(straight), eta_seconds: 0, source: "on_site" };
    await q("UPDATE orders SET eta_seconds=$2, distance_m=$3 WHERE id=$1", [order.id, eta.eta_seconds, eta.distance_m]);
    void liveOnEta(order.id, () => loadOrder(pool, order.id)).catch(() => {});
    emit(rooms.order(order.id), "captain:location", {
      order_id: order.id, lat: loc.lat, lng: loc.lng, heading: loc.heading ?? null, speed: loc.speed ?? null, at: at.toISOString(), ...eta,
    });
  }
  emitStaff(cap.branch_id, "map:location", {
    id: captainId, lat: loc.lat, lng: loc.lng, heading: loc.heading ?? null, at: at.toISOString(),
    order_id: order?.id ?? null, order_status: order?.status ?? null, eta_seconds: eta?.eta_seconds ?? null,
  });
  return { accepted: true, eta };
}

/** Captains online but silent for too long are switched off so they stop receiving offers. */
export async function autoOfflineSilentCaptains() {
  const s = await getSettings();
  const rows = await q<{ id: string }>(
    `SELECT c.id FROM captains c WHERE c.is_online AND (c.location_at IS NULL OR c.location_at < now() - make_interval(mins => $1))
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE (o.captain_id=c.id OR o.helper_id=c.id) AND o.status IN ('accepted','en_route','arrived','washing'))`,
    [s.captain.auto_offline_after_min]);
  for (const r of rows) {
    await setOnline(r.id, false, undefined, "auto").catch(() => {});
    await notify({ to: { type: "captain", id: r.id }, kind: "auto_offline", title: "تم تحويلك إلى غير متاح",
      body: "لم يصلنا موقعك منذ مدة. افتح التطبيق وفعّل «متاح للعمل» لاستقبال الطلبات مجدداً", data: {} });
  }
  return rows.length;
}

export async function purgeLocationHistory() {
  const s = await getSettings();
  await q("DELETE FROM captain_location_history WHERE recorded_at < now() - make_interval(days => $1)", [s.captain.location_history_days]);
}

