import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, near, one, onlineCaptain, resetCaptains, serviceId, setSetting, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await setSetting("stamps", { washes_needed: 4 }); await ctx.close(); });

async function wash(c: Api, carId: string, extra: Record<string, unknown> = { paymentMethod: "cash" }) {
  await resetCaptains();
  const cap = await onlineCaptain(ctx.base, admin, "كابتن الأختام", near(150, 0).lat, near(150, 0).lng);
  const o = (await c.ok("POST", "/customer/orders", { vehicleId: carId, serviceId: await serviceId("exterior"), ...extra, ...BAGHDAD })).order;
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const s of ["en-route", "arrive", "start", "complete"]) {
    if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
  }
  return o;
}

describe("stamp card", () => {
  it("gives a free wash after the set number of paid washes, and the free wash earns no stamp", async () => {
    await setSetting("stamps", { enabled: true, washes_needed: 2 });
    const c = await loginCustomer(ctx.base, "زبون الأختام");
    const car = await addVehicle(c.api, "sedan");
    expect((await c.api.ok("GET", "/customer/home")).stamps).toMatchObject({ needed: 2, have: 0, ready: 0 });
    await wash(c.api, car.id);
    expect((await c.api.ok("GET", "/customer/home")).stamps).toMatchObject({ have: 1, ready: 0 });
    await wash(c.api, car.id);
    const home = await c.api.ok("GET", "/customer/home");
    expect(home.stamps).toMatchObject({ have: 0, ready: 1 });
    const credit = await one("SELECT w.* FROM wash_credits w JOIN users u ON u.id=w.user_id WHERE u.name='زبون الأختام' AND w.source='stamps'");
    expect(credit.status).toBe("available");
    // Using the free wash doesn't add a stamp.
    const svc = await serviceId("exterior");
    if (credit.service_id === svc) {
      await wash(c.api, car.id, { paymentMethod: "credit", creditId: credit.id });
      expect((await c.api.ok("GET", "/customer/home")).stamps).toMatchObject({ have: 0, ready: 0 });
    }
    expect(await ledgerOk()).toBe(true);
  });
});
