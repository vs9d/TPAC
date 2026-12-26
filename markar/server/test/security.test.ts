import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { one, q } from "../src/db/pool.js";
import { hashPassword } from "../src/lib/crypto.js";
import { sandboxSign } from "../src/services/payments/sandbox.js";
import { addVehicle, adminLogin, Api, loginCustomer, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
beforeAll(async () => { ctx = await startServer(); });
afterAll(async () => {
  await q("DELETE FROM security_events WHERE kind IN ('admin_login_failed','admin_login_locked')");
  await ctx?.close();
});

describe("security protections", () => {
  it("a test-gateway signature cannot settle a card payment", async () => {
    const c = await loginCustomer(ctx.base);
    const me = await c.api.ok("GET", "/customer/me");
    const p = await one("INSERT INTO payments(user_id, purpose, ref_id, gateway, amount, status) VALUES ($1,'topup',$2,'alqaseh',50000,'pending') RETURNING id",
      [me.id, me.id]);
    const body = { payment_id: p.id, status: "success", amount: 50000, signature: sandboxSign(p.id, "success", 50000) };
    const r = await new Api(ctx.base).post("/payments/sandbox/callback", body);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("gateway_mismatch");
    expect((await one("SELECT status FROM payments WHERE id=$1", [p.id])).status).toBe("pending");
    expect((await c.api.ok("GET", "/customer/wallet")).balance ?? 0).toBe(0);
    await waitFor(() => one("SELECT 1 FROM security_events WHERE kind='payment_forged' AND detail->>'code'='gateway_mismatch'"), 3000, "logged");
  });

  it("locks staff login after 5 wrong passwords, even with the right one", async () => {
    const email = `lock.${Math.random().toString(36).slice(2, 8)}@markar.test`;
    const role = await one("SELECT id FROM admin_roles WHERE key='super_admin'");
    await q("INSERT INTO admins(name, email, password_hash, role_id) VALUES ('قفل',$1,$2,$3)", [email, await hashPassword("right-password-1"), role.id]);
    const api = new Api(ctx.base);
    for (let i = 0; i < 5; i++) expect((await api.post("/admin/auth/login", { email, password: "wrong" })).status).toBe(401);
    const locked = await api.post("/admin/auth/login", { email, password: "right-password-1" });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("login_locked");
    expect((await one("SELECT count(*)::int n FROM security_events WHERE kind='admin_login_failed' AND subject=$1", [email])).n).toBe(5);
    // An unknown email is refused the same way and logged.
    expect((await api.post("/admin/auth/login", { email: "nobody@markar.test", password: "x" })).status).toBe(401);
    // The staff were alerted.
    expect(await one("SELECT 1 FROM notifications WHERE recipient_type='admin' AND kind='security' ORDER BY created_at DESC LIMIT 1")).toBeTruthy();
  });

  it("refuses forged and unsigned tokens", async () => {
    const c = await loginCustomer(ctx.base);
    const claims: any = jwt.decode(c.api.token!);
    const none = jwt.sign({ typ: "admin", sid: claims.sid }, "", { algorithm: "none" as any, subject: claims.sub });
    expect((await new Api(ctx.base, none).get("/admin/settings")).status).toBe(401);
    const other = jwt.sign({ typ: "customer", sid: claims.sid }, "guessed-secret", { subject: claims.sub });
    expect((await new Api(ctx.base, other).get("/customer/me")).status).toBe(401);
    // A customer token never opens staff routes.
    expect((await c.api.get("/admin/settings")).status).toBe(403);
  });

  it("one customer cannot touch another customer's data", async () => {
    const a = await loginCustomer(ctx.base), b = await loginCustomer(ctx.base);
    const car = await addVehicle(a.api);
    expect((await b.api.patch(`/customer/vehicles/${car.id}`, { color: "أسود" })).status).toBe(404);
    await b.api.req("DELETE", `/customer/vehicles/${car.id}`); // a no-op for anyone but the owner
    expect((await a.api.ok("GET", "/customer/vehicles")).some((v: any) => v.id === car.id && v.color === "أبيض")).toBe(true);
  });

  it("refuses a file that only pretends to be a picture or PDF", async () => {
    const admin = await adminLogin(ctx.base);
    const fd = new FormData(); fd.append("file", new Blob(["<svg onload=alert(1)>"], { type: "image/png" }), "x.png");
    const r = await fetch(`${ctx.base}/api/admin/images`, { method: "POST", headers: { authorization: `Bearer ${admin.token}` }, body: fd });
    expect(r.status).toBe(400);
  });

  it("sends security headers and hides file-like paths", async () => {
    const browser = await fetch(`${ctx.base}/`, { headers: { "user-agent": "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15" } });
    const csp = browser.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(browser.headers.get("x-content-type-options")).toBe("nosniff");
    expect(browser.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(browser.headers.get("permissions-policy")).toContain("microphone=()");
    const app = await fetch(`${ctx.base}/`, { headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36" } });
    expect(app.headers.get("content-security-policy")).toBeNull();
    expect(app.headers.get("content-security-policy-report-only")).toContain("script-src 'self'");
    for (const p of ["/.env", "/.git/config", "/backup.sql", "/assets/x.js.map", "/admin/.env"]) expect((await fetch(`${ctx.base}${p}`)).status).toBe(404);
    expect((await fetch(`${ctx.base}/orders/abc`)).status).toBe(200);
    const rep = await fetch(`${ctx.base}/api/csp-report`, { method: "POST", headers: { "content-type": "application/csp-report" },
      body: JSON.stringify({ "csp-report": { "violated-directive": "script-src", "blocked-uri": "https://evil.example/x.js", "document-uri": "https://mrcariq.app/" } }) });
    expect(rep.status).toBe(204);
    await waitFor(() => one("SELECT 1 FROM security_events WHERE kind='csp_violation' AND detail->>'blocked' LIKE 'https://evil%'"), 3000, "csp logged");
  });

  it("shows the security log to staff only", async () => {
    const admin = await adminLogin(ctx.base);
    const log = await admin.api.ok("GET", "/admin/security-events");
    expect(log.events.length).toBeGreaterThan(0);
    expect(log.kinds.admin_login_failed).toBeTruthy();
    const c = await loginCustomer(ctx.base);
    expect((await c.api.get("/admin/security-events")).status).toBe(403);
  });
});
