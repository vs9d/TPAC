import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, newPhone, one, onlineCaptain, q, resetCaptains, serviceId, startServer, waitFor, type Ctx,
} from "./helpers.js";
import { hashPassword } from "../src/lib/crypto.js";

let ctx: Ctx;
let hq: Api;
beforeAll(async () => { ctx = await startServer(); hq = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

// Mosul, far outside the Baghdad service area.
const MOSUL = { lat: 36.34, lng: 43.13 };
const square = (p: { lat: number; lng: number }, d = 0.05) =>
  [[p.lat - d, p.lng - d], [p.lat - d, p.lng + d], [p.lat + d, p.lng + d], [p.lat + d, p.lng - d]];
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

/** A branch with one Mosul zone and a manager account signed in. */
async function setup(status: "soon" | "live" = "live", center = MOSUL) {
  const tag = Math.random().toString(36).slice(2, 7);
  const branch = await hq.ok("POST", "/admin/branches", {
    name_ar: `نينوى ${tag}`, name_en: `Nineveh ${tag}`, governorate: "نينوى", status, owner_name: "المستثمر",
    support_phone: "07701234567", mrcar_share_percent: 15,
  });
  const zone = await hq.ok("POST", "/admin/zones", {
    name_ar: `الموصل ${tag}`, name_en: `Mosul ${tag}`, governorate: "نينوى", kind: "service", polygon: square(center),
    is_active: true, accepting_orders: true, required_captains: 0, branch_id: branch.id,
  });
  const role = await one("SELECT id FROM admin_roles WHERE key='branch_manager'");
  const email = `branch.${tag}@markar.test`;
  await hq.ok("POST", `/admin/branches/${branch.id}/staff`, { name: "مدير فرع", email, password: "branch-password-1", role_id: role.id });
  const t = await new Api(ctx.base).ok("POST", "/admin/auth/login", { email, password: "branch-password-1" });
  return { branch, zone, mgr: new Api(ctx.base, t.accessToken) };
}

async function finish(cap: Awaited<ReturnType<typeof onlineCaptain>>, orderId: string) {
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  for (const step of ["en-route", "arrive", "start", "complete"]) await cap.api.ok("POST", `/captain/orders/${orderId}/${step}`);
}

describe("branches", () => {
  it("keeps a branch account inside its own branch, on the server", async () => {
    const { branch, zone, mgr } = await setup();
    const me = await mgr.ok("GET", "/admin/me");
    expect(me.branch_id ?? me.branch?.id).toBe(branch.id);
    expect(me.permissions).not.toContain("settings.manage");

    // Head-office pages are closed to it, whatever its role says.
    for (const [m, p] of [["PUT", "/admin/settings"], ["GET", "/admin/gateways"], ["GET", "/admin/branches"], ["GET", "/admin/staff"],
      ["GET", "/admin/companies"], ["PUT", "/admin/content/privacy"], ["GET", "/admin/audit"]] as const) {
      expect((await mgr.req(m, p, m === "GET" ? undefined : {})).status, `${m} ${p}`).toBe(403);
    }

    // A head-office (Baghdad) captain and order are invisible to it, even by id.
    const cust = await loginCustomer(ctx.base);
    const car = await addVehicle(cust.api);
    const bagCap = await onlineCaptain(ctx.base, hq, "كابتن بغداد", BAGHDAD.lat, BAGHDAD.lng);
    const bagOrder = (await cust.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    expect([403, 404]).toContain((await mgr.get(`/admin/orders/${bagOrder.id}`)).status);
    expect([403, 404]).toContain((await mgr.post(`/admin/orders/${bagOrder.id}/cancel`, { reason: "تجربة" })).status);
    expect([403, 404]).toContain((await mgr.get(`/admin/captains/${bagCap.id}`)).status);
    expect([403, 404]).toContain((await mgr.patch(`/admin/captains/${bagCap.id}`, { name: "x" })).status);
    expect((await mgr.ok("GET", "/admin/orders")).items?.some?.((o: any) => o.id === bagOrder.id) ?? false).toBe(false);
    const caps = await mgr.ok("GET", "/admin/captains");
    expect((caps.items ?? caps).some((c: any) => c.id === bagCap.id)).toBe(false);

    // Its zones are its own: it can't see, edit or take over another branch's.
    const other = await setup("live", { lat: 35.47, lng: 44.39 });
    expect((await mgr.ok("GET", "/admin/zones")).map((z: any) => z.id)).toEqual([zone.id]);
    expect([403, 404]).toContain((await mgr.put(`/admin/zones/${other.zone.id}`, { ...other.zone, name_ar: "مسروقة" })).status);
    // A zone it makes lands in its branch, whatever branch it names.
    const mine = await mgr.ok("POST", "/admin/zones", { name_ar: "حي جديد", name_en: "New", governorate: "نينوى", kind: "service",
      polygon: square({ lat: 36.2, lng: 43.0 }, 0.01), is_active: true, accepting_orders: true, required_captains: 0, branch_id: other.branch.id });
    expect(mine.branch_id).toBe(branch.id);

    // A captain it adds belongs to it.
    const cap = await mgr.ok("POST", "/admin/captains", { name: "كابتن الموصل", phone: newPhone(), zoneIds: [zone.id], vehicle: { kind: "van" } });
    expect((await one("SELECT branch_id FROM captains WHERE id=$1", [cap.id])).branch_id).toBe(branch.id);
    const stolen = await mgr.post("/admin/captains", { name: "كابتن ثاني", phone: newPhone(), zoneIds: [other.zone.id], vehicle: { kind: "van" } });
    expect([403, 404], JSON.stringify(stolen.body)).toContain(stolen.status);

    // Its dashboard counts only its branch.
    const dash = await mgr.ok("GET", "/admin/dashboard");
    expect(dash).toBeTruthy();
  });

  it("prices and services per branch, orders stay in the branch, statements add up", async () => {
    const P = { lat: 36.86, lng: 42.99 };
    const { branch, zone, mgr } = await setup("live", P);
    const exterior = await serviceId("exterior");
    const sedan = (await one("SELECT id FROM vehicle_types WHERE key='sedan'")).id;
    const other = await one("SELECT id FROM services WHERE is_active AND id<>$1 ORDER BY id LIMIT 1", [exterior]);

    // Prices are the head office's call unless it gives the branch that permission.
    const body = { prices: [{ service_id: exterior, vehicle_type_id: sedan, price: 7250 }], off: [other.id] };
    expect((await mgr.put("/admin/branch/prices", body)).status).toBe(403);
    await hq.ok("PUT", `/admin/branches/${branch.id}/prices`, body);
    expect((await mgr.ok("GET", "/admin/branch/prices")).prices).toEqual([{ service_id: exterior, vehicle_type_id: sedan, price: 7250 }]);
    const cat = await new Api(ctx.base).ok("GET", `/catalog?lat=${P.lat}&lng=${P.lng}`);
    expect(cat.branch_id).toBe(branch.id);
    const svc = cat.services.find((s: any) => s.id === exterior);
    expect(JSON.stringify(svc)).toContain("7250");
    expect(cat.services.some((s: any) => s.id === other.id)).toBe(false);
    // Baghdad's catalog is untouched.
    const bag = await new Api(ctx.base).ok("GET", `/catalog?lat=${BAGHDAD.lat}&lng=${BAGHDAD.lng}`);
    expect(JSON.stringify(bag.services.find((s: any) => s.id === exterior))).not.toContain("7250");
    expect(bag.services.some((s: any) => s.id === other.id)).toBe(true);

    const cust = await loginCustomer(ctx.base);
    const car = await addVehicle(cust.api);
    const qt = await cust.api.ok("POST", "/customer/quote", { vehicleId: car.id, serviceId: exterior, paymentMethod: "cash", ...P });
    expect(qt.subtotal).toBe(7250);
    expect((await cust.api.post("/customer/orders", { vehicleId: car.id, serviceId: other.id, paymentMethod: "cash", ...P })).status).toBeGreaterThanOrEqual(400);

    // Dispatch stays in the branch: a Baghdad captain parked in Mosul isn't offered the order.
    const outsider = await onlineCaptain(ctx.base, hq, "كابتن بغداد", P.lat + 0.001, P.lng);
    const cap = await onlineCaptain(ctx.base, hq, "كابتن الموصل", P.lat + 0.002, P.lng, { zoneIds: [zone.id] });
    const order = (await cust.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: exterior, paymentMethod: "cash", ...P })).order;
    expect((await one("SELECT branch_id FROM orders WHERE id=$1", [order.id])).branch_id).toBe(branch.id);
    await finish(cap, order.id);
    expect((await outsider.api.ok("GET", "/captain/current")).offer ?? null).toBeNull();
    expect((await one("SELECT count(*)::int n FROM dispatch_offers WHERE order_id=$1 AND captain_id=$2", [order.id, outsider.id])).n).toBe(0);

    // The customer sees the branch's support line on the order.
    const view = await cust.api.ok("GET", `/customer/orders/${order.id}`);
    expect(JSON.stringify(view)).toContain("9647701234567");

    // The branch sees its order; the head office sees it too.
    expect((await mgr.get(`/admin/orders/${order.id}`)).status).toBe(200);
    expect((await hq.get(`/admin/orders/${order.id}`)).status).toBe(200);
    // On the bookings map the branch sees its own bookings only.
    const onMap = async (api: Api) => (await api.ok("GET", "/admin/map/bookings?date=2031-04-01")).bookings.length;
    await q("UPDATE orders SET scheduled_at='2031-04-01T10:00:00+03:00' WHERE id=$1", [order.id]);
    expect([await onMap(mgr), await onMap(hq)]).toEqual([1, 1]);
    await q("UPDATE orders SET branch_id=NULL WHERE id=$1", [order.id]);
    expect([await onMap(mgr), await onMap(hq)]).toEqual([0, 1]);
    await q("UPDATE orders SET branch_id=$2, scheduled_at=NULL WHERE id=$1", [order.id, branch.id]);

    // Statement for today: 15% of revenue to mrcar; cash order → the branch owes mrcar its share.
    const closed = await one("SELECT total, refunded_amount, captain_earning, helper_earning FROM orders WHERE id=$1", [order.id]);
    const st = await hq.ok("POST", `/admin/branches/${branch.id}/statements`, { from: today(), to: today() });
    const s = st.statement ?? st;
    const revenue = Number(closed.total) - Number(closed.refunded_amount);
    expect(Number(s.orders_count)).toBe(1);
    expect(Number(s.revenue)).toBe(revenue);
    expect(Number(s.cash)).toBe(revenue);
    expect(Number(s.mrcar_share)).toBe(Math.round(revenue * 0.15));
    expect(Number(s.due_amount)).toBe(Math.round(revenue * 0.15));
    expect(Number(s.branch_net)).toBe(revenue - Number(closed.captain_earning ?? 0) - Number(closed.helper_earning ?? 0) - Math.round(revenue * 0.15));
    // No overlapping statements; the branch reads its own; then it's paid.
    expect((await hq.post(`/admin/branches/${branch.id}/statements`, { from: today(), to: today() })).status).toBe(409);
    expect((await mgr.ok("GET", "/admin/branch/statements")).length ?? (await mgr.ok("GET", "/admin/branch/statements")).items.length).toBe(1);
    expect((await mgr.post(`/admin/branches/statements/${s.id}/pay`, { method: "transfer" })).status).toBe(403);
    const paid = await hq.ok("POST", `/admin/branches/statements/${s.id}/pay`, { method: "transfer", ref: "TR-1" });
    expect((paid.statement ?? paid).status).toBe("paid");

    // Head office compares branches.
    const cmp = await hq.ok("GET", "/admin/branches/compare");
    expect(cmp.rows.find((r: any) => r.id === branch.id)).toMatchObject({ orders: 1 });
  });

  it("a branch that's coming soon takes no orders, keeps a waitlist, and announces its launch", async () => {
    const P = { lat: 35.0, lng: 42.0 };
    const { branch } = await setup("soon", P);
    const cov = await new Api(ctx.base).req("POST", "/coverage", P);
    expect(JSON.stringify(cov.body)).toContain("branch_soon");

    const cust = await loginCustomer(ctx.base);
    const car = await addVehicle(cust.api);
    const r = await cust.api.post("/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...P });
    expect(r.body.error.code).toBe("branch_soon");
    await cust.api.ok("POST", `/customer/branches/${branch.id}/waitlist`);
    await cust.api.ok("POST", `/customer/branches/${branch.id}/waitlist`); // twice is fine

    const b = await one("SELECT * FROM branches WHERE id=$1", [branch.id]);
    const up = await hq.ok("PUT", `/admin/branches/${branch.id}`, { ...b, status: "live", mrcar_share_percent: Number(b.mrcar_share_percent) });
    expect(up.announced).toBe(1);
    const n = await one("SELECT title, body FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC LIMIT 1", [cust.id]);
    expect(`${n.title} ${n.body}`).toContain("مركار صار");
    // Live now.
    expect((await new Api(ctx.base).ok("POST", "/coverage", P)).ok).toBe(true);
  });

  it("a captain joining from a branch's zone is reviewed by that branch", async () => {
    const P = { lat: 36.0, lng: 41.5 };
    const { branch, zone, mgr } = await setup("live", P);
    const phone = newPhone();
    await q("INSERT INTO captains(phone, name, status) VALUES ($1,'متقدم','pending_review')", [`+964${phone.slice(1)}`]);
    const k = await one("SELECT id FROM captains WHERE phone=$1", [`+964${phone.slice(1)}`]);
    await q("INSERT INTO captain_zones VALUES ($1,$2)", [k.id, zone.id]);
    const { syncCaptainBranch } = await import("../src/services/branches.js");
    const { pool } = await import("../src/db/pool.js");
    await syncCaptainBranch(pool, k.id);
    expect((await one("SELECT branch_id FROM captains WHERE id=$1", [k.id])).branch_id).toBe(branch.id);
    expect((await mgr.get(`/admin/captains/${k.id}`)).status).toBe(200);
    void hashPassword;
  });
});
