/**
 * The full operating scenario from the brief, end to end over real HTTP + WebSockets against PostgreSQL:
 * customer orders → admin is alerted → nearest captain is offered → (decline → next nearest) → accept →
 * live tracking for customer and admin → arrive → wash → complete → settlement → loyalty → stats → rating.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dispatchOrder } from "../src/services/dispatch.js";
import {
  addVehicle, adminLogin, BAGHDAD, ledgerOk, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId,
  socket, startServer, sysBalance, topupViaSandbox, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
beforeAll(async () => { ctx = await startServer(); await resetCaptains(); });
afterAll(async () => { await ctx.close(); });

describe("operating scenario (20 steps)", () => {
  it("runs a wash from order to rating", async () => {
    const admin = await adminLogin(ctx.base);
    const adminSock = await socket(ctx.base, admin.token);

    // Captains: Near (≈800 m), Mid (≈2.5 km), Far (≈40 km — outside the 15 km search radius).
    const capNear = await onlineCaptain(ctx.base, admin.api, "كابتن قريب", near(800, 0).lat, near(800, 0).lng);
    const capMid = await onlineCaptain(ctx.base, admin.api, "كابتن متوسط", near(0, 2500).lat, near(0, 2500).lng);
    const capFar = await onlineCaptain(ctx.base, admin.api, "كابتن بعيد", near(0, 40000).lat, near(0, 40000).lng);
    const nearSock = await socket(ctx.base, capNear.socketToken);
    const midSock = await socket(ctx.base, capMid.socketToken);

    // 1–2. Customer opens the app with a saved car and money in the wallet.
    const cust = await loginCustomer(ctx.base, "أحمد");
    const car = await addVehicle(cust.api, "sedan");
    await topupViaSandbox(ctx.base, cust.api, 50000);
    const home = await cust.api.ok("GET", "/customer/home");
    expect(home.me.wallet_balance).toBe(50000);
    expect(home.me.name).toBe("أحمد");
    const custSock = await socket(ctx.base, cust.socketToken);

    // 3–6. Wash type, location, payment, confirm.
    const full = await serviceId("full");
    const escrowBefore = await sysBalance("escrow");
    const quote = await cust.api.ok("POST", "/customer/quote", { vehicleId: car.id, serviceId: full, paymentMethod: "wallet" });
    expect(quote.subtotal).toBe(20000);
    const placed = await cust.api.ok("POST", "/customer/orders",
      { vehicleId: car.id, serviceId: full, paymentMethod: "wallet", ...BAGHDAD, addressText: "الكرادة، شارع 62", notes: "السيارة أمام البيت" },
      { "Idempotency-Key": "scenario-order-1" });
    const orderId = placed.order.id as string;
    expect(placed.order.payment_status).toBe("paid");
    expect((await cust.api.ok("GET", "/customer/wallet")).balance).toBe(30000);

    // 7. Admin gets an instant "new order" notification.
    await waitFor(() => adminSock.events.find((x) => x.e === "notification" && x.d.kind === "order_new" && x.d.data.order_id === orderId), 5000, "admin new-order alert");

    // 8–9. Nearest eligible captain receives the offer (the far one is out of range, the mid one waits).
    const offer1 = await waitFor(() => nearSock.events.find((x) => x.e === "offer:new" && x.d.order.id === orderId), 5000, "offer to nearest");
    expect(offer1.d.order.customer_phone).toBeNull();          // no contact details before acceptance
    expect(offer1.d.offer.distance_m).toBeGreaterThan(700);
    expect(midSock.events.find((x) => x.e === "offer:new")).toBeUndefined();

    // Nearest declines → the order moves to the next nearest automatically.
    await capNear.api.ok("POST", `/captain/offers/${offer1.d.offer.id}/decline`, { reason: "busy" });
    const offer2 = await waitFor(() => midSock.events.find((x) => x.e === "offer:new" && x.d.order.id === orderId), 5000, "offer to next captain");
    expect(await capFar.api.ok("GET", "/captain/current")).toMatchObject({ offer: null });

    // 10. Mid captain accepts.
    const accepted = await capMid.api.ok("POST", `/captain/offers/${offer2.d.offer.id}/accept`);
    expect(accepted.status).toBe("accepted");
    expect(accepted.customer_phone).toBe(cust.phone);           // now the captain can call the customer
    // The declined captain can't grab it any more.
    const late = await capNear.api.post(`/captain/offers/${offer1.d.offer.id}/accept`);
    expect(late.status).toBe(409);

    // 11–12. Live tracking: customer and admin see the captain move with ETA.
    const watch = await custSock.emitWithAck("order:watch", orderId);
    expect(watch.ok).toBe(true);
    await capMid.api.ok("POST", `/captain/orders/${orderId}/en-route`);
    const path = [near(0, 2000), near(0, 1400), near(0, 700), near(0, 60)];
    for (const [i, p] of path.entries()) {
      const ack = await midSock.emitWithAck("loc", { ...p, heading: 180, speed: 9, accuracy: 6, at: Date.now() + i });
      expect(ack.ok).toBe(true);
    }
    const custLoc = await waitFor(() => custSock.events.filter((x) => x.e === "captain:location").length >= 4 && custSock.events.filter((x) => x.e === "captain:location"), 5000, "customer location stream");
    const last = custLoc[custLoc.length - 1].d;
    expect(last.lat).toBeCloseTo(path[3].lat, 6);
    expect(last.eta_seconds).toBeGreaterThanOrEqual(0);
    expect(last.distance_m).toBeLessThan(custLoc[0].d.distance_m);
    expect(adminSock.events.filter((x) => x.e === "map:location" && x.d.id === capMid.id).length).toBeGreaterThanOrEqual(4);
    const detail = await cust.api.ok("GET", `/customer/orders/${orderId}`);
    expect(detail.order.status).toBe("en_route");
    expect(detail.order.captain_name).toBe("كابتن متوسط");
    expect(detail.trail.length).toBeGreaterThan(1);
    const map = await admin.api.ok("GET", "/admin/map");
    const onMap = map.captains.find((c: any) => c.id === capMid.id);
    expect(onMap.order_id).toBe(orderId);
    expect(onMap.customer_name).toBe("أحمد");

    // 13–16. Arrive, wash, complete.
    await capMid.api.ok("POST", `/captain/orders/${orderId}/arrive`);
    await capMid.api.ok("POST", `/captain/orders/${orderId}/start`);
    const done = await capMid.api.ok("POST", `/captain/orders/${orderId}/complete`);
    expect(done.status).toBe("closed");
    const events = (await cust.api.ok("GET", `/customer/orders/${orderId}`)).events.map((e: any) => e.status);
    for (const s of ["received", "searching", "accepted", "en_route", "arrived", "washing", "completed", "closed"]) expect(events).toContain(s);
    const o = await one("SELECT * FROM orders WHERE id=$1", [orderId]);
    for (const t of ["accepted_at", "en_route_at", "arrived_at", "started_at", "completed_at", "closed_at"]) expect(o[t]).not.toBeNull();

    // 17. Settlement: 20% commission by default; earnings wait in "pending" until the hold period passes.
    expect(o.commission).toBe(4000);
    expect(o.captain_earning).toBe(16000);
    const capWallet = await capMid.api.ok("GET", "/captain/wallet");
    expect(capWallet.balances.pending).toBe(16000);
    expect(await sysBalance("escrow")).toBe(escrowBefore); // paid in, then fully settled out
    expect(await ledgerOk()).toBe(true);

    // 18. Loyalty points: 10 points per 1,000 IQD.
    const me = await cust.api.ok("GET", "/customer/me");
    expect(me.points_balance).toBe(200);
    await waitFor(() => custSock.events.find((x) => x.e === "notification" && x.d.title.includes("اكتملت")), 3000, "completion notification");

    // 19. Captain statistics update.
    const stats = await capMid.api.ok("GET", "/captain/stats");
    expect(stats.today.completed).toBe(1);
    expect(stats.today.accepted).toBe(1);
    expect(stats.today.earnings).toBe(16000);
    const nearStats = await capNear.api.ok("GET", "/captain/stats");
    expect(nearStats.today.declined).toBe(1);
    expect(nearStats.today.acceptance_rate).toBe(0);

    // 20. Rating.
    await cust.api.ok("POST", `/customer/orders/${orderId}/rate`, { rating: 5, comment: "ممتاز" });
    expect((await cust.api.post(`/customer/orders/${orderId}/rate`, { rating: 1 })).status).toBe(409); // once only
    const capRow = await one("SELECT rating_avg, rating_count FROM captains WHERE id=$1", [capMid.id]);
    expect(Number(capRow.rating_avg)).toBe(5);
    expect(capRow.rating_count).toBe(1);

    // Admin dashboard reflects the run.
    const dash = await admin.api.ok("GET", "/admin/dashboard");
    expect(dash.washes_today).toBeGreaterThanOrEqual(1);
    expect(dash.company_revenue).toBeGreaterThanOrEqual(4000);
    const adminOrder = await admin.api.ok("GET", `/admin/orders/${orderId}`);
    expect(adminOrder.offers.map((x: any) => x.status)).toEqual(["declined", "accepted"]);
    expect(adminOrder.ledger.length).toBe(2); // payment + settlement

    // Re-dispatching a finished order is a no-op.
    expect((await dispatchOrder(orderId)).state).toBe("closed");
    for (const s of [adminSock, nearSock, midSock, custSock]) s.close();
    await q("UPDATE captains SET is_online=false");
  });
});
