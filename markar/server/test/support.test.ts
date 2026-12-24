import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Api, adminLogin, loginCustomer, one, q, setSetting, socket, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const status = async (api: Api, method: string, path: string, body?: unknown) =>
  (await fetch(`${ctx.base}/api${path}`, { method, headers: { authorization: `Bearer ${api.token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined })).status;

describe("customer ↔ staff messages", () => {
  it("goes both ways live, rings staff once per burst, tracks reading, closes and reopens", async () => {
    const c = await loginCustomer(ctx.base, "زبون يراسل");
    const id = (await c.api.ok("GET", "/customer/me")).id as string;
    const sockC = await socket(ctx.base, c.api.token!);
    const first = await c.api.ok("POST", "/customer/support", { body: "عندي سؤال عن الاشتراك" });
    await c.api.ok("POST", "/customer/support", { body: "بيه غسيل داخلي؟" });
    expect(first.sender_type).toBe("customer");
    const bells = await q("SELECT * FROM notifications WHERE kind='support_message' AND data->>'customer_id'=$1", [id]);
    expect(bells).toHaveLength(1);

    const row = (await admin.ok("GET", "/admin/support?filter=unread")).find((t: any) => t.user_id === id);
    expect(row).toMatchObject({ unread: 2, last_body: "بيه غسيل داخلي؟", status: "open" });
    expect((await admin.ok("GET", "/admin/support/count")).unread).toBeGreaterThan(0);
    await admin.ok("POST", `/admin/support/${id}/read`);
    await admin.ok("POST", `/admin/support/${id}`, { body: "إي، داخلي وخارجي" });
    await waitFor(() => sockC.events.find((e) => e.e === "support:message" && e.d.sender_type === "admin"), 3000, "reply over the socket");
    expect(await one("SELECT 1 AS x FROM notifications WHERE recipient_id=$1 AND kind='support' AND data->>'url'='/support'", [id])).toBeTruthy();
    expect((await c.api.ok("GET", "/customer/support/unread")).unread).toBe(1);

    const seen = await c.api.ok("GET", "/customer/support");
    expect(seen.items.map((m: any) => m.sender_type)).toEqual(["customer", "customer", "admin"]);
    expect(seen.items[0].read_at).toBeTruthy();
    expect(seen.items[2]).not.toHaveProperty("admin_name"); // the customer only sees «إدارة مركار»
    await c.api.ok("POST", "/customer/support/read");
    expect((await c.api.ok("GET", "/customer/support/unread")).unread).toBe(0);
    expect((await admin.ok("GET", `/admin/support/${id}`)).items[2].read_at).toBeTruthy();

    await admin.ok("POST", `/admin/support/${id}/status`, { status: "closed" });
    expect((await admin.ok("GET", "/admin/support?filter=closed")).some((t: any) => t.user_id === id)).toBe(true);
    await c.api.ok("POST", "/customer/support", { body: "سؤال ثاني" });
    expect((await admin.ok("GET", `/admin/support/${id}`)).status).toBe("open");
    sockC.close();
  });

  it("keeps each conversation private and can be switched off", async () => {
    const a = await loginCustomer(ctx.base, "أول"), b = await loginCustomer(ctx.base, "ثاني");
    const aId = (await a.api.ok("GET", "/customer/me")).id as string;
    await a.api.ok("POST", "/customer/support", { body: "رسالة خاصة" });
    const fd = new FormData(); fd.append("file", new Blob([PNG], { type: "image/png" }), "x.png");
    const up = await fetch(`${ctx.base}/api/customer/support/photo`, { method: "POST", headers: { authorization: `Bearer ${a.api.token}` }, body: fd });
    expect(up.status).toBe(201);
    const photo = await up.json();
    expect((await fetch(`${ctx.base}${photo.url}`)).status).toBe(200);
    expect((await fetch(`${ctx.base}/api/files/support/${photo.id}?exp=9999999999&sig=forged`)).status).toBe(404);

    expect((await b.api.ok("GET", "/customer/support")).items).toHaveLength(0);
    expect(await status(b.api, "GET", `/admin/support/${aId}`)).toBeGreaterThanOrEqual(401);
    const finance = (await adminLogin(ctx.base, "accountant")).api;
    expect(await status(finance, "GET", "/admin/support")).toBe(403);
    expect(await status(finance, "POST", `/admin/support/${aId}`, { body: "x" })).toBe(403);
    expect(await status(a.api, "POST", "/customer/support", { body: "x", orderId: "00000000-0000-4000-8000-000000000000" })).toBe(404);
    expect(await status(admin, "GET", "/admin/support/not-an-id")).toBe(404);

    await setSetting("support", { chat_enabled: false });
    expect(await status(a.api, "POST", "/customer/support", { body: "بعد الإيقاف" })).toBe(409);
    await setSetting("support", { chat_enabled: true });

    await a.api.ok("POST", "/customer/me/delete");
    expect(await one("SELECT 1 AS x FROM support_messages WHERE user_id=$1", [aId])).toBeFalsy();
    expect((await fetch(`${ctx.base}${photo.url}`)).status).toBe(404);
  });
});
