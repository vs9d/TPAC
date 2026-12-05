/**
 * Online (Wayl) payments against the real database: record_online_payment() marks an order paid
 * once, releases an unpaid order (cancel + stock back), never downgrades a paid one, and only
 * the server (service role) may call it.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { setupDatabase, teardown, as, q, variantWithStock, orderPayload, stockOf } from "./helpers";

let pool: pg.Pool;
const svc = { role: "service_role" } as const;

async function onlineOrder(qty = 2) {
  const v = await variantWithStock(qty + 1);
  const before = await stockOf(v.id);
  const res = await as(svc, async (c) => (await c.query("select public.place_order($1::jsonb) r", [JSON.stringify(orderPayload([{ variant_id: v.id, quantity: qty }], { payment_method: "online" }))])).rows[0].r, true);
  return { id: res.order_id as string, variant: v.id, before, qty };
}
const record = (id: string, result: string, ref: string | null = null) =>
  as(svc, async (c) => (await c.query("select public.record_online_payment($1, $2, $3) r", [id, result, ref])).rows[0].r, true);
const orderRow = async (id: string) => (await q<{ status: string; payment_status: string; payment_reference: string | null; paid_at: string | null; stock_committed: boolean }>(
  "select status, payment_status, payment_reference, paid_at, stock_committed from orders where id = $1", [id]))[0]!;

beforeAll(() => { pool = setupDatabase(); });
afterAll(teardown);

describe("online payments", () => {
  it("starts pending with stock held, and is marked paid exactly once", async () => {
    const o = await onlineOrder();
    expect((await orderRow(o.id)).payment_status).toBe("pending");
    expect(await stockOf(o.variant)).toBe(o.before - o.qty);

    const first = await record(o.id, "paid", "TP-ref");
    expect(first.changed).toBe(true);
    const row = await orderRow(o.id);
    expect(row.payment_status).toBe("paid");
    expect(row.status).toBe("received");
    expect(row.paid_at).not.toBeNull();
    expect((await record(o.id, "paid")).changed).toBe(false);
    expect((await q("select 1 from notifications where order_id = $1 and event = 'payment.paid'", [o.id])).length).toBe(1);

    // a late "failed" never downgrades a paid order
    expect((await record(o.id, "failed")).changed).toBe(false);
    expect((await orderRow(o.id)).payment_status).toBe("paid");
    expect(await stockOf(o.variant)).toBe(o.before - o.qty);

    expect((await record(o.id, "refunded")).changed).toBe(true);
    expect((await orderRow(o.id)).payment_status).toBe("refunded");
  });

  it("releases an unpaid order: cancelled, stock restored, history noted", async () => {
    const o = await onlineOrder();
    const r = await record(o.id, "failed");
    expect(r.order_cancelled).toBe(true);
    const row = await orderRow(o.id);
    expect(row).toMatchObject({ status: "cancelled", payment_status: "failed", stock_committed: false });
    expect(await stockOf(o.variant)).toBe(o.before);
    const [h] = await q<{ note: string }>("select note from order_status_history where order_id = $1 and to_status = 'cancelled'", [o.id]);
    expect(h!.note).toMatch(/payment/i);
    // released twice → nothing more happens (stock not restored twice)
    expect((await record(o.id, "failed")).changed).toBe(false);
    expect(await stockOf(o.variant)).toBe(o.before);
    // paid after all: recorded, and staff are warned the order was cancelled
    expect((await record(o.id, "paid")).order_cancelled).toBe(true);
    expect((await q("select 1 from notifications where order_id = $1 and event = 'payment.paid_after_cancel'", [o.id])).length).toBe(1);
  });

  it("does not cancel an order staff already moved on", async () => {
    const o = await onlineOrder();
    await q("update orders set status = 'confirmed' where id = $1", [o.id]);
    expect((await record(o.id, "failed")).order_cancelled).toBe(false);
    expect(await orderRow(o.id)).toMatchObject({ status: "confirmed", payment_status: "failed" });
    expect(await stockOf(o.variant)).toBe(o.before - o.qty);
  });

  it("refuses cash-on-delivery orders and anyone but the server", async () => {
    const v = await variantWithStock(1);
    const cod = await as(svc, async (c) => (await c.query("select public.place_order($1::jsonb) r", [JSON.stringify(orderPayload([{ variant_id: v.id, quantity: 1 }]))])).rows[0].r, true);
    await expect(record(cod.order_id, "paid")).rejects.toThrow(/not_online_order/);
    const o = await onlineOrder(1);
    for (const who of [{ role: "anon" } as const, { role: "authenticated", uid: "00000000-0000-0000-0000-000000000001" } as const]) {
      await expect(as(who, (c) => c.query("select public.record_online_payment($1, 'paid')", [o.id]))).rejects.toThrow(/permission denied/);
    }
    expect((await orderRow(o.id)).payment_status).toBe("pending");
  });
});
