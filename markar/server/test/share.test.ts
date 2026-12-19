import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, ledgerOk, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await q("DELETE FROM captain_share_rules"); await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

/** Runs one cash wash to the end and returns what the order settled at. */
async function finishedWash(type: "sedan" | "suv", serviceKey: string, capExtra: Record<string, unknown> = {}) {
  await resetCaptains();
  const cap = await onlineCaptain(ctx.base, admin, "كابتن الحصة", near(150, 0).lat, near(150, 0).lng, capExtra);
  const c = await loginCustomer(ctx.base, "زبون الحصة");
  const car = await addVehicle(c.api, type);
  const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId(serviceKey), paymentMethod: "cash", ...BAGHDAD })).order;
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const s of ["en-route", "arrive", "start", "complete"]) {
    if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
  }
  return one("SELECT gross_value, commission, captain_earning FROM orders WHERE id=$1", [o.id]);
}

describe("captain share by car type and service", () => {
  it("pays the captain by the most specific rule: car + service, then service, then car type", async () => {
    const suv = (await one("SELECT id FROM vehicle_types WHERE key='suv'")).id;
    const full = await serviceId("full");
    await admin.ok("PUT", "/admin/captain-share", { rules: [
      { vehicle_type_id: suv, service_id: null, share_type: "percent", share_value: 80 },
      { vehicle_type_id: null, service_id: full, share_type: "fixed", share_value: 12000 },
      { vehicle_type_id: suv, service_id: full, share_type: "fixed", share_value: 18000 },
    ] });

    // SUV exterior: the car-type rule (80%).
    const a = await finishedWash("suv", "exterior");
    expect(Number(a.captain_earning)).toBe(Math.round(Number(a.gross_value) * 0.8));
    // Sedan interior & exterior: the service rule (12,000 IQD).
    const b = await finishedWash("sedan", "full");
    expect(Number(b.captain_earning)).toBe(12000);
    expect(Number(b.commission)).toBe(Number(b.gross_value) - 12000);
    // SUV interior & exterior: car + service wins (18,000 IQD).
    const c = await finishedWash("suv", "full");
    expect(Number(c.captain_earning)).toBe(18000);
    // A captain's own commission still overrides the rules.
    const d = await finishedWash("suv", "exterior", { commissionType: "percent", commissionValue: 10 });
    expect(Number(d.commission)).toBe(Math.round(Number(d.gross_value) * 0.1));
    expect(await ledgerOk()).toBe(true);
  });

  it("refuses a rule with no car type or service, a percent over 100, or two rules for the same thing", async () => {
    const bad = async (rules: unknown[]) => (await admin.put("/admin/captain-share", { rules })).body.error.code;
    expect(await bad([{ vehicle_type_id: null, service_id: null, share_type: "percent", share_value: 50 }])).toBe("share_scope");
    expect(await bad([{ vehicle_type_id: 1, service_id: null, share_type: "percent", share_value: 150 }])).toBe("share_range");
    expect(await bad([{ vehicle_type_id: 1, service_id: null, share_type: "fixed", share_value: 5 }, { vehicle_type_id: 1, service_id: null, share_type: "fixed", share_value: 6 }])).toBe("share_duplicate");
  });
});
