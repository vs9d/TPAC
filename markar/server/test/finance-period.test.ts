import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, pool, q, serviceId, startServer, type Ctx } from "./helpers.js";
import { post, sys, walletOf } from "../src/services/ledger.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
const period = async (qs = "") => (await admin.ok("GET", `/admin/finance/summary${qs}`)).period;

it("counts sales on whole Baghdad days, both ends included", async () => {
  const c = (await loginCustomer(ctx.base, "زبون المالية")).api, car = await addVehicle(c), svc = await serviceId("exterior");
  // Far ahead, so no other test's order is on these days.
  const at = async (when: string, total: number, status = "closed") => {
    const o = (await c.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: svc, paymentMethod: "cash", ...BAGHDAD })).order;
    await q("UPDATE orders SET status=$3, closed_at=CASE WHEN $3='closed' THEN $2::timestamptz END, cancelled_at=CASE WHEN $3='cancelled' THEN $2::timestamptz END, total=$4, captain_earning=1000, captain_id=NULL WHERE id=$1", [o.id, when, status, total]);
    return o.id as string;
  };
  const ids = [await at("2032-05-09T23:59:59+03:00", 1000), await at("2032-05-10T00:00:00+03:00", 2000), await at("2032-05-11T23:59:59+03:00", 4000),
    await at("2032-05-12T00:00:00+03:00", 8000), await at("2032-05-10T12:00:00+03:00", 16000, "cancelled")];
  try {
    expect(await period("?from=2032-05-10&to=2032-05-11")).toMatchObject({ sales: 6000, washes: 2, cancelled: 1, captain_earnings: 2000, commission: 0, net: 0,
      methods: [{ method: "cash", n: 2, sales: 6000 }] });
    expect(await period("?from=2032-05-10&to=2032-05-10")).toMatchObject({ sales: 2000, washes: 1 });
    expect(await period("?from=2032-05-11")).toMatchObject({ sales: 12000, washes: 2, to: null });
    expect((await period()).sales).toBeGreaterThanOrEqual(15000);
  } finally { await q("UPDATE orders SET status='cancelled', closed_at=NULL, cancelled_at=now() WHERE id = ANY($1::uuid[])", [ids]); }
});

it("splits the ledger by date and leaves every balance alone", async () => {
  const { user } = (await (async () => { const l = await loginCustomer(ctx.base, "زبون الحركة"); return { user: (await l.api.ok("GET", "/customer/me")) }; })());
  const id = (user.id ?? user.user?.id) as string;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(new Date());
  const before = await period(`?from=${today}`);
  await post(pool, { kind: "cashback", key: `test-finance:${id}`, description: "اختبار", entries: [{ account: await sys(pool, "promo_expense"), amount: -700 }, { account: await walletOf(pool, id), amount: 700 }] });
  const after = await period(`?from=${today}`);
  expect(after.promo_cost - before.promo_cost).toBe(700);
  expect(after.net - before.net).toBe(-700);
  const later = await admin.ok("GET", "/admin/finance/summary?from=2033-01-01");
  expect(later.period).toMatchObject({ sales: 0, commission: 0, net: 0, washes: 0, movement: {} });
  const now = await admin.ok("GET", "/admin/finance/summary");
  expect(later.totals).toEqual(now.totals);          // wallets and captains: the same whatever the dates
  expect(later.system).toEqual(now.system);
  const tx = (qs: string) => admin.ok("GET", `/admin/finance/transactions?kind=cashback&limit=200${qs}`);
  expect((await tx(`&from=${today}&to=${today}`)).some((x: any) => x.description === "اختبار")).toBe(true);
  expect(await tx("&from=2033-01-01")).toEqual([]);
  expect(await admin.ok("GET", "/admin/payments?from=2033-01-01")).toEqual([]);
  expect(await ledgerOk()).toBe(true);
});

it("refuses wrong dates and people without permission", async () => {
  for (const qs of ["?from=2032-02-31", "?to=abc", "?from=2032-05-11&to=2032-05-10"]) expect((await admin.get(`/admin/finance/summary${qs}`)).status).toBe(400);
  const c = (await loginCustomer(ctx.base)).api;
  expect((await c.get("/admin/finance/summary")).status).toBeGreaterThanOrEqual(401);
});
