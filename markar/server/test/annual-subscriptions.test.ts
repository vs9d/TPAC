import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { subscriptionHousekeeping } from "../src/services/commerce.js";
import { Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, setSetting, startServer, topupViaSandbox, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => {
  ctx = await startServer();
  admin = (await adminLogin(ctx.base)).api;
  await setSetting("wallet", { max_topup: 2_000_000, max_balance: 5_000_000 });
});
afterAll(async () => { await ctx.close(); });

const vt = async (key: string) => (await one("SELECT id FROM vehicle_types WHERE key=$1", [key])).id as number;

async function washWith(c: Api, carId: string, subId: string) {
  await resetCaptains();
  const cap = await onlineCaptain(ctx.base, admin, "كابتن الاشتراك", near(150, 0).lat, near(150, 0).lng);
  const o = (await c.ok("POST", "/customer/orders", { vehicleId: carId, serviceId: await serviceId("full"), paymentMethod: "subscription", subscriptionId: subId, ...BAGHDAD })).order;
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const s of ["en-route", "arrive", "start"]) {
    if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
  }
  return { o, cap };
}
const mySub = async (c: Api, id: string) => (await c.ok("GET", "/customer/subscriptions")).subscriptions.find((s: any) => s.id === id);

describe("annual subscriptions", () => {
  it("ships Silver, Gold and Platinum priced for a sedan and a larger car", async () => {
    const plans = (await new Api(ctx.base).get("/catalog")).body.plans.filter((p: any) => p.tier);
    const sedan = await vt("sedan"), suv = await vt("suv");
    expect(plans.map((p: any) => [p.tier, p.washes, p.duration_days, p.prices[sedan], p.prices[suv]])).toEqual([
      ["silver", 24, 365, 319000, 379000], ["gold", 36, 365, 479000, 569000], ["platinum", 52, 365, 679000, 779000]]);
    expect(plans[0].features).toHaveLength(4);
  });

  it("is bought for one car, holds a wash while booked, counts it once done, and gives it back on cancel", async () => {
    const silver = await one("SELECT * FROM subscription_plans WHERE tier='silver'");
    const c = await loginCustomer(ctx.base, "زبون سنوي");
    const car = await addVehicle(c.api, "sedan");
    const car2 = await addVehicle(c.api, "sedan");
    await topupViaSandbox(ctx.base, c.api, 400000);

    // The size sent must match the car.
    const wrong = await c.api.post("/customer/subscriptions/buy", { planId: silver.id, method: "wallet", requestKey: `an-x-${c.id}`, vehicleId: car.id, vehicleTypeId: await vt("suv") });
    expect(wrong.body.error.code).toBe("vehicle_type_mismatch");
    const { subscription: sub } = await c.api.ok("POST", "/customer/subscriptions/buy", { planId: silver.id, method: "wallet", requestKey: `an-${c.id}`, vehicleId: car.id });
    expect(sub).toMatchObject({ vehicle_id: car.id, washes_total: 24, status: "active" });
    expect(sub.code).toMatch(/^SUB-[A-Z0-9]{8}$/);
    expect(sub.plan_snapshot).toMatchObject({ price: 319000, tier: "silver" });
    expect((await c.api.ok("GET", "/customer/me")).wallet_balance).toBe(81000);
    expect(await one("SELECT 1 AS x FROM notifications WHERE recipient_id=$1 AND title LIKE 'تم تفعيل اشتراكك%'", [c.id])).toBeTruthy();

    // Another car of the customer is not covered.
    const other = await c.api.post("/customer/orders", { vehicleId: car2.id, serviceId: await serviceId("full"), paymentMethod: "subscription", subscriptionId: sub.id, ...BAGHDAD });
    expect(other.body.error.code).toBe("subscription_car");

    // Booked: held, not used. Cancelled: back.
    await resetCaptains();
    await onlineCaptain(ctx.base, admin, "كابتن", near(150, 0).lat, near(150, 0).lng);
    const o1 = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "subscription", subscriptionId: sub.id, ...BAGHDAD })).order;
    expect(o1.total).toBe(0);
    expect(await mySub(c.api, sub.id)).toMatchObject({ washes_done: 0, washes_held: 1, remaining: 23 });
    expect(await one("SELECT 1 AS x FROM notifications WHERE recipient_id=$1 AND title LIKE 'انحجزت غسلتك من الاشتراك%'", [c.id])).toBeTruthy();
    await c.api.ok("POST", `/customer/orders/${o1.id}/cancel`, { reason: "تجربة" });
    expect(await mySub(c.api, sub.id)).toMatchObject({ washes_done: 0, washes_held: 0, remaining: 24 });

    // Completed: used once, even if completion is retried.
    const { o, cap } = await washWith(c.api, car.id, sub.id);
    await cap.api.ok("POST", `/captain/orders/${o.id}/complete`);
    const again = await cap.api.post(`/captain/orders/${o.id}/complete`);
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect(await mySub(c.api, sub.id)).toMatchObject({ washes_done: 1, washes_held: 0, remaining: 23 });

    // "10 left" once.
    await q("UPDATE customer_subscriptions SET washes_used = washes_used + 12 WHERE id=$1", [sub.id]); // 11 left
    const w2 = await washWith(c.api, car.id, sub.id);
    await w2.cap.api.ok("POST", `/captain/orders/${w2.o.id}/complete`);
    const left = await q("SELECT title FROM notifications WHERE recipient_id=$1 AND title LIKE 'باقي % غسلات باشتراكك'", [c.id]);
    expect(left.map((n: any) => n.title)).toEqual(["باقي 10 غسلات باشتراكك"]);
    expect((await one("SELECT notified FROM customer_subscriptions WHERE id=$1", [sub.id])).notified).toContain("left10");
    expect(await ledgerOk()).toBe(true);
  });

  it("lets the admin search, pause with a reason, bring back, export and see totals", async () => {
    const gold = await one("SELECT * FROM subscription_plans WHERE tier='gold'");
    const c = await loginCustomer(ctx.base, "زبون گولد");
    const car = await addVehicle(c.api, "suv");
    await topupViaSandbox(ctx.base, c.api, 600000);
    const { subscription: sub } = await c.api.ok("POST", "/customer/subscriptions/buy", { planId: gold.id, method: "wallet", requestKey: `an-g-${c.id}`, vehicleId: car.id });
    expect(sub.plan_snapshot.price).toBe(569000);

    const found = await admin.ok("GET", `/admin/subscriptions?q=${sub.code}`);
    expect(found.map((s: any) => s.id)).toEqual([sub.id]);
    expect(found[0]).toMatchObject({ customer_name: "زبون گولد", remaining: 36, washes_done: 0 });

    const noReason = await admin.post(`/admin/subscriptions/${sub.id}/status`, { status: "suspended" });
    expect(noReason.status).toBe(400);
    await admin.ok("POST", `/admin/subscriptions/${sub.id}/status`, { status: "suspended", reason: "طلب الزبون" });
    const blocked = await c.api.post("/customer/orders", { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "subscription", subscriptionId: sub.id, ...BAGHDAD });
    expect(blocked.body.error.code).toBe("subscription_inactive");
    await admin.ok("POST", `/admin/subscriptions/${sub.id}/status`, { status: "active", reason: "رجعناه" });
    const detail = await admin.ok("GET", `/admin/subscriptions/${sub.id}`);
    expect(detail.subscription.status).toBe("active");
    expect(detail.log.map((l: any) => [l.action, l.reason])).toEqual([["subscription.activate", "رجعناه"], ["subscription.suspend", "طلب الزبون"]]);

    const sum = await admin.ok("GET", "/admin/subscriptions/summary");
    expect(sum.active).toBeGreaterThanOrEqual(1);
    expect(Number(sum.revenue)).toBeGreaterThanOrEqual(569000);
    const csv = await fetch(`${ctx.base}/api/admin/subscriptions?format=csv&q=${sub.code}`, { headers: { authorization: `Bearer ${admin.token}` } });
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const text = await csv.text();
    expect(text.split("\n")).toHaveLength(2);
    expect(text).toContain(sub.code);
    expect(text).toContain("569000");
  });

  it("reminds 30 and 7 days before the end, once each, then expires", async () => {
    const plat = await one("SELECT * FROM subscription_plans WHERE tier='platinum'");
    const c = await loginCustomer(ctx.base, "زبون بلاتينيوم");
    const car = await addVehicle(c.api, "sedan");
    await topupViaSandbox(ctx.base, c.api, 700000);
    const { subscription: sub } = await c.api.ok("POST", "/customer/subscriptions/buy", { planId: plat.id, method: "wallet", requestKey: `an-p-${c.id}`, vehicleId: car.id });
    await q("UPDATE customer_subscriptions SET created_at=now() - interval '340 days', expires_at=now() + interval '20 days' WHERE id=$1", [sub.id]);
    await subscriptionHousekeeping();
    await subscriptionHousekeeping();
    await q("UPDATE customer_subscriptions SET expires_at=now() + interval '3 days' WHERE id=$1", [sub.id]);
    await subscriptionHousekeeping();
    const titles = (await q("SELECT title FROM notifications WHERE recipient_id=$1 AND kind='subscription_expiring' ORDER BY created_at", [c.id])).map((n: any) => n.title);
    expect(titles).toEqual(["باقي شهر على اشتراكك", "باقي أسبوع على اشتراكك ⏳"]);
    await q("UPDATE customer_subscriptions SET expires_at=now() - interval '1 minute' WHERE id=$1", [sub.id]);
    await subscriptionHousekeeping();
    expect((await mySub(c.api, sub.id)).status).toBe("expired");
    expect(await ledgerOk()).toBe(true);
  });
});

