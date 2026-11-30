/**
 * Creator growth tools against the real database: monthly goal bonus (snapshotted), collaboration
 * earning split, tracked-link clicks and the hourly "added to a bag" nudge.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { setupDatabase, teardown, as, q, createUser, orderPayload } from "./helpers";

let pool: pg.Pool;
let owner: string, partner: string, cpId: string, productId: string, variantId: string;
const svc = { role: "service_role" } as const;
const rpc = async (c: pg.PoolClient, fn: string, arg: unknown) => (await c.query(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(arg)])).rows[0].r;

async function buy(qty: number) {
  const res = await as(svc, (c) => rpc(c, "place_order", orderPayload([{ variant_id: variantId, quantity: qty }])), true);
  return res.order_id as string;
}
const earningsOf = (orderId: string) => q<{ creator_id: string; amount: number; share_percent: number; goal_bonus: number; quantity: number }>(
  "select creator_id, amount, share_percent, goal_bonus, quantity from creator_earnings where order_id = $1 order by share_percent desc", [orderId]);

beforeAll(async () => {
  pool = setupDatabase();
  owner = await createUser("owner@example.com");
  partner = await createUser("partner@example.com");
  for (const [id, u] of [[owner, "owner.art"], [partner, "partner.art"]] as const) {
    await q("insert into creators (user_id, username, display_name, email, status) values ($1, $2, $2, $3, 'approved')", [id, u, `${u}@example.com`]);
  }
  const [type] = await q<{ id: string; default_price: number }>("select id, default_price from product_types order by sort_order limit 1");
  const [p] = await q<{ id: string }>("insert into products (slug, name_ar, name_en, base_price, product_type_id, is_published, creator_id) values ('c-owner-1', 'تصميم', 'Design', $1, $2, true, $3) returning id", [type!.default_price + 10000, type!.id, owner]);
  productId = p!.id;
  const [cp] = await q<{ id: string }>("insert into creator_products (creator_id, product_id, product_type_id, title, base_price, markup, status) values ($1, $2, $3, 'Owner Design', $4, 10000, 'approved') returning id", [owner, productId, type!.id, type!.default_price]);
  cpId = cp!.id;
  const [col] = await q<{ id: string }>("select id from colors limit 1");
  const [v] = await q<{ id: string }>("insert into product_variants (product_id, size_code, color_id, sku) values ($1, 'L', $2, 'C-OWNER-L') returning id", [productId, col!.id]);
  variantId = v!.id;
  await q("insert into inventory (variant_id, quantity) values ($1, 100000)", [variantId]);
  await q(`update website_settings set value = value || '{"commission_mode":"percent","commission_value":70,"goals":[{"pieces":3,"bonus":10}]}'::jsonb where key = 'creators'`);
});
afterAll(teardown);

describe("creator growth", () => {
  it("adds the monthly goal bonus once the goal is reached, and snapshots it", async () => {
    const first = await buy(3); // 3 pieces: goal (3) not reached before this sale
    expect(await earningsOf(first)).toMatchObject([{ creator_id: owner, amount: 7000 * 3, goal_bonus: 0, share_percent: 100 }]);
    const second = await buy(1); // 3 already sold this month → +10 points: 80% of 10,000
    expect(await earningsOf(second)).toMatchObject([{ creator_id: owner, amount: 8000, goal_bonus: 10 }]);
    // cancelled sales don't count towards the goal
    await q("update creator_earnings set status = 'void' where order_id = any($1::uuid[])", [[first, second]]);
    const third = await buy(1);
    expect((await earningsOf(third))[0]!.goal_bonus).toBe(0);
    await q("delete from creator_earnings where order_id = $1", [third]);
  });

  it("splits a collaboration's earning by share (owner keeps the rounding)", async () => {
    await q("insert into creator_collaborators (creator_product_id, owner_id, creator_id, share_percent, status) values ($1, $2, $3, 33, 'accepted')", [cpId, owner, partner]);
    await q(`update website_settings set value = value || '{"goals":[]}'::jsonb where key = 'creators'`);
    const order = await buy(1); // 70% of 10,000 = 7,000 → partner 33% = 2,310, owner 4,690
    const rows = await earningsOf(order);
    expect(rows).toEqual([
      expect.objectContaining({ creator_id: owner, amount: 4690, share_percent: 67 }),
      expect.objectContaining({ creator_id: partner, amount: 2310, share_percent: 33 }),
    ]);
    expect(rows.reduce((a, r) => a + r.amount, 0)).toBe(7000);
    const [n] = await q<{ n: number }>("select count(*)::int n from creator_notifications where creator_id = $1 and title like '%تصميم مشترك%'", [partner]);
    expect(n!.n).toBeGreaterThan(0);
    // a pending invitation shares nothing
    await q("update creator_collaborators set status = 'pending' where creator_product_id = $1", [cpId]);
    expect((await earningsOf(await buy(1))).map((r) => r.creator_id)).toEqual([owner]);
  });

  it("counts tracked-link clicks and nudges the creator at most once an hour per design", async () => {
    await q("insert into creator_links (creator_id, creator_product_id, code, label) values ($1, $2, 'abc123xy', 'Story')", [owner, cpId]);
    const r = await as(svc, async (c) => (await c.query("select public.creator_link_click('abc123xy') r")).rows[0].r, true);
    expect(r).toMatchObject({ slug: "c-owner-1", username: "owner.art" });
    expect((await q("select clicks from creator_links where code = 'abc123xy'"))[0]).toEqual({ clicks: 1 });
    for (let i = 0; i < 3; i++) await as(svc, (c) => c.query("select public.creator_cart_add($1)", [productId]), true);
    const [n] = await q<{ n: number }>("select count(*)::int n from creator_notifications where creator_id = $1 and kind = 'cart'", [owner]);
    expect(n!.n).toBe(1);
    const [st] = await q<{ cart_adds: number }>("select cart_adds from creator_stats_daily where creator_id = $1 and day = current_date", [owner]);
    expect(st!.cart_adds).toBe(3);
  });
});
