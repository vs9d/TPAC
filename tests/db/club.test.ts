/**
 * TPAC Club against the real database: points on delivery (with the tier multiplier snapshotted),
 * reversal on cancel, redeeming points into a one-time coupon under a lock, the gold free-delivery
 * coupon once a month, the welcome bonus once, and nobody but the server touching any of it.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { setupDatabase, teardown, as, q, createUser, variantWithStock, orderPayload } from "./helpers";

let pool: pg.Pool;
let member: string;
const svc = { role: "service_role" } as const;
const user = (uid: string) => ({ role: "authenticated", uid }) as const;
const rpc = async (c: pg.PoolClient, fn: string, arg: unknown) => (await c.query(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(arg)])).rows[0].r;
const balance = async (uid: string) => (await q<{ n: number }>("select coalesce(sum(points), 0)::int n from club_ledger where user_id = $1", [uid]))[0]!.n;

async function order(uid: string, qty = 2) {
  const v = await variantWithStock(qty);
  const res = await as(svc, (c) => rpc(c, "place_order", { ...orderPayload([{ variant_id: v.id, quantity: qty }]), user_id: uid }), true);
  const [o] = await q<{ id: string; subtotal: number; discount_total: number }>("select id, subtotal, discount_total from orders where id = $1", [res.order_id]);
  return o!;
}
const setStatus = (id: string, status: string) => q("update orders set status = $2 where id = $1", [id, status]);

beforeAll(async () => {
  pool = setupDatabase();
  member = await createUser("club@example.com", { phone: "07705556666" });
});
afterAll(teardown);

describe("TPAC Club", () => {
  it("earns points only when the order is delivered, and reverses them on cancel", async () => {
    const o = await order(member);
    expect(await balance(member)).toBe(0);
    await setStatus(o.id, "confirmed");
    expect(await balance(member)).toBe(0);
    await setStatus(o.id, "delivered");
    const expected = Math.floor((o.subtotal - o.discount_total) / 1000);
    expect(await balance(member)).toBe(expected);
    const [row] = await q("select kind, multiplier from club_ledger where order_id = $1", [o.id]);
    expect(row).toMatchObject({ kind: "earn" });
    expect((await q("select count(*)::int n from notifications where order_id = $1 and event = 'club.earned'", [o.id]))[0]).toEqual({ n: 1 });
    // delivered twice never earns twice
    await setStatus(o.id, "shipped");
    expect(await balance(member)).toBe(0);
    await setStatus(o.id, "delivered");
    expect(await balance(member)).toBe(expected);
    await setStatus(o.id, "cancelled");
    expect(await balance(member)).toBe(0);
  });

  it("uses the tier multiplier at the moment of the sale (silver from 150,000 IQD a year)", async () => {
    await q("update website_settings set value = jsonb_set(value, '{tiers,1,min_spend}', '1') where key = 'club'");
    const a = await order(member, 1);
    await setStatus(a.id, "delivered"); // makes the member silver (spend ≥ 1)
    const b = await order(member, 1);
    await setStatus(b.id, "delivered");
    const [row] = await q<{ multiplier: string; points: number }>("select multiplier, points from club_ledger where order_id = $1 and kind = 'earn'", [b.id]);
    expect(Number(row!.multiplier)).toBe(1.25);
    expect(row!.points).toBe(Math.floor((b.subtotal - b.discount_total) / 1000 * 1.25));
    await q("update website_settings set value = jsonb_set(value, '{tiers,1,min_spend}', '150000') where key = 'club'");
  });

  it("redeems points into a one-time coupon, never past the balance", async () => {
    await q("insert into club_ledger (user_id, kind, points, note) values ($1, 'adjust', 250, 'test')", [member]);
    const before = await balance(member);
    const r = await as(svc, async (c) => (await c.query("select public.club_redeem($1, 200) as r", [member])).rows[0].r, true);
    expect(r.code).toMatch(/^CLUB-[A-Z0-9]{8}$/);
    expect(r.value).toBe(200 * 50);
    expect(await balance(member)).toBe(before - 200);
    const [d] = await q("select type, value, max_uses, is_active from discount_codes where code = $1", [r.code]);
    expect(d).toMatchObject({ type: "fixed", value: 10000, max_uses: 1, is_active: true });
    // an amount that isn't one of the options, or more than the balance: refused, nothing changes
    await expect(as(svc, (c) => c.query("select public.club_redeem($1, 137)", [member]))).rejects.toThrow(/invalid_option/);
    await expect(as(svc, (c) => c.query("select public.club_redeem($1, 500)", [member]))).rejects.toThrow(/insufficient_points/);
    expect(await balance(member)).toBe(before - 200);
  });

  it("gives the welcome bonus once", async () => {
    const fresh = await createUser("welcome@example.com");
    await as(svc, (c) => c.query("select public.club_welcome($1)", [fresh]), true);
    await as(svc, (c) => c.query("select public.club_welcome($1)", [fresh]), true);
    expect(await balance(fresh)).toBe(50);
  });

  it("gold members get one free-delivery coupon a month; others none", async () => {
    await expect(as(svc, (c) => c.query("select public.club_claim_free_delivery($1)", [member]))).rejects.toThrow(/not_eligible/);
    await q("update website_settings set value = jsonb_set(value, '{tiers,2,min_spend}', '1') where key = 'club'");
    const r = await as(svc, async (c) => (await c.query("select public.club_claim_free_delivery($1) as r", [member])).rows[0].r, true);
    expect(r.code).toMatch(/^SHIP-/);
    expect((await q("select type from discount_codes where code = $1", [r.code]))[0]).toEqual({ type: "free_shipping" });
    await expect(as(svc, (c) => c.query("select public.club_claim_free_delivery($1)", [member]))).rejects.toThrow(/already_claimed/);
    await q("update website_settings set value = jsonb_set(value, '{tiers,2,min_spend}', '400000') where key = 'club'");
  });

  it("is server-only: members can't read, write, redeem or edit the ledger", async () => {
    await expect(as(user(member), (c) => c.query("select public.club_redeem($1, 100)", [member]))).rejects.toThrow(/permission denied/);
    const seen = await as(user(member), async (c) => (await c.query("select count(*)::int n from club_ledger")).rows[0].n);
    expect(seen).toBe(0);
    await expect(as(user(member), (c) => c.query("insert into club_ledger (user_id, kind, points) values ($1, 'adjust', 9999)", [member]))).rejects.toThrow();
    await expect(q("update club_ledger set points = 99999 where user_id = $1", [member])).rejects.toThrow(/cannot be changed/);
  });
});
