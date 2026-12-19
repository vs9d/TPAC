import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, addVehicle, adminLogin, ledgerOk, loginCustomer, one, q, serviceId, startServer, type Ctx } from "./helpers.js";
import { invalidateSettings } from "../src/lib/settings.js";

let ctx: Ctx;
let admin: Api;
let saved: { id: number; weight: number; daily_limit: number | null; is_active: boolean }[];
beforeAll(async () => {
  ctx = await startServer();
  admin = (await adminLogin(ctx.base)).api;
  saved = await q("SELECT id, weight, daily_limit, is_active FROM wheel_prizes");
});
afterAll(async () => {
  for (const p of saved) await q("UPDATE wheel_prizes SET weight=$2, daily_limit=$3, is_active=$4 WHERE id=$1", [p.id, p.weight, p.daily_limit, p.is_active]);
  await q(`UPDATE settings SET value = value || '{"enabled": false}' WHERE key='wheel'`);
  await ctx.close();
});

const setWheel = async (on: boolean) => { await admin.ok("PUT", "/admin/settings/wheel", { enabled: on, expiry_days: 7 }); invalidateSettings(); };
/** Leaves only one kind of prize on the wheel, so the spin's result is known. */
async function only(kind: string, dailyLimit: number | null = null) {
  await q("UPDATE wheel_prizes SET weight = CASE WHEN id = (SELECT min(id) FROM wheel_prizes WHERE kind=$1) THEN 1 ELSE 0 END, daily_limit = NULL", [kind]);
  if (dailyLimit != null) await q("UPDATE wheel_prizes SET daily_limit=$2 WHERE id = (SELECT min(id) FROM wheel_prizes WHERE kind=$1)", [kind, dailyLimit]);
}

describe("wheel of fortune", () => {
  it("is off until staff turn it on, and gives one free spin per customer per day", async () => {
    await setWheel(false);
    const c = await loginCustomer(ctx.base, "زبون العجلة");
    expect((await c.api.ok("GET", "/customer/wheel")).enabled).toBe(false);
    expect((await c.api.post("/customer/wheel/spin")).body.error.code).toBe("wheel_off");
    expect((await new Api(ctx.base).ok("GET", "/config")).wheel).toEqual({ enabled: false });

    await setWheel(true);
    await only("points");
    const st = await c.api.ok("GET", "/customer/wheel");
    expect(st).toMatchObject({ enabled: true, can_spin: true });
    expect(st.prizes.length).toBe(8);
    expect(st.prizes[0]).not.toHaveProperty("weight");

    // Two taps at once: only one spin counts.
    const [a, b] = await Promise.all([c.api.post("/customer/wheel/spin"), c.api.post("/customer/wheel/spin")]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const win = a.status === 200 ? a.body : b.body;
    expect(win).toMatchObject({ won: true, prize: { kind: "points" } });
    expect((await c.api.ok("GET", "/customer/me")).points_balance).toBe(25);
    const after = await c.api.ok("GET", "/customer/wheel");
    expect(after.can_spin).toBe(false);
    expect(after.my_prizes[0]).toMatchObject({ kind: "points" });
    expect(new Date(after.next_spin_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("grants a free wash as a wash credit, and wallet credit through the ledger", async () => {
    await setWheel(true);
    await only("wash");
    const c1 = await loginCustomer(ctx.base, "غسلة مجانية");
    expect((await c1.api.ok("POST", "/customer/wheel/spin")).prize.kind).toBe("wash");
    const credits = await c1.api.ok("GET", "/customer/credits");
    expect(credits).toHaveLength(1);
    expect(credits[0]).toMatchObject({ source: "wheel", service_id: await serviceId("exterior"), status: "available" });

    await only("wallet");
    const c2 = await loginCustomer(ctx.base, "رصيد");
    await c2.api.ok("POST", "/customer/wheel/spin");
    expect((await c2.api.ok("GET", "/customer/me")).wallet_balance).toBe(2000);
    expect(await ledgerOk()).toBe(true);
  });

  it("gives a discount code only its winner can use, kept out of the staff promo list", async () => {
    await setWheel(true);
    await only("percent");
    const c = await loginCustomer(ctx.base, "خصم");
    const r = await c.api.ok("POST", "/customer/wheel/spin");
    const code = r.reward.code as string;
    expect(code).toMatch(/^W[A-Z0-9]{7}$/);
    const svc = await serviceId("exterior");
    const car = await addVehicle(c.api);
    const qt = await c.api.ok("POST", "/customer/quote", { vehicleId: car.id, serviceId: svc, paymentMethod: "cash", promoCode: code });
    expect(qt.promoDiscount).toBeGreaterThan(0);

    const other = await loginCustomer(ctx.base, "غريب");
    const car2 = await addVehicle(other.api);
    const bad = await other.api.post("/customer/quote", { vehicleId: car2.id, serviceId: svc, paymentMethod: "cash", promoCode: code });
    expect(bad.body.error.code).toBe("promo_invalid");
    const list = await admin.ok("GET", "/admin/promo-codes");
    expect(list.some((p: any) => p.code === code)).toBe(false);
  });

  it("stops giving a prize once it reaches its daily limit", async () => {
    await setWheel(true);
    await only("wash", 1);
    await q("UPDATE wheel_prizes SET weight=1 WHERE kind='none'");
    // The wash may already have been given today by an earlier test; make the limit count from now.
    const used = (await one<{ n: number }>("SELECT count(*)::int n FROM wheel_spins s JOIN wheel_prizes p ON p.id=s.prize_id WHERE p.kind='wash' AND s.spin_day = (now() + interval '3 hours')::date")).n;
    await q("UPDATE wheel_prizes SET daily_limit=$1 WHERE id=(SELECT min(id) FROM wheel_prizes WHERE kind='wash')", [used + 1]);
    await q("UPDATE wheel_prizes SET weight=0 WHERE kind='none'");
    const first = await (await loginCustomer(ctx.base, "أول")).api.ok("POST", "/customer/wheel/spin");
    expect(first.prize.kind).toBe("wash");
    const second = await (await loginCustomer(ctx.base, "ثاني")).api.ok("POST", "/customer/wheel/spin");
    expect(second).toMatchObject({ won: false, prize: { kind: "none" } });
    const stats = await admin.ok("GET", "/admin/wheel/stats");
    expect(stats.spins_today).toBeGreaterThan(0);
  });
});
