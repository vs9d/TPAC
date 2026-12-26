import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setAlertSenders } from "../src/services/alerts.js";
import { buildSummary, sendDailySummary, summaryAsked } from "../src/services/summary.js";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, one, q, resetCaptains, serviceId, setSetting, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
const sent: string[] = [];
// A day of its own, far from the other tests' orders. 2031-03-10 is a Monday.
const at = (t: string) => new Date(`2031-03-${t}:00+03:00`);
beforeAll(async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:test";
  setAlertSenders({ telegram: async (_c, html) => { sent.push(html); } });
  ctx = await startServer(); admin = (await adminLogin(ctx.base)).api;
  await resetCaptains();
  await setSetting("alerts", { telegram_enabled: true, telegram_chats: "777", summary_hour: 0, events: {} });
});
afterAll(async () => {
  await q("DELETE FROM daily_summaries WHERE day >= '2031-01-01'");
  await setSetting("alerts", { telegram_enabled: false, telegram_chats: "", summary_hour: 0, events: {} });
  setAlertSenders(null); delete process.env.TELEGRAM_BOT_TOKEN; await ctx.close();
});

describe("orders summary for staff", () => {
  it("adds up the day by Baghdad time and leaves out other days and unpaid orders", async () => {
    const c = await loginCustomer(ctx.base, "زبون الملخص");
    const car = await addVehicle(c.api, "sedan"), svc = await serviceId("full");
    const cap = (await one<{ id: string }>("INSERT INTO captains(phone, name, status) VALUES ('+9647709990001','كابتن الملخص','active') RETURNING id"))!.id;
    const order = async (set: string, params: unknown[]) => {
      const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: svc, ...BAGHDAD, paymentMethod: "cash" })).order;
      await c.api.ok("POST", `/customer/orders/${o.id}/cancel`, { reason: "تجربة" });
      await q(`UPDATE orders SET ${set} WHERE id=$1`, [o.id, ...params]);
    };
    const done = "status='closed', cancelled_at=NULL, captain_id=$2, total=$3, subtotal=20000, promo_discount=$4, commission=3000, payment_method=$5, created_at=$6, completed_at=$6, closed_at=$6";
    await order(done, [cap, 20000, 0, "cash", at("10T00:05")]);
    await order(done, [cap, 15000, 5000, "wallet", at("10T23:55")]);
    await order(done, [cap, 20000, 0, "cash", at("09T23:55")]); // the day before
    await order(done, [cap, 20000, 0, "cash", at("11T00:05")]); // the day after
    await order("created_at=$2, cancelled_at=$2", [at("10T12:00")]);
    await order("created_at=$2, cancelled_at=$2, payment_method='gateway', paid_at=NULL", [at("10T13:00")]);

    const s = await buildSummary("yesterday", at("11T00:30"));
    expect(s.title).toContain("الاثنين");
    for (const line of ["طلبات جديدة: 3", "غسلات مكتملة: 2", "ملغية: 1", "ما كملوا الدفع: 1", "المبيعات: 35,000 د.ع", "نقد: 20,000 د.ع (غسلة)", "من المحفظة: 15,000 د.ع (غسلة)",
      "حصة مركار: 6,000 د.ع", "خصومات: 5,000 د.ع", "اليوم اللي قبله: غسلة • 20,000 د.ع", "كابتن الملخص: غسلتين"]) expect(s.body).toContain(line);
    expect((await buildSummary("today", at("11T01:00"))).body).toContain("المبيعات: 20,000 د.ع");
    expect((await buildSummary("month", at("11T01:00"))).body).toContain("المبيعات: 75,000 د.ع");
    expect((await buildSummary("today", new Date("2031-06-01T12:00:00+03:00"))).body).toContain("غسلات مكتملة: 0"); // an empty day still reads fine
  });

  it("is sent once, at its hour, and not when switched off", async () => {
    expect(await sendDailySummary(at("11T23:59"))).toBe(false); // midnight report: not in the evening
    expect(await sendDailySummary(at("12T00:01"))).toBe(true);
    expect(await sendDailySummary(at("12T00:02"))).toBe(false);
    expect(sent.filter((x) => x.includes("ملخص يوم")).length).toBe(1);
    expect(sent.at(-1)).toContain("الثلاثاء");
    await setSetting("alerts", { summary_hour: 22 });
    expect(await sendDailySummary(at("12T21:59"))).toBe(false);
    await setSetting("alerts", { events: { daily_summary: { telegram: false, email: false } } });
    expect(await sendDailySummary(at("12T22:01"))).toBe(false);
    await setSetting("alerts", { events: {} });
    expect(await sendDailySummary(at("12T22:01"))).toBe(true);
    expect(sent.at(-1)).toContain("ملخص اليوم الأربعاء");
    const n = sent.length;
    await admin.ok("POST", "/admin/alerts/summary");
    expect(sent.length).toBe(n + 1);
  });

  it("understands what staff type", () => {
    for (const [t, p] of [["ملخص", "today"], ["الملخص", "today"], ["/today@mrcar_bot", "today"], ["ملخص أمس", "yesterday"], ["ملخص امس", "yesterday"], ["ملخص  الاسبوع", "week"], ["ملخص الشهر", "month"], ["/month", "month"], ["ملخص شنو؟", null], ["هلو", null]])
      expect(summaryAsked(t!)).toBe(p);
  });
});
