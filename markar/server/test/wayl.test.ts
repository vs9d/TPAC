import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { Api, ledgerOk, loginCustomer, one, q, startServer, type Ctx } from "./helpers.js";

// A fake Wayl: create returns a link, and the lookup answers whatever `state` says.
const realFetch = globalThis.fetch;
let state: { status: string; total: string } = { status: "Created", total: "0" };
let created: any = null;
let lookups = 0;
let n = 0;

let ctx: Ctx;
beforeAll(async () => {
  Object.assign(config.wayl, { apiKey: "wayl-key", apiUrl: "https://wayl.test", env: "test" });
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (!url.startsWith("https://wayl.test/")) return realFetch(input, init);
    expect(init?.headers?.["X-WAYL-AUTHENTICATION"]).toBe("wayl-key");
    if (url === "https://wayl.test/api/v1/links" && init?.method === "POST") {
      created = JSON.parse(init.body); n++;
      return new Response(JSON.stringify({ data: { id: `WL-${n}`, code: "abc", url: "https://link.wayl.test/abc", status: "Created", total: String(created.total), referenceId: created.referenceId } }), { status: 201 });
    }
    const m = url.match(/\/api\/v1\/links\/([0-9a-f-]+)$/);
    if (m) {
      lookups++;
      return new Response(JSON.stringify({ data: { id: "WL-1", referenceId: m[1], total: state.total, status: state.status, paymentMethod: "card" } }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  ctx = await startServer();
  await q("UPDATE payment_gateways SET is_enabled=true WHERE key='wayl'");
});
afterAll(async () => { globalThis.fetch = realFetch; await q("UPDATE payment_gateways SET is_enabled=false WHERE key='wayl'"); await ctx.close(); });

const wallet = async (userId: string) =>
  Number((await one("SELECT balance FROM ledger_accounts WHERE owner_type='customer' AND owner_id=$1 AND kind='wallet'", [userId]))?.balance ?? 0);

describe("Wayl gateway", () => {
  it("credits a top-up only after Wayl itself confirms it, exactly once", async () => {
    const c = await loginCustomer(ctx.base, "زبون ويل");
    const cfg = await new Api(ctx.base).ok("GET", "/config");
    expect(cfg.gateways.map((g: any) => g.key)).toContain("wayl");

    const start = await c.api.ok("POST", "/customer/wallet/topup", { amount: 25000, gateway: "wayl" });
    expect(start.checkoutUrl).toBe("https://link.wayl.test/abc");
    expect(created).toMatchObject({ env: "test", referenceId: start.paymentId, total: 25000, currency: "IQD" });
    expect(created.lineItem.reduce((s: number, l: any) => s + l.amount, 0)).toBe(25000);
    expect(created.webhookUrl).toMatch(/\/api\/payments\/wayl\/webhook$/);
    expect(created.redirectionUrl).toMatch(/\/api\/payments\/wayl\/return$/);
    expect(created.webhookSecret.length).toBeGreaterThanOrEqual(10);

    // The redirect comes back, but Wayl still says "Pending": nothing is credited.
    state = { status: "Pending", total: "25000" };
    const back = await realFetch(`${ctx.base}/api/payments/wayl/return?referenceId=${start.paymentId}&orderid=WL-1`, { redirect: "manual" });
    expect(back.status).toBe(303);
    expect(back.headers.get("location")).toContain(`/pay/return?payment=${start.paymentId}`);
    expect((await c.api.ok("GET", `/customer/payments/${start.paymentId}`)).status).toBe("pending");
    expect(await wallet(c.id)).toBe(0);

    // Complete but for a different amount: refused.
    state = { status: "Complete", total: "1000" };
    await realFetch(`${ctx.base}/api/payments/wayl/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ referenceId: start.paymentId }) });
    expect(await wallet(c.id)).toBe(0);

    // Complete with the right amount: credited, and a repeated webhook changes nothing.
    state = { status: "Complete", total: "25000" };
    for (let i = 0; i < 2; i++) {
      const r = await realFetch(`${ctx.base}/api/payments/wayl/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ referenceId: start.paymentId, status: "Complete" }) });
      expect(r.status).toBe(200);
    }
    expect((await c.api.ok("GET", `/customer/payments/${start.paymentId}`)).status).toBe("succeeded");
    expect(await wallet(c.id)).toBe(25000);
    expect(lookups).toBeGreaterThanOrEqual(4);
    await ledgerOk();
  });

  it("marks a cancelled link failed and ignores unknown references", async () => {
    const c = await loginCustomer(ctx.base, "زبون ويل 2");
    const start = await c.api.ok("POST", "/customer/wallet/topup", { amount: 15000, gateway: "wayl" });
    state = { status: "Cancelled", total: "15000" };
    await realFetch(`${ctx.base}/api/payments/wayl/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ referenceId: start.paymentId }) });
    expect((await c.api.ok("GET", `/customer/payments/${start.paymentId}`)).status).toBe("failed");
    expect(await wallet(c.id)).toBe(0);
    // An unknown reference is ignored without error.
    const r = await realFetch(`${ctx.base}/api/payments/wayl/webhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ referenceId: "not-a-uuid" }) });
    expect(r.status).toBe(200);
  });
});
