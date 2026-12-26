import { one, pool, q, tx, type Db } from "../db/pool.js";
import { bad, conflict } from "../lib/errors.js";
import { getSettings, type Settings } from "../lib/settings.js";
import { localParts, withinHours } from "../lib/time.js";
import { emit, rooms } from "../realtime/bus.js";
import { Effects, notify, notifyAdmins } from "./notify.js";
import { addEvent, broadcastOrder, loadOrder } from "./orderView.js";

/*
 * Appointments. A slot is open when at least one captain who serves the zone is working then and has no
 * other job in [start, end + buffer). Every captain's time lives in `captain_bookings`, whose exclusion
 * constraint makes it impossible to book one captain twice — even when two customers confirm the last free
 * captain in the same instant (one insert waits for the other, then fails and tries the next captain).
 */

const OFFSET_MS = 3 * 3600_000; // Asia/Baghdad, no DST
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Baghdad wall-clock date + minutes after midnight → instant. */
export function at(date: string, minutes: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - OFFSET_MS + minutes * 60_000);
}
export const dowOf = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
export const addDays = (date: string, n: number) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
export const todayLocal = () => localParts().date;

/** Minutes the job takes: main service plus add-ons. */
export async function jobMinutes(db: Db, serviceId: number, addonIds: number[] = []) {
  const r = await one<{ m: number }>("SELECT COALESCE(sum(duration_min),0)::int AS m FROM services WHERE id = ANY($1::int[])", [[serviceId, ...addonIds]], db);
  return Math.max(15, r?.m ?? 30);
}

/** Working days from today to today + days_ahead: the ones open for booking, and the ones staff closed. `full`: open days staff marked full. */
export async function bookingDays(db: Db, zoneId: number | null) {
  const s = (await getSettings(db)).booking;
  const today = todayLocal();
  const days = Array.from({ length: s.days_ahead + 1 }, (_, i) => addDays(today, i));
  const marks = await q<{ day: string; kind: string }>(
    `SELECT to_char(day,'YYYY-MM-DD') AS day, kind FROM booking_blocks WHERE start_time IS NULL AND day BETWEEN $1 AND $2 AND (zone_id IS NULL OR zone_id = $3)`,
    [days[0], days.at(-1), zoneId], db);
  const shut = new Set(marks.filter((m) => m.kind === "closed").map((m) => m.day)), full = new Set(marks.filter((m) => m.kind === "full").map((m) => m.day));
  const working = days.filter((d) => (s.hours[String(dowOf(d))] ?? []).length > 0);
  const open = working.filter((d) => !shut.has(d));
  return { open, closed: working.filter((d) => shut.has(d)), full: open.filter((d) => full.has(d)) };
}
export const bookableDays = async (db: Db, zoneId: number | null) => (await bookingDays(db, zoneId)).open;

type Captain = { id: string; name: string; schedule: any };
type Busy = { captain_id: string; s: Date; e: Date };

async function zoneCaptains(db: Db, zoneId: number | null): Promise<Captain[]> {
  return q<Captain>(
    `SELECT c.id, c.name, c.schedule FROM captains c
      WHERE c.status = 'active'
        AND ($1::int IS NULL
             OR NOT EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id = c.id)
             OR EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id = c.id AND cz.zone_id = $1))
        AND ($1::int IS NULL OR c.branch_id IS NOT DISTINCT FROM (SELECT branch_id FROM zones WHERE id = $1))
      ORDER BY c.id`, [zoneId], db);
}

async function busyBetween(db: Db, ids: string[], from: Date, to: Date, exceptOrder?: string | null): Promise<Busy[]> {
  if (!ids.length) return [];
  return q<Busy>(
    `SELECT captain_id, lower(during) AS s, upper(during) AS e FROM captain_bookings
      WHERE captain_id = ANY($1::uuid[]) AND during && tstzrange($2, $3) AND ($4::uuid IS NULL OR order_id <> $4)`, [ids, from, to, exceptOrder ?? null], db);
}

/** A captain with a weekly schedule must be on shift for the whole job. */
export function onShift(c: Pick<Captain, "schedule">, s: Settings, start: Date, end: Date) {
  if (!s.captain.enforce_schedule || !c.schedule) return true;
  return withinHours(c.schedule, start) && withinHours(c.schedule, new Date(end.getTime() - 60_000));
}

export type Slot = { start: string; time: string; free: number; total: number; blocked?: boolean; marked?: boolean; past?: boolean; off?: boolean };

/**
 * The day's slot grid with capacity. `free` = captains who could take a job of `minutes` starting then.
 * Customers can only take slots with enough free captains; full and closed ones are shown to them in grey.
 * `marked`: stopped by staff but shown as full, not as closed.
 * `off`: outside the zone's hours, or no captain works then — not a time that was ever on offer.
 */
export async function daySlots(db: Db, date: string, zoneId: number | null, minutes: number, opts: { zoneHours?: any; exceptOrder?: string | null } = {}) {
  const st = await getSettings(db);
  const s = st.booking;
  const ranges = s.hours[String(dowOf(date))] ?? [];
  const captains = await zoneCaptains(db, zoneId);
  const dayStart = at(date, 0), dayEnd = at(date, 24 * 60 + 12 * 60);
  const busy = await busyBetween(db, captains.map((c) => c.id), dayStart, dayEnd, opts.exceptOrder);
  const blocks = await q<{ start_time: string | null; end_time: string | null; kind: string }>(
    `SELECT start_time::text, end_time::text, kind FROM booking_blocks WHERE day = $1 AND (zone_id IS NULL OR zone_id = $2)`, [date, zoneId], db);
  const earliest = Date.now() + s.lead_min * 60_000;
  const brk = s.break_from && s.break_to ? [toMin(s.break_from), toMin(s.break_to)] : null;

  const slots: Slot[] = [];
  for (const [a, b] of ranges) {
    const open = toMin(a), close = toMin(b) > open ? toMin(b) : toMin(b) + 24 * 60;
    for (let m = open; m + minutes <= close; m += s.slot_min) {
      const t0 = at(date, m), t1 = new Date(t0.getTime() + minutes * 60_000), t1b = new Date(t1.getTime() + s.buffer_min * 60_000);
      const hit = blocks.filter((x) => !x.start_time || (m < toMin(x.end_time!) && m + minutes > toMin(x.start_time)));
      const shut = hit.some((x) => x.kind === "closed")
        || (!!brk && m < brk[1] && m + minutes > brk[0])
        || (opts.zoneHours ? !withinHours(opts.zoneHours, t0) : false);
      const blocked = shut || hit.length > 0;
      const duty = captains.filter((c) => onShift(c, st, t0, t1));
      const off = !duty.length || (opts.zoneHours ? !withinHours(opts.zoneHours, t0) : false);
      const past = t0.getTime() < earliest;
      const free = blocked || past ? 0 : duty.filter((c) => !busy.some((x) => x.captain_id === c.id && new Date(x.s) < t1b && new Date(x.e) > t0)).length;
      slots.push({ start: t0.toISOString(), time: hhmm(m), free, total: captains.length, ...(blocked ? { blocked } : {}), ...(blocked && !shut ? { marked: true } : {}), ...(past ? { past } : {}), ...(off ? { off } : {}) });
    }
  }
  return { date, minutes, captains: captains.length, slots };
}

/** Checks the requested start against the grid (ignoring capacity, which the reservation itself enforces). */
export async function assertBookable(db: Db, start: Date, zoneId: number | null, minutes: number, zoneHours?: any, captains = 1) {
  const s = (await getSettings(db)).booking;
  if (!s.enabled) throw bad("booking_disabled", "الحجز المسبق غير متاح حالياً");
  const p = localParts(start);
  const days = await bookableDays(db, zoneId);
  if (!days.includes(p.date)) throw bad("slot_invalid", "هذا اليوم غير متاح للحجز");
  const grid = await daySlots(db, p.date, zoneId, minutes, { zoneHours });
  const slot = grid.slots.find((x) => new Date(x.start).getTime() === start.getTime());
  if (!slot) throw bad("slot_invalid", "اختر موعداً من الأوقات المعروضة");
  if (slot.past) throw bad("slot_too_soon", "هذا الموعد قريب جداً، اختر وقتاً لاحقاً");
  if (slot.marked) throw conflict("slot_full", "هذا الموعد ممتلئ، اختر وقتاً آخر");
  if (slot.blocked) throw bad("slot_closed", "هذا الوقت مغلق للحجز");
  if (slot.free === 0) throw conflict("slot_full", "هذا الموعد ممتلئ، اختر وقتاً آخر");
  if (slot.free < captains) throw conflict("slot_full", "ما يتوفر كابتنين بهذا الموعد، اختر وقتاً آخر");
}

/**
 * Reserves a captain for [start, start+minutes+buffer). Prefers `prefer` (rescheduling keeps the same captain),
 * then the captain with the fewest jobs that day. Runs inside the order transaction.
 */
export async function reserveCaptain(c: Db, orderId: string, start: Date, minutes: number, zoneId: number | null, prefer?: string | null,
  role: "main" | "helper" = "main", exclude: (string | null)[] = []) {
  const st = await getSettings(c);
  const end = new Date(start.getTime() + minutes * 60_000);
  const until = new Date(end.getTime() + st.booking.buffer_min * 60_000);
  const date = localParts(start).date;
  const load = await q<{ captain_id: string; n: number }>(
    `SELECT captain_id, count(*)::int n FROM captain_bookings WHERE during && tstzrange($1, $2) GROUP BY captain_id`, [at(date, 0), at(date, 24 * 60)], c);
  const n = new Map(load.map((r) => [r.captain_id, r.n]));
  const cands = (await zoneCaptains(c, zoneId)).filter((k) => onShift(k, st, start, end) && !exclude.includes(k.id))
    .sort((a, b) => (a.id === prefer ? -1 : b.id === prefer ? 1 : (n.get(a.id) ?? 0) - (n.get(b.id) ?? 0)));
  for (const k of cands) {
    await q("SAVEPOINT reserve", [], c);
    try {
      await q(`INSERT INTO captain_bookings(order_id, captain_id, during, kind, role) VALUES ($1, $2, tstzrange($3, $4, '[)'), 'scheduled', $5)`, [orderId, k.id, start, until, role], c);
      await q("RELEASE SAVEPOINT reserve", [], c);
      return k;
    } catch (e: any) {
      await q("ROLLBACK TO SAVEPOINT reserve", [], c);
      if (e?.code === "23P01") continue; // that captain was just taken
      throw e;
    }
  }
  throw conflict("slot_full", "هذا الموعد لم يعد متاحاً، اختر وقتاً آخر");
}

/** Reserves exactly this captain (staff's own choice: working hours and zones only warn), or says what he is busy with. */
export async function reserveExact(c: Db, orderId: string, captainId: string, start: Date, minutes: number, role: "main" | "helper" = "main") {
  const st = await getSettings(c);
  const until = new Date(start.getTime() + (minutes + st.booking.buffer_min) * 60_000);
  const k = await one<{ id: string; name: string }>("SELECT id, name FROM captains WHERE id=$1 AND status='active'", [captainId], c);
  if (!k) throw bad("captain_unavailable", "الكابتن غير متاح");
  try {
    await q("INSERT INTO captain_bookings(order_id, captain_id, during, kind, role) VALUES ($1, $2, tstzrange($3, $4, '[)'), 'scheduled', $5)", [orderId, k.id, start, until, role], c);
  } catch (e: any) {
    if (e?.code === "23P01") throw conflict("captain_busy", `الكابتن ${k.name} عنده شغل ثاني بهذا الموعد`);
    throw e;
  }
  return k;
}

/**
 * Staff moving an appointment: the same captain is kept whenever he has no other job then (even off shift, since staff
 * decided), otherwise any free captain who works then.
 */
export async function reserveForStaff(c: Db, orderId: string, start: Date, minutes: number, zoneId: number | null, prefer: string | null,
  role: "main" | "helper" = "main", exclude: (string | null)[] = []) {
  if (prefer && !exclude.includes(prefer)) {
    await q("SAVEPOINT keep_captain", [], c);
    try {
      const k = await reserveExact(c, orderId, prefer, start, minutes, role);
      await q("RELEASE SAVEPOINT keep_captain", [], c);
      return k;
    } catch (e: any) {
      await q("ROLLBACK TO SAVEPOINT keep_captain", [], c);
      if (!["captain_busy", "captain_unavailable"].includes(e?.code)) throw e;
    }
  }
  try { return await reserveCaptain(c, orderId, start, minutes, zoneId, null, role, exclude); }
  catch (e: any) {
    if (e?.code !== "slot_full") throw e;
    throw conflict("slot_full", role === "helper" ? "ماكو كابتن ثاني فارغ بهذا الوقت، اختر وقت ثاني" : "ماكو كابتن فارغ بهذا الوقت، اختر وقت ثاني");
  }
}

/** Reserves the second captain of a two-captain appointment (never the main captain) and records them on the order. */
export async function reserveHelper(c: Db, orderId: string, start: Date, minutes: number, zoneId: number | null, mainId: string, prefer?: string | null) {
  const k = await reserveCaptain(c, orderId, start, minutes, zoneId, prefer, "helper", [mainId]);
  await q("UPDATE orders SET helper_id=$2, helper_joined_at=NULL WHERE id=$1", [orderId, k.id], c);
  return k;
}

/** Marks a captain's time as taken by an on-demand job (best effort: never blocks the job itself). */
export async function holdOnDemand(c: Db, orderId: string, captainId: string, minutes: number, role: "main" | "helper" = "main") {
  await q("SAVEPOINT hold", [], c);
  try {
    await q(`INSERT INTO captain_bookings(order_id, captain_id, during, kind, role) VALUES ($1, $2, tstzrange(now(), now() + make_interval(mins => $3), '[)'), 'on_demand', $4)
             ON CONFLICT (order_id, role) DO UPDATE SET captain_id = EXCLUDED.captain_id, during = EXCLUDED.during`, [orderId, captainId, minutes, role], c);
    await q("RELEASE SAVEPOINT hold", [], c);
  } catch (e: any) {
    await q("ROLLBACK TO SAVEPOINT hold", [], c);
    if (e?.code !== "23P01") throw e;
  }
}

/** A finished job frees the rest of its block. */
export async function releaseBooking(c: Db, orderId: string, how: "finish" | "drop") {
  if (how === "drop") await q("DELETE FROM captain_bookings WHERE order_id = $1", [orderId], c);
  else await q(`UPDATE captain_bookings SET during = tstzrange(lower(during), GREATEST(lower(during) + interval '1 second', now()), '[)')
                 WHERE order_id = $1 AND upper(during) > now()`, [orderId], c);
}

// ----------------------------------------------------------------- jobs

/**
 * Starts appointments that are due: shortly before the slot the order becomes the captain's current job
 * ("الكابتن يستعد للتوجه إليك"). If the captain is gone, the order falls back to normal dispatch.
 */
export async function activateDueBookings() {
  const s = await getSettings();
  const due = await q<{ id: string }>(
    `SELECT id FROM orders WHERE status='scheduled' AND scheduled_at - make_interval(mins => $1) <= now() ORDER BY scheduled_at LIMIT 50`, [s.booking.start_lead_min]);
  let started = 0;
  for (const { id } of due) {
    const fx = new Effects();
    let redispatch = false;
    await tx(async (c) => {
      const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [id], c);
      if (!o || o.status !== "scheduled") return;
      const cap = o.captain_id ? await one("SELECT id, status, lat, lng FROM captains WHERE id=$1", [o.captain_id], c) : null;
      if (!cap || cap.status !== "active") {
        await q("DELETE FROM captain_bookings WHERE order_id=$1", [id], c);
        await q(`UPDATE orders SET status='searching', captain_id=NULL, search_started_at=now(), dispatch_attempts=0, pool_until=NULL, updated_at=now() WHERE id=$1`, [id], c);
        await addEvent(c, id, "searching", "system", null, "الكابتن المحجوز غير متاح — بحث عن كابتن آخر");
        redispatch = true;
        fx.add(() => notifyAdmins("order_issue", `الحجز ${o.order_no}: الكابتن المحجوز غير متاح`, "تم تحويله للإسناد التلقائي", { order_id: id }));
        return;
      }
      if (o.helper_id) {
        const h = await one("SELECT status FROM captains WHERE id=$1", [o.helper_id], c);
        if (h?.status !== "active") {
          await q("DELETE FROM captain_bookings WHERE order_id=$1 AND role='helper'", [id], c);
          await q("UPDATE orders SET helper_id=NULL WHERE id=$1", [id], c);
          o.helper_id = null;
        }
      }
      await q("SAVEPOINT act", [], c);
      try {
        await q(`UPDATE orders SET status='accepted', accepted_at=now(), helper_joined_at = CASE WHEN helper_id IS NULL THEN NULL ELSE now() END,
                        updated_at=now() WHERE id=$1`, [id], c);
        await q("RELEASE SAVEPOINT act", [], c);
      } catch (e: any) {
        await q("ROLLBACK TO SAVEPOINT act", [], c);
        if (e?.code !== "23505") throw e;
        // Captain is still finishing another job; retried every tick, staff alerted once it runs late.
        if (!o.late_alerted_at && new Date(o.scheduled_at).getTime() + s.booking.late_alert_min * 60_000 < Date.now()) {
          await q("UPDATE orders SET late_alerted_at=now() WHERE id=$1", [id], c);
          fx.add(() => notifyAdmins("order_late", `الحجز ${o.order_no} متأخر`, "الكابتن المحجوز ما زال في طلب آخر", { order_id: id }));
        }
        return;
      }
      await addEvent(c, id, "accepted", "system", null, "بدء موعد الحجز", null, cap);
      started++;
      fx.add(async () => {
        await broadcastOrder(pool, id);
        if (o.captains_needed === 2) {
          const { requestHelper } = await import("./helpers.js");
          if (o.helper_id) await notify({ to: { type: "captain", id: o.helper_id }, kind: "booking_start", title: "حان موعد حجزك (كابتن ثاني)",
            body: `الطلب ${o.order_no} — موعده ${hhmm(localParts(new Date(o.scheduled_at)).minutes)}. انطلق للمساعدة`, data: { order_id: id } });
          else await requestHelper(id);
        }
        await notify({ to: { type: "captain", id: o.captain_id }, kind: "booking_start", title: "حان موعد حجزك",
          body: `الطلب ${o.order_no} — موعده ${hhmm(localParts(new Date(o.scheduled_at)).minutes)}. انطلق إلى الزبون`, data: { order_id: id } });
        await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "الكابتن يستعد للتوجه إليك",
          body: "اقترب موعد غسلتك، وسيبدأ الكابتن التوجه إليك قريباً", data: { order_id: id, status: "accepted" } });
      });
    });
    await fx.flush();
    if (redispatch) {
      const { dispatchOrder } = await import("./dispatch.js");
      await broadcastOrder(pool, id);
      await dispatchOrder(id);
    }
  }
  return started;
}

/** Alerts staff about jobs that should have moved by now (scheduled job not on the way, long searches). */
export async function lateWatch() {
  const s = await getSettings();
  const late = await q<{ id: string; order_no: string; status: string }>(
    `UPDATE orders SET late_alerted_at = now()
      WHERE late_alerted_at IS NULL AND (
            (status = 'accepted' AND scheduled_at IS NOT NULL AND scheduled_at + make_interval(mins => $1) < now())
         OR (status = 'searching' AND search_started_at < now() - make_interval(mins => $1)))
      RETURNING id, order_no, status`, [s.booking.late_alert_min]);
  for (const o of late) {
    await notifyAdmins("order_late", `الطلب ${o.order_no} متأخر`, o.status === "searching" ? "لم يستلمه أي كابتن بعد" : "الكابتن لم يتحرك بعد موعد الحجز", { order_id: o.id });
  }
  return late.length;
}

/** Orders needing attention: overdue appointments, unanswered searches, stalled jobs. */
export async function lateOrders(db: Db, branchId: number | null = null) {
  const s = (await getSettings(db)).booking;
  return q(
    `SELECT o.id, o.order_no, o.status, o.scheduled_at, o.created_at, o.search_started_at, o.accepted_at, c.name AS captain_name, u.name AS customer_name,
            CASE WHEN o.status='scheduled' THEN 'not_started'
                 WHEN o.status='accepted' AND o.scheduled_at IS NOT NULL THEN 'not_moving'
                 WHEN o.status IN ('searching','no_captain') THEN 'unassigned'
                 ELSE 'slow' END AS reason
       FROM orders o LEFT JOIN captains c ON c.id=o.captain_id JOIN users u ON u.id=o.user_id
      WHERE ($3::int IS NULL OR o.branch_id = $3) AND (
            (o.status='scheduled' AND o.scheduled_at - make_interval(mins => $1) < now() - interval '5 minutes')
         OR (o.status='accepted' AND o.scheduled_at IS NOT NULL AND o.scheduled_at + make_interval(mins => $2) < now())
         OR (o.status IN ('searching','no_captain') AND COALESCE(o.search_started_at, o.created_at) < now() - make_interval(mins => $2))
         OR (o.status IN ('accepted','en_route') AND o.scheduled_at IS NULL AND o.accepted_at < now() - interval '90 minutes'))
      ORDER BY COALESCE(o.scheduled_at, o.created_at) LIMIT 100`, [s.start_lead_min, s.late_alert_min, branchId], db);
}

// ------------------------------------------------------------ captain view

/** A captain's jobs between two local dates, plus their working hours, for «جدولي». */
export async function captainSchedule(captainId: string, from: string, days: number) {
  const st = await getSettings();
  const to = addDays(from, days);
  const cap = await one("SELECT schedule FROM captains WHERE id=$1", [captainId]);
  const rows = await q(
    `SELECT b.kind, lower(b.during) AS starts_at, upper(b.during) AS ends_at,
            o.id, o.order_no, o.status, o.scheduled_at, o.duration_min, o.address_text, o.lat, o.lng, o.notes, o.total, o.payment_method,
            o.vehicle_snapshot, o.created_at, s.name_ar AS service_name_ar, s.name_en AS service_name_en, u.name AS customer_name
       FROM captain_bookings b JOIN orders o ON o.id=b.order_id JOIN services s ON s.id=o.service_id JOIN users u ON u.id=o.user_id
      WHERE b.captain_id=$1 AND b.during && tstzrange($2, $3) AND o.status <> 'cancelled'
      ORDER BY lower(b.during)`, [captainId, at(from, 0), at(to, 0)]);
  return { from, days, hours: cap?.schedule ?? st.booking.hours, buffer_min: st.booking.buffer_min,
    items: rows.map((r: any) => ({ ...r, ends_at: r.scheduled_at ? new Date(new Date(r.ends_at).getTime() - (r.kind === "scheduled" ? st.booking.buffer_min * 60_000 : 0)).toISOString() : r.ends_at })) };
}

// ------------------------------------------------------------ admin view

/** Per-hour capacity for a day: captains free / booked, plus each captain's day. */
export async function availabilityBoard(db: Db, date: string, zoneId: number | null, branchId: number | null = null) {
  const st = await getSettings(db);
  const grid = await daySlots(db, date, zoneId, Math.max(st.booking.slot_min, 30));
  const caps = await q(
    `SELECT c.id, c.name, c.photo_url, c.is_online, c.status, c.schedule,
            EXISTS (SELECT 1 FROM orders o WHERE (o.captain_id=c.id OR o.helper_id=c.id) AND o.status IN ('accepted','en_route','arrived','washing')) AS busy,
            COALESCE((SELECT array_agg(cz.zone_id) FROM captain_zones cz WHERE cz.captain_id=c.id), '{}') AS zone_ids
       FROM captains c WHERE c.status='active'
        AND ($1::int IS NULL OR NOT EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id=c.id)
             OR EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id=c.id AND cz.zone_id=$1))
        AND ($2::int IS NULL OR c.branch_id = $2)
        AND ($1::int IS NULL OR c.branch_id IS NOT DISTINCT FROM (SELECT branch_id FROM zones WHERE id = $1))
      ORDER BY c.name`, [zoneId, branchId], db);
  const bookings = await q(
    `SELECT b.captain_id, b.kind, lower(b.during) AS starts_at, upper(b.during) AS ends_at, o.id AS order_id, o.order_no, o.status,
            s.name_ar AS service_name_ar, s.name_en AS service_name_en
       FROM captain_bookings b JOIN orders o ON o.id=b.order_id JOIN services s ON s.id=o.service_id
      WHERE b.during && tstzrange($1, $2) AND o.status <> 'cancelled' AND ($3::int IS NULL OR o.branch_id = $3) ORDER BY lower(b.during)`, [at(date, 0), at(date, 24 * 60), branchId], db);
  const blocks = await q(`SELECT b.*, to_char(b.day,'YYYY-MM-DD') AS day, z.name_ar AS zone_name_ar FROM booking_blocks b LEFT JOIN zones z ON z.id=b.zone_id
                            WHERE b.day=$1 AND ($2::int IS NULL OR z.branch_id = $2) ORDER BY b.start_time NULLS FIRST`, [date, branchId], db);
  const confirmed = bookings.filter((b: any) => b.kind === "scheduled").length;
  const captains = caps.map((c: any) => ({ ...c,
    state: c.busy ? "busy" : c.is_online ? "available" : "offline", bookings: bookings.filter((b: any) => b.captain_id === c.id) }));
  // Staffing per zone against the operator's target (booking.zone_min). A captain without zones counts everywhere.
  const zoneRows = await q("SELECT id, name_ar, name_en, color FROM zones WHERE is_active AND kind='service' AND ($1::int IS NULL OR branch_id = $1) ORDER BY name_ar", [branchId], db);
  const zoneMin = st.booking.zone_min ?? {};
  const zones = zoneRows.map((z: any) => {
    const mine = captains.filter((c: any) => !c.zone_ids?.length || c.zone_ids.includes(z.id));
    return { ...z, min: Number(zoneMin[String(z.id)] ?? 0), active: mine.length, online: mine.filter((c: any) => c.state !== "offline").length,
      available: mine.filter((c: any) => c.state === "available").length };
  });
  return { date, settings: st.booking, slots: grid.slots, captains, confirmed, blocks, zones };
}

export { hhmm };
export const emitScheduleChange = (captainId: string | null) => { if (captainId) emit(rooms.captain(captainId), "schedule:update", {}); };
