/**
 * «طلب للعائلة»: several cars, a chosen number of captains, a fee per captain set by the business; cars dealt
 * across the captains, each captain washing their cars one after another.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addVehicle, adminLogin, Api, BAGHDAD, ledgerOk, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, setSetting, startServer, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
let admin: Api;
const FEES = [0, 4000, 6000];
let previouslyActive: string[] = [];
const mine: string[] = [];

const baghdadDate = (offsetDays: number) => new Date(Date.now() + 3 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);
const slotAt = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+03:00`).toISOString();

async function family(cars: number) {
  const c = await loginCustomer(ctx.base, "زبون عائلة");
  const ids: string[] = [];
  for (let i = 0; i < cars; i++) ids.push((await addVehicle(c.api, i === 1 ? "suv" : "sedan")).id);
  return { ...c, ids };
}
const body = async (ids: string[], captains: number, extra: Record<string, unknown> = {}) =>
  ({ vehicleIds: ids, serviceId: await serviceId("exterior"), captains, paymentMethod: "cash", ...BAGHDAD, ...extra });

async function captain(name: string, dx: number) {
  const k = await onlineCaptain(ctx.base, admin, name, near(dx, 0).lat, near(dx, 0).lng);
  mine.push(k.id);
  return k;
}
async function takeOffer(k: Awaited<ReturnType<typeof captain>>) {
  const cur = await waitFor(async () => (await k.api.ok("GET", "/captain/current")).offer, 4000, "offer");
  await k.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  return cur.order.id as string;
}
async function wash(k: Awaited<ReturnType<typeof captain>>, orderId: string, from: "accepted" | "arrived" = "accepted") {
  if (from === "accepted") {
    await k.api.ok("POST", `/captain/orders/${orderId}/en-route`);
    await k.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
    await k.api.ok("POST", `/captain/orders/${orderId}/arrive`);
  }
  await k.api.ok("POST", `/captain/orders/${orderId}/start`);
  await k.api.ok("POST", `/captain/orders/${orderId}/complete`);
}

beforeAll(async () => {
  ctx = await startServer();
  admin = (await adminLogin(ctx.base)).api;
  previouslyActive = (await q<{ id: string }>("UPDATE captains SET status='suspended' WHERE status='active' RETURNING id")).map((r) => r.id);
  await setSetting("family", { enabled: true, max_cars: 6, max_captains: 3, captain_fees: FEES });
});
afterAll(async () => {
  await setSetting("family", { enabled: false });
  await q("UPDATE captains SET status='suspended', is_online=false WHERE id = ANY($1::uuid[])", [mine]);
  await q("UPDATE captains SET status='active' WHERE id = ANY($1::uuid[])", [previouslyActive]);
  await q("DELETE FROM captain_bookings");
  await ctx.close();
});
beforeEach(async () => {
  await resetCaptains();
  await q("UPDATE captains SET status='suspended' WHERE id = ANY($1::uuid[])", [mine]);
});

describe("family order", () => {
  it("prices each captain, splits the cars, and the captain moves on to their next car by themselves", async () => {
    const A = await captain("كابتن عائلة أ", 150);
    const B = await captain("كابتن عائلة ب", 400);
    const c = await family(3);
    const req = await body(c.ids, 2);

    const qt = await c.api.ok("POST", "/customer/family/quote", req);
    expect(qt.items.map((x: any) => [x.lane, x.seq])).toEqual([[1, 1], [2, 1], [1, 2]]);
    expect(qt.captain_fees).toBe(FEES[1]);
    expect(qt.captains).toEqual([{ index: 1, fee: 0, cars: 2 }, { index: 2, fee: FEES[1], cars: 1 }]);
    expect(qt.total).toBe(qt.wash + FEES[1]);

    const fam = await c.api.ok("POST", "/customer/family", req, { "Idempotency-Key": "fam-1" });
    expect(fam.orders).toHaveLength(3);
    expect((await c.api.ok("POST", "/customer/family", req, { "Idempotency-Key": "fam-1" })).id).toBe(fam.id); // a retry books nothing twice
    expect(await one("SELECT count(*)::int n FROM orders WHERE group_id=$1", [fam.id])).toEqual({ n: 3 });
    const at = (lane: number, seq: number) => fam.orders.find((o: any) => o.group_lane === lane && o.group_seq === seq);
    expect(at(1, 2).status).toBe("received");
    expect(at(1, 2).queued).toBe(true);
    expect(at(2, 1).items.some((i: any) => i.kind === "family_captain" && i.price === FEES[1])).toBe(true);
    expect(fam.total).toBe(qt.total);

    // Two different captains take the first car of each lane.
    const a1 = await takeOffer(A);
    const b1 = await takeOffer(B);
    expect(new Set([a1, b1])).toEqual(new Set([at(1, 1).id, at(2, 1).id]));
    const [lane1Cap, lane1First] = a1 === at(1, 1).id ? [A, a1] : [B, b1];
    const [lane2Cap, lane2First] = a1 === at(1, 1).id ? [B, b1] : [A, a1];

    // Lane 1's captain finishes: their next car is their job at once, already «arrived».
    await wash(lane1Cap, lane1First);
    const next = await one("SELECT status, captain_id FROM orders WHERE id=$1", [at(1, 2).id]);
    expect(next).toEqual({ status: "arrived", captain_id: lane1Cap.id });
    expect((await lane1Cap.api.ok("GET", "/captain/current")).order.id).toBe(at(1, 2).id);
    await wash(lane1Cap, at(1, 2).id, "arrived");
    await wash(lane2Cap, lane2First);

    const done = await c.api.ok("GET", `/customer/family/${fam.id}`);
    expect(done.orders.every((o: any) => o.status === "closed")).toBe(true);
    expect(await ledgerOk()).toBe(true);
    const adm = await admin.ok("GET", `/admin/orders/${at(1, 2).id}`);
    expect(adm.family).toHaveLength(3);
  });

  it("a cancelled first car lets the next one search; cancelling the family cancels every car", async () => {
    const c = await family(3);
    const fam = await c.api.ok("POST", "/customer/family", await body(c.ids, 2));
    const at = (lane: number, seq: number) => fam.orders.find((o: any) => o.group_lane === lane && o.group_seq === seq);
    await c.api.ok("POST", `/customer/orders/${at(1, 1).id}/cancel`, { reason: "مو محتاجها" });
    expect((await one("SELECT status FROM orders WHERE id=$1", [at(1, 2).id])).status).not.toBe("received");
    const r = await c.api.ok("POST", `/customer/family/${fam.id}/cancel`, {});
    expect(r.results.every((x: any) => x.ok)).toBe(true);
    expect(r.family.orders.every((o: any) => o.status === "cancelled")).toBe(true);
  });

  it("checks the limits, and the wallet pays for all the cars or for none", async () => {
    const c = await family(3);
    expect((await c.api.post("/customer/family/quote", await body(c.ids, 4))).body.error.code).toBe("family_captains");
    expect((await c.api.post("/customer/family/quote", await body(c.ids.slice(0, 1), 1))).status).toBe(400);
    expect((await c.api.post("/customer/family", await body(c.ids, 2, { paymentMethod: "wallet" }))).status).toBeGreaterThanOrEqual(400);
    expect(await one("SELECT count(*)::int n FROM order_groups WHERE user_id=(SELECT user_id FROM customer_vehicles WHERE id=$1)", [c.ids[0]])).toEqual({ n: 0 });
    expect(await one("SELECT count(*)::int n FROM orders WHERE vehicle_id = ANY($1::uuid[])", [c.ids])).toEqual({ n: 0 });
    await setSetting("family", { enabled: false });
    expect((await c.api.post("/customer/family/quote", await body(c.ids, 2))).body.error.code).toBe("family_disabled");
    await setSetting("family", { enabled: true });
  });

  it("a booking gives each captain their cars back to back, and keeps the captains apart", async () => {
    await setSetting("booking", { enabled: true, days_ahead: 7, slot_min: 30, lead_min: 60, buffer_min: 15, start_lead_min: 45, break_from: "", break_to: "",
      hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["08:00", "20:00"]]])) });
    await captain("كابتن حجز أ", 200);
    await captain("كابتن حجز ب", 500);
    const c = await family(4);
    const start = slotAt(baghdadDate(1), "10:00");
    const fam = await c.api.ok("POST", "/customer/family", await body(c.ids, 2, { scheduledAt: start }));
    const rows = await q<any>("SELECT group_lane, group_seq, captain_id, scheduled_at, duration_min, status FROM orders WHERE group_id=$1 ORDER BY group_lane, group_seq", [fam.id]);
    expect(rows.every((r) => r.status === "scheduled")).toBe(true);
    const lane = (n: number) => rows.filter((r) => r.group_lane === n);
    expect(new Set(lane(1).map((r) => r.captain_id)).size).toBe(1);
    expect(new Set(lane(2).map((r) => r.captain_id)).size).toBe(1);
    expect(lane(1)[0].captain_id).not.toBe(lane(2)[0].captain_id);
    expect(new Date(lane(1)[0].scheduled_at).toISOString()).toBe(start);
    const gap = (new Date(lane(1)[1].scheduled_at).getTime() - new Date(lane(1)[0].scheduled_at).getTime()) / 60_000;
    expect(gap).toBe(lane(1)[0].duration_min + 15);

    // Three captains for four cars at a time only two captains have free: refused, nothing booked.
    const d = await family(3);
    const r = await d.api.post("/customer/family", await body(d.ids, 3, { scheduledAt: start }));
    expect(r.body.error.code).toBe("slot_full");
    await setSetting("booking", { enabled: false });
  });
});
