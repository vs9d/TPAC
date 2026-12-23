import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { releasePendingEarnings, evaluateRewards } from "../src/services/captainFinance.js";
import { dispatchOrder, expireOffers, sweepSearching } from "../src/services/dispatch.js";
import { expireGifts, subscriptionHousekeeping } from "../src/services/commerce.js";
import {
  addVehicle, adminLogin, Api, BAGHDAD, ledgerOk, loginCustomer, near, newPhone, one, onlineCaptain, q, resetCaptains,
  serviceId, setSetting, socket, startServer, sysBalance, topupViaSandbox, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

async function customerWithMoney(amount = 100000) {
  const c = await loginCustomer(ctx.base, "زبون اختبار");
  const car = await addVehicle(c.api);
  if (amount) await topupViaSandbox(ctx.base, c.api, amount);
  return { ...c, car };
}
const order = async (c: { api: Api; car: any }, extra: Record<string, unknown> = {}, key?: string) =>
  c.api.req("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "wallet", ...BAGHDAD, ...extra },
    key ? { "Idempotency-Key": key } : {});

describe("dispatch", () => {
  it("never lets an order be accepted twice, even with simultaneous taps", async () => {
    const cap = await onlineCaptain(ctx.base, admin, "كابتن", near(300, 0).lat, near(300, 0).lng);
    const c = await customerWithMoney();
    const o = (await order(c)).body.order;
    const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
    const results = await Promise.all(Array.from({ length: 6 }, () => cap.api.post(`/captain/offers/${cur.offer.id}/accept`)));
    expect(results.filter((r) => r.status === 200).length).toBe(1);
    expect(results.filter((r) => r.status === 409).length).toBe(5);
    expect((await one("SELECT status, captain_id FROM orders WHERE id=$1", [o.id]))).toMatchObject({ status: "accepted", captain_id: cap.id });
  });

  it("creates a single offer even when dispatch runs concurrently", async () => {
    await onlineCaptain(ctx.base, admin, "علي", near(200, 0).lat, near(200, 0).lng);
    await onlineCaptain(ctx.base, admin, "باسم", near(400, 0).lat, near(400, 0).lng);
    const c = await customerWithMoney();
    const o = (await order(c)).body.order;
    await Promise.all(Array.from({ length: 8 }, () => dispatchOrder(o.id)));
    const offers = await q("SELECT * FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
    expect(offers.length).toBe(1);
    // and the database itself refuses a second pending offer
    const other = await one("SELECT id FROM captains WHERE id <> $1 AND is_online LIMIT 1", [offers[0].captain_id]);
    await expect(q("INSERT INTO dispatch_offers(order_id, captain_id, attempt, distance_m, expires_at) VALUES ($1,$2,9,1,now()+interval '1 min')", [o.id, other.id]))
      .rejects.toThrow(/dispatch_one_pending_per_order/);
  });

  it("moves an unanswered offer to the next nearest captain when it times out", async () => {
    const a = await onlineCaptain(ctx.base, admin, "قريب", near(100, 0).lat, near(100, 0).lng);
    const b = await onlineCaptain(ctx.base, admin, "أبعد", near(1500, 0).lat, near(1500, 0).lng);
    const bSock = await socket(ctx.base, b.socketToken);
    const c = await customerWithMoney();
    const o = (await order(c)).body.order;
    const first = await one("SELECT * FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
    expect(first.captain_id).toBe(a.id);
    await q("UPDATE dispatch_offers SET expires_at = now() - interval '1 second' WHERE id=$1", [first.id]);
    await expireOffers();
    await sweepSearching();
    await waitFor(() => bSock.events.find((x) => x.e === "offer:new" && x.d.order.id === o.id), 3000, "rerouted offer");
    expect((await a.api.post(`/captain/offers/${first.id}/accept`)).status).toBe(409);
    const events = (await one("SELECT array_agg(status ORDER BY id) s FROM order_events WHERE order_id=$1", [o.id])).s;
    expect(events).toContain("offer_expired");
    bSock.close();
  });

  it("skips captains that are offline, busy, stale, outside their zone or outside working hours", async () => {
    const fresh = await onlineCaptain(ctx.base, admin, "مؤهل", near(3000, 0).lat, near(3000, 0).lng);
    const stale = await onlineCaptain(ctx.base, admin, "موقع قديم", near(100, 0).lat, near(100, 0).lng);
    await q("UPDATE captains SET location_at = now() - interval '10 minutes' WHERE id=$1", [stale.id]);
    const off = await onlineCaptain(ctx.base, admin, "غير متاح", near(150, 0).lat, near(150, 0).lng);
    await off.api.ok("POST", "/captain/availability", { online: false });
    const zoned = await onlineCaptain(ctx.base, admin, "منطقة أخرى", near(200, 0).lat, near(200, 0).lng);
    const z = await admin.ok("POST", "/admin/zones", { name_ar: "منطقة اختبار", name_en: "Test", governorate: "البصرة", kind: "service",
      polygon: [[30.5, 47.7], [30.6, 47.7], [30.6, 47.9]], is_active: true, accepting_orders: true, required_captains: 1 });
    await admin.ok("PATCH", `/admin/captains/${zoned.id}`, { zoneIds: [z.id] });
    const night = await onlineCaptain(ctx.base, admin, "خارج الدوام", near(250, 0).lat, near(250, 0).lng);
    await q(`UPDATE captains SET schedule='{"0":[["03:00","03:01"]]}' WHERE id=$1`, [night.id]);

    const c = await customerWithMoney();
    const o = (await order(c)).body.order;
    const offer = await one("SELECT captain_id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
    expect(offer.captain_id).toBe(fresh.id);
  });

  it("marks the order as no-captain after the attempts run out, then lets the customer retry", async () => {
    await setSetting("dispatch", { max_attempts: 1 });
    try {
      const a = await onlineCaptain(ctx.base, admin, "وحيد", near(100, 0).lat, near(100, 0).lng);
      const c = await customerWithMoney();
      const o = (await order(c)).body.order;
      const f = await one("SELECT id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
      await a.api.ok("POST", `/captain/offers/${f.id}/decline`);
      await sweepSearching();
      expect((await one("SELECT status FROM orders WHERE id=$1", [o.id])).status).toBe("no_captain");
      const retried = await c.api.ok("POST", `/customer/orders/${o.id}/retry`);
      expect(retried.status).toBe("searching");
      // a new round: the same captain is eligible again
      expect((await one("SELECT captain_id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id])).captain_id).toBe(a.id);
    } finally { await setSetting("dispatch", { max_attempts: 8 }); }
  });

  it("refuses orders outside the coverage area or in a paused zone", async () => {
    const c = await customerWithMoney(0);
    const r = await order(c, { paymentMethod: "cash", lat: 36.19, lng: 44.01 }); // Erbil: no zone yet
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("out_of_coverage");
    const cov = await new Api(ctx.base).ok("POST", "/coverage", { lat: 36.19, lng: 44.01 });
    expect(cov.ok).toBe(false);
    await q("UPDATE zones SET accepting_orders=false WHERE name_en LIKE 'Baghdad%'");
    try {
      const r2 = await order(c, { paymentMethod: "cash" });
      expect(r2.body.error.code).toBe("zone_closed");
    } finally { await q("UPDATE zones SET accepting_orders=true WHERE name_en LIKE 'Baghdad%'"); }
  });

  it("lets admin reassign to a specific captain and notifies both", async () => {
    const a = await onlineCaptain(ctx.base, admin, "الأول", near(100, 0).lat, near(100, 0).lng);
    const b = await onlineCaptain(ctx.base, admin, "الثاني", near(900, 0).lat, near(900, 0).lng);
    const aSock = await socket(ctx.base, a.socketToken);
    const c = await customerWithMoney();
    const o = (await order(c)).body.order;
    const f = await one("SELECT id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
    await a.api.ok("POST", `/captain/offers/${f.id}/accept`);
    await admin.ok("POST", `/admin/orders/${o.id}/reassign`, { captainId: b.id, reason: "الكابتن الأول عطلت سيارته" });
    expect(await one("SELECT status, captain_id FROM orders WHERE id=$1", [o.id])).toMatchObject({ status: "accepted", captain_id: b.id });
    await waitFor(() => aSock.events.find((x) => x.e === "order:cancelled"), 3000, "previous captain told");
    expect((await a.api.post(`/captain/orders/${o.id}/en-route`)).status).toBe(403);
    expect((await one("SELECT count(*)::int n FROM audit_log WHERE action='order.reassign' AND entity_id=$1", [o.id])).n).toBe(1);
    aSock.close();
  });
});

describe("staff choose the captain", () => {
  const list = async (id: string) => admin.ok("GET", `/admin/orders/${id}/captains`);
  const of = (l: any, id: string) => l.captains.find((x: any) => x.id === id);

  it("sends a searching order straight to a chosen captain, even one who is offline", async () => {
    const a = await onlineCaptain(ctx.base, admin, "عنده العرض", near(100, 0).lat, near(100, 0).lng);
    const b = await onlineCaptain(ctx.base, admin, "غير متصل", near(900, 0).lat, near(900, 0).lng);
    await b.api.ok("POST", "/captain/availability", { online: false });
    const aSock = await socket(ctx.base, a.socketToken);
    const c = await customerWithMoney();
    const o = (await order(c)).body.order;
    await waitFor(() => one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND captain_id=$2 AND status='pending'", [o.id, a.id]), 3000, "offer");
    const l = await list(o.id);
    expect(l.assignable).toBe(true);
    expect(of(l, a.id)).toMatchObject({ blocked: null, is_online: true });
    expect(of(l, b.id)).toMatchObject({ blocked: null, warn: ["offline"] });
    expect(l.captains[0].id).toBe(a.id); // online ones first
    await admin.ok("POST", `/admin/orders/${o.id}/reassign`, { captainId: b.id }); // no reason needed
    expect(await one("SELECT status, captain_id FROM orders WHERE id=$1", [o.id])).toMatchObject({ status: "accepted", captain_id: b.id });
    // The captain who was being asked sees the offer go; the chosen one and the customer are told.
    await waitFor(() => aSock.events.find((x) => x.e === "offer:cancelled" && x.d.reason === "reassigned"), 3000, "offer withdrawn");
    await waitFor(() => one("SELECT 1 FROM notifications WHERE recipient_id=$1 AND kind='assigned' AND data->>'order_id'=$2", [b.id, o.id]), 3000, "captain told");
    await waitFor(() => one("SELECT 1 FROM notifications WHERE recipient_type='customer' AND title='تم تعيين كابتن لطلبك' AND data->>'order_id'=$1", [o.id]), 3000, "customer told");
    // He's on that job now: not available for the next order, and the same captain can't be chosen twice.
    expect((await admin.post(`/admin/orders/${o.id}/reassign`, { captainId: b.id })).body.error.code).toBe("same_captain");
    const c2 = await customerWithMoney();
    const o2 = (await order(c2)).body.order;
    expect(of(await list(o2.id), b.id)).toMatchObject({ blocked: "busy", job_no: o.order_no });
    expect((await admin.post(`/admin/orders/${o2.id}/reassign`, { captainId: b.id })).body.error.code).toBe("captain_busy");
    expect((await one("SELECT status FROM orders WHERE id=$1", [o2.id])).status).toBe("searching"); // untouched by the refusal
    expect((await c.api.get(`/admin/orders/${o.id}/captains`)).status).toBeGreaterThanOrEqual(401);
    aSock.close();
  });

  it("gives another order's waiting offer to the next captain when its captain is chosen", async () => {
    const a = await onlineCaptain(ctx.base, admin, "المختار", near(100, 0).lat, near(100, 0).lng);
    const c1 = await customerWithMoney(), c2 = await customerWithMoney();
    const o1 = (await order(c1)).body.order;
    await waitFor(() => one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND captain_id=$2 AND status='pending'", [o1.id, a.id]), 3000, "offer");
    const o2 = (await order(c2)).body.order;
    const b = await onlineCaptain(ctx.base, admin, "التالي", near(400, 0).lat, near(400, 0).lng);
    await q("UPDATE dispatch_offers SET status='cancelled' WHERE order_id=$1 AND status='pending'", [o2.id]);
    await admin.ok("POST", `/admin/orders/${o2.id}/reassign`, { captainId: a.id });
    await waitFor(() => one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND captain_id=$2 AND status='pending'", [o1.id, b.id]), 3000, "moved on");
  });
});

describe("money", () => {
  it("cannot spend the same wallet balance twice under concurrency", async () => {
    const c = await customerWithMoney(10000);
    const rs = await Promise.all(Array.from({ length: 5 }, (_, i) => order(c, {}, `race-${c.id}-${i}`)));
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    expect(rs.filter((r) => r.status === 402).every((r) => r.body.error.code === "insufficient_balance")).toBe(true);
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(0);
    expect(await ledgerOk()).toBe(true);
  });

  it("treats a repeated submit with the same idempotency key as one order", async () => {
    const c = await customerWithMoney(50000);
    const a = await order(c, {}, "same-key");
    const b = await order(c, {}, "same-key");
    expect(a.body.order.id).toBe(b.body.order.id);
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(40000);
  });

  it("credits a replayed or forged gateway callback only once / never", async () => {
    const c = await loginCustomer(ctx.base);
    const { callbackBody } = await topupViaSandbox(ctx.base, c.api, 25000);
    await new Api(ctx.base).ok("POST", "/payments/sandbox/callback", callbackBody);
    await new Api(ctx.base).ok("POST", "/payments/sandbox/callback", callbackBody);
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(25000);
    const start = await c.api.ok("POST", "/customer/wallet/topup", { amount: 30000, gateway: "sandbox" });
    const forged = await new Api(ctx.base).post("/payments/sandbox/callback", { payment_id: start.paymentId, status: "success", amount: 30000, signature: "00".repeat(32) });
    expect(forged.status).toBe(400);
    expect((await one("SELECT status FROM payments WHERE id=$1", [start.paymentId])).status).toBe("pending");
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(25000);
  });

  it("keeps the ledger append-only and balances in step with entries", async () => {
    await expect(q("UPDATE ledger_entries SET amount = amount + 1 WHERE id = (SELECT min(id) FROM ledger_entries)")).rejects.toThrow(/append-only/);
    await expect(q("DELETE FROM ledger_transactions WHERE id = (SELECT id FROM ledger_transactions LIMIT 1)")).rejects.toThrow(/append-only/);
    await expect(q("UPDATE ledger_accounts SET balance = balance + 1000 WHERE kind='wallet' AND owner_type='customer'")).rejects.toThrow(/post_ledger_transaction/);
    await expect(q(`SELECT post_ledger_transaction('x','unbalanced-1','x', $1::jsonb)`,
      [JSON.stringify([{ account: (await one("SELECT id FROM ledger_accounts WHERE kind='escrow'")).id, amount: 5 }, { account: (await one("SELECT id FROM ledger_accounts WHERE kind='adjustments'")).id, amount: -4 }])]))
      .rejects.toThrow(/unbalanced/);
    expect(await ledgerOk()).toBe(true);
  });

  it("refunds everything on cancellation: wallet, promo use and loyalty points", async () => {
    const c = await customerWithMoney(50000);
    await q("UPDATE users SET points_balance=500, lifetime_points=500 WHERE id=$1", [c.id]);
    await admin.ok("POST", "/admin/promo-codes", { code: "WELCOME20", kind: "percent", value: 20, min_order: 0, per_user_limit: 1, is_active: true, max_uses: 100 });
    const placed = (await order(c, { serviceId: await serviceId("full"), promoCode: "welcome20", pointsToUse: 400 })).body.order;
    // 20,000 − 20% (4,000) = 16,000; 400 pts × 5 = 2,000 (cap 50%) → 14,000
    expect(placed).toMatchObject({ subtotal: 20000, promo_discount: 4000, points_discount: 2000, total: 14000 });
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(36000);
    await c.api.ok("POST", `/customer/orders/${placed.id}/cancel`, { reason: "غيرت رأيي" });
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(50000);
    expect((await one("SELECT points_balance FROM users WHERE id=$1", [c.id])).points_balance).toBe(500);
    expect((await one("SELECT used_count FROM promo_codes WHERE code='WELCOME20'")).used_count).toBe(0);
    expect(await sysBalance("escrow")).toBeGreaterThanOrEqual(0);
    expect(await ledgerOk()).toBe(true);
  });

  it("settles cash jobs: the captain owes the commission until it is settled", async () => {
    const cap = await onlineCaptain(ctx.base, admin, "نقدي", near(100, 0).lat, near(100, 0).lng);
    const c = await customerWithMoney(0);
    const o = (await order(c, { paymentMethod: "cash" })).body.order;
    const f = await one("SELECT id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
    await cap.api.ok("POST", `/captain/offers/${f.id}/accept`);
    for (const s of ["en-route", "arrive", "start", "complete"]) await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
    let w = await cap.api.ok("GET", "/captain/wallet");
    expect(w.balances.available).toBe(-2000); // collected 10,000 cash, earned 8,000
    await admin.ok("POST", `/admin/captains/${cap.id}/settle`, { amount: 2000, note: "سلّم العمولة نقداً", requestKey: `settle-${o.id}` });
    await admin.ok("POST", `/admin/captains/${cap.id}/settle`, { amount: 2000, note: "سلّم العمولة نقداً", requestKey: `settle-${o.id}` }); // double click
    w = await cap.api.ok("GET", "/captain/wallet");
    expect(w.balances.available).toBe(0);
    expect(await ledgerOk()).toBe(true);
  });

  it("releases pending earnings after the hold, then pays a withdrawal", async () => {
    const cap = await onlineCaptain(ctx.base, admin, "سحب", near(100, 0).lat, near(100, 0).lng);
    const c = await customerWithMoney(100000);
    for (let i = 0; i < 2; i++) {
      const o = (await order(c, { serviceId: await serviceId("full") })).body.order;
      const f = await waitFor(() => one("SELECT id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]), 3000, "offer");
      await cap.api.ok("POST", `/captain/offers/${f.id}/accept`);
      for (const s of ["en-route", "arrive", "start", "complete"]) await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
    }
    expect((await cap.api.ok("GET", "/captain/wallet")).balances).toMatchObject({ pending: 32000, available: 0 });
    await q("UPDATE orders SET closed_at = now() - interval '25 hours' WHERE captain_id=$1", [cap.id]);
    await releasePendingEarnings();
    await releasePendingEarnings();
    expect((await cap.api.ok("GET", "/captain/wallet")).balances).toMatchObject({ pending: 0, available: 32000 });
    const tooBig = await cap.api.post("/captain/withdrawals", { amount: 40000, method: "zaincash", details: { msisdn: "07701234567" } });
    expect(tooBig.status).toBe(400);
    const w = await cap.api.ok("POST", "/captain/withdrawals", { amount: 30000, method: "zaincash", details: { msisdn: "07701234567" } });
    expect((await cap.api.ok("GET", "/captain/wallet")).balances).toMatchObject({ available: 2000, withdrawal_hold: 30000 });
    await admin.ok("POST", `/admin/withdrawals/${w.id}/process`, { action: "paid", note: "حوالة زين كاش" });
    expect((await admin.post(`/admin/withdrawals/${w.id}/process`, { action: "rejected" })).status).toBe(409);
    expect((await cap.api.ok("GET", "/captain/wallet")).balances).toMatchObject({ available: 2000, withdrawal_hold: 0 });
    expect(await ledgerOk()).toBe(true);
  });

  it("pays an automatic reward once per period", async () => {
    const cap = await onlineCaptain(ctx.base, admin, "مكافأة", near(100, 0).lat, near(100, 0).lng);
    const rule = await admin.ok("POST", "/admin/reward-rules", { name_ar: "طلب واحد يومياً", name_en: "1/day", kind: "orders_count", period: "daily", threshold: 1, min_orders: 0, amount: 5000, is_active: true });
    await q(`INSERT INTO orders(user_id, vehicle_type_id, vehicle_snapshot, service_id, items, lat, lng, status, payment_method, subtotal, total, captain_id, closed_at)
             SELECT u.id, 1, '{}', 1, '[]', 33.3, 44.3, 'closed', 'cash', 10000, 10000, $1, now() - interval '1 day' FROM users u LIMIT 1`, [cap.id]);
    await evaluateRewards();
    await evaluateRewards();
    const grants = await q("SELECT * FROM captain_reward_grants WHERE rule_id=$1 AND captain_id=$2", [rule.id, cap.id]);
    expect(grants.length).toBe(1);
    expect((await cap.api.ok("GET", "/captain/wallet")).balances.available).toBe(5000);
    await q("UPDATE captain_reward_rules SET is_active=false WHERE id=$1", [rule.id]);
  });
});

describe("subscriptions, gifts, loyalty", () => {
  it("uses a subscription wash once per order and gives it back on cancellation", async () => {
    const c = await customerWithMoney(100000);
    const plan = await one("SELECT * FROM subscription_plans WHERE washes=4 AND price=36000");
    const { subscription } = await c.api.ok("POST", "/customer/subscriptions/buy", { planId: plan.id, method: "wallet", requestKey: `sub-${c.id}` });
    await c.api.ok("POST", "/customer/subscriptions/buy", { planId: plan.id, method: "wallet", requestKey: `sub-${c.id}` }); // retried tap
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(64000);
    expect((await one("SELECT points_balance FROM users WHERE id=$1", [c.id])).points_balance).toBe(100);
    const subOrder = (e: Record<string, unknown> = {}) => order(c, { paymentMethod: "subscription", subscriptionId: subscription.id, ...e });
    const o1 = (await subOrder()).body.order;
    expect(o1.total).toBe(0);
    expect((await subOrder({ serviceId: await serviceId("full") })).body.error.code).toBe("subscription_service");
    const rs = await Promise.all([subOrder(), subOrder(), subOrder(), subOrder(), subOrder()]);
    expect(rs.filter((r) => r.status === 201).length).toBe(3);
    expect((await one("SELECT washes_used, status FROM customer_subscriptions WHERE id=$1", [subscription.id]))).toMatchObject({ washes_used: 4, status: "exhausted" });
    await c.api.ok("POST", `/customer/orders/${o1.id}/cancel`, {});
    expect((await one("SELECT washes_used, status FROM customer_subscriptions WHERE id=$1", [subscription.id]))).toMatchObject({ washes_used: 3, status: "active" });
    // Expiry recognises the unused wash as revenue.
    const before = await sysBalance("deferred_revenue");
    await q("UPDATE customer_subscriptions SET expires_at = now() - interval '1 minute' WHERE id=$1", [subscription.id]);
    await q("UPDATE orders SET status='cancelled' WHERE user_id=$1 AND status <> 'cancelled'", [c.id]);
    await subscriptionHousekeeping();
    expect((await one("SELECT status FROM customer_subscriptions WHERE id=$1", [subscription.id])).status).toBe("expired");
    expect(before - (await sysBalance("deferred_revenue"))).toBe(9000);
    expect(await ledgerOk()).toBe(true);
  });

  it("delivers gifts only to the verified recipient phone, once", async () => {
    const sender = await customerWithMoney(100000);
    const phone = newPhone();
    const g = await sender.api.ok("POST", "/customer/gifts", { kind: "balance", amount: 15000, recipientPhone: phone, message: "كل عام وأنت بخير", design: "birthday" });
    expect(g.design).toBe("birthday");
    expect((await sender.api.ok("GET", "/customer/wallet")).balance).toBe(85000);
    const stranger = await loginCustomer(ctx.base);
    expect((await stranger.api.post(`/customer/gifts/${g.id}/claim`)).status).toBe(404);
    const recipient = await loginCustomer(ctx.base, "مستلم", phone);
    const inbox = await recipient.api.ok("GET", "/customer/gifts");
    expect(inbox.received[0]).toMatchObject({ id: g.id, status: "pending", message: "كل عام وأنت بخير", design: "birthday" });
    expect(inbox.received[0].code).toBeUndefined();
    const claims = await Promise.all([recipient.api.post(`/customer/gifts/${g.id}/claim`), recipient.api.post(`/customer/gifts/${g.id}/claim`)]);
    expect(claims.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await recipient.api.ok("GET", "/customer/wallet")).balance).toBe(15000);

    // A gifted wash becomes a free-wash credit usable for an order.
    const vt = await one("SELECT id FROM vehicle_types WHERE key='sedan'");
    const g2 = await sender.api.ok("POST", "/customer/gifts", { kind: "wash", serviceId: await serviceId("exterior"), vehicleTypeId: vt.id, recipientPhone: phone, design: "<script>" });
    expect(g2.design).toBe("classic");
    await recipient.api.ok("POST", `/customer/gifts/${g2.id}/claim`);
    const credits = await recipient.api.ok("GET", "/customer/credits");
    expect(credits.length).toBe(1);
    const rcar = await addVehicle(recipient.api);
    const free = await recipient.api.ok("POST", "/customer/orders", { vehicleId: rcar.id, serviceId: await serviceId("exterior"), paymentMethod: "credit", creditId: credits[0].id, ...BAGHDAD });
    expect(free.order.total).toBe(0);

    // Unclaimed gifts go back to the sender when they expire.
    const g3 = await sender.api.ok("POST", "/customer/gifts", { kind: "balance", amount: 5000, recipientPhone: newPhone() });
    await q("UPDATE gifts SET expires_at = now() - interval '1 minute' WHERE id=$1", [g3.id]);
    const bal = (await sender.api.ok("GET", "/customer/wallet")).balance;
    await expireGifts();
    expect((await sender.api.ok("GET", "/customer/wallet")).balance).toBe(bal + 5000);
    expect(await ledgerOk()).toBe(true);
  });

  it("rewards referrals after the friend's first finished wash and moves tiers", async () => {
    const referrer = await loginCustomer(ctx.base, "داعي");
    const code = (await referrer.api.ok("GET", "/customer/me")).referral_code;
    const friend = await loginCustomer(ctx.base, "صديق", newPhone(), code);
    const car = await addVehicle(friend.api);
    const cap = await onlineCaptain(ctx.base, admin, "إحالة", near(100, 0).lat, near(100, 0).lng);
    const o = (await friend.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const f = await one("SELECT id FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]);
    await cap.api.ok("POST", `/captain/offers/${f.id}/accept`);
    for (const s of ["en-route", "arrive", "start", "complete"]) await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
    expect((await referrer.api.ok("GET", "/customer/me")).points_balance).toBe(200);
    expect((await friend.api.ok("GET", "/customer/me")).points_balance).toBe(100 + 100); // 10,000 IQD → 100 + referee bonus
    // Admin bonus pushes the friend to silver (1,000 lifetime points).
    await admin.ok("POST", `/admin/customers/${friend.id}/points-adjust`, { points: 900, reason: "تعويض" });
    expect((await friend.api.ok("GET", "/customer/me")).tier_key).toBe("silver");
    // Silver gets 3% off.
    const qt = await friend.api.ok("POST", "/customer/quote", { vehicleId: car.id, serviceId: await serviceId("full"), paymentMethod: "cash" });
    expect(qt.tierDiscount).toBe(500); // 3% of 20,000 = 600 → rounded down to 250s
  });
});

describe("access control", () => {
  it("enforces staff permissions and records an audit trail", async () => {
    const cs = await adminLogin(ctx.base, "customer_service");
    const c = await loginCustomer(ctx.base);
    const r = await cs.api.post(`/admin/customers/${c.id}/wallet-adjust`, { amount: 5000, reason: "test", requestKey: "abcdefgh1" });
    expect(r.status).toBe(403);
    const acct = await adminLogin(ctx.base, "accountant");
    await acct.api.ok("POST", `/admin/customers/${c.id}/wallet-adjust`, { amount: 5000, reason: "تعويض تأخير", requestKey: `adj-${c.id}` });
    await acct.api.ok("POST", `/admin/customers/${c.id}/wallet-adjust`, { amount: 5000, reason: "تعويض تأخير", requestKey: `adj-${c.id}` });
    expect((await c.api.ok("GET", "/customer/wallet")).balance).toBe(5000);
    const noReason = await acct.api.post(`/admin/customers/${c.id}/wallet-adjust`, { amount: 5000, reason: "", requestKey: "abcdefgh2" });
    expect(noReason.status).toBe(400);
    const log = await one("SELECT l.*, a.name FROM audit_log l JOIN admins a ON a.id=l.admin_id WHERE l.action='wallet.adjust' AND l.entity_id=$1", [c.id]);
    expect(log.reason).toBe("تعويض تأخير");
    const tx = await one("SELECT * FROM ledger_transactions WHERE kind='admin_credit' AND actor_id=(SELECT admin_id FROM audit_log WHERE action='wallet.adjust' AND entity_id=$1 LIMIT 1)", [c.id]);
    expect(tx.reason).toBe("تعويض تأخير");
  });

  it("isolates customers from each other and blocks suspended accounts immediately", async () => {
    const a = await customerWithMoney(20000);
    const b = await loginCustomer(ctx.base);
    const o = (await order(a)).body.order;
    expect((await b.api.get(`/customer/orders/${o.id}`)).status).toBe(404);
    expect((await b.api.post(`/customer/orders/${o.id}/cancel`)).status).toBe(404);
    const bs = await socket(ctx.base, b.socketToken);
    expect((await bs.emitWithAck("order:watch", o.id)).ok).toBe(false);
    bs.close();
    expect((await a.api.get("/admin/dashboard")).status).toBe(403);
    await admin.ok("POST", `/admin/customers/${a.id}/status`, { status: "suspended", reason: "إساءة استخدام" });
    expect((await a.api.get("/customer/me")).status).toBe(401);
  });

  it("rotates refresh tokens and rejects reuse of an old one", async () => {
    const c = await loginCustomer(ctx.base);
    const r1 = await new Api(ctx.base).ok("POST", "/auth/refresh", { refreshToken: c.refresh });
    expect(r1.accessToken).toBeTruthy();
    expect((await new Api(ctx.base).post("/auth/refresh", { refreshToken: c.refresh })).status).toBe(401);
    expect((await new Api(ctx.base, r1.accessToken).get("/customer/me")).status).toBe(200);
  });

  it("rate-limits and expires OTP codes", async () => {
    const api = new Api(ctx.base);
    const phone = newPhone();
    await api.ok("POST", "/auth/otp/request", { phone, audience: "customer" });
    expect((await api.post("/auth/otp/request", { phone, audience: "customer" })).status).toBe(429);
    for (let i = 0; i < 5; i++) expect((await api.post("/auth/otp/verify", { phone, audience: "customer", code: "000000" })).body.error.code).toMatch(/otp_invalid|otp_locked/);
    expect((await api.post("/auth/otp/verify", { phone, audience: "customer", code: "000000" })).body.error.code).toBe("otp_locked");
    expect((await api.post("/auth/otp/request", { phone: "12345", audience: "customer" })).status).toBe(400);
  });

  it("keeps a pending captain from going online until approved", async () => {
    const phone = newPhone();
    const api = new Api(ctx.base);
    const r = await api.ok("POST", "/auth/otp/request", { phone, audience: "captain" });
    const v = await api.ok("POST", "/auth/otp/verify", { phone, audience: "captain", code: r.devCode, name: "متقدم جديد" });
    const cap = new Api(ctx.base, v.accessToken);
    expect((await cap.post("/captain/availability", { online: true, location: BAGHDAD })).body.error.code).toBe("account_not_active");
    await admin.ok("POST", `/admin/captains/${v.profile.id}/status`, { status: "active", reason: "اكتملت المستندات" });
    await cap.ok("POST", "/captain/availability", { online: true, location: BAGHDAD });
    await cap.ok("POST", "/captain/availability", { online: false });
  });
});

describe("in-app control panel", () => {
  it("stays invisible to customers and opens only for a staff phone with the staff password", async () => {
    const plain = await loginCustomer(ctx.base, "زبون عادي");
    const me1 = await plain.api.ok("GET", "/customer/me");
    expect(me1.ctl).toBeUndefined();
    expect(JSON.stringify(me1)).not.toMatch(/admin|إدار/i);
    const denied = await plain.api.post("/customer/ctl/unlock", { password: "test-password-123" });
    expect(denied.status).toBe(400);

    const staffPhone = newPhone();
    const role = await one("SELECT id FROM admin_roles WHERE key='super_admin'");
    const staff = await admin.ok("POST", "/admin/staff", { name: "مدير الجوال", email: `m${Date.now()}@markar.test`, password: "phone-staff-pass", role_id: role.id, phone: staffPhone });
    expect(staff.phone).toBe(`+964${staffPhone.slice(1)}`);
    const dup = await admin.req("POST", "/admin/staff", { name: "ثاني", email: `x${Date.now()}@markar.test`, password: "phone-staff-pass", role_id: role.id, phone: staffPhone });
    expect(dup.status).toBe(400);

    const boss = await loginCustomer(ctx.base, "المدير", staffPhone);
    expect((await boss.api.ok("GET", "/customer/me")).ctl).toBe(true);
    expect((await boss.api.post("/customer/ctl/unlock", { password: "wrong-password" })).status).toBe(400);
    const t = await boss.api.ok("POST", "/customer/ctl/unlock", { password: "phone-staff-pass" });
    const panel = new Api(ctx.base, t.accessToken);
    expect((await panel.ok("GET", "/admin/me")).id).toBe(staff.id);
    // a customer token is never accepted by the panel itself
    expect((await boss.api.get("/admin/me")).status).toBeGreaterThanOrEqual(401);

    // unlinking or disabling the staff account hides the entry again
    await admin.ok("PUT", `/admin/staff/${staff.id}`, { phone: "" });
    expect((await boss.api.ok("GET", "/customer/me")).ctl).toBeUndefined();
    expect((await boss.api.post("/customer/ctl/unlock", { password: "phone-staff-pass" })).status).toBe(400);
  });
});

describe("account deletion", () => {
  it("erases personal data, ends every session and frees the phone number", async () => {
    const phone = newPhone();
    const c = await loginCustomer(ctx.base, "زبون سيحذف", phone);
    await addVehicle(c.api);
    expect((await c.api.post("/customer/me/delete")).status).toBe(200);
    expect((await c.api.get("/customer/me")).status).toBe(401);
    const row = await one("SELECT status, name, phone FROM users WHERE id=$1", [c.id]);
    expect(row).toMatchObject({ status: "deleted", name: null });
    expect(row.phone).not.toContain(phone.slice(1));
    expect((await one("SELECT count(*)::int n FROM customer_vehicles WHERE user_id=$1 AND deleted_at IS NULL", [c.id])).n).toBe(0);
    expect((await admin.post(`/admin/customers/${c.id}/status`, { status: "active", reason: "إعادة تفعيل" })).status).toBe(400);
    // the same number can sign up again as a brand-new customer
    const again = await loginCustomer(ctx.base, "زبون جديد", phone);
    expect(again.id).not.toBe(c.id);
  });

  it("refuses while an order is still in progress", async () => {
    const c = await customerWithMoney();
    const p = near(150, 150);
    await onlineCaptain(ctx.base, admin, "كابتن الحذف", p.lat, p.lng);
    const o = await order(c);
    expect(o.status).toBe(201);
    const r = await c.api.post("/customer/me/delete");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("active_order");
  });
});
