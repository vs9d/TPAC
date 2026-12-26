import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, onlineCaptain, q, resetCaptains, serviceId, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });

it("BGW takes half off the first wash only, and the pop-up follows the code", async () => {
  const offer = async () => (await new Api(ctx.base).ok("GET", "/config")).welcome_offer;
  expect(await offer()).toMatchObject({ code: "BGW", kind: "percent", value: 50, first_order_only: true });
  await resetCaptains(); await onlineCaptain(ctx.base, admin, "كابتن العرض", near(150, 0).lat, near(150, 0).lng);
  const c = (await loginCustomer(ctx.base)).api, car = await addVehicle(c), carId = (car as any).id ?? car;
  const body = { vehicleId: carId, serviceId: await serviceId("full"), paymentMethod: "cash", promoCode: "bgw" };
  expect((await c.ok("GET", "/customer/home")).ordersPlaced).toBe(0);
  const quote = await c.ok("POST", "/customer/quote", body);
  expect(quote.promoDiscount).toBe(quote.subtotal / 2);
  const place = () => c.post("/customer/orders", { ...body, ...BAGHDAD }, { "Idempotency-Key": crypto.randomUUID() });
  const one = await place(); expect(one.status).toBeLessThan(300);
  expect((await c.ok("GET", "/customer/home")).ordersPlaced).toBe(1);
  expect((await c.post("/customer/quote", body)).status).toBe(400);
  // Cancelling the first order gives the offer back; an order without the code uses it up.
  await c.ok("POST", `/customer/orders/${one.body.order.id}/cancel`, {});
  expect((await c.post("/customer/quote", body)).status).toBe(200);
  const plain = await c.post("/customer/orders", { ...body, promoCode: null, ...BAGHDAD }, { "Idempotency-Key": crypto.randomUUID() });
  expect(plain.status).toBeLessThan(300);
  expect((await c.post("/customer/quote", body)).body.error.code).toBe("promo_first_only");

  const [p] = await q("SELECT id FROM promo_codes WHERE code='BGW'");
  await admin.ok("PUT", `/admin/promo-codes/${p.id}`, { is_active: false }); expect(await offer()).toBeNull();
  await admin.ok("PUT", `/admin/promo-codes/${p.id}`, { is_active: true }); expect((await offer()).first_order_only).toBe(true);
  expect((await admin.put("/admin/settings/welcome_offer", { code: " " })).status).toBe(400);
});
