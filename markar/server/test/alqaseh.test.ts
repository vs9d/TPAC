import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { Api, ledgerOk, loginCustomer, one, q, startServer, type Ctx } from "./helpers.js";

// A fake Al Qaseh: create returns a payment, and the lookup answers whatever `state` says.
const realFetch = globalThis.fetch;
let state: { status: string; amount: number; order_id?: string } = { status: "prepared", amount: 0 };
let created: any = null;
let lookups = 0;
let n = 0;

let ctx: Ctx;
beforeAll(async () => {
  Object.assign(config.alqaseh, { clientId: "merchant", secret: "s3cret", apiUrl: "https://qaseh.test/v1", payUrl: "https://pay.qaseh.test" });
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input?.url ?? input);
    if (!url.startsWith("https://qaseh.test/")) return realFetch(input, init);
    expect(init?.headers?.authorization).toBe(`Basic ${Buffer.from("merchant:s3cret").toString("base64")}`);
    if (url.endsWith("/egw/payments/create")) {
      created = JSON.parse(init.body); n++;
      return new Response(JSON.stringify({ payment_id: `QP-${n}`, token: `tok-${n}` }), { status: 200 });
    }
    const m = url.match(/\/egw\/payments\/(QP-\d+)$/);
    if (m) {
      lookups++;
      return new Response(JSON.stringify({ payment_id: m[1], order_id: state.order_id ?? created.order_id, amount: state.amount, currency: "IQD", payment_status: state.status }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  ctx = await startServer();
  await q("UPDATE payment_gateways SET is_enabled=true WHERE key='alqaseh'");
});
afterAll(async () => { globalThis.fetch = realFetch; await q("UPDATE payment_gateways SET is_enabled=false WHERE key='alqaseh'"); await ctx.close(); });

const wallet = async (userId: string) =>
  Number((await one("SELECT balance FROM ledger_accounts WHERE owner_type='customer' AND owner_id=$1 AND kind='wallet'", [userId]))?.balance ?? 0);

describe("Al Qaseh gateway", () => {
  it("credits a top-up only after Al Qaseh itself confirms it, exactly once", async () => {
    const c = await loginCustomer(ctx.base, "زبون القاصة");
    const cfg = await new Api(ctx.base).ok("GET", "/config");
    expect(cfg.gateways.map((g: any) => g.key)).toContain("alqaseh");

    const start = await c.api.ok("POST", "/customer/wallet/topup", { amount: 25000, gateway: "alqaseh" });
    expect(start.checkoutUrl).toBe("https://pay.qaseh.test/pay/tok-1");
    expect(created).toMatchObject({ amount: 25000, currency: "IQD", order_id: start.paymentId.replace(/-/g, ""), transaction_type: "Retail" });
    expect(created.order_id.length).toBeLessThanOrEqual(32);
    expect(created.redirect_url).toMatch(/\/api\/payments\/alqaseh\/return$/);
    expect(created.webhook_url).toMatch(/\/api\/payments\/alqaseh\/webhook$/);

    // The redirect claims success, but Al Qaseh still says "prepared": nothing is credited.
    state = { status: "prepared", amount: 25000 };
    const back = await realFetch(`${ctx.base}/api/payments/alqaseh/return?payment_id=QP-1&order_id=${start.paymentId.replace(/-/g, "")}&status=Success`, { redirect: "manual" });
    expect(back.status).toBe(303);
    expect(back.headers.get("location")).toContain(`/pay/return?payment=${start.paymentId}`);
    expect((await c.api.ok("GET", `/customer/payments/${start.paymentId}`)).status).toBe("pending");
    expect(await wallet(c.id)).toBe(0);

    // Succeeded but for a different amount: refused.
    state = { status: "succeeded", amount: 1000 };
    await c.api.req("GET", `/customer/payments/${start.paymentId}`);
    expect(await wallet(c.id)).toBe(0);

    // A lookup that points at another order is ignored.
    state = { status: "succeeded", amount: 25000, order_id: "00000000000000000000000000000000" };
    await new Api(ctx.base).ok("POST", "/payments/alqaseh/webhook", { order_id: start.paymentId, payment_status: "Success" });
    expect(await wallet(c.id)).toBe(0);

    // Really paid: the webhook confirms it; a second webhook and the customer's polling credit nothing more.
    state = { status: "succeeded", amount: 25000 };
    await new Api(ctx.base).ok("POST", "/payments/alqaseh/webhook", { order_id: start.paymentId.replace(/-/g, ""), payment_status: "Success" });
    await new Api(ctx.base).ok("POST", "/payments/alqaseh/webhook", { order_id: start.paymentId.replace(/-/g, ""), payment_status: "Success" });
    expect((await c.api.ok("GET", `/customer/payments/${start.paymentId}`)).status).toBe("succeeded");
    expect(await wallet(c.id)).toBe(25000);
    expect(lookups).toBeGreaterThan(3);
    expect(await ledgerOk()).toBe(true);
  });

  it("marks a declined payment as failed", async () => {
    const c = await loginCustomer(ctx.base, "زبون مرفوض");
    const start = await c.api.ok("POST", "/customer/wallet/topup", { amount: 10000, gateway: "alqaseh" });
    state = { status: "declined", amount: 10000 };
    expect((await c.api.ok("GET", `/customer/payments/${start.paymentId}`)).status).toBe("failed");
    expect(await wallet(c.id)).toBe(0);
  });
});
