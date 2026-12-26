/**
 * Scheduled bookings, captain availability, live tracking, zone-pool dispatch, offer timeouts,
 * the captain's schedule, car photos and native push — the 12 acceptance scenarios of the booking phase.
 */
import { createServer as createH2 } from "node:http2";
import { generateKeyPairSync, createPublicKey, verify } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activateDueBookings } from "../src/services/booking.js";
import { closeExpiredPools, dispatchOrder, expireOffers, sweepSearching } from "../src/services/dispatch.js";
import { notify } from "../src/services/notify.js";
import { sendCampaign } from "../src/services/campaigns.js";
import {
  addVehicle, adminLogin, Api, BAGHDAD, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, setSetting, socket, startServer, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
let admin: Api;
let previouslyActive: string[] = [];
const mine: string[] = [];
const caps: Awaited<ReturnType<typeof onlineCaptain>>[] = [];

const baghdadDate = (offsetDays: number) => new Date(Date.now() + 3 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);
const slotAt = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+03:00`).toISOString();
const TOMORROW = baghdadDate(1);

async function customer() {
  const c = await loginCustomer(ctx.base, "زبون حجز");
  const car = await addVehicle(c.api, "sedan");
  return { ...c, car };
}
async function book(c: Awaited<ReturnType<typeof customer>>, at: string, extra: Record<string, unknown> = {}) {
  return c.api.post("/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD, scheduledAt: at, ...extra });
}
async function slots(c: Awaited<ReturnType<typeof customer>>, date = TOMORROW) {
  return c.api.ok("GET", `/customer/slots?lat=${BAGHDAD.lat}&lng=${BAGHDAD.lng}&serviceId=${await serviceId("exterior")}&date=${date}`);
}

beforeAll(async () => {
  ctx = await startServer();
  await resetCaptains();
  // Only this file's four captains exist for booking purposes.
  previouslyActive = (await q<{ id: string }>("UPDATE captains SET status='suspended' WHERE status='active' RETURNING id")).map((r) => r.id);
  admin = (await adminLogin(ctx.base)).api;
  await setSetting("booking", { enabled: true, days_ahead: 7, slot_min: 30, lead_min: 60, buffer_min: 15, start_lead_min: 45, break_from: "", break_to: "",
    hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["08:00", "20:00"]]])) });
  for (let i = 0; i < 4; i++) {
    const c = await onlineCaptain(ctx.base, admin, `كابتن ${i + 1}`, near(300 * (i + 1), 0).lat, near(300 * (i + 1), 0).lng);
    caps.push(c); mine.push(c.id);
  }
});
afterAll(async () => {
  await q("UPDATE captains SET status='suspended', is_online=false WHERE id = ANY($1::uuid[])", [mine]);
  await q("UPDATE captains SET status='active' WHERE id = ANY($1::uuid[])", [previouslyActive]);
  await q("DELETE FROM captain_bookings");
  await setSetting("dispatch", { mode: "nearest", offer_timeout_sec: 30 });
  await ctx.close();
});

describe("scheduled booking & captain availability", () => {
  it("1. books an open slot and assigns a free captain", async () => {
    const c = await customer();
    const before = await slots(c);
    expect(before.enabled).toBe(true);
    expect(before.days[0]).toBeDefined();
    expect(before.slots.map((s: any) => s.time)).toContain("10:00");
    const r = await book(c, slotAt(TOMORROW, "10:00"));
    expect(r.status).toBe(201);
    expect(r.body.order.status).toBe("scheduled");
    expect(r.body.order.captain_id).toBeTruthy();
    expect(new Date(r.body.order.scheduled_at).toISOString()).toBe(slotAt(TOMORROW, "10:00"));
    const b = await one("SELECT kind, upper(during) - lower(during) AS len FROM captain_bookings WHERE order_id=$1", [r.body.order.id]);
    expect(b.kind).toBe("scheduled");
    // the wash (35 min) plus the 15-min break between jobs
    expect(b.len.minutes).toBe(50);
    const n = await one("SELECT count(*)::int n FROM notifications WHERE recipient_type='captain' AND recipient_id=$1 AND kind='booking_new'", [r.body.order.captain_id]);
    expect(n.n).toBe(1);
  });

  it("2. a slot with all four captains booked disappears and refuses new bookings", async () => {
    for (let i = 0; i < 3; i++) expect((await book(await customer(), slotAt(TOMORROW, "10:00"))).status).toBe(201);
    const c = await customer();
    const list = (await slots(c)).slots.map((s: any) => s.time);
    expect(list).not.toContain("10:00");
    expect(list).not.toContain("10:30");          // overlaps the 10:00 jobs (35 min + 15 min break)
    expect(list).toContain("11:00");
    // Shown in grey rather than gone.
    expect((await slots(c)).taken).toEqual(expect.arrayContaining([{ start: slotAt(TOMORROW, "10:00"), time: "10:00", why: "full" }]));
    const r = await book(c, slotAt(TOMORROW, "10:00"));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("slot_full");
    const owners = await q("SELECT DISTINCT b.captain_id FROM captain_bookings b JOIN orders o ON o.id=b.order_id WHERE o.scheduled_at=$1", [slotAt(TOMORROW, "10:00")]);
    expect(owners.length).toBe(4);                 // never two jobs for one captain
  });

  it("3. two customers confirming the last free captain at the same moment: exactly one wins", async () => {
    for (let i = 0; i < 3; i++) expect((await book(await customer(), slotAt(TOMORROW, "14:00"))).status).toBe(201);
    const [a, b] = [await customer(), await customer()];
    const res = await Promise.all([book(a, slotAt(TOMORROW, "14:00")), book(b, slotAt(TOMORROW, "14:00"))]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(res.find((r) => r.status === 409)!.body.error.code).toBe("slot_full");
    const n = await one("SELECT count(*)::int n FROM orders WHERE scheduled_at=$1 AND status='scheduled'", [slotAt(TOMORROW, "14:00")]);
    expect(n.n).toBe(4);
  });

  it("staff give an appointment to a chosen captain: offline is fine, already booked then is not", async () => {
    const c = await customer(), c2 = await customer();
    const o = (await book(c, slotAt(TOMORROW, "18:00"))).body.order, other = (await book(c2, slotAt(TOMORROW, "18:00"))).body.order;
    const holder = async (id: string) => (await one("SELECT captain_id FROM orders WHERE id=$1", [id])).captain_id;
    const was = await holder(o.id), taken = await holder(other.id);
    const free = caps.find((k) => ![was, taken].includes(k.id))!;
    await free.api.ok("POST", "/captain/availability", { online: false });
    try {
      const l = await admin.ok("GET", `/admin/orders/${o.id}/captains`);
      const st = (id: string) => l.captains.find((x: any) => x.id === id);
      expect(st(was).blocked).toBe("current");
      expect(st(taken)).toMatchObject({ blocked: "booked", booking_no: other.order_no });
      expect(st(free.id).blocked).toBeNull();
      const no = await admin.post(`/admin/orders/${o.id}/reassign`, { captainId: taken });
      expect(no.body.error.code).toBe("captain_busy");
      expect(await holder(o.id)).toBe(was); // the refusal changed nothing
      expect(await one("SELECT 1 FROM captain_bookings WHERE order_id=$1 AND captain_id=$2", [o.id, was])).toBeTruthy();
      await admin.ok("POST", `/admin/orders/${o.id}/reassign`, { captainId: free.id });
      expect(await holder(o.id)).toBe(free.id);
      expect((await q("SELECT captain_id FROM captain_bookings WHERE order_id=$1", [o.id])).map((r: any) => r.captain_id)).toEqual([free.id]);
      // Automatic never hands it back to the captain it is being taken from.
      await admin.ok("POST", `/admin/orders/${o.id}/reassign`, { captainId: null });
      expect(await holder(o.id)).not.toBe(free.id);
    } finally {
      await free.api.ok("POST", "/captain/availability", { online: true, location: { ...near(300, 0), accuracy: 8 } });
      for (const [k, id] of [[c, o.id], [c2, other.id]] as const) await k.api.post(`/customer/orders/${id}/cancel`, { reason: "تجربة" });
    }
  });

  it("validates times: closed hours, admin blocks, reschedule and cancellation", async () => {
    const c = await customer();
    expect((await book(c, slotAt(TOMORROW, "22:00"))).body.error.code).toBe("slot_invalid");
    expect((await book(c, slotAt(TOMORROW, "10:10"))).body.error.code).toBe("slot_invalid");
    const block = await admin.ok("POST", "/admin/booking-blocks", { day: TOMORROW, startTime: "16:00", endTime: "17:00", reason: "صيانة" });
    expect((await slots(c)).slots.map((s: any) => s.time)).not.toContain("16:00");
    const grey = (await slots(c)).taken;
    expect(grey.find((s: any) => s.time === "16:00").why).toBe("closed");
    expect(grey.some((s: any) => s.time === "22:00")).toBe(false); // outside working hours isn't listed at all
    expect((await book(c, slotAt(TOMORROW, "16:00"))).body.error.code).toBe("slot_closed");
    await admin.ok("DELETE", `/admin/booking-blocks/${block.id}`);
    const whole = await admin.ok("POST", "/admin/booking-blocks", { day: TOMORROW, reason: "عطلة" });
    const off = await slots(c);
    expect(off.days).not.toContain(TOMORROW); expect(off.closedDays).toEqual([TOMORROW]);
    await admin.ok("DELETE", `/admin/booking-blocks/${whole.id}`);
    const o = (await book(c, slotAt(TOMORROW, "16:00"))).body.order;
    const moved = await c.api.ok("POST", `/customer/orders/${o.id}/reschedule`, { scheduledAt: slotAt(TOMORROW, "17:00") });
    expect(new Date(moved.scheduled_at).toISOString()).toBe(slotAt(TOMORROW, "17:00"));
    expect(moved.captain_id).toBe(o.captain_id);   // same captain kept when free
    const board = await admin.ok("GET", `/admin/availability?date=${TOMORROW}`);
    expect(board.slots.find((s: any) => s.time === "10:00").free).toBe(0);
    expect(board.captains.length).toBe(4);
    const cancelled = await c.api.ok("POST", `/customer/orders/${o.id}/cancel`, { reason: "تغيرت خطتي" });
    expect(cancelled.status).toBe("cancelled");
    expect(await one("SELECT 1 FROM captain_bookings WHERE order_id=$1", [o.id])).toBeNull();
  });

  it("staff can show a free time or day as full, and the nearest free time is suggested", async () => {
    const c = await customer(), DAY = baghdadDate(3), NEXT = baghdadDate(4);
    expect((await slots(c, DAY)).nearest).toBe(slotAt(DAY, (await slots(c, DAY)).slots[0].time));
    const part = await admin.ok("POST", "/admin/booking-blocks", { day: DAY, startTime: "16:00", endTime: "17:00", kind: "full" });
    const s = await slots(c, DAY);
    expect(s.slots.some((x: any) => x.time === "16:00")).toBe(false);
    expect(s.taken.find((x: any) => x.time === "16:00").why).toBe("full");
    const no = await book(c, slotAt(DAY, "16:00"));
    expect([no.status, no.body.error.code]).toEqual([409, "slot_full"]);
    // Closed wins where both cover a time.
    const shut = await admin.ok("POST", "/admin/booking-blocks", { day: DAY, startTime: "16:00", endTime: "16:30" });
    expect((await slots(c, DAY)).taken.find((x: any) => x.time === "16:00").why).toBe("closed");
    const whole = await admin.ok("POST", "/admin/booking-blocks", { day: DAY, kind: "full" });
    const full = await slots(c, DAY);
    expect(full.days).toContain(DAY); expect(full.fullDays).toEqual([DAY]); expect(full.date).toBe(DAY);
    expect(full.slots).toEqual([]);
    expect(full.nearest).toBe(slotAt(NEXT, (await slots(c, NEXT)).slots[0].time));
    expect((await book(c, slotAt(DAY, "12:00"))).body.error.code).toBe("slot_full");
    expect((await book(c, full.nearest)).status).toBe(201);
    for (const b of [part, shut, whole]) await admin.ok("DELETE", `/admin/booking-blocks/${b.id}`);
    expect((await slots(c, DAY)).fullDays).toEqual([]);
  });

  it("starts an appointment shortly before its time (captain gets it as the current job)", async () => {
    const c = await customer();
    const o = (await book(c, slotAt(TOMORROW, "18:00"))).body.order;
    await q("UPDATE orders SET scheduled_at = now() + interval '30 minutes' WHERE id=$1", [o.id]);
    await q("UPDATE captain_bookings SET during = tstzrange(now() + interval '30 minutes', now() + interval '80 minutes') WHERE order_id=$1", [o.id]);
    expect(await activateDueBookings()).toBeGreaterThanOrEqual(1);
    const now = await one("SELECT status, captain_id FROM orders WHERE id=$1", [o.id]);
    expect(now.status).toBe("accepted");
    expect((await one("SELECT count(*)::int n FROM notifications WHERE recipient_id=$1 AND kind='booking_start'", [now.captain_id])).n).toBe(1);
    await admin.ok("POST", `/admin/orders/${o.id}/cancel`, { reason: "نهاية الاختبار" });
  });
});

describe("dispatch, live tracking, schedule, photos", () => {
  it("4–6. captain accepts → customer sees accepted, on the way and the moving captain", async () => {
    const c = await customer();
    const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const offer = await waitFor(() => one("SELECT * FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]), 3000, "offer");
    const cap = caps.find((x) => x.id === offer.captain_id)!;
    const custSock = await socket(ctx.base, c.socketToken);
    custSock.emit("order:watch", o.id);
    await cap.api.ok("POST", `/captain/offers/${offer.id}/accept`);
    expect((await c.api.ok("GET", `/customer/orders/${o.id}`)).order.status).toBe("accepted");
    expect((await one("SELECT kind FROM captain_bookings WHERE order_id=$1", [o.id])).kind).toBe("on_demand");
    await cap.api.ok("POST", `/captain/orders/${o.id}/en-route`);
    await waitFor(() => custSock.events.find((x) => x.e === "order:update" && x.d.status === "en_route"), 3000, "en_route to customer");
    const p = near(150, 0);
    await cap.api.ok("POST", "/captain/location", { lat: p.lat, lng: p.lng, accuracy: 5 });
    const loc = await waitFor(() => custSock.events.find((x) => x.e === "captain:location" && x.d.order_id === o.id), 3000, "live location");
    expect(loc.d.lat).toBeCloseTo(p.lat, 5);
    expect(loc.d.distance_m).toBeGreaterThan(0);
    custSock.close();

    // 11. photos before / after, shown to the customer once washed, via signed links only
    await cap.api.ok("POST", `/captain/orders/${o.id}/arrive`);
    const jpg = new Blob([Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex")], { type: "image/jpeg" });
    const up = async (kind: string) => {
      const fd = new FormData(); fd.append("kind", kind); fd.append("file", jpg, `${kind}.jpg`);
      return fetch(`${ctx.base}/api/captain/orders/${o.id}/photos`, { method: "POST", headers: { authorization: `Bearer ${cap.api.token}` }, body: fd });
    };
    expect((await up("after")).status).toBe(409);   // "after" only once washing
    expect((await up("before")).status).toBe(201);
    await cap.api.ok("POST", `/captain/orders/${o.id}/start`);
    expect((await up("after")).status).toBe(201);
    expect((await c.api.ok("GET", `/customer/orders/${o.id}`)).photos).toEqual([]);  // not before the wash is done
    await cap.api.ok("POST", `/captain/orders/${o.id}/complete`);
    const done = await c.api.ok("GET", `/customer/orders/${o.id}`);
    expect(done.photos.map((x: any) => x.kind)).toEqual(["before", "after"]);
    expect((await fetch(`${ctx.base}${done.photos[0].url}`)).status).toBe(200);
    expect((await fetch(`${ctx.base}${done.photos[0].url.replace(/sig=.{4}/, "sig=AAAA")}`)).status).toBe(404);
    // the finished job frees the captain's time
    const b = await one("SELECT upper(during) <= now() + interval '1 second' AS freed FROM captain_bookings WHERE order_id=$1", [o.id]);
    expect(b.freed).toBe(true);
  });

  it("8–9. an unanswered offer expires, moves to the next captain, and the late accept is refused", async () => {
    const c = await customer();
    const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const first = await waitFor(() => one("SELECT * FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]), 3000, "offer");
    await q("UPDATE dispatch_offers SET expires_at = now() - interval '1 second' WHERE id=$1", [first.id]);
    await expireOffers(); await sweepSearching();
    const second = await waitFor(() => one("SELECT * FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id]), 3000, "next offer");
    expect(second.captain_id).not.toBe(first.captain_id);
    expect((await caps.find((x) => x.id === first.captain_id)!.api.post(`/captain/offers/${first.id}/accept`)).status).toBe(409);
    await caps.find((x) => x.id === second.captain_id)!.api.ok("POST", `/captain/offers/${second.id}/accept`);
    expect((await one("SELECT captain_id FROM orders WHERE id=$1", [o.id])).captain_id).toBe(second.captain_id);
    await admin.ok("POST", `/admin/orders/${o.id}/cancel`, { reason: "نهاية الاختبار" });
  });

  it("10. the captain's schedule lists their appointments by day", async () => {
    const owner = (await one("SELECT captain_id FROM orders WHERE scheduled_at=$1 AND status='scheduled' LIMIT 1", [slotAt(TOMORROW, "10:00")])).captain_id;
    const cap = caps.find((x) => x.id === owner)!;
    const week = await cap.api.ok("GET", `/captain/schedule?from=${baghdadDate(0)}&days=7`);
    const items = week.items.filter((i: any) => i.kind === "scheduled");
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items.some((i: any) => new Date(i.starts_at).toISOString() === slotAt(TOMORROW, "10:00"))).toBe(true);
    expect(items[0].service_name_ar).toBeTruthy();
    expect(week.hours).toBeTruthy();
  });
});

describe("zone pool and notifications", () => {
  it("12. zone pool: every zone captain sees the order, the first accept wins, the others lose it; switching back works", async () => {
    await admin.ok("PUT", "/admin/settings/dispatch", { mode: "zone_pool", offer_timeout_sec: 45 });
    const socks = await Promise.all(caps.map((k) => socket(ctx.base, k.socketToken)));
    const c = await customer();
    const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    for (const s of socks) await waitFor(() => s.events.find((x) => x.e === "pool:new" && x.d.order.id === o.id), 3000, "pool card");
    expect(await one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o.id])).toBeNull();
    expect((await caps[1].api.ok("GET", "/captain/pool")).map((x: any) => x.order.id)).toContain(o.id);
    const [r1, r2] = await Promise.all([caps[0].api.post(`/captain/pool/${o.id}/accept`), caps[1].api.post(`/captain/pool/${o.id}/accept`)]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    for (const s of socks) await waitFor(() => s.events.find((x) => x.e === "pool:gone" && x.d.order_id === o.id), 3000, "card removed");
    expect((await caps[2].api.ok("GET", "/captain/pool")).length).toBe(0);
    await admin.ok("POST", `/admin/orders/${o.id}/cancel`, { reason: "نهاية الاختبار" });

    // window runs out → nobody can take it from the list, it falls back to one-by-one offers
    const o2 = (await c.api.ok("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    await q("UPDATE orders SET pool_until = now() - interval '1 second' WHERE id=$1", [o2.id]);
    expect((await caps[2].api.post(`/captain/pool/${o2.id}/accept`)).body.error.code).toBe("offer_expired");
    await closeExpiredPools();
    expect(await waitFor(() => one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o2.id]), 3000, "fallback offer")).toBeTruthy();
    await admin.ok("POST", `/admin/orders/${o2.id}/cancel`, { reason: "نهاية الاختبار" });

    await admin.ok("PUT", "/admin/settings/dispatch", { mode: "nearest" });
    const o3 = (await c.api.ok("POST", "/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    await dispatchOrder(o3.id);
    expect(await one("SELECT 1 FROM dispatch_offers WHERE order_id=$1 AND status='pending'", [o3.id])).toBeTruthy();
    expect((await one("SELECT pool_until FROM orders WHERE id=$1", [o3.id])).pool_until).toBeNull();
    await admin.ok("POST", `/admin/orders/${o3.id}/cancel`, { reason: "نهاية الاختبار" });
    expect((await admin.put("/admin/settings/dispatch", { offer_timeout_sec: 3 })).status).toBe(400);
    socks.forEach((s) => s.close());
  });

  it("7. native push reaches a closed app: signed APNs request with the order tone", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const got: { headers: any; body: any }[] = [];
    const h2 = createH2();
    h2.on("stream", (stream, headers) => {
      let data = "";
      stream.on("data", (d) => { data += d; });
      stream.on("end", () => { got.push({ headers, body: JSON.parse(data) }); stream.respond({ ":status": 200 }); stream.end(); });
    });
    await new Promise<void>((r) => h2.listen(0, r));
    Object.assign(process.env, { APNS_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), APNS_KEY_ID: "KEY1234567", APNS_TEAM_ID: "TEAM123456",
      APNS_HOST: `http://127.0.0.1:${(h2.address() as AddressInfo).port}` });
    try {
      const token = "a".repeat(64);
      await caps[3].api.ok("POST", "/captain/push/native", { token, platform: "ios", app: "captain" });
      await setSetting("sounds", { enabled: true, new_order: "horn" });
      await notify({ to: { type: "captain", id: caps[3].id }, kind: "offer", title: "طلب غسيل جديد قريب منك", body: "غسيل خارجي", data: { order_id: "x" } });
      const r = await waitFor(() => got[0], 5000, "APNs request");
      expect(r.headers[":path"]).toBe(`/3/device/${token}`);
      expect(r.headers["apns-topic"]).toBe("iq.mrcar.captain");
      expect(r.headers["apns-priority"]).toBe("10");
      expect(r.body.aps.alert.title).toBe("طلب غسيل جديد قريب منك");
      expect(r.body.aps.sound).toBe("horn.wav");
      expect(r.body.order_id).toBe("x");
      const [h, p, sig] = String(r.headers.authorization).slice(7).split(".");
      expect(JSON.parse(Buffer.from(h, "base64url").toString()).kid).toBe("KEY1234567");
      expect(verify("sha256", Buffer.from(`${h}.${p}`), { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))).toBe(true);

      // An announcement from the control panel reaches the customer app on the phone too, with the normal sound.
      const cust = await loginCustomer(ctx.base, "زبون إعلان");
      const ctoken = "b".repeat(64);
      await cust.api.ok("POST", "/customer/push/native", { token: ctoken, platform: "ios", app: "customer" });
      const camp = await one("INSERT INTO notification_campaigns(audience, target_ids, title, body) VALUES ('customers', ARRAY[$1]::uuid[], 'خصم العيد', 'استخدم الكود XMAS') RETURNING id", [cust.id]);
      expect(await sendCampaign(camp.id)).toBe(1);
      const cr = await waitFor(() => got.find((g) => g.headers[":path"] === `/3/device/${ctoken}`), 5000, "campaign APNs request");
      expect(cr.headers["apns-topic"]).toBe("iq.mrcar.app");
      expect(cr.body.aps.alert).toEqual({ title: "خصم العيد", body: "استخدم الكود XMAS" });
      expect(cr.body.aps.sound).toBe("default");
      expect(cr.body.campaign_id).toBe(camp.id);
    } finally {
      for (const k of ["APNS_KEY", "APNS_KEY_ID", "APNS_TEAM_ID", "APNS_HOST"]) delete process.env[k];
      await setSetting("sounds", { new_order: "chime" });
      h2.close();
    }
  });

  it("13. the admin stops orders for right now; booking a later time keeps working", async () => {
    await admin.ok("PUT", "/admin/settings/orders", { instant_enabled: false, instant_off_ar: "الطلب الفوري متوقف لحد الساعة 6" });
    try {
      const cfg = await new Api(ctx.base).ok("GET", "/config");
      expect(cfg.instant).toMatchObject({ enabled: false, message_ar: "الطلب الفوري متوقف لحد الساعة 6" });
      const c = await customer();
      const now = await c.api.post("/customer/orders", { vehicleId: c.car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD });
      expect(now.status).toBe(422);
      expect(now.body.error).toMatchObject({ code: "instant_off", message: "الطلب الفوري متوقف لحد الساعة 6" });
      const later = await book(c, slotAt(baghdadDate(2), "15:00"));
      expect(later.status).toBe(201);
      expect(later.body.order.status).toBe("scheduled");
    } finally {
      await admin.ok("PUT", "/admin/settings/orders", { instant_enabled: true });
    }
    expect((await new Api(ctx.base).ok("GET", "/config")).instant.enabled).toBe(true);
  });
});
