import { one, pool, q } from "../db/pool.js";
import { notFound } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { onShift } from "./booking.js";

/** Statuses in which staff may give the order to a captain (adminReassign checks the same). */
export const ASSIGNABLE = ["scheduled", "searching", "no_captain", "accepted", "en_route"];

/**
 * «توجيه لكابتن»: every active captain of the order's branch, with what staff need to choose. `blocked` = can't take it
 * (current, on another job, or booked at that time); `warn` = can, but staff should know (offline, outside his zone…).
 */
export async function captainsForOrder(orderId: string) {
  const o = await one("SELECT o.*, c.name AS captain_name FROM orders o LEFT JOIN captains c ON c.id=o.captain_id WHERE o.id=$1", [orderId]);
  if (!o) throw notFound();
  const s = await getSettings();
  const booked = o.status === "scheduled";
  const start = booked ? new Date(o.scheduled_at) : new Date();
  const minutes = (o.duration_min ?? 45) + (booked ? s.booking.buffer_min : 45); // on demand: the way there too
  const until = new Date(start.getTime() + minutes * 60_000);
  const rows = await q(
    `SELECT c.id, c.name, c.phone, c.photo_url, c.is_online, c.location_at, c.rating_avg, c.schedule,
            CASE WHEN c.lat IS NULL THEN NULL ELSE round(haversine_m(c.lat, c.lng, $2, $3))::int END AS distance_m,
            job.order_no AS job_no, job.status AS job_status, bk.order_no AS booking_no, bk.at AS booking_at,
            (SELECT f.status FROM dispatch_offers f WHERE f.order_id=$1 AND f.captain_id=c.id ORDER BY f.created_at DESC LIMIT 1) AS offer_status,
            (SELECT count(*)::int FROM orders t WHERE t.captain_id=c.id AND t.status IN ('completed','closed')
                AND t.completed_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Baghdad') AT TIME ZONE 'Asia/Baghdad')) AS done_today,
            ($4::int IS NULL OR NOT EXISTS (SELECT 1 FROM captain_zones z WHERE z.captain_id=c.id)
              OR EXISTS (SELECT 1 FROM captain_zones z WHERE z.captain_id=c.id AND z.zone_id=$4)) AS zone_ok,
            COALESCE((SELECT balance FROM ledger_accounts a WHERE a.owner_type='captain' AND a.owner_id=c.id AND a.kind='available'), 0)::bigint AS balance
       FROM captains c
       LEFT JOIN LATERAL (SELECT x.order_no, x.status FROM orders x WHERE (x.captain_id=c.id OR x.helper_id=c.id) AND x.id<>$1
                             AND x.status IN ('accepted','en_route','arrived','washing') LIMIT 1) job ON true
       LEFT JOIN LATERAL (SELECT bo.order_no, bo.scheduled_at AS at FROM captain_bookings b JOIN orders bo ON bo.id=b.order_id
                           WHERE b.captain_id=c.id AND b.order_id<>$1 AND b.during && tstzrange($5, $6) AND ($7::boolean OR bo.status='scheduled')
                           ORDER BY lower(b.during) LIMIT 1) bk ON true
      WHERE c.status='active' AND c.branch_id IS NOT DISTINCT FROM $8::int`,
    [orderId, o.lat, o.lng, o.zone_id, start, until, booked, o.branch_id]);
  const captains = rows.map((c) => {
    const blocked = c.id === o.captain_id ? "current" : booked ? (c.booking_no ? "booked" : null) : c.job_no ? "busy" : null;
    const warn: string[] = [];
    if (!booked && !c.is_online) warn.push("offline");
    if (!c.zone_ok) warn.push("zone");
    if (!onShift(c, s, start, until)) warn.push("shift");
    if (!booked && c.booking_no) warn.push("booking");
    if (o.payment_method === "cash" && Number(c.balance) <= -s.captain_wallet.max_cash_debt) warn.push("debt");
    if (["declined", "expired"].includes(c.offer_status)) warn.push(c.offer_status);
    const { schedule: _s, zone_ok: _z, balance: _b, offer_status: _o, ...rest } = c;
    return { ...rest, blocked, warn };
  });
  const rank = (c: any) => (c.blocked ? 4 : 0) + (!booked && !c.is_online ? 2 : 0) + (c.warn.includes("zone") ? 1 : 0);
  captains.sort((a, b) => rank(a) - rank(b) || (a.distance_m ?? 1e9) - (b.distance_m ?? 1e9));
  return { order: { id: o.id, order_no: o.order_no, status: o.status, scheduled_at: o.scheduled_at, captain_id: o.captain_id, captain_name: o.captain_name },
    assignable: ASSIGNABLE.includes(o.status), captains };
}
