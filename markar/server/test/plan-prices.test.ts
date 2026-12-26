import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { subscriptionHousekeeping } from "../src/services/commerce.js";
import { Api, addVehicle, adminLogin, ledgerOk, loginCustomer, one, q, serviceId, startServer, topupViaSandbox, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });

const vt = async (key: string) => (await one("SELECT id FROM vehicle_types WHERE key=$1", [key])).id as number;

describe("plans priced by car size", () => {
  it("charges the chosen car's price, covers only that car, and renews and gifts at that price", async () => {
    const sedan = await vt("sedan"), suv = await vt("suv");
    const plan = await admin.ok("POST", "/admin/plans", { name_ar: "شهري خارجي", name_en: "Monthly exterior", price: 0, washes: 4, duration_days: 30,
      vehicle_type_ids: [], service_ids: [await serviceId("exterior")], is_featured: false, is_active: true, is_renewable: true, is_giftable: true, sort: 50,
      prices: { [sedan]: 30000, [suv]: 42000 } });
    expect((await new Api(ctx.base).get("/catalog")).body.plans.find((p: any) => p.id === plan.id).prices).toEqual({ [sedan]: 30000, [suv]: 42000 });
    await admin.ok("PUT", `/admin/vehicle-types/${suv}`, { examples_ar: "سبورتج، سنتافي" });
    expect((await new Api(ctx.base).get("/catalog")).body.vehicleTypes.find((t: any) => t.id === suv).examples_ar).toBe("سبورتج، سنتافي");

    const c = await loginCustomer(ctx.base, "زبون الأحجام");
    await addVehicle(c.api, "suv");
    await topupViaSandbox(ctx.base, c.api, 100000);
    // A per-car plan needs a car size.
    const none = await c.api.post("/customer/subscriptions/buy", { planId: plan.id, method: "wallet", requestKey: `pp-none-${c.id}` });
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe("vehicle_type_required");
    const { subscription } = await c.api.ok("POST", "/customer/subscriptions/buy", { planId: plan.id, method: "wallet", requestKey: `pp-${c.id}`, vehicleTypeId: suv });
    expect(subscription.plan_snapshot).toMatchObject({ price: 42000, vehicle_type_ids: [suv], vehicle_type_id: suv });
    expect(subscription.unit_value).toBe(10500);
    expect((await c.api.ok("GET", "/customer/me")).wallet_balance).toBe(58000);

    // Auto-renew charges the same car's price.
    await c.api.ok("PATCH", `/customer/subscriptions/${subscription.id}/auto-renew`, { on: true });
    await q("UPDATE customer_subscriptions SET expires_at=now() - interval '1 minute' WHERE id=$1", [subscription.id]);
    await subscriptionHousekeeping();
    const renewed = await one("SELECT * FROM customer_subscriptions WHERE user_id=$1 AND source='renewal'", [c.id]);
    expect(renewed.plan_snapshot).toMatchObject({ price: 42000, vehicle_type_id: suv });
    expect((await c.api.ok("GET", "/customer/me")).wallet_balance).toBe(16000);

    // A gift of the plan costs the chosen car's price and arrives for that car.
    const friend = await loginCustomer(ctx.base, "صديق");
    const s2 = await loginCustomer(ctx.base, "مرسل");
    await topupViaSandbox(ctx.base, s2.api, 50000);
    const me = await one("SELECT phone FROM users WHERE id=$1", [friend.id]);
    const gift = await s2.api.ok("POST", "/customer/gifts", { kind: "subscription", planId: plan.id, vehicleTypeId: sedan, recipientPhone: me.phone });
    expect(Number(gift.amount ?? gift.gift?.amount)).toBe(30000);
    const g = await one("SELECT id FROM gifts WHERE recipient_phone=$1", [me.phone]);
    await friend.api.ok("POST", `/customer/gifts/${g.id}/claim`);
    const got = await one("SELECT * FROM customer_subscriptions WHERE user_id=$1", [friend.id]);
    expect(got.plan_snapshot).toMatchObject({ price: 30000, vehicle_type_ids: [sedan] });
    expect(await ledgerOk()).toBe(true);
    await q("UPDATE subscription_plans SET is_active=false, deleted_at=now() WHERE id=$1", [plan.id]);
  });
});
