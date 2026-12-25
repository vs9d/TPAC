import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { learnInterval, sendWashReminders } from "../src/services/reminders.js";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, one, onlineCaptain, resetCaptains, serviceId, setSetting, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => {
  ctx = await startServer(); admin = (await adminLogin(ctx.base)).api;
  await setSetting("reminders", { enabled: true, default_days: 10, min_days: 5, max_days: 30, hour_from: 0, hour_to: 24 });
});
afterAll(async () => { await setSetting("reminders", { enabled: false, hour_from: 10, hour_to: 20 }); await ctx.close(); });

async function wash(c: Api, carId: string) {
  await resetCaptains();
  const cap = await onlineCaptain(ctx.base, admin, "كابتن التذكير", near(150, 0).lat, near(150, 0).lng);
  const o = (await c.ok("POST", "/customer/orders", { vehicleId: carId, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD, addressText: "البيت" })).order;
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const s of ["en-route", "arrive", "start", "complete"]) {
    if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
  }
  await waitFor(async () => (await one("SELECT status FROM orders WHERE id=$1", [o.id])).status === "closed" || null, 3000, "closed");
  return o;
}
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const cfg = { default_days: 10, min_days: 5, max_days: 30 };

describe("smart wash reminder", () => {
  it("learns the customer's rhythm from their wash days", () => {
    expect(learnInterval([daysAgo(1)], cfg)).toEqual({ intervalDays: 10, learned: false });
    expect(learnInterval([daysAgo(0), daysAgo(7), daysAgo(14), daysAgo(22)], cfg)).toEqual({ intervalDays: 7, learned: true });
    // Two cars the same day count as one wash day.
    const noon = Date.UTC(2026, 5, 10, 12); // a fixed hour: just after midnight, "an hour ago" is another day
    expect(learnInterval([new Date(noon), new Date(noon - 3600_000), new Date(noon - 6 * 86400_000)], cfg).intervalDays).toBe(6);
    // Kept within the business's limits.
    expect(learnInterval([daysAgo(0), daysAgo(1), daysAgo(2)], cfg).intervalDays).toBe(5);
    expect(learnInterval([daysAgo(0), daysAgo(90)], cfg).intervalDays).toBe(30);
  });

  it("reminds once when it's time, opens a one-tap rebook, and respects opt-out", async () => {
    const c = await loginCustomer(ctx.base, "زبون التذكير");
    const car = await addVehicle(c.api);
    const o = await wash(c.api, car.id);
    // Two days after the wash: too early.
    await one("UPDATE orders SET completed_at=$2 WHERE id=$1", [o.id, daysAgo(2)]);
    await sendWashReminders();
    expect(await one("SELECT 1 FROM wash_reminders WHERE last_order_id=$1", [o.id])).toBeNull();
    expect((await c.api.ok("GET", "/customer/home")).reminder).toBeNull();
    // Eleven days later (default rhythm 10): due.
    await one("UPDATE orders SET completed_at=$2 WHERE id=$1", [o.id, daysAgo(11)]);
    await sendWashReminders();
    const n = await one("SELECT n.* FROM notifications n JOIN orders o ON o.user_id=n.recipient_id WHERE o.id=$1 AND n.kind='wash_reminder'", [o.id]);
    expect(n.body).toContain("11");
    expect(n.data.url).toBe(`/rebook/${o.id}`);
    // Only once per wash.
    await sendWashReminders();
    expect((await one("SELECT count(*)::int c FROM wash_reminders WHERE last_order_id=$1", [o.id])).c).toBe(1);
    expect((await c.api.ok("GET", "/customer/home")).reminder).toMatchObject({ days: 11, interval: 10, orderId: o.id });
    // The rebook link fills in the last wash and counts as opened.
    const rb = await c.api.ok("GET", `/customer/rebook/${o.id}`);
    expect(rb.vehicle.id).toBe(car.id);
    expect(rb.service.key).toBe("exterior");
    expect(rb.place).toMatchObject({ lat: BAGHDAD.lat, lng: BAGHDAD.lng, addressText: "البيت" });
    expect((await one("SELECT opened_at FROM wash_reminders WHERE last_order_id=$1", [o.id])).opened_at).toBeTruthy();
    // Another customer can't read it.
    const other = await loginCustomer(ctx.base);
    expect((await other.api.get(`/customer/rebook/${o.id}`)).status).toBe(404);
    // Turning it off hides the card.
    expect((await c.api.ok("PATCH", "/customer/me", { washReminders: false })).wash_reminders).toBe(false);
    expect((await c.api.ok("GET", "/customer/home")).reminder).toBeNull();
    // Staff see how it's doing.
    const st = await admin.ok("GET", "/admin/reminders/stats");
    expect(st.sent).toBeGreaterThanOrEqual(1);
    expect(st.opened).toBeGreaterThanOrEqual(1);
  });

  it("stays quiet outside the sending hours and while an order is open", async () => {
    await setSetting("reminders", { hour_from: 0, hour_to: 1 });
    const c = await loginCustomer(ctx.base, "زبون الساعات");
    const car = await addVehicle(c.api);
    const o = await wash(c.api, car.id);
    await one("UPDATE orders SET completed_at=$2 WHERE id=$1", [o.id, daysAgo(15)]);
    const late = new Date(Date.UTC(2026, 0, 1, 12)); // 3 pm in Baghdad
    expect(await sendWashReminders(late)).toBe(0);
    await setSetting("reminders", { hour_from: 0, hour_to: 24 });
    // A booking/order in progress: no reminder.
    const open = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    await sendWashReminders();
    expect(await one("SELECT 1 FROM wash_reminders WHERE last_order_id=$1", [o.id])).toBeNull();
    expect((await c.api.ok("GET", "/customer/home")).reminder).toBeNull();
    await c.api.post(`/customer/orders/${open.id}/cancel`, { reason: "تجربة" });
  });
});
