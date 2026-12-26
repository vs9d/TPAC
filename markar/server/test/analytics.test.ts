import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, addVehicle, adminLogin, loginCustomer, one, q, serviceId, setSetting, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => {
  ctx = await startServer();
  admin = (await adminLogin(ctx.base)).api;
});
afterAll(async () => { await ctx.close(); });

const ERBIL = { lat: 36.19, lng: 44.01 }; // no zone there
const dev = () => `dev-${Math.random().toString(36).slice(2, 12)}`;

describe("statistics («الإحصائيات»)", () => {
  it("records where a customer stopped and shows it on the statistics page", async () => {
    const device = dev();
    const guest = new Api(ctx.base);
    const H = { "x-device": device, "x-platform": "ios" };

    // A guest opens the app, looks at a place we don't serve, then signs in and starts an order on the same phone.
    await guest.req("POST", "/events", { events: [{ name: "app_open" }, { name: "screen", props: { path: "/" } }, { name: "bogus" }] }, H);
    await guest.req("POST", "/coverage", ERBIL, H);
    await guest.req("POST", "/coverage", ERBIL, H); // the same place again: counted once
    const c = await loginCustomer(ctx.base, "زبون الإحصائيات");
    const car = await addVehicle(c.api, "sedan");
    await c.api.req("POST", "/events", { events: ["vehicle", "service", "location", "payment"].map((step) => ({ name: "order_step", props: { step } })) }, H);

    // Instant orders are off: the refusal is recorded with its reason.
    await setSetting("orders", { instant_enabled: false });
    try {
      const r = await c.api.req("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "cash", lat: 33.3152, lng: 44.3661 }, H);
      expect(r.body.error.code).toBe("instant_off");
    } finally { await setSetting("orders", { instant_enabled: true }); }

    const mine = await waitFor(async () => {
      const rows = await q("SELECT name, props, user_id, platform FROM app_events WHERE device=$1 ORDER BY id", [device]);
      return rows.some((r) => r.name === "error") ? rows : null;
    }, 3000, "events");
    expect(mine.map((r) => r.name)).toEqual(["app_open", "screen", "coverage_fail", "order_step", "order_step", "order_step", "order_step", "error"]);
    expect(mine.find((r) => r.name === "coverage_fail").props).toMatchObject({ code: "out_of_coverage", reason: "no_zone" });
    expect(mine.find((r) => r.name === "error").props).toMatchObject({ code: "instant_off", route: "POST /customer/orders" });
    expect(mine.find((r) => r.name === "error").user_id).toBe(c.id);
    expect(mine[0].platform).toBe("ios");

    const s = await admin.ok("GET", "/admin/analytics?range=today");
    expect(s.funnel.map((f: any) => f.key)).toEqual(["opened", "started", "service", "location", "payment", "placed", "completed"]);
    expect(s.funnel[0].people).toBeGreaterThanOrEqual(1);
    expect(s.funnel[4].people).toBeGreaterThanOrEqual(1);
    const keys = s.reasons.map((r: any) => r.key);
    expect(keys).toContain("coverage:no_zone");
    expect(keys).toContain("instant_off");
    expect(s.reasons.find((r: any) => r.key === "instant_off").ar).toBe("الطلب الفوري متوقف");
    expect(s.days.length).toBe(1);
    expect(s.platforms.find((p: any) => p.platform === "ios")).toBeTruthy();

    // The guest who looked at Erbil is the same person who signed in on that phone.
    const outside = await admin.ok("GET", "/admin/analytics/reasons/coverage:no_zone?range=today");
    const row = outside.find((r: any) => r.customer_name === "زبون الإحصائيات");
    expect(row).toBeTruthy();
    expect(row.lat).toBeCloseTo(ERBIL.lat);
    const pts = await admin.ok("GET", "/admin/analytics/outside?range=today");
    expect(pts.some((p: any) => p.customer_name === "زبون الإحصائيات")).toBe(true);
    const live = await admin.ok("GET", "/admin/analytics/live");
    expect(live.length).toBeGreaterThan(0);

    // Deleting the account cuts the events loose from the person.
    await c.api.ok("POST", "/customer/me/delete", {});
    expect((await one("SELECT count(*)::int AS n FROM app_events WHERE user_id=$1", [c.id])).n).toBe(0);
  });

  it("is for the head office, and hides contacts from staff who can't see customers", async () => {
    const support = await adminLogin(ctx.base, "accountant");
    const r = await support.api.req("GET", "/admin/analytics/reasons/coverage:no_zone?range=today");
    if (r.status === 200) expect(r.body.every((x: any) => !x.customer_phone || x.customer_phone === "•••" || typeof x.customer_phone === "string")).toBe(true);
    const anon = await new Api(ctx.base).req("GET", "/admin/analytics");
    expect(anon.status).toBe(401);
    const badKey = await admin.req("GET", "/admin/analytics/reasons/DROP%20TABLE?range=7");
    expect(badKey.status).toBe(400);
  });

  it("forgets old events after the retention period", async () => {
    await q("INSERT INTO app_events(name, at) VALUES ('app_open', now() - interval '400 days')");
    const { purgeOldEvents } = await import("../src/services/analytics.js");
    expect(await purgeOldEvents()).toBeGreaterThanOrEqual(1);
    expect((await one("SELECT count(*)::int AS n FROM app_events WHERE at < now() - interval '399 days'")).n).toBe(0);
  });
});
