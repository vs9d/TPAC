import { one, q } from "../db/pool.js";
import { getSettings } from "../lib/settings.js";
import { addPeriod, localParts, periodStart } from "../lib/time.js";
import { alertBlockedBy, forwardAlert } from "./alerts.js";

/*
 * The orders summary for staff: sent once a day, or asked for in Telegram («ملخص», /today, /week, …).
 * Early hours (before 6am) report the day that just ended; later hours report today so far.
 */
export type SummaryPeriod = "today" | "yesterday" | "week" | "month";
const iqd = (n: number) => `${Number(n).toLocaleString("en")} د.ع`;
const washes = (n: number) => (n === 1 ? "غسلة" : n === 2 ? "غسلتين" : n <= 10 ? `${n} غسلات` : `${n} غسلة`);
const METHOD: Record<string, string> = { cash: "نقد", wallet: "من المحفظة", gateway: "دفع إلكتروني", company: "على حساب الشركات" };

export async function buildSummary(period: SummaryPeriod, now = new Date()): Promise<{ title: string; body: string }> {
  const today = periodStart("day", now);
  const from = period === "today" ? today : period === "yesterday" ? addPeriod("day", today, -1) : periodStart(period, now);
  const to = period === "yesterday" ? today : now;
  const range = [from, to];
  const [o, sales, subs, people, captains, live, next, before] = await Promise.all([
    // Someone who left the payment page never really ordered: counted on its own.
    one(`WITH x AS (SELECT *, (payment_method='gateway' AND paid_at IS NULL) AS unpaid FROM orders)
         SELECT count(*) FILTER (WHERE created_at >= $1 AND created_at < $2 AND NOT unpaid)::int AS placed,
                count(*) FILTER (WHERE cancelled_at >= $1 AND cancelled_at < $2 AND status='cancelled' AND NOT unpaid)::int AS cancelled,
                count(*) FILTER (WHERE cancelled_at >= $1 AND cancelled_at < $2 AND status='cancelled' AND unpaid)::int AS unpaid,
                count(*) FILTER (WHERE rated_at >= $1 AND rated_at < $2)::int AS ratings,
                avg(rating) FILTER (WHERE rated_at >= $1 AND rated_at < $2)::numeric(3,1) AS rating,
                count(*) FILTER (WHERE rated_at >= $1 AND rated_at < $2 AND rating <= 2)::int AS low
           FROM x WHERE created_at < $2`, range),
    q(`SELECT payment_method, count(*)::int AS n, COALESCE(sum(total - refunded_amount),0)::bigint AS sales, COALESCE(sum(commission),0)::bigint AS commission,
              COALESCE(sum(promo_discount + tier_discount + points_discount + company_discount),0)::bigint AS off
         FROM orders WHERE completed_at >= $1 AND completed_at < $2 AND status IN ('completed','closed') GROUP BY 1 ORDER BY 3 DESC`, range),
    one(`SELECT count(*)::int AS n, COALESCE(sum((plan_snapshot->>'price')::bigint),0)::bigint AS total FROM customer_subscriptions WHERE source IN ('purchase','renewal') AND created_at >= $1 AND created_at < $2`, range),
    one("SELECT count(*)::int AS n FROM users WHERE created_at >= $1 AND created_at < $2 AND status <> 'deleted'", range),
    q(`SELECT c.name, count(*)::int AS n FROM orders o JOIN captains c ON c.id=o.captain_id
        WHERE o.completed_at >= $1 AND o.completed_at < $2 AND o.status IN ('completed','closed') GROUP BY c.id, c.name ORDER BY n DESC, c.name LIMIT 5`, range),
    one(`SELECT count(*) FILTER (WHERE status IN ('accepted','en_route','arrived','washing'))::int AS active,
                count(*) FILTER (WHERE status IN ('received','searching','no_captain'))::int AS waiting,
                (SELECT count(*)::int FROM cashbacks WHERE status='ready') AS cashback FROM orders
          WHERE status IN ('accepted','en_route','arrived','washing','received','searching','no_captain')`),
    // Bookings ahead: the rest of today plus tomorrow in a report on «today», only today in one on the day that ended.
    one(`SELECT count(*)::int AS n, min(scheduled_at) AS first FROM orders WHERE status='scheduled' AND scheduled_at >= $1 AND scheduled_at < $2`,
      period === "yesterday" ? [today, addPeriod("day", today, 1)] : [addPeriod("day", today, 1), addPeriod("day", today, 2)]),
    period === "yesterday" ? one(`SELECT count(*)::int AS n, COALESCE(sum(total - refunded_amount),0)::bigint AS sales FROM orders
       WHERE completed_at >= $1 AND completed_at < $2 AND status IN ('completed','closed')`, [addPeriod("day", from, -1), from]) : null,
  ]);
  const sum = (k: string) => sales.reduce((a, r) => a + Number(r[k]), 0);
  const fmt = (d: Date, opt: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", ...opt }).format(d);
  const day = fmt(from, { weekday: "long", day: "numeric", month: "long" });
  const title = period === "week" ? `ملخص الأسبوع (من ${day})` : period === "month" ? `ملخص شهر ${fmt(from, { month: "long" })}` : `ملخص ${period === "today" ? "اليوم" : "يوم"} ${day}`;

  const L: string[] = ["", `🆕 طلبات جديدة: ${o.placed}`, `✅ غسلات مكتملة: ${sum("n")}`];
  if (o.cancelled) L.push(`❌ ملغية: ${o.cancelled}`);
  if (o.unpaid) L.push(`💳 ما كملوا الدفع: ${o.unpaid}`);
  L.push("", `💰 المبيعات: ${iqd(sum("sales"))}`);
  for (const r of sales) if (METHOD[r.payment_method]) L.push(`   • ${METHOD[r.payment_method]}: ${iqd(r.sales)} (${washes(r.n)})`);
  for (const [m, name] of [["subscription", "من الاشتراكات"], ["credit", "غسلات مجانية"]] as const) {
    const r = sales.find((x) => x.payment_method === m);
    if (r) L.push(`   • ${name}: ${r.n}`);
  }
  if (sum("commission")) L.push(`🏦 حصة مركار: ${iqd(sum("commission"))}`);
  if (sum("off")) L.push(`🏷️ خصومات: ${iqd(sum("off"))}`);
  if (subs.n) L.push(`🎫 اشتراكات مباعة: ${subs.n} بـ ${iqd(subs.total)}`);
  if (before) L.push(`📈 اليوم اللي قبله: ${washes(before.n)} • ${iqd(before.sales)}`);
  L.push("", `👥 زبائن جدد: ${people.n}`);
  if (o.ratings) L.push(`⭐ التقييم: ${Number(o.rating)} من ${o.ratings === 1 ? "تقييم واحد" : o.ratings === 2 ? "تقييمين" : `${o.ratings} ${o.ratings <= 10 ? "تقييمات" : "تقييم"}`}${o.low ? ` (${o.low} ضعيف)` : ""}`);
  if (captains.length) L.push("", "🧼 الكباتن:", ...captains.map((c) => `   • ${c.name}: ${washes(c.n)}`));

  const open: string[] = [];
  if (live.waiting) open.push(`⏳ بانتظار كابتن: ${live.waiting}`);
  if (live.active) open.push(`🚗 شغّالة هسه: ${live.active}`);
  if (next.n) open.push(`📅 حجوزات ${period === "yesterday" ? "اليوم" : "باچر"}: ${next.n}، أولها ${fmt(new Date(next.first), { hour: "numeric", minute: "2-digit" })}`);
  if (live.cashback) open.push(`💸 كاش باك ينتظر تأكيدك: ${live.cashback}`);
  if (open.length) L.push("", ...open);
  return { title, body: L.join("\n") };
}

/** Sends the day's summary once, in the hours after the set time (so a restart then doesn't lose it). */
export async function sendDailySummary(now = new Date()) {
  const hour = (await getSettings()).alerts?.summary_hour ?? 0;
  const p = localParts(now);
  if (p.hh < hour || p.hh >= (hour < 6 ? hour + 6 : 24)) return false;
  if ((await alertBlockedBy("daily_summary", "telegram")) && (await alertBlockedBy("daily_summary", "email"))) return false;
  const period = hour < 6 ? "yesterday" as const : "today" as const;
  const day = localParts(period === "today" ? now : new Date(now.getTime() - 86400_000)).date;
  const s = await buildSummary(period, now);
  if (!(await one("INSERT INTO daily_summaries(day) VALUES ($1) ON CONFLICT DO NOTHING RETURNING day", [day]))) return false;
  await forwardAlert("daily_summary", s.title, s.body, { url: "/admin/orders" });
  return true;
}

const WORDS: [RegExp, SummaryPeriod][] = [[/^(\/yesterday|(ال)?ملخص (ال)?[أا]مس|(ال)?ملخص البارح[ةه])$/, "yesterday"], [/^(\/week|(ال)?ملخص (ال)?[أا]سبوع)$/, "week"],
  [/^(\/month|(ال)?ملخص (ال)?شهر)$/, "month"], [/^(\/today|\/summary|(ال)?ملخص( اليوم)?)$/, "today"]];
/** Which summary a Telegram message asks for, if any. */
export function summaryAsked(text: string): SummaryPeriod | null {
  const t = text.trim().replace(/^(\/[a-z]+)@\w+/i, "$1").replace(/\s+/g, " ").toLowerCase();
  return WORDS.find(([re]) => re.test(t))?.[1] ?? null;
}
export const SUMMARY_COMMANDS = [{ command: "today", description: "ملخص اليوم لحد هسه" }, { command: "yesterday", description: "ملخص أمس" },
  { command: "week", description: "ملخص هذا الأسبوع" }, { command: "month", description: "ملخص هذا الشهر" }];
