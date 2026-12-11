import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
const FEE = 7000;
beforeAll(async () => {
  ctx = await startServer(); admin = (await adminLogin(ctx.base)).api;
  await q("UPDATE services SET extra_captain_fee=$1 WHERE key='full'", [FEE]);
});
afterAll(async () => { await q("UPDATE services SET extra_captain_fee=NULL"); await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

async function vipOrder() {
  const main = await onlineCaptain(ctx.base, admin, "الكابتن الأساسي", near(150, 0).lat, near(150, 0).lng);
  const helper = await onlineCaptain(ctx.base, admin, "الكابتن الثاني", near(600, 0).lat, near(600, 0).lng);
  const c = await loginCustomer(ctx.base, "زبون VIP");
  const car = await addVehicle(c.api, "sedan");
  const base = { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "cash" };
  const one1 = await c.api.ok("POST", "/customer/quote", base);
  const two = await c.api.ok("POST", "/customer/quote", { ...base, secondCaptain: true });
  expect(two.subtotal - one1.subtotal).toBe(FEE);
  expect(two.items.some((i: any) => i.kind === "extra_captain")).toBe(true);
  const o = (await c.api.ok("POST", "/customer/orders", { ...base, secondCaptain: true, ...BAGHDAD })).order;
  expect(o.captains_needed).toBe(2);
  const cur = await waitFor(async () => (await main.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  expect(cur.order.id).toBe(o.id);
  await main.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  return { main, helper, c, o };
}

describe("VIP second captain", () => {
  it("asks a second captain to join, waits for them before washing, and splits the earning", async () => {
    const { main, helper, c, o } = await vipOrder();
    const reqs = await waitFor(async () => { const r = await helper.api.ok("GET", "/captain/helper-requests"); return r.length ? r : null; }, 3000, "helper request");
    expect(reqs[0].order.id).toBe(o.id);

    await main.api.ok("POST", `/captain/orders/${o.id}/en-route`);
    await main.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await main.api.ok("POST", `/captain/orders/${o.id}/arrive`);
    expect((await main.api.post(`/captain/orders/${o.id}/start`)).body.error.code).toBe("helper_missing");

    const joined = await helper.api.ok("POST", `/captain/orders/${o.id}/help`);
    expect(joined.role).toBe("helper");
    expect((await helper.api.post(`/captain/orders/${o.id}/help`)).body.error.code).toBe("help_taken");
    expect((await helper.api.ok("GET", "/captain/current")).order.role).toBe("helper");
    expect((await c.api.ok("GET", `/customer/orders/${o.id}`)).order.helper_name).toBe("الكابتن الثاني");
    // The helper is busy now: no new offers, can't go offline.
    expect((await helper.api.post("/captain/availability", { online: false })).status).toBe(409);

    await main.api.ok("POST", `/captain/orders/${o.id}/start`);
    await main.api.ok("POST", `/captain/orders/${o.id}/complete`);
    const done = await one("SELECT gross_value, commission, captain_earning, helper_earning, total FROM orders WHERE id=$1", [o.id]);
    const earning = Number(done.gross_value) - Number(done.commission);
    expect(Number(done.helper_earning)).toBe(Math.round(earning / 2));
    expect(Number(done.captain_earning) + Number(done.helper_earning)).toBe(earning);
    const pending = await one(`SELECT balance FROM ledger_accounts a JOIN captains k ON k.id=a.owner_id
                                WHERE a.owner_type='captain' AND a.kind='pending' AND k.name='الكابتن الثاني' ORDER BY a.created_at DESC LIMIT 1`);
    expect(Number(pending.balance)).toBe(Number(done.helper_earning));
    expect((await helper.api.ok("GET", "/captain/current")).order).toBeNull();
    expect(await ledgerOk()).toBe(true);
  });

  it("lets the main captain go ahead alone and takes the fee off the bill", async () => {
    const { main, o } = await vipOrder();
    const before = await one("SELECT total FROM orders WHERE id=$1", [o.id]);
    await main.api.ok("POST", `/captain/orders/${o.id}/solo`);
    const after = await one("SELECT total, captains_needed, items FROM orders WHERE id=$1", [o.id]);
    expect(Number(before.total) - Number(after.total)).toBe(FEE);
    expect(after.captains_needed).toBe(1);
    expect(after.items.some((i: any) => i.kind === "extra_captain")).toBe(false);
    await main.api.ok("POST", `/captain/orders/${o.id}/en-route`);
    await main.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await main.api.ok("POST", `/captain/orders/${o.id}/arrive`);
    await main.api.ok("POST", `/captain/orders/${o.id}/start`);
    await main.api.ok("POST", `/captain/orders/${o.id}/complete`);
    expect(await ledgerOk()).toBe(true);
  });

  it("refuses a second captain where the service doesn't offer one", async () => {
    const c = await loginCustomer(ctx.base, "زبون");
    const car = await addVehicle(c.api, "sedan");
    const r = await c.api.post("/customer/quote", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", secondCaptain: true });
    expect(r.body.error.code).toBe("second_captain_unavailable");
  });
});
