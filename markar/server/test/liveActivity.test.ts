import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Fake APNs: Live Activity pushes are recorded instead of sent.
const pushes: { token: string; body: any; urgent: boolean }[] = [];
vi.mock("../src/services/nativePush.js", async (orig) => ({
  ...(await orig<typeof import("../src/services/nativePush.js")>()),
  apnsReady: () => true,
  apnsLiveActivity: async (token: string, body: any, urgent: boolean) => { pushes.push({ token, body, urgent }); return token === "dead".repeat(8) ? 410 : 200; },
}));

import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, one, onlineCaptain, resetCaptains, serviceId, startServer, waitFor, type Ctx } from "./helpers.js";
import { liveState, minutesAr } from "../src/services/liveActivity.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });

const tok = (c: string) => c.repeat(64 / c.length);

describe("iPhone Live Activity (lock screen order tracking)", () => {
  it("shows the right text for each stage", () => {
    expect(liveState({ status: "searching" })).toBeNull();
    expect(liveState({ status: "accepted", captain_name: "علي حسن", captain_id: "x" })).toMatchObject({ step: 1, title: "تم تأكيد طلبك", subtitle: "الكابتن علي يستعد للتوجه إليك", captainName: "علي" });
    const r = liveState({ status: "en_route", eta_seconds: 420, distance_m: 2300, captain_id: "x" })!;
    expect(r).toMatchObject({ step: 2, subtitle: "يوصل خلال 7 دقائق · 2.3 كم", distanceM: 2300, progress: 0.12 });
    expect(liveState({ id: "o1", status: "en_route", distance_m: 4000, captain_id: "x" })!.progress).toBe(0.12);
    expect(liveState({ id: "o1", status: "en_route", distance_m: 1000, captain_id: "x" })!.progress).toBe(0.57);
    expect(liveState({ id: "o1", status: "arrived", captain_id: "x" })!.progress).toBe(0.8);
    expect(Math.abs(r.etaAt! - (Date.now() / 1000 + 420))).toBeLessThan(5);
    expect(liveState({ status: "completed", captain_id: "x" })).toMatchObject({ step: 5, title: "اكتملت عملية الغسيل" });
    expect(minutesAr(60)).toBe("دقيقة"); expect(minutesAr(120)).toBe("دقيقتين"); expect(minutesAr(900)).toBe("15 دقيقة");
  });

  it("phone keys and tokens: only the owner's orders, only with a valid key", async () => {
    const a = await loginCustomer(ctx.base, "زبون النشاط");
    const b = await loginCustomer(ctx.base, "زبون آخر");
    const { key } = await a.api.ok("POST", "/customer/live-activity/device");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    const pub = new Api(ctx.base);
    expect((await pub.req("POST", "/live-activity/token", { key: "0".repeat(64), kind: "start", token: tok("ab") })).status).toBe(404);
    await pub.ok("POST", "/live-activity/token", { key, kind: "start", token: tok("ab") });
    expect(await one("SELECT user_id FROM live_activity_tokens WHERE kind='start' AND token=$1", [tok("ab")])).toMatchObject({ user_id: a.id });
    const carB = await addVehicle(b.api);
    const ob = (await b.api.ok("POST", "/customer/orders", { vehicleId: carB.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    expect((await pub.req("POST", "/live-activity/token", { key, kind: "activity", token: tok("cd"), orderId: ob.id })).status).toBe(404);
    await b.api.ok("POST", `/customer/orders/${ob.id}/cancel`, { reason: "test" });
    // signing out drops the key
    await a.api.ok("POST", "/customer/logout", { liveKey: key });
    expect((await pub.req("POST", "/live-activity/token", { key, kind: "start", token: tok("ef") })).status).toBe(404);
  });

  it("starts remotely when a captain accepts, updates each stage, then ends", async () => {
    await resetCaptains();
    const c = await loginCustomer(ctx.base, "زبون القفل");
    const { key } = await c.api.ok("POST", "/customer/live-activity/device");
    const pub = new Api(ctx.base);
    await pub.ok("POST", "/live-activity/token", { key, kind: "start", token: tok("12") });
    const car = await addVehicle(c.api);
    const cap = await onlineCaptain(ctx.base, admin, "كابتن القفل", near(150, 0).lat, near(150, 0).lng);
    const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer);
    pushes.length = 0;
    await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);

    // push-to-start, once, with the order's attributes
    const start = await waitFor(() => pushes.find((p) => p.body.aps.event === "start"));
    expect(start.token).toBe(tok("12"));
    expect(start.body.aps).toMatchObject({ "attributes-type": "OrderAttributes", attributes: { orderId: o.id, code: o.order_no },
      "content-state": { status: "accepted", step: 1 } });
    expect(start.body.aps.alert.title).toBe("تم تأكيد طلبك");
    // the customer's view carries the same state for the app to show
    expect((await c.api.ok("GET", `/customer/orders/${o.id}`)).order.live_state).toMatchObject({ status: "accepted", step: 1 });

    // the phone reports the new activity's token (plus a dead one), then each stage updates it
    await pub.ok("POST", "/live-activity/token", { key, kind: "activity", token: tok("34"), orderId: o.id });
    await pub.ok("POST", "/live-activity/token", { key, kind: "activity", token: "dead".repeat(8), orderId: o.id });
    pushes.length = 0;
    await cap.api.ok("POST", `/captain/orders/${o.id}/en-route`);
    const upd = await waitFor(() => pushes.find((p) => p.token === tok("34") && p.body.aps.event === "update"));
    expect(upd.urgent).toBe(true);
    expect(upd.body.aps["content-state"]).toMatchObject({ status: "en_route", step: 2 });
    await waitFor(async () => !(await one("SELECT 1 FROM live_activity_tokens WHERE token=$1", ["dead".repeat(8)])) || undefined, 5000, "dead token removed");
    expect(pushes.filter((p) => p.body.aps.event === "start")).toHaveLength(0);

    for (const s of ["arrive", "start", "complete"]) {
      if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
      await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`, s === "complete" ? {} : undefined);
    }
    const end = await waitFor(() => pushes.find((p) => p.body.aps.event === "end"));
    expect(["completed", "closed"]).toContain(end.body.aps["content-state"].status);
    expect(end.body.aps["content-state"].step).toBe(5);
    expect(end.body.aps.alert.title).toBeTruthy();
    expect(end.body.aps["dismissal-date"]).toBeGreaterThan(Date.now() / 1000 + 25 * 60);
    await waitFor(async () => !(await one("SELECT 1 FROM live_activity_tokens WHERE kind='activity' AND order_id=$1", [o.id])) || undefined, 5000, "tokens cleared");
  });
});
