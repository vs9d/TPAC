import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { autoInvoice } from "../src/services/company.js";
import {
  Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, near, newPhone, one, onlineCaptain, q, resetCaptains, serviceId,
  startServer, sysBalance, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

const sedan = async () => (await one("SELECT id FROM vehicle_types WHERE key='sedan'")).id as number;

/** A company with a manager (signed in) and one member (added by phone before they ever signed in). */
async function setup(extra: Record<string, unknown> = {}) {
  const co = await admin.ok("POST", "/admin/companies", { name: `شركة ${Math.random().toString(36).slice(2, 6)}`, contact_name: "أبو علي",
    discount_percent: 10, payment_terms_days: 15, ...extra });
  const manager = await loginCustomer(ctx.base, "مدير الأسطول");
  await admin.ok("POST", `/admin/companies/${co.id}/members`, { phone: manager.phone, role: "manager" });
  const driverPhone = newPhone();
  await manager.api.ok("POST", "/customer/company/members", { phone: driverPhone, role: "member" });
  const driver = await loginCustomer(ctx.base, "سائق", driverPhone);
  const car1 = await manager.api.ok("POST", "/customer/company/vehicles", { vehicleTypeId: await sedan(), make: "هيونداي", model: "إلنترا", plate: "11 بغداد" });
  const car2 = await manager.api.ok("POST", "/customer/company/vehicles", { vehicleTypeId: await sedan(), make: "كيا", model: "سيراتو", plate: "22 بغداد" });
  return { co, manager, driver, car1, car2 };
}

async function finish(cap: Awaited<ReturnType<typeof onlineCaptain>>, orderId: string) {
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const step of ["en-route", "arrive", "start", "complete"]) await cap.api.ok("POST", `/captain/orders/${orderId}/${step}`);
}

describe("company accounts", () => {
  it("lets company people book company cars on account, with the company's discount and no cash at the door", async () => {
    const { co, manager, driver, car1 } = await setup();
    const me = await driver.api.ok("GET", "/customer/company");
    expect(me).toMatchObject({ role: "member", company: { id: co.id, discount_percent: 10 } });

    // The company's cars show up for everyone in it, after their own cars.
    const own = await addVehicle(driver.api);
    const list = await driver.api.ok("GET", "/customer/vehicles");
    expect(list.map((v: any) => v.id)).toEqual([own.id, expect.any(String), expect.any(String)]);
    expect(list[1]).toMatchObject({ company_id: co.id, company_name: co.name });
    // …but only managers change them, and not through the personal car endpoints.
    expect((await driver.api.post("/customer/company/vehicles", { vehicleTypeId: await sedan(), make: "x", model: "y" })).status).toBe(403);
    expect((await driver.api.req("DELETE", `/customer/vehicles/${car1.id}`)).status).toBe(200);
    expect((await driver.api.ok("GET", "/customer/company/vehicles")).length).toBe(2);

    // A company car is booked on the company's account only, and only company cars are.
    const svc = await serviceId("exterior");
    expect((await driver.api.post("/customer/orders", { vehicleId: car1.id, serviceId: svc, paymentMethod: "cash", ...BAGHDAD })).body.error.code).toBe("company_car_payment");
    expect((await driver.api.post("/customer/orders", { vehicleId: own.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD })).body.error.code).toBe("company_car_required");

    const qt = await driver.api.ok("POST", "/customer/quote", { vehicleId: car1.id, serviceId: svc, paymentMethod: "company" });
    expect(qt.companyDiscount).toBe(Math.floor(qt.subtotal * 0.1 / 250) * 250);
    expect(qt.total).toBe(qt.subtotal - qt.companyDiscount);

    const cap = await onlineCaptain(ctx.base, admin, "كابتن الشركات", near(150, 0).lat, near(150, 0).lng);
    const receivable = await sysBalance("company_receivable");
    const o = (await driver.api.ok("POST", "/customer/orders", { vehicleId: car1.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD })).order;
    expect(o).toMatchObject({ payment_method: "company", company_id: co.id, company_name: co.name, total: qt.total });
    const capView = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
    expect(capView.order.payment_method).toBe("company");
    await finish(cap, o.id);

    const done = await one("SELECT status, payment_status, paid_at FROM orders WHERE id=$1", [o.id]);
    expect(done).toMatchObject({ status: "closed", payment_status: "unpaid", paid_at: null });
    expect(await sysBalance("company_receivable")).toBe(receivable - qt.total);
    expect((await driver.api.ok("GET", "/customer/me")).points_balance).toBe(0); // company money earns no personal points
    expect(await ledgerOk()).toBe(true);

    // Members see their own orders; managers see all of them, and the month's figures.
    const dOrders = await driver.api.ok("GET", "/customer/company/orders");
    expect(dOrders.map((x: any) => x.id)).toEqual([o.id]);
    const st = await manager.api.ok("GET", "/customer/company");
    expect(st.stats).toMatchObject({ owed: qt.total, month_orders: 1, month_spend: qt.total, month_saved: qt.companyDiscount });
    expect((await driver.api.get("/customer/company/invoices")).status).toBe(403);
  });

  it("invoices finished washes, settles the invoice through the ledger, and a refund lowers the bill", async () => {
    const { co, manager, driver, car1, car2 } = await setup();
    const svc = await serviceId("exterior");
    const cap = await onlineCaptain(ctx.base, admin, "كابتن الفواتير", near(120, 0).lat, near(120, 0).lng);
    const ids: string[] = [];
    for (const car of [car1, car2]) {
      const o = (await driver.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD })).order;
      await finish(cap, o.id);
      ids.push(o.id);
    }
    const totals = await q("SELECT total, subtotal, company_discount FROM orders WHERE id = ANY($1::uuid[])", [ids]);
    const sum = totals.reduce((s: number, r: any) => s + r.total, 0);

    // A goodwill refund before invoicing lowers what the company owes (it is no one's wallet money).
    await admin.ok("POST", `/admin/orders/${ids[0]}/refund`, { amount: 1000, reason: "تأخر الكابتن" });
    const detail = await admin.ok("GET", `/admin/companies/${co.id}`);
    expect(detail.stats).toMatchObject({ uninvoiced_orders: 2, uninvoiced_total: sum - 1000, owed: sum - 1000 });

    const inv = await admin.ok("POST", `/admin/companies/${co.id}/invoices`);
    expect(inv).toMatchObject({ orders_count: 2, total: sum - 1000, refunds: 1000, status: "issued" });
    expect(inv.invoice_no).toMatch(/^INV\d+/);
    expect((await admin.post(`/admin/companies/${co.id}/invoices`)).body.error.code).toBe("nothing_to_invoice");

    // The manager sees it with its lines; a refund on an open invoice updates it.
    const mine = await manager.api.ok("GET", `/customer/company/invoices/${inv.id}`);
    expect(mine.lines).toHaveLength(2);
    await admin.ok("POST", `/admin/orders/${ids[1]}/refund`, { amount: 500, reason: "خصم" });
    expect((await admin.ok("GET", `/admin/company-invoices/${inv.id}`)).total).toBe(sum - 1500);

    // Voiding frees the orders; issuing again picks them up.
    await admin.ok("POST", `/admin/company-invoices/${inv.id}/void`, { reason: "تصحيح" });
    const inv2 = await admin.ok("POST", `/admin/companies/${co.id}/invoices`);
    expect(inv2.total).toBe(sum - 1500);

    const before = await sysBalance("company_receivable");
    const paid = await admin.ok("POST", `/admin/company-invoices/${inv2.id}/pay`, { method: "transfer", ref: "TR-778" });
    expect(paid).toMatchObject({ status: "paid", paid_method: "transfer", paid_ref: "TR-778" });
    expect(await sysBalance("company_receivable")).toBe(before + inv2.total);
    expect((await q("SELECT payment_status FROM orders WHERE id = ANY($1::uuid[])", [ids])).every((r: any) => r.payment_status === "paid")).toBe(true);
    expect((await admin.post(`/admin/company-invoices/${inv2.id}/pay`, { method: "cash" })).body.error.code).toBe("invoice_closed");
    expect((await admin.post(`/admin/orders/${ids[0]}/refund`, { amount: 250, reason: "متأخر" })).body.error.code).toBe("invoice_paid");
    expect((await manager.api.ok("GET", "/customer/company")).stats.owed).toBe(0);
    expect(await ledgerOk()).toBe(true);

    // Another company's manager cannot read it.
    const other = await setup();
    expect((await other.manager.api.get(`/customer/company/invoices/${inv2.id}`)).status).toBe(404);
  });

  it("stops on-account bookings past the credit limit or while the company is suspended", async () => {
    const { co, driver, car1, car2 } = await setup({ discount_percent: 0 });
    const svc = await serviceId("exterior");
    const price = (await driver.api.ok("POST", "/customer/quote", { vehicleId: car1.id, serviceId: svc, paymentMethod: "company" })).total;
    await admin.ok("PATCH", `/admin/companies/${co.id}`, { credit_limit: Math.round(price * 1.5) }); // room for one wash, not two
    expect((await one("SELECT discount_percent, payment_terms_days FROM companies WHERE id=$1", [co.id]))).toEqual({ discount_percent: 0, payment_terms_days: 15 });
    await driver.api.ok("POST", "/customer/orders", { vehicleId: car1.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD });
    expect((await driver.api.post("/customer/orders", { vehicleId: car2.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD })).body.error.code).toBe("company_limit");

    await admin.ok("PATCH", `/admin/companies/${co.id}`, { credit_limit: 0, status: "suspended" });
    expect((await driver.api.post("/customer/orders", { vehicleId: car2.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD })).body.error.code).toBe("company_suspended");
    await admin.ok("PATCH", `/admin/companies/${co.id}`, { status: "active" });
    await driver.api.ok("POST", "/customer/orders", { vehicleId: car2.id, serviceId: svc, paymentMethod: "company", ...BAGHDAD });
  });

  it("books several company cars at once and reports each car", async () => {
    const { manager, car1, car2 } = await setup();
    const svc = await serviceId("exterior");
    const qt = await manager.api.ok("POST", "/customer/company/batch-quote", { vehicleIds: [car1.id, car2.id], serviceId: svc });
    expect(qt.items).toHaveLength(2);
    expect(qt.total).toBe(qt.items[0].total + qt.items[1].total);

    const stranger = await loginCustomer(ctx.base, "غريب");
    const strangerCar = await addVehicle(stranger.api);
    expect((await manager.api.post("/customer/company/batch-quote", { vehicleIds: [car1.id, strangerCar.id], serviceId: svc })).body.error.code).toBe("vehicle_not_found");

    const key = `fleet-${Math.random()}`;
    const r = await manager.api.ok("POST", "/customer/company/batch", { vehicleIds: [car1.id, car2.id], serviceId: svc, ...BAGHDAD }, { "idempotency-key": key });
    expect(r.results.map((x: any) => x.ok)).toEqual([true, true]);
    // Sending the same request again does not book twice.
    const again = await manager.api.ok("POST", "/customer/company/batch", { vehicleIds: [car1.id, car2.id], serviceId: svc, ...BAGHDAD }, { "idempotency-key": key });
    expect(again.results.map((x: any) => x.order_id)).toEqual(r.results.map((x: any) => x.order_id));
  });

  it("issues last month's invoice by itself on the 1st, once", async () => {
    const { co, driver, car1 } = await setup();
    const cap = await onlineCaptain(ctx.base, admin, "كابتن الشهر", near(100, 0).lat, near(100, 0).lng);
    const o = (await driver.api.ok("POST", "/customer/orders", { vehicleId: car1.id, serviceId: await serviceId("exterior"), paymentMethod: "company", ...BAGHDAD })).order;
    await finish(cap, o.id);
    await autoInvoice();
    expect((await admin.ok("GET", `/admin/companies/${co.id}`)).invoices).toHaveLength(0); // finished this month: waits for next month
    await q("UPDATE orders SET closed_at = date_trunc('month', now()) - interval '3 days' WHERE id=$1", [o.id]);
    await autoInvoice();
    await autoInvoice();
    const invs = (await admin.ok("GET", `/admin/companies/${co.id}`)).invoices;
    expect(invs).toHaveLength(1);
    expect(invs[0]).toMatchObject({ orders_count: 1, status: "issued" });
  });

  it("keeps the last manager, and one person in one company", async () => {
    const { co, manager } = await setup();
    const meId = manager.id;
    expect((await manager.api.req("DELETE", `/customer/company/members/${meId}`)).body.error.code).toBe("last_manager");
    expect((await manager.api.patch(`/customer/company/members/${meId}`, { role: "member" })).body.error.code).toBe("last_manager");
    const other = await setup();
    expect((await other.manager.api.post("/customer/company/members", { phone: manager.phone })).body.error.code).toBe("member_elsewhere");
    expect((await admin.ok("GET", "/admin/companies")).find((c: any) => c.id === co.id)).toMatchObject({ members_count: 2, cars_count: 2 });
  });
});
