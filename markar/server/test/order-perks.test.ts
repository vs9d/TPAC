import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, one, q, resetCaptains, serviceId, setSetting, startServer, topupViaSandbox, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; await setSetting("wallet", { max_topup: 2_000_000, max_balance: 5_000_000 }); await resetCaptains(); });
afterAll(async () => { await ctx.close(); });

const alertOf = (id: string) => waitFor(() => one<{ body: string }>("SELECT body FROM notifications WHERE kind='order_new' AND recipient_type='admin' AND data->>'order_id'=$1", [id]), 3000, "alert");

describe("staff see orders with a discount, cashback, balance or a free wash", () => {
  it("shows it in the list, the filters and the new-order alert", async () => {
    await admin.ok("POST", "/admin/promo-codes", { code: "PERKOFF", kind: "percent", value: 20, min_order: 0, per_user_limit: 5, is_active: true });
    await admin.ok("POST", "/admin/promo-codes", { code: "PERKBACK", kind: "percent", value: 100, min_order: 0, per_user_limit: 5, is_active: true, reward: "cashback" });
    const c = await loginCustomer(ctx.base, "زبون الخصومات");
    const car = await addVehicle(c.api, "sedan");
    await topupViaSandbox(ctx.base, c.api, 100000);
    const svc = await serviceId("full");
    const cr = await one<{ id: string }>("INSERT INTO wash_credits(user_id, service_id, unit_value, funding, source) VALUES ($1,$2,10000,'promo','wheel') RETURNING id", [c.id, svc]);
    // One at a time: a customer may only have so many open orders.
    const place = async (body: Record<string, unknown>) => {
      const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: svc, ...BAGHDAD, ...body })).order;
      const alert = (await alertOf(o.id)).body;
      return { id: o.id as string, alert };
    };
    const done = (id: string) => c.api.ok("POST", `/customer/orders/${id}/cancel`, { reason: "تجربة" });
    const ids = async (perk: string) => (await admin.ok("GET", `/admin/orders?customer=${c.id}&perk=${perk}`)).items.map((o: any) => o.id).sort();

    const plain = await place({ paymentMethod: "cash" }); await done(plain.id);
    expect(plain.alert).not.toContain("\n");
    const off = await place({ paymentMethod: "cash", promoCode: "PERKOFF" });
    const row = (await admin.ok("GET", `/admin/orders?customer=${c.id}&perk=discount`)).items[0];
    expect(row).toMatchObject({ id: off.id, promo_code: "PERKOFF" });
    expect(row.promo_discount).toBe(row.subtotal - row.total);
    expect(off.alert).toContain(`خصم ${row.promo_discount.toLocaleString("en")} د.ع (كود PERKOFF)`);
    await done(off.id);
    const back = await place({ paymentMethod: "wallet", promoCode: "PERKBACK" });
    expect(back.alert).toContain("كاش باك"); expect(back.alert).toContain("PERKBACK"); expect(back.alert).toContain("مدفوع من رصيد المحفظة");
    expect((await admin.ok("GET", `/admin/orders/${back.id}`)).order).toMatchObject({ promo_code: "PERKBACK", cashback_status: "pending" });
    await done(back.id);
    const free = await place({ paymentMethod: "credit", creditId: cr!.id });
    expect(free.alert).toContain("غسلة مجانية (عجلة الحظ)");
    await done(free.id);

    expect(await ids("discount")).toEqual([off.id]);
    expect(await ids("cashback")).toEqual([back.id]);
    expect(await ids("balance")).toEqual([back.id]);
    expect(await ids("free")).toEqual([free.id]);
    expect(await ids("any")).toEqual([off.id, back.id, free.id].sort());
    expect((await ids("")).length).toBe(4);
    expect((await ids("constructor")).length).toBe(4);
    await q("UPDATE promo_codes SET is_active=false WHERE code IN ('PERKOFF','PERKBACK')");
  });
});
