import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, q, serviceId, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });

it("shows one Baghdad day of bookings, without cancelled or unpaid ones", async () => {
  const c = (await loginCustomer(ctx.base, "زبون الخريطة")).api, car = await addVehicle(c), svc = await serviceId("exterior");
  // Far ahead, so no other test's booking is on these days.
  const at = async (when: string, status = "scheduled") => {
    const o = (await c.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: svc, paymentMethod: "cash", ...BAGHDAD })).order;
    await q("UPDATE orders SET scheduled_at=$2, status=$3, captain_id=NULL WHERE id=$1", [o.id, when, status]);
    return o.id as string;
  };
  const early = await at("2031-03-10T00:00:00+03:00"), late = await at("2031-03-10T23:30:00+03:00"), next = await at("2031-03-11T00:00:00+03:00");
  const gone = await at("2031-03-10T10:00:00+03:00", "cancelled"), unpaid = await at("2031-03-10T11:00:00+03:00", "awaiting_payment");
  try {
    const r = await admin.ok("GET", "/admin/map/bookings?date=2031-03-10");
    expect(r.bookings.map((b: any) => b.id)).toEqual([early, late]);
    expect(r.bookings[0]).toMatchObject({ customer_name: "زبون الخريطة", captain_id: null, status: "scheduled" });
    expect(r.days).toMatchObject({ "2031-03-10": 2, "2031-03-11": 1 });
    expect((await admin.ok("GET", "/admin/map/bookings?date=2031-03-11")).bookings.map((b: any) => b.id)).toEqual([next]);
    expect((await admin.get("/admin/map/bookings?date=2031-02-31")).status).toBe(200);   // a day that does not exist falls back to today
    expect((await c.get("/admin/map/bookings")).status).toBeGreaterThanOrEqual(401);
  } finally { await q("UPDATE orders SET status='cancelled' WHERE id = ANY($1::uuid[])", [[early, late, next, gone, unpaid]]); }
});
