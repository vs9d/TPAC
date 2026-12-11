import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, adminLogin, loginCustomer, newPhone, one, q, setSetting, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
const ALL = { make: { show: true, required: true }, model: { show: true, required: true }, year: { show: true, required: false },
  color: { show: true, required: false }, plate: { show: true, required: false }, nickname: { show: true, required: false } };
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await setSetting("vehicle_fields", ALL); await ctx.close(); });

const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000000000300015d0b2e9f0000000049454e44ae426082", "hex");

describe("what the operator asks for", () => {
  it("car details follow the settings: hidden fields are dropped, required ones are enforced", async () => {
    await admin.ok("PUT", "/admin/settings/vehicle_fields", { ...ALL, make: { show: true, required: true }, model: { show: false, required: false },
      plate: { show: true, required: true }, year: { show: false, required: false }, color: { show: false, required: false }, nickname: { show: false, required: false } });
    const cfg = await new Api(ctx.base).ok("GET", "/config");
    expect(cfg.vehicle_fields.plate).toEqual({ show: true, required: true });
    expect(cfg.vehicle_fields.model.show).toBe(false);

    const c = await loginCustomer(ctx.base, "زبون الحقول");
    const vt = await one("SELECT id FROM vehicle_types WHERE key='sedan'");
    const miss = await c.api.req("POST", "/customer/vehicles", { vehicleTypeId: vt.id, make: "كيا" });
    expect(miss.status).toBe(400);
    expect(miss.body.error.code).toBe("vehicle_field_required");
    const v = await c.api.ok("POST", "/customer/vehicles", { vehicleTypeId: vt.id, make: "كيا", model: "يُتجاهل", year: 2020, plate: "بغداد 12345" });
    expect(v).toMatchObject({ make: "كيا", model: "", year: null, plate: "بغداد 12345" });
    // An edit keeps what's already saved for a required field.
    expect((await c.api.ok("PATCH", `/customer/vehicles/${v.id}`, { make: "هيونداي" })).plate).toBe("بغداد 12345");

    // Only the category: the car is named after it.
    await admin.ok("PUT", "/admin/settings/vehicle_fields", { make: { show: false, required: true }, plate: { show: false, required: false } });
    const only = await c.api.ok("POST", "/customer/vehicles", { vehicleTypeId: vt.id });
    const t = await one("SELECT name_ar FROM vehicle_types WHERE id=$1", [vt.id]);
    expect(only.make).toBe(t.name_ar);
    // A hidden field can't stay required.
    expect((await admin.ok("GET", "/admin/settings")).vehicle_fields.make).toEqual({ show: false, required: false });
  });

  it("captains upload the documents the operator lists, and admins see what is missing", async () => {
    await admin.ok("PUT", "/admin/settings/captain_documents", { docs: [
      { key: "national_id_front", ar: "الهوية — الوجه", en: "ID front", required: true },
      { key: "selfie", ar: "صورة شخصية", en: "Selfie", required: true, selfie: true },
      { key: "work_permit", ar: "إجازة عمل", required: false },
    ] });
    const bad = await admin.req("PUT", "/admin/settings/captain_documents", { docs: [{ key: "Bad Key!", ar: "x", required: true }] });
    expect(bad.status).toBe(400);
    expect((await new Api(ctx.base).ok("GET", "/config")).captain_documents.map((d: any) => d.key)).toEqual(["national_id_front", "selfie", "work_permit"]);

    const phone = newPhone();
    await q("DELETE FROM otp_codes WHERE phone=$1", [`+964${phone.slice(1)}`]);
    const r1 = await new Api(ctx.base).ok("POST", "/auth/otp/request", { phone, audience: "captain" });
    const r2 = await new Api(ctx.base).ok("POST", "/auth/otp/verify", { phone, audience: "captain", code: r1.devCode, name: "كابتن المستمسكات" });
    const up = async (kind: string) => {
      const fd = new FormData(); fd.append("kind", kind); fd.append("file", new Blob([PNG], { type: "image/png" }), "doc.png");
      return fetch(`${ctx.base}/api/captain/documents`, { method: "POST", headers: { authorization: `Bearer ${r2.accessToken}` }, body: fd });
    };
    expect((await up("not_listed")).status).toBe(400);
    expect((await up("selfie")).status).toBe(201);
    const detail = await admin.ok("GET", `/admin/captains/${r2.profile.id}`);
    expect(detail.missing_docs.map((d: any) => d.key)).toEqual(["national_id_front"]);
  });
});
