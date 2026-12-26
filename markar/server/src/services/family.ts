import { one, pool, q, tx, type Db } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { getSettings, type Settings } from "../lib/settings.js";
import { emitScheduleChange, holdOnDemand, jobMinutes } from "./booking.js";
import { dispatchOrder } from "./dispatch.js";
import { Effects, notify, notifyAdmins } from "./notify.js";
import { cancelOrder, placeOrder, startSearch } from "./orders.js";
import { addEvent, broadcastOrder, forAudience, loadOrder, orderPerks } from "./orderView.js";
import { quote } from "./pricing.js";
import { assertCoverage } from "./zones.js";

/**
 * «طلب للعائلة»: several of the customer's own cars at one place and time. Each car is its own order. The cars
 * are dealt across the number of captains the customer picked («lanes»): car 1 → captain 1, car 2 → captain 2, …
 * and round again. Each captain washes their cars one after another; the business sets a fee per captain.
 */
export type FamilyInput = {
  vehicleIds: string[]; serviceId: number; addonIds?: number[]; captains: number;
  lat: number; lng: number; addressText?: string | null; notes?: string | null;
  paymentMethod: "cash" | "wallet"; scheduledAt?: string | null;
};

export function familyConfig(s: Settings) {
  const f = s.family ?? { enabled: false, max_cars: 6, max_captains: 3, captain_fees: [] };
  const maxCaptains = Math.max(1, Math.min(10, Math.trunc(f.max_captains || 1)));
  const fees = Array.from({ length: maxCaptains }, (_, i) => Math.max(0, Math.trunc(Number(f.captain_fees?.[i] ?? f.captain_fees?.at(-1) ?? 0))));
  return { enabled: !!f.enabled, max_cars: Math.max(2, Math.min(20, Math.trunc(f.max_cars || 6))), max_captains: maxCaptains, captain_fees: fees };
}

/** Which captain washes the car at position `i` (0-based), and its turn with that captain. */
export const laneOf = (i: number, captains: number) => ({ lane: (i % captains) + 1, seq: Math.floor(i / captains) + 1 });

async function check(db: Db, userId: string, input: FamilyInput) {
  const s = await getSettings(db);
  const f = familyConfig(s);
  if (!f.enabled) throw bad("family_disabled", "طلب العائلة غير متاح حالياً");
  const ids = [...new Set(input.vehicleIds)];
  if (ids.length !== input.vehicleIds.length) throw bad("family_cars", "اختر كل سيارة مرة وحدة");
  if (ids.length < 2) throw bad("family_cars", "اختر سيارتين أو أكثر");
  if (ids.length > f.max_cars) throw bad("family_cars", `الحد الأعلى ${f.max_cars} سيارات بالطلب الواحد`);
  if (input.captains < 1 || input.captains > Math.min(f.max_captains, ids.length)) throw bad("family_captains", "عدد الكباتن غير متاح");
  if (input.paymentMethod === "cash" && !s.orders.allow_cash) throw bad("method_disabled", "الدفع النقدي غير متاح حالياً");
  if (input.paymentMethod === "wallet" && !s.orders.allow_wallet) throw bad("method_disabled", "الدفع من المحفظة غير متاح حالياً");
  const cars = await q<{ id: string; vehicle_type_id: number }>(
    `SELECT id, vehicle_type_id FROM customer_vehicles WHERE user_id=$1 AND company_id IS NULL AND deleted_at IS NULL AND id = ANY($2::uuid[])`, [userId, ids], db);
  if (cars.length !== ids.length) throw bad("vehicle_not_found", "اختر من سياراتك المحفوظة");
  // Keep the customer's order of the cars: the first ones are washed first.
  return { s, f, cars: ids.map((id) => cars.find((c) => c.id === id)!) };
}

/** Prices every car, with each captain's fee on the first car of their lane. */
export async function quoteFamily(userId: string, input: FamilyInput) {
  const { f, cars } = await check(pool, userId, input);
  const zone = await assertCoverage(pool, input.lat, input.lng);
  const minutes = await jobMinutes(pool, input.serviceId, input.addonIds ?? []);
  const items: { vehicleId: string; lane: number; seq: number; captain_fee: number; wash: number; subtotal: number; discount: number; total: number }[] = [];
  for (const [i, car] of cars.entries()) {
    const { lane, seq } = laneOf(i, input.captains);
    const fee = seq === 1 ? f.captain_fees[lane - 1] : 0;
    const qt = await quote(pool, userId, { vehicleTypeId: car.vehicle_type_id, serviceId: input.serviceId, addonIds: input.addonIds,
      paymentMethod: input.paymentMethod, branchId: zone?.branch_id ?? null, familyCaptain: fee > 0 ? { index: lane, fee } : null });
    items.push({ vehicleId: car.id, lane, seq, captain_fee: fee, wash: qt.subtotal - fee, subtotal: qt.subtotal, discount: qt.tierDiscount, total: qt.total });
  }
  const sum = (k: "subtotal" | "discount" | "total" | "captain_fee" | "wash") => items.reduce((a, x) => a + x[k], 0);
  const perLane = Math.ceil(cars.length / input.captains);
  return { items, captains: f.captain_fees.slice(0, input.captains).map((fee, i) => ({ index: i + 1, fee, cars: items.filter((x) => x.lane === i + 1).length })),
    wash: sum("wash"), captain_fees: sum("captain_fee"), subtotal: sum("subtotal"), discount: sum("discount"), total: sum("total"),
    minutes_per_car: minutes, estimated_minutes: perLane * minutes };
}

/** Books all the cars at once: either every car gets its order, or none does. */
export async function createFamily(userId: string, input: FamilyInput, clientKey: string | null) {
  if (clientKey) {
    const dup = await one("SELECT id FROM order_groups WHERE user_id=$1 AND client_key=$2", [userId, clientKey]);
    if (dup) return { groupId: dup.id as string, duplicate: true };
  }
  const fx = new Effects();
  const groupId = await tx(async (c) => {
    const { s, f, cars } = await check(c, userId, input);
    const start = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const g = await one(`INSERT INTO order_groups(user_id, captains, cars, scheduled_at, client_key) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [userId, input.captains, cars.length, start, clientKey], c);
    const laneCaptain = new Map<number, string>();
    let gap = 0; // a lane's next car starts after the previous one and the booking buffer
    // First cars of every lane first, so each captain is reserved before their later cars.
    const order = cars.map((car, i) => ({ car, ...laneOf(i, input.captains) })).sort((a, b) => a.seq - b.seq || a.lane - b.lane);
    for (const { car, lane, seq } of order) {
      const others = [...laneCaptain.entries()].filter(([l]) => l !== lane).map(([, id]) => id);
      const at = start ? new Date(start.getTime() + (seq - 1) * gap * 60_000) : null;
      const r = await placeOrder(c, fx, userId, {
        vehicleId: car.id, serviceId: input.serviceId, addonIds: input.addonIds, lat: input.lat, lng: input.lng,
        addressText: input.addressText ?? null, notes: input.notes ?? null, paymentMethod: input.paymentMethod,
        scheduledAt: at ? at.toISOString() : null, clientKey: clientKey ? `${clientKey}:${car.id}` : null,
        group: { id: g.id, lane, seq, captains: input.captains, fee: seq === 1 ? f.captain_fees[lane - 1] : 0, queued: !start && seq > 1,
          captainId: seq > 1 ? laneCaptain.get(lane) ?? null : null, exclude: others },
      });
      if (seq === 1 && r.captainId) laneCaptain.set(lane, r.captainId);
      gap = r.minutes + (s.booking.buffer_min ?? 0);
    }
    fx.add(() => afterFamilyPlaced(g.id));
    return g.id as string;
  });
  await fx.flush();
  return { groupId, duplicate: false };
}

async function groupOrders(db: Db, groupId: string) {
  const ids = await q<{ id: string }>("SELECT id FROM orders WHERE group_id=$1 ORDER BY group_lane, group_seq", [groupId], db);
  const out = [];
  for (const r of ids) out.push(await loadOrder(db, r.id));
  return out;
}

/** One message for the whole family order (not one per car); the first car of each captain starts searching. */
async function afterFamilyPlaced(groupId: string) {
  const orders = await groupOrders(pool, groupId);
  if (!orders.length) return;
  for (const o of orders) await broadcastOrder(pool, o.id);
  const first = orders[0];
  const n = orders.length;
  const captains = new Set(orders.map((o) => o.group_lane)).size;
  if (first.scheduled_at) {
    const when = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })
      .format(new Date(Math.min(...orders.map((o) => new Date(o.scheduled_at).getTime()))));
    await notify({ to: { type: "customer", id: first.user_id }, kind: "booking_confirmed", title: "تم تأكيد موعد العائلة ✅",
      body: `${n} سيارات بـ ${captains} ${captains === 1 ? "كابتن" : "كباتن"} يوم ${when}. سنذكّرك قبل الموعد`, data: { group_id: groupId } });
    const byCaptain = new Map<string, number>();
    for (const o of orders) if (o.captain_id) byCaptain.set(o.captain_id, (byCaptain.get(o.captain_id) ?? 0) + 1);
    for (const [cap, cars] of byCaptain) {
      emitScheduleChange(cap);
      await notify({ to: { type: "captain", id: cap }, kind: "booking_new", title: "حجز عائلة جديد بجدولك",
        body: `${cars} ${cars === 1 ? "سيارة" : "سيارات"} لنفس الزبون • ${when}${first.address_text ? ` • ${first.address_text}` : ""}`, data: { order_id: orders.find((o) => o.captain_id === cap)!.id } });
    }
    await notifyAdmins("booking_new", `حجز عائلة: ${n} سيارات`, `${first.service_name_ar} • ${when} • ${first.customer_name ?? ""}${orderPerks(orders)}`, { order_id: first.id });
    return;
  }
  await notify({ to: { type: "customer", id: first.user_id }, kind: "order_status", title: "تم استلام طلب العائلة",
    body: `${n} سيارات بـ ${captains} ${captains === 1 ? "كابتن" : "كباتن"}، نبحث الآن عن أقرب الكباتن`, data: { group_id: groupId } });
  const total = orders.reduce((a, o) => a + Number(o.total), 0);
  await notifyAdmins("order_new", `طلب عائلة: ${n} سيارات`, `${first.service_name_ar} • ${captains} كباتن • ${total.toLocaleString("en")} د.ع • ${first.customer_name ?? ""}${orderPerks(orders)}`, { order_id: first.id });
  for (const o of orders) if (o.status === "searching") await dispatchOrder(o.id);
}

/**
 * A captain finished a car: their next car of the same family order becomes their job straight away, at the
 * same place («وصل»). Runs inside the completion transaction.
 */
export async function chainNextCar(c: Db, done: any, captainId: string, fx: Effects) {
  if (!done.group_id) return;
  const next = await one(
    `SELECT * FROM orders WHERE group_id=$1 AND group_lane=$2 AND group_seq > $3 AND id <> $4
        AND (status='received' OR (status='scheduled' AND captain_id=$5))
      ORDER BY group_seq LIMIT 1 FOR UPDATE`, [done.group_id, done.group_lane, done.group_seq, done.id, captainId], c);
  if (!next) return;
  await q(`UPDATE orders SET status='arrived', captain_id=$2, accepted_at=now(), en_route_at=now(), arrived_at=now(),
                  search_started_at=COALESCE(search_started_at, now()), updated_at=now() WHERE id=$1`, [next.id, captainId], c);
  await addEvent(c, next.id, "accepted", "system", null, "السيارة التالية لنفس الكابتن");
  await addEvent(c, next.id, "arrived", "system", null, "الكابتن موجود بالموقع");
  await holdOnDemand(c, next.id, captainId, (next.duration_min ?? 45) + 15);
  fx.add(async () => {
    emitScheduleChange(captainId);
    await broadcastOrder(pool, next.id);
    await notify({ to: { type: "captain", id: captainId }, kind: "assigned", title: "السيارة الجاية جاهزة 🚗",
      body: `نفس الزبون — الطلب ${next.order_no}. ابدأ الغسيل لما تكون جاهز`, data: { order_id: next.id } });
    await notify({ to: { type: "customer", id: next.user_id }, kind: "order_status", title: "الكابتن انتقل لسيارتك الثانية",
      body: `خلص سيارة وبدأ بالطلب ${next.order_no}`, data: { order_id: next.id, status: "arrived" } });
  });
}

/**
 * A car was cancelled: if its captain's lane has nothing live left, the next waiting car starts its own search.
 * Runs inside the cancellation transaction.
 */
export async function promoteNextCar(c: Db, cancelled: any, fx: Effects) {
  if (!cancelled.group_id || cancelled.status === "received") return;
  const live = await one(
    `SELECT 1 FROM orders WHERE group_id=$1 AND group_lane=$2 AND id <> $3
        AND status NOT IN ('received','completed','closed','cancelled') LIMIT 1`, [cancelled.group_id, cancelled.group_lane, cancelled.id], c);
  if (live) return;
  const next = await one(`SELECT id FROM orders WHERE group_id=$1 AND group_lane=$2 AND status='received' ORDER BY group_seq LIMIT 1 FOR UPDATE`,
    [cancelled.group_id, cancelled.group_lane], c);
  if (!next) return;
  await startSearch(c, next.id);
  fx.add(async () => { await broadcastOrder(pool, next.id); await dispatchOrder(next.id); });
}

/** The family order as the customer sees it: each car with its captain and status. */
export async function familyFor(userId: string, groupId: string) {
  const g = await one("SELECT * FROM order_groups WHERE id=$1 AND user_id=$2", [groupId, userId]);
  if (!g) throw notFound("الطلب غير موجود");
  const orders = (await groupOrders(pool, groupId)).map((o) => {
    const v = forAudience(o, "customer");
    return { ...v, queued: o.status === "received" };
  });
  return { ...g, orders, total: orders.reduce((a, o) => a + Number(o.total), 0) };
}

/** Cancels every car that can still be cancelled; the last cars go first so none is promoted on the way. */
export async function cancelFamily(userId: string, groupId: string, reason: string) {
  const g = await one("SELECT id FROM order_groups WHERE id=$1 AND user_id=$2", [groupId, userId]);
  if (!g) throw notFound("الطلب غير موجود");
  const orders = await q<{ id: string; order_no: string }>(
    `SELECT id, order_no FROM orders WHERE group_id=$1 AND status NOT IN ('completed','closed','cancelled') ORDER BY group_seq DESC, group_lane DESC`, [groupId]);
  if (!orders.length) throw conflict("not_cancellable", "ماكو سيارات تنلغي بهذا الطلب");
  const results = [];
  for (const o of orders) {
    try { await cancelOrder(o.id, { type: "customer", id: userId }, reason); results.push({ id: o.id, order_no: o.order_no, ok: true }); }
    catch (e: any) { results.push({ id: o.id, order_no: o.order_no, ok: false, message: e.message }); }
  }
  return results;
}

/** The family order in the admin's order page. */
export async function familySummary(db: Db, groupId: string) {
  return q(`SELECT o.id, o.order_no, o.status, o.group_lane, o.group_seq, o.total, o.vehicle_snapshot, c.name AS captain_name
              FROM orders o LEFT JOIN captains c ON c.id=o.captain_id WHERE o.group_id=$1 ORDER BY o.group_lane, o.group_seq`, [groupId], db);
}
