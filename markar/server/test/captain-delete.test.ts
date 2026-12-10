import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId,
  startServer, topupViaSandbox, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

describe("captain account deletion (App Store 5.1.1(v))", () => {
  it("refuses while the captain has an open order", async () => {
    const cap = await onlineCaptain(ctx.base, admin, "كابتن مشغول", near(200, 0).lat, near(200, 0).lng);
    const c = await loginCustomer(ctx.base, "زبون");
    const car = await addVehicle(c.api);
    await topupViaSandbox(ctx.base, c.api, 100000);
    await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "wallet", ...BAGHDAD });
    const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
    await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);

    const r = await cap.api.post("/captain/me/delete");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("active_order");
    expect((await one("SELECT status FROM captains WHERE id=$1", [cap.id])).status).toBe("active");
  });

  it("deletes an idle captain: personal data gone, sessions revoked, phone free to sign up again", async () => {
    const cap = await onlineCaptain(ctx.base, admin, "كابتن سيغادر", near(-200, 0).lat, near(-200, 0).lng);
    const phone = (await one("SELECT phone FROM captains WHERE id=$1", [cap.id])).phone as string;

    const r = await cap.api.post("/captain/me/delete");
    expect(r.status).toBe(200);

    const k = await one("SELECT status, name, phone, national_id, is_online, lat, deleted_at FROM captains WHERE id=$1", [cap.id]);
    expect(k).toMatchObject({ status: "deleted", name: "", phone: `deleted:${cap.id}`, national_id: null, is_online: false, lat: null });
    expect(k.deleted_at).not.toBeNull();
    expect(await one("SELECT 1 FROM sessions WHERE subject_type='captain' AND subject_id=$1 AND revoked_at IS NULL", [cap.id])).toBeNull();
    expect((await cap.api.req("GET", "/captain/me")).status).toBe(401);

    // Hidden from the admin list by default, still reachable with the "deleted" filter.
    const list = await admin.ok("GET", "/admin/captains");
    const rows = (list.items ?? list) as { id: string }[];
    expect(rows.some((x) => x.id === cap.id)).toBe(false);

    // The same number can register again, as a brand-new captain waiting for review.
    await q("DELETE FROM otp_codes WHERE phone=$1", [phone]);
    const a = new Api(ctx.base);
    const r1 = await a.ok("POST", "/auth/otp/request", { phone: `0${phone.slice(4)}`, audience: "captain" });
    const r2 = await a.ok("POST", "/auth/otp/verify", { phone: `0${phone.slice(4)}`, audience: "captain", code: r1.devCode });
    expect(r2.profile.id).not.toBe(cap.id);
    expect(r2.profile.status).toBe("pending_review");
  });
});
