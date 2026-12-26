import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, addVehicle, adminLogin, loginCustomer, one, q, serviceId, setSetting, startServer, topupViaSandbox, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; await setSetting("wallet", { max_topup: 2_000_000, max_balance: 5_000_000 }); });
afterAll(async () => { await ctx.close(); });

it("a service or car type added to a plan reaches current subscribers, and a removed one stays with them", async () => {
  const [full, ext, wax] = [await serviceId("full"), await serviceId("exterior"), await serviceId("wax")];
  const [sedan, suv] = [(await one("SELECT id FROM vehicle_types WHERE key='sedan'"))!.id, (await one("SELECT id FROM vehicle_types WHERE key='suv'"))!.id];
  const plan = await admin.ok("POST", "/admin/plans", { name_ar: "باقة التغطية", name_en: "Coverage", price: 40000, washes: 4, duration_days: 30, vehicle_type_ids: [sedan], service_ids: [wax, full],
    is_featured: false, is_active: true, is_renewable: true, is_giftable: true, sort: 99, prices: {}, features: [] });
  const c = await loginCustomer(ctx.base, "مشترك قديم");
  const small = await addVehicle(c.api, "sedan"), big = await addVehicle(c.api, "suv");
  await topupViaSandbox(ctx.base, c.api, 100000);
  const { subscription: sub } = await c.api.ok("POST", "/customer/subscriptions/buy", { planId: plan.id, method: "wallet", requestKey: `cov-${c.id}` });
  const quote = (car: any, service: number) => c.api.post("/customer/quote", { vehicleId: car.id, serviceId: service, paymentMethod: "subscription", subscriptionId: sub.id });
  expect((await quote(small, ext)).body.error.code).toBe("subscription_service");
  expect((await quote(big, full)).body.error.code).toBe("subscription_vehicle");

  await admin.ok("PUT", `/admin/plans/${plan.id}`, { service_ids: [wax, full, ext], vehicle_type_ids: [sedan, suv] });
  expect((await quote(small, ext)).body.coveredBy).toBe("subscription");
  expect((await quote(big, full)).body.coveredBy).toBe("subscription");
  await admin.ok("PUT", `/admin/plans/${plan.id}`, { service_ids: [full], vehicle_type_ids: [sedan] });
  expect((await quote(big, ext)).body.coveredBy).toBe("subscription");

  // The app reads a plan's first service as its wash.
  await admin.ok("PUT", `/admin/plans/${plan.id}`, { service_ids: [wax, full, ext] });
  expect((await new Api(ctx.base).get("/catalog")).body.plans.find((p: any) => p.id === plan.id).service_ids).toEqual([full, ext, wax]);
  await q("UPDATE subscription_plans SET is_active=false, deleted_at=now() WHERE id=$1", [plan.id]);
});
