import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, adminLogin, loginCustomer, q, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
const sq = (lat: number, lng: number, d = 0.02) => [[lat - d, lng - d], [lat - d, lng + d], [lat + d, lng + d], [lat + d, lng - d]];
const zone = (lat: number, lng: number, more: object = {}) => ({ name_ar: "تجربة انتظار", name_en: "Wait test", governorate: "ميسان", kind: "service", polygon: sq(lat, lng), is_active: true, accepting_orders: true, required_captains: 0, ...more });
const told = async (id: string) => (await q("SELECT title FROM notifications WHERE recipient_id=$1 AND kind='area_live'", [id])).length;
const settle = () => new Promise((r) => setTimeout(r, 150));

beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await q("DELETE FROM zones WHERE name_ar='تجربة انتظار'"); await q("DELETE FROM branches WHERE name_en='Wait branch'"); await q("DELETE FROM area_waitlist"); await ctx.close(); });

describe("«بلّغني إذا وصلتوا لمنطقتي»", () => {
  it("tells the waiting customers once, when their place is covered", async () => {
    const a = await loginCustomer(ctx.base), far = await loginCustomer(ctx.base);
    const r = await a.api.ok("POST", "/customer/areas/waitlist", { lat: 31.8, lng: 47.1 });
    expect(r.covered).toBe(false);
    await a.api.ok("POST", "/customer/areas/waitlist", { lat: 31.801, lng: 47.101 }); // the same neighbourhood
    await a.api.ok("POST", "/customer/areas/waitlist", { lat: 31.815, lng: 47.1 });   // another one, in the same new zone
    expect(await a.api.ok("GET", "/customer/areas/waitlist")).toHaveLength(2);
    await far.api.ok("POST", "/customer/areas/waitlist", { lat: 31.9, lng: 47.3 });
    expect((await admin.ok("GET", "/admin/zones/waiting")).length).toBeGreaterThanOrEqual(3);

    const z = await admin.ok("POST", "/admin/zones", zone(31.8, 47.1, { accepting_orders: false }));
    expect((await a.api.ok("POST", "/coverage", { lat: 31.8, lng: 47.1 }))).toMatchObject({ ok: false, code: "zone_closed", reason: "not_accepting" });
    const p = await loginCustomer(ctx.base);                                         // asks while the zone is paused
    expect((await p.api.ok("POST", "/customer/areas/waitlist", { lat: 31.79, lng: 47.09 })).covered).toBe(false);
    expect(z.notified).toBe(0);                                                       // not taking orders yet
    expect((await admin.ok("PUT", `/admin/zones/${z.id}`, zone(31.8, 47.1))).notified).toBe(2);
    expect((await admin.ok("PUT", `/admin/zones/${z.id}`, zone(31.8, 47.1))).notified).toBe(0);
    await settle();
    expect(await told(a.id)).toBe(1); expect(await told(p.id)).toBe(1); expect(await told(far.id)).toBe(0);
    expect(await a.api.ok("GET", "/customer/areas/waitlist")).toHaveLength(0);
    expect((await a.api.ok("POST", "/customer/areas/waitlist", { lat: 31.8, lng: 47.1 })).covered).toBe(true);
  });

  it("counts a zone outside its hours, waits for a coming-soon branch, and respects a blocked area", async () => {
    const c = await loginCustomer(ctx.base);
    await c.api.ok("POST", "/customer/areas/waitlist", { lat: 31.5, lng: 47.5 });
    const b = await admin.ok("POST", "/admin/branches", { name_ar: "فرع انتظار", name_en: "Wait branch", governorate: "ميسان", status: "soon", mrcar_share_percent: 10 });
    const branch = (status: string) => ({ name_ar: "فرع انتظار", name_en: "Wait branch", governorate: "ميسان", status, mrcar_share_percent: 10 });
    expect((await admin.ok("POST", "/admin/zones", zone(31.5, 47.5, { branch_id: b.id, hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, []])) }))).notified).toBe(0);
    const block = await admin.ok("POST", "/admin/zones", zone(31.5, 47.5, { kind: "blocked" }));
    await admin.ok("PUT", `/admin/branches/${b.id}`, branch("live")); await settle();
    expect(await told(c.id)).toBe(0);                                                 // still blocked
    expect((await admin.ok("DELETE", `/admin/zones/${block.id}`)).notified).toBe(1); await settle();
    expect(await told(c.id)).toBe(1);
  });

  it("keeps five places at most, needs an account, and forgets a deleted one", async () => {
    const c = await loginCustomer(ctx.base);
    for (let i = 0; i < 7; i++) await c.api.ok("POST", "/customer/areas/waitlist", { lat: 31 + i * 0.05, lng: 46 });
    expect((await c.api.ok("GET", "/customer/areas/waitlist")).map((a: any) => a.lat)[0]).toBeCloseTo(31.3);
    expect(await c.api.ok("GET", "/customer/areas/waitlist")).toHaveLength(5);
    expect((await new Api(ctx.base).post("/customer/areas/waitlist", { lat: 31, lng: 46 })).status).toBe(401);
    expect((await c.api.get("/admin/zones/waiting")).status).toBeGreaterThanOrEqual(401);
    await c.api.ok("POST", "/customer/me/delete", {});
    expect(await q("SELECT 1 FROM area_waitlist WHERE user_id=$1", [c.id])).toHaveLength(0);
  });
});
