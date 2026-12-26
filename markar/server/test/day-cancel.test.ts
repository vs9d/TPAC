/** Calling off a day: only that day's bookings go, and each customer gets one message with a code only they can use. */
import { afterAll, beforeAll, expect, it } from "vitest";
import { addVehicle, adminLogin, Api, BAGHDAD, ledgerOk, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, setSetting, startServer, topupViaSandbox, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api, off: string[] = [], svc = 0;
const caps: string[] = [];
const day = (n: number) => new Date(Date.now() + 3 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);
const D = day(4), NEXT = day(5);
const at = (d: string, t: string) => new Date(`${d}T${t}:00+03:00`).toISOString();
const customer = async (name: string) => { const c = await loginCustomer(ctx.base, name); return { ...c, car: await addVehicle(c.api) }; };
const book = async (c: Awaited<ReturnType<typeof customer>>, when: string, method = "cash") =>
  (await c.api.ok("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: svc, paymentMethod: method, ...BAGHDAD, scheduledAt: when })).order;
const send = (x: object = {}) => admin.post("/admin/day-cancel", { date: D, discount: 50, validDays: 30, title: "نعتذر", body: "انلغى حجزك ليوم {day}، كودك {code} لحد {until}", ...x });
const msgs = (order: any) => q("SELECT title, body, data FROM notifications WHERE recipient_id=(SELECT user_id FROM orders WHERE id=$1) AND kind='apology' ORDER BY created_at", [order.id]);
const status = async (o: any) => (await one("SELECT status FROM orders WHERE id=$1", [o.id])).status;

beforeAll(async () => {
  ctx = await startServer(); await resetCaptains();
  off = (await q<{ id: string }>("UPDATE captains SET status='suspended' WHERE status='active' RETURNING id")).map((r) => r.id);
  await q("DELETE FROM captain_bookings"); await q("DELETE FROM booking_blocks WHERE day IN ($1,$2)", [D, NEXT]);
  // Leftovers of other test files on this day.
  await q("UPDATE orders SET scheduled_at=NULL WHERE (scheduled_at AT TIME ZONE 'Asia/Baghdad')::date IN ($1,$2)", [D, NEXT]);
  admin = (await adminLogin(ctx.base)).api; svc = await serviceId("exterior");
  await setSetting("booking", { enabled: true, days_ahead: 7, slot_min: 30, lead_min: 60, buffer_min: 15, start_lead_min: 45, break_from: "", break_to: "", hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "00:00"]]])) });
  for (let i = 0; i < 3; i++) caps.push((await onlineCaptain(ctx.base, admin, `كابتن يوم ${i}`, near(300 * (i + 1), 0).lat, near(300 * (i + 1), 0).lng)).id);
});
afterAll(async () => {
  await q("UPDATE captains SET status='suspended', is_online=false WHERE id = ANY($1::uuid[])", [caps]);
  await q("UPDATE captains SET status='active' WHERE id = ANY($1::uuid[])", [off]);
  await q("DELETE FROM captain_bookings"); await q("DELETE FROM booking_blocks WHERE day IN ($1,$2)", [D, NEXT]); await ctx.close();
});

it("cancels that day only, refunds, closes it and gives each customer a personal 50% code once", async () => {
  const a = await customer("زبون أ"), b = await customer("زبون ب"), c = await customer("زبون ج");
  await topupViaSandbox(ctx.base, b.api, 60000);
  const a1 = await book(a, at(D, "00:00")), a2 = await book(a, at(D, "22:00")), b1 = await book(b, at(D, "12:00"), "wallet");
  const c1 = await book(c, at(D, "15:00")), nextDay = await book(c, at(NEXT, "00:00"));
  await admin.ok("POST", `/admin/orders/${c1.id}/cancel`, { reason: "ظروف" }); // cancelled by hand before
  const pre = await admin.ok("GET", `/admin/day-cancel?date=${D}`);
  expect([pre.open.length, pre.cancelled.length, pre.underway.length]).toEqual([3, 1, 0]);

  const r = (await send()).body;
  expect(r).toMatchObject({ cancelled: 3, customers: 3, codes: 3, failed: [] });
  expect(r.unreachable.length).toBe(3);                    // no phone in the test has notifications on
  for (const o of [a1, a2, b1]) expect(await status(o)).toBe("cancelled");
  expect(await status(nextDay)).toBe("scheduled");
  const ma = await msgs(a1), mb = await msgs(b1), mc = await msgs(c1);
  expect([ma.length, mb.length, mc.length]).toEqual([1, 1, 1]); // two bookings, one message
  expect(ma[0].body).not.toContain("{"); expect(ma[0].body).not.toContain("محفظتك");
  expect(mb[0].body).toContain(`${Number(b1.total).toLocaleString("en")} د.ع لمحفظتك`);
  // …and not the ordinary cancellation message on top.
  expect((await one("SELECT count(*)::int n FROM notifications WHERE data->>'order_id'=$1 AND recipient_type='customer' AND title='تم إلغاء طلبك'", [a1.id])).n).toBe(0);
  expect((await a.api.post("/customer/orders", { vehicleId: a.car.id, serviceId: svc, paymentMethod: "cash", ...BAGHDAD, scheduledAt: at(D, "10:00") })).status).toBe(400); // day closed

  const code = new URLSearchParams(ma[0].data.link.split("?")[1]).get("code")!;
  expect(ma[0].body).toContain(code);
  const again = (who: typeof a) => who.api.post("/customer/orders", { vehicleId: who.car.id, serviceId: svc, paymentMethod: "cash", ...BAGHDAD, scheduledAt: at(NEXT, "10:00"), promoCode: code });
  expect((await again(b)).body.error.code).toBe("promo_invalid"); // someone else's
  const used = (await again(a)).body.order;
  expect(Number(used.promo_discount) / Number(used.subtotal)).toBeCloseTo(0.5, 1);
  expect((await again(a)).body.error.code).toMatch(/^promo_/);  // once

  expect((await send()).body.error.code).toBe("no_bookings");   // pressing twice sends nothing
  expect((await msgs(a1)).length).toBe(1);
  expect(await ledgerOk()).toBe(true);
});

it("can apologise without a discount and refuses bad input and people without permission", async () => {
  const c = await customer("زبون د"), o = await book(c, at(NEXT, "16:00"));
  expect((await send({ date: "2026-02-31" })).status).toBe(400);
  expect((await send({ date: NEXT, discount: 150 })).status).toBe(400);
  expect((await c.api.post("/admin/day-cancel", {})).status).toBeGreaterThanOrEqual(401);
  expect(await status(o)).toBe("scheduled");
  const r = (await send({ date: NEXT, discount: 0, closeDay: false, body: "نعتذر منك، انلغى حجزك" })).body;
  expect(r.codes).toBe(0);
  expect((await msgs(o))[0]).toMatchObject({ body: "نعتذر منك، انلغى حجزك", data: { link: "/order" } });
  expect(await one("SELECT 1 FROM booking_blocks WHERE day=$1", [NEXT])).toBeNull();
});
