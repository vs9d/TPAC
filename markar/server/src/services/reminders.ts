import { one, pool, q, type Db } from "../db/pool.js";
import { getSettings, type Settings } from "../lib/settings.js";
import { notify } from "./notify.js";

/**
 * Smart wash reminder. Each customer's rhythm is learned from the days they had a wash (the median gap
 * between their recent washes, kept between the business's min and max); with fewer than two washes the
 * business's default applies. Once that many days have passed since the last wash, and nothing is booked
 * or running, they get one reminder for that wash, at a decent hour, with a link that rebooks it.
 */
export type Rhythm = { intervalDays: number; learned: boolean; daysSince: number; lastOrderId: string };
type Cfg = NonNullable<Settings["reminders"]>;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Gaps (in days) between consecutive wash days, newest first; several cars on one day count once. */
export function learnInterval(washDays: Date[], cfg: Pick<Cfg, "default_days" | "min_days" | "max_days">) {
  const days = [...new Set(washDays.map((d) => Math.floor(d.getTime() / 86_400_000)))].sort((a, b) => b - a).slice(0, 7);
  const gaps = days.slice(1).map((d, i) => days[i] - d).filter((g) => g >= 1);
  if (!gaps.length) return { intervalDays: clamp(Math.round(cfg.default_days), cfg.min_days, cfg.max_days), learned: false };
  return { intervalDays: clamp(Math.round(median(gaps)), cfg.min_days, cfg.max_days), learned: true };
}

export async function washRhythm(userId: string, cfg: Cfg, db: Db = pool): Promise<Rhythm | null> {
  const rows = await q<{ id: string; completed_at: Date }>(
    `SELECT id, completed_at FROM orders WHERE user_id=$1 AND status='closed' AND completed_at IS NOT NULL AND company_id IS NULL
      ORDER BY completed_at DESC LIMIT 20`, [userId], db);
  if (!rows.length) return null;
  const { intervalDays, learned } = learnInterval(rows.map((r) => new Date(r.completed_at)), cfg);
  const daysSince = Math.floor((Date.now() - new Date(rows[0].completed_at).getTime()) / 86_400_000);
  return { intervalDays, learned, daysSince, lastOrderId: rows[0].id };
}

const hasOpenOrder = async (userId: string, db: Db = pool) =>
  !!(await one("SELECT 1 FROM orders WHERE user_id=$1 AND status NOT IN ('closed','cancelled') LIMIT 1", [userId], db));

/** For the home screen: the reminder card while it's time to wash again (whether or not the push went out). */
export async function homeReminder(userId: string): Promise<null | { days: number; interval: number; orderId: string }> {
  const cfg = (await getSettings()).reminders;
  if (!cfg?.enabled) return null;
  const u = await one<{ wash_reminders: boolean }>("SELECT wash_reminders FROM users WHERE id=$1", [userId]);
  if (!u?.wash_reminders) return null;
  const r = await washRhythm(userId, cfg);
  if (!r || r.daysSince < r.intervalDays || await hasOpenOrder(userId)) return null;
  return { days: r.daysSince, interval: r.intervalDays, orderId: r.lastOrderId };
}

const fill = (t: string, days: number, car: string) => t.replace(/\{days\}/g, String(days)).replace(/\{car\}/g, car).trim();

/** Baghdad local hour (UTC+3, no daylight saving). */
const baghdadHour = (d = new Date()) => (d.getUTCHours() + 3) % 24;

/** Background job: sends the reminders that are due. Returns how many went out. */
export async function sendWashReminders(now = new Date()): Promise<number> {
  const cfg = (await getSettings()).reminders;
  if (!cfg?.enabled) return 0;
  const h = baghdadHour(now);
  if (h < cfg.hour_from || h >= cfg.hour_to) return 0;
  // Customers whose last wash is at least min_days old, who haven't had a reminder for it and have nothing open.
  const due = await q<{ user_id: string; locale: string; vehicle_snapshot: any }>(
    `WITH last AS (
       SELECT DISTINCT ON (o.user_id) o.user_id, o.id, o.completed_at, o.vehicle_snapshot
         FROM orders o WHERE o.status='closed' AND o.completed_at IS NOT NULL AND o.company_id IS NULL
        ORDER BY o.user_id, o.completed_at DESC)
     SELECT last.user_id, u.locale, last.vehicle_snapshot FROM last JOIN users u ON u.id=last.user_id
      WHERE u.wash_reminders AND u.deleted_at IS NULL AND u.status='active'
        AND last.completed_at < now() - make_interval(days => $1)
        AND NOT EXISTS (SELECT 1 FROM wash_reminders r WHERE r.user_id=last.user_id AND r.last_order_id=last.id)
        AND NOT EXISTS (SELECT 1 FROM orders x WHERE x.user_id=last.user_id AND x.status NOT IN ('closed','cancelled'))
      LIMIT 300`, [Math.max(1, Math.trunc(cfg.min_days))]);
  let sent = 0;
  for (const d of due) {
    const r = await washRhythm(d.user_id, cfg);
    if (!r || r.daysSince < r.intervalDays) continue;
    const ins = await one<{ id: string }>(
      `INSERT INTO wash_reminders(user_id, last_order_id, interval_days, days_since, learned) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_id, last_order_id) DO NOTHING RETURNING id`, [d.user_id, r.lastOrderId, r.intervalDays, r.daysSince, r.learned]);
    if (!ins) continue;
    const en = d.locale === "en";
    const car = [d.vehicle_snapshot?.make, d.vehicle_snapshot?.model].filter(Boolean).join(" ");
    await notify({ to: { type: "customer", id: d.user_id }, kind: "wash_reminder",
      title: fill(en ? cfg.title_en : cfg.title_ar, r.daysSince, car), body: fill(en ? cfg.body_en : cfg.body_ar, r.daysSince, car),
      data: { url: `/rebook/${r.lastOrderId}`, order_id: r.lastOrderId, reminder_id: ins.id } }).catch(() => {});
    sent++;
  }
  return sent;
}

/** Admin: how the reminders are doing over the last `days` days (a booking within 7 days of a reminder counts). */
export async function reminderStats(days = 30) {
  const r = await one<any>(
    `SELECT count(*)::int AS sent, count(opened_at)::int AS opened, count(*) FILTER (WHERE learned)::int AS learned,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id=r.user_id AND o.created_at >= r.sent_at
                                            AND o.created_at < r.sent_at + interval '7 days' AND o.status <> 'cancelled'))::int AS booked,
            COALESCE(round(avg(interval_days))::int, 0) AS avg_interval
       FROM wash_reminders r WHERE sent_at > now() - make_interval(days => $1)`, [days]);
  return { days, ...r };
}
