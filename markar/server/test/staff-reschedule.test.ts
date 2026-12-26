/** Staff can move a booking to any coming minute, right up to the captain's arrival; nobody is booked twice. */
import { afterAll, beforeAll, expect, it } from "vitest";
import { activateDueBookings } from "../src/services/booking.js";
import { addVehicle, adminLogin, Api, BAGHDAD, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, setSetting, socket, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api, off: string[] = [];
const caps: Awaited<ReturnType<typeof onlineCaptain>>[] = [];
const day = (n: number) => new Date(Date.now() + 3 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const at = (d: string, t: string) => new Date(`${d}T${t}:00+03:00`).toISOString();
const inMin = (m: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + m * 60_000).toISOString();
const book = async (when: string) => {
  const c = await loginCustomer(ctx.base, "زبون موعد"), car = await addVehicle(c.api);
  const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD, scheduledAt: when })).order;
  return { c, id: o.id as string };
};
const row = (id: string) => one("SELECT status, captain_id, scheduled_at, accepted_at, en_route_at FROM orders WHERE id=$1", [id]);
const move = (id: string, when: string) => admin.post(`/admin/orders/${id}/reschedule`, { scheduledAt: when });
/** Brings a booking to `m` minutes from now, as time passing would. */
const soon = async (id: string, m: number) => {
  await q("UPDATE orders SET scheduled_at=$2 WHERE id=$1", [id, inMin(m)]);
  await q("UPDATE captain_bookings SET during=tstzrange($2::timestamptz, $2::timestamptz + interval '45 minutes') WHERE order_id=$1", [id, inMin(m)]);
};
const cancel = (id: string) => admin.ok("POST", `/admin/orders/${id}/cancel`, { reason: "نهاية الاختبار" });

beforeAll(async () => {
  ctx = await startServer(); await resetCaptains();
  off = (await q<{ id: string }>("UPDATE captains SET status='suspended' WHERE status='active' RETURNING id")).map((r) => r.id);
  await q("DELETE FROM captain_bookings");
  admin = (await adminLogin(ctx.base)).api;
  await setSetting("booking", { enabled: true, days_ahead: 7, slot_min: 30, lead_min: 60, buffer_min: 15, start_lead_min: 45, customer_change_until_min: 60, break_from: "", break_to: "",
    hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["08:00", "20:00"]]])) });
  for (let i = 0; i < 2; i++) caps.push(await onlineCaptain(ctx.base, admin, `كابتن موعد ${i}`, near(300 * (i + 1), 0).lat, near(300 * (i + 1), 0).lng));
});
afterAll(async () => {
  await q("UPDATE captains SET status='suspended', is_online=false WHERE id = ANY($1::uuid[])", [caps.map((c) => c.id)]);
  await q("UPDATE captains SET status='active' WHERE id = ANY($1::uuid[])", [off]);
  await q("DELETE FROM captain_bookings"); await ctx.close();
});

it("moves a booking minutes before its time, to any minute, while the customer can't", async () => {
  const { c, id } = await book(at(day(1), "10:00"));
  await soon(id, 5);
  const before = await row(id);
  expect((await c.api.post(`/customer/orders/${id}/reschedule`, { scheduledAt: at(day(1), "12:00") })).body.error.code).toBe("too_late_to_change");
  const to = inMin(17);                                   // not on the 30-minute grid, and inside the notice period
  expect((await move(id, to)).status).toBe(200);
  expect(await row(id)).toMatchObject({ status: "scheduled", captain_id: before.captain_id, scheduled_at: new Date(to) });
  expect((await move(id, at(day(1), "23:10"))).status).toBe(200); // outside working hours: staff's decision
  expect((await move(id, at(day(1), "23:10"))).body.error.code).toBe("same_time");
  expect((await move(id, inMin(-10))).body.error.code).toBe("slot_past");
  expect((await move(id, inMin(90 * 1440))).body.error.code).toBe("slot_too_far");
  const log = (await admin.ok("GET", `/admin/orders/${id}`)).events.filter((e: any) => e.status === "rescheduled");
  expect(log.map((e: any) => e.data.to)).toEqual([to, at(day(1), "23:10")]);
  const told = await one("SELECT count(*)::int n FROM notifications WHERE recipient_id=$1 AND title='تغيّر موعد غسلتك'", [c.user?.id ?? (await one("SELECT user_id FROM orders WHERE id=$1", [id])).user_id]);
  expect(told.n).toBe(2);
  await cancel(id);
});

it("a job the captain is already preparing for or driving to can still move", async () => {
  const { id } = await book(at(day(1), "10:00"));
  await soon(id, 20); await activateDueBookings();
  const started = await row(id); expect(started.status).toBe("accepted");
  const cap = caps.find((x) => x.id === started.captain_id)!;
  expect((await move(id, inMin(30))).status).toBe(200);    // still close: he simply carries on
  expect(await row(id)).toMatchObject({ status: "accepted", captain_id: cap.id });
  await cap.api.ok("POST", `/captain/orders/${id}/en-route`);
  expect((await move(id, at(day(1), "15:00"))).status).toBe(200); // later: back to his schedule
  expect(await row(id)).toMatchObject({ status: "scheduled", captain_id: cap.id, accepted_at: null, en_route_at: null });
  expect((await cap.api.ok("GET", "/captain/current")).order).toBeNull();
  await soon(id, 20); await activateDueBookings();         // and it starts again by itself
  expect((await row(id)).status).toBe("accepted");
  await cap.api.ok("POST", `/captain/orders/${id}/arrive`);
  expect((await move(id, at(day(1), "16:00"))).body.error.code).toBe("not_reschedulable");
  await cancel(id);
});

it("never books a captain twice: another one takes it, and with none free nothing changes", async () => {
  const a = await book(at(day(2), "10:00")), b = await book(at(day(2), "10:00"));
  const c = await book(at(day(2), "14:00"));
  expect((await move(c.id, at(day(2), "10:20"))).body.error.code).toBe("slot_full");
  expect(await row(c.id)).toMatchObject({ status: "scheduled", scheduled_at: new Date(at(day(2), "14:00")) });
  expect((await one("SELECT count(*)::int n FROM captain_bookings WHERE order_id=$1", [c.id])).n).toBe(1);
  await cancel(b.id);
  // The captain of `a` is preparing for it; moved onto a time he has another job, the free captain takes it.
  const mine = (await row(a.id)).captain_id, other = caps.find((x) => x.id !== mine)!;
  await q("UPDATE orders SET captain_id=$2 WHERE id=$1", [c.id, mine]); await q("UPDATE captain_bookings SET captain_id=$2 WHERE order_id=$1", [c.id, mine]);
  await soon(a.id, 20); await activateDueBookings();
  const s = await socket(ctx.base, (await caps.find((x) => x.id === mine)!.api.ok("GET", "/captain/me")).socketToken ?? caps.find((x) => x.id === mine)!.socketToken);
  expect((await move(a.id, at(day(2), "14:10"))).status).toBe(200);
  expect(await row(a.id)).toMatchObject({ status: "scheduled", captain_id: other.id });
  await waitFor(() => s.events.find((x) => x.e === "order:cancelled" && x.d.order_id === a.id), 3000, "gone from the first captain"); s.close();
  await cancel(a.id); await cancel(c.id);
});

it("a booking that lost its captain gets one for the new time", async () => {
  const { id } = await book(at(day(3), "10:00"));
  await q("UPDATE orders SET status='no_captain', captain_id=NULL WHERE id=$1", [id]); await q("DELETE FROM captain_bookings WHERE order_id=$1", [id]);
  expect((await move(id, at(day(3), "11:00"))).status).toBe(200);
  const r = await row(id); expect(r.status).toBe("scheduled"); expect(r.captain_id).toBeTruthy();
  await cancel(id);
});
