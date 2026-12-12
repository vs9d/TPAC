import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loginCustomer, startServer, type Ctx } from "./helpers.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000000000300015d0b2e9f0000000049454e44ae426082", "hex");
let ctx: Ctx;
beforeAll(async () => { ctx = await startServer(); });
afterAll(async () => { await ctx?.close(); });

describe("customer profile photo", () => {
  it("accepts only real pictures, replaces and removes them", async () => {
    const c = await loginCustomer(ctx.base);
    const send = (body: Buffer, name: string, type: string) => {
      const fd = new FormData(); fd.append("file", new Blob([body], { type }), name);
      return fetch(`${ctx.base}/api/customer/me/avatar`, { method: "POST", headers: { authorization: `Bearer ${c.api.token}` }, body: fd });
    };
    // A script dressed up as a picture is refused.
    expect((await send(Buffer.from("<svg onload=alert(1)>"), "x.png", "image/png")).status).toBe(400);
    expect((await send(Buffer.from("%PDF-1.4"), "x.pdf", "application/pdf")).status).toBe(400);
    const up = await send(PNG, "me.png", "image/png");
    expect(up.status).toBe(200);
    const me = await up.json();
    expect(me.avatar_url).toMatch(/^\/uploads\/public\/.+\.png$/);
    expect((await fetch(`${ctx.base}${me.avatar_url}`)).status).toBe(200);
    const again = await (await send(PNG, "me2.png", "image/png")).json();
    expect(again.avatar_url).not.toBe(me.avatar_url);
    expect((await fetch(`${ctx.base}${me.avatar_url}`)).status).toBe(404);
    const gone = await c.api.ok("DELETE", "/customer/me/avatar");
    expect(gone.avatar_url).toBeNull();
    expect((await fetch(`${ctx.base}${again.avatar_url}`)).status).toBe(404);
  });
});
