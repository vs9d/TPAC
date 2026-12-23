import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkCaptainRejects, retryAlerts, setAlertSenders } from "../src/services/alerts.js";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, one, onlineCaptain, q, resetCaptains, serviceId, setSetting, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx;
let admin: Api;
const tg: { chat: string; html: string }[] = [];
const mail: { to: string[]; subject: string; text: string }[] = [];

beforeAll(async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:test"; process.env.GMAIL_USER = "mrcar.alerts@gmail.com"; process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";
  setAlertSenders({ telegram: async (chat, html) => { tg.push({ chat, html }); }, email: async (to, subject, _h, text) => { mail.push({ to, subject, text }); } });
  ctx = await startServer(); admin = (await adminLogin(ctx.base)).api;
  await setSetting("alerts", { telegram_enabled: true, telegram_chats: "111222333, -100444555", email_enabled: true, email_to: "boss@mrcar.iq", events: {} });
});
afterAll(async () => {
  await setSetting("alerts", { telegram_enabled: false, telegram_chats: "", email_enabled: false, email_to: "", events: {} });
  setAlertSenders(null);
  delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.GMAIL_USER; delete process.env.GMAIL_APP_PASSWORD;
  await ctx.close();
});
const sentTg = (text: string) => tg.filter((m) => m.html.includes(text));

describe("staff alerts on Telegram and email", () => {
  it("sends order and captain events as they happen, to every chat", async () => {
    await resetCaptains();
    const cap = await onlineCaptain(ctx.base, admin, "كابتن التنبيه", near(150, 0).lat, near(150, 0).lng);
    await waitFor(() => sentTg("كابتن التنبيه صار متاح").length === 2 || null, 3000, "online alert to both chats");
    const c = await loginCustomer(ctx.base, "زبون التنبيه");
    const car = await addVehicle(c.api);
    const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const m = await waitFor(() => sentTg(`طلب جديد ${o.order_no}`)[0], 3000, "new order alert");
    expect(m.html).toContain(`/admin/orders/${o.id}`);
    // A new order is Telegram-only by default: no email.
    expect(mail.some((x) => x.subject.includes(o.order_no))).toBe(false);
    const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
    await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
    await cap.api.ok("POST", `/captain/orders/${o.id}/en-route`);
    await waitFor(() => sentTg(`توجه للزبون — ${o.order_no}`).length || null, 3000, "en route alert");
    await c.api.post(`/customer/orders/${o.id}/cancel`, { reason: "تجربة" });
    await admin.post(`/admin/orders/${o.id}/cancel`, { reason: "تجربة التنبيهات" });
  });

  it("announces a booking for later on Telegram («حجز جديد»)", async () => {
    await setSetting("booking", { enabled: true, days_ahead: 7, slot_min: 30, lead_min: 60, buffer_min: 15, start_lead_min: 45, break_from: "", break_to: "",
      hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["08:00", "20:00"]]])) });
    await resetCaptains();
    await onlineCaptain(ctx.base, admin, "كابتن الحجز", near(150, 0).lat, near(150, 0).lng);
    const c = await loginCustomer(ctx.base, "زبون الحجز");
    const car = await addVehicle(c.api);
    const day = new Date(Date.now() + 3 * 3600_000 + 86400_000).toISOString().slice(0, 10);
    const r = await c.api.req("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD,
      scheduledAt: new Date(`${day}T10:00:00+03:00`).toISOString() });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const o = r.body.order;
    expect(o.status).toBe("scheduled");
    const m = await waitFor(() => sentTg(`حجز جديد ${o.order_no}`)[0], 3000, "booking alert");
    expect(m.html).toContain(`/admin/orders/${o.id}`);
  });

  it("tries again when Telegram fails, once per chat, and the order page says what happened", async () => {
    await resetCaptains();
    const c = await loginCustomer(ctx.base, "زبون الإعادة");
    const car = await addVehicle(c.api);
    const place = async () => (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const alerts = async (id: string) => (await admin.ok("GET", `/admin/orders/${id}`)).alerts;
    const ok = async (chat: string, html: string) => { tg.push({ chat, html }); };
    let o: any;
    try {
      setAlertSenders({ telegram: async (chat, html) => { if (chat === "111222333") throw new Error("Telegram 502: Bad Gateway"); await ok(chat, html); } });
      o = await place();
      const bad = await waitFor(async () => (await alerts(o.id)).items.find((x: any) => x.kind === "order_new" && x.reason), 3000, "logged failure");
      expect(bad).toMatchObject({ status: "pending", attempts: 1, channel: "telegram" });
      expect(bad.reason).toContain("502");
      expect(await retryAlerts()).toBe(0); // not before its time
    } finally { setAlertSenders({ telegram: ok }); }
    await q("UPDATE alert_deliveries SET next_at=now() WHERE order_id=$1 AND status='pending'", [o.id]);
    await Promise.all([retryAlerts(), retryAlerts()]);
    const got = sentTg(`طلب جديد ${o.order_no}`).map((m) => m.chat).sort();
    expect(got).toEqual(["-100444555", "111222333"]);
    expect((await alerts(o.id)).items.filter((x: any) => x.kind === "order_new").map((x: any) => x.status)).toEqual(["sent", "sent"]);
    await c.api.post(`/customer/orders/${o.id}/cancel`, { reason: "تجربة" });

    // Switched off: nothing is sent, and the page says that is why.
    await setSetting("alerts", { events: { order_new: { telegram: false, email: false } } });
    const o2 = await place();
    const off = await waitFor(async () => (await alerts(o2.id)).items.find((x: any) => x.kind === "order_new"), 3000, "logged skip");
    expect(off).toMatchObject({ status: "skipped", reason: "event_off" });
    expect((await alerts(o2.id)).now).toBe("event_off");
    await c.api.post(`/customer/orders/${o2.id}/cancel`, { reason: "تجربة" });
    await setSetting("alerts", { events: {} });

    // Given up after the last try.
    await q("UPDATE alert_deliveries SET status='pending', attempts=5, next_at=now() WHERE id=(SELECT max(id) FROM alert_deliveries WHERE order_id=$1 AND status='sent')", [o.id]);
    setAlertSenders({ telegram: async () => { throw new Error("chat not found"); } });
    await retryAlerts();
    setAlertSenders({ telegram: ok });
    expect((await alerts(o.id)).items.some((x: any) => x.status === "failed")).toBe(true);
  });

  it("follows the per-event switches and emails what's switched on", async () => {
    await setSetting("alerts", { events: { order_new: { telegram: false, email: true } } });
    const c = await loginCustomer(ctx.base);
    const car = await addVehicle(c.api);
    const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "cash", ...BAGHDAD })).order;
    const e = await waitFor(() => mail.find((x) => x.subject.includes(o.order_no)), 3000, "email");
    expect(e.to).toEqual(["boss@mrcar.iq"]);
    expect(sentTg(o.order_no).length).toBe(0);
    await c.api.post(`/customer/orders/${o.id}/cancel`, { reason: "تجربة" });
    await setSetting("alerts", { events: {} });
  });

  it("warns once when a captain keeps declining", async () => {
    await resetCaptains();
    const cap = await onlineCaptain(ctx.base, admin, "كابتن الرفض", near(150, 0).lat, near(150, 0).lng);
    const id = (await one("SELECT id FROM captains WHERE name='كابتن الرفض' ORDER BY created_at DESC LIMIT 1")).id;
    const orders = await q("SELECT id FROM orders ORDER BY created_at DESC LIMIT 3");
    for (let i = 0; i < 3; i++) await q("INSERT INTO dispatch_offers(order_id, captain_id, attempt, round, distance_m, status, expires_at, responded_at, decline_reason) VALUES ($1,$2,99,$3,100,'declined',now(),now(),'busy')", [orders[0].id, id, 90 + i]);
    await checkCaptainRejects(id);
    await checkCaptainRejects(id);
    await waitFor(() => sentTg("كابتن الرفض رفض 3 طلبات").length === 2 || null, 3000, "rejects alert");
    expect((await one("SELECT count(*)::int c FROM notifications WHERE kind='captain_rejects' AND data->>'captain_id'=$1", [id])).c).toBe(1);
    await cap.api.post("/captain/availability", { online: false });
    await waitFor(() => sentTg("كابتن الرفض طفّى").length === 2 || null, 3000, "offline alert");
  });

  it("lets staff check the setup, send a test, and refuses bad addresses", async () => {
    const st = await admin.ok("GET", "/admin/alerts/status");
    expect(st.configured).toEqual({ telegram: true, email: true });
    expect(st.events.some((e: any) => e.key === "captain_offline")).toBe(true);
    const before = tg.length;
    await admin.ok("POST", "/admin/alerts/test", { channel: "telegram" });
    expect(tg.length).toBe(before + 2);
    expect((await admin.put("/admin/settings/alerts", { email_to: "not-an-email" })).status).toBe(400);
    expect((await admin.put("/admin/settings/alerts", { telegram_chats: "abc" })).status).toBe(400);
    // Without the bot token nothing is sent and the test says why.
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect((await admin.post("/admin/alerts/test", { channel: "telegram" })).status).toBe(400);
    process.env.TELEGRAM_BOT_TOKEN = "123:test";
  });
});
