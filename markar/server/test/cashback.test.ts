import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, near, one, onlineCaptain, resetCaptains, serviceId, setSetting, startServer, topupViaSandbox, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => {
  ctx = await startServer();
  admin = (await adminLogin(ctx.base)).api;
  await setSetting("wallet", { max_topup: 2_000_000, max_balance: 5_000_000 });
});
afterAll(async () => { await ctx.close(); });

async function placeAndWash(c: Api, carId: string, body: Record<string, unknown>, finish = true) {
  await resetCaptains();
  const cap = await onlineCaptain(ctx.base, admin, "كابتن الكاش باك", near(150, 0).lat, near(150, 0).lng);
  const o = (await c.ok("POST", "/customer/orders", { vehicleId: carId, serviceId: await serviceId("full"), ...BAGHDAD, ...body })).order;
  if (!finish) return { o, cap };
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const s of ["en-route", "arrive", "start", "complete"]) {
    if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
  }
  return { o, cap };
}
const balance = async (c: Api) => (await c.ok("GET", "/customer/me")).wallet_balance as number;

describe("cashback promo codes", () => {
  it("charges in full, then pays the wash back to the wallet once an admin confirms it", async () => {
    await admin.ok("POST", "/admin/promo-codes", { code: "CASH100", kind: "percent", value: 100, min_order: 0, per_user_limit: 1, is_active: true, reward: "cashback" });
    const c = await loginCustomer(ctx.base, "زبون كاش باك");
    const car = await addVehicle(c.api, "sedan");
    await topupViaSandbox(ctx.base, c.api, 100000);

    const qt = await c.api.ok("POST", "/customer/quote", { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "wallet", promoCode: "cash100" });
    expect(qt.promoDiscount).toBe(0);
    expect(qt.total).toBe(qt.subtotal);
    expect(qt.cashback).toBe(qt.total);

    const { o } = await placeAndWash(c.api, car.id, { paymentMethod: "wallet", promoCode: "CASH100" });
    const price = o.total as number;
    expect(await balance(c.api)).toBe(100000 - price); // paid in full

    // Finished: waits for the admin, nothing in the wallet yet.
    const list = await admin.ok("GET", "/admin/cashbacks?status=ready");
    const cb = list.rows.find((r: any) => r.order_id === o.id);
    expect(cb).toMatchObject({ status: "ready", promo_code: "CASH100" });
    expect(Number(cb.amount)).toBe(price);
    expect(await balance(c.api)).toBe(100000 - price);

    await admin.ok("POST", `/admin/cashbacks/${cb.id}/approve`, {});
    expect(await balance(c.api)).toBe(100000);
    const twice = await admin.post(`/admin/cashbacks/${cb.id}/approve`, {});
    expect(twice.body.error.code).toBe("cashback_not_ready");
    expect(await balance(c.api)).toBe(100000);
    expect(await one("SELECT 1 AS x FROM notifications WHERE recipient_id=$1 AND title LIKE 'انضاف الكاش باك%'", [c.id])).toBeTruthy();

    // Used once per customer.
    const again = await c.api.post("/customer/quote", { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "wallet", promoCode: "CASH100" });
    expect(again.body.error.code).toBe("promo_used");
    expect(await ledgerOk()).toBe(true);
  });

  it("cancelled orders drop the cashback, and an admin can reject one with a reason", async () => {
    await admin.ok("POST", "/admin/promo-codes", { code: "CASHHALF", kind: "percent", value: 50, max_discount: 5000, min_order: 0, per_user_limit: 5, is_active: true, reward: "cashback" });
    const c = await loginCustomer(ctx.base, "زبون كاش باك 2");
    const car = await addVehicle(c.api, "sedan");

    const { o } = await placeAndWash(c.api, car.id, { paymentMethod: "cash", promoCode: "CASHHALF" }, false);
    expect(Number((await one("SELECT amount FROM cashbacks WHERE order_id=$1", [o.id])).amount)).toBe(5000); // capped
    await c.api.ok("POST", `/customer/orders/${o.id}/cancel`, { reason: "غيرت رأيي" });
    expect((await one("SELECT status FROM cashbacks WHERE order_id=$1", [o.id])).status).toBe("cancelled");

    const { o: o2 } = await placeAndWash(c.api, car.id, { paymentMethod: "cash", promoCode: "CASHHALF" });
    const cb = await one("SELECT id, status FROM cashbacks WHERE order_id=$1", [o2.id]);
    expect(cb.status).toBe("ready");
    expect((await admin.post(`/admin/cashbacks/${cb.id}/reject`, {})).body.error.code).toBe("reason_required");
    await admin.ok("POST", `/admin/cashbacks/${cb.id}/reject`, { note: "الغسلة ما تمت صح" });
    expect((await one("SELECT status FROM cashbacks WHERE id=$1", [cb.id])).status).toBe("rejected");
    expect(await balance(c.api)).toBe(0);
    expect(await ledgerOk()).toBe(true);
  });
});

describe("promo code values", () => {
  it("refuses a fixed amount under 250 IQD and a percent over 100", async () => {
    const a = await admin.post("/admin/promo-codes", { code: "TINY100", kind: "fixed", value: 100, min_order: 0, per_user_limit: 1, is_active: true, reward: "cashback" });
    expect(a.body.error.code).toBe("promo_value");
    const b = await admin.post("/admin/promo-codes", { code: "OVER150", kind: "percent", value: 150, min_order: 0, per_user_limit: 1, is_active: true });
    expect(b.body.error.code).toBe("promo_value");
    const ok = await admin.ok("POST", "/admin/promo-codes", { code: "FIX5000", kind: "fixed", value: 5000, min_order: 0, per_user_limit: 1, is_active: true, reward: "cashback" });
    const bad = await admin.put(`/admin/promo-codes/${ok.id}`, { value: 100 });
    expect(bad.body.error.code).toBe("promo_value");
  });
});
