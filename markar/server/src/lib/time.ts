import { config } from "../config.js";

/** Wall-clock parts in Asia/Baghdad (UTC+3, no DST). */
export function localParts(d = new Date()) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: config.tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false });
  const parts = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { y: +parts.year, m: +parts.month, d: +parts.day, hh: +parts.hour % 24, mm: +parts.minute, dow,
    date: `${parts.year}-${parts.month}-${parts.day}`, minutes: (+parts.hour % 24) * 60 + +parts.minute };
}

export type WeeklyHours = Record<string, [string, string][]> | null | undefined;

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };

/** True when `d` falls in one of the day's ranges (Baghdad time). Ranges may wrap past midnight ("20:00"-"02:00"). */
export function withinHours(hours: WeeklyHours, d = new Date()): boolean {
  if (!hours || Object.keys(hours).length === 0) return true;
  const p = localParts(d);
  const today = hours[String(p.dow)] ?? [];
  for (const [a, b] of today) {
    const s = toMin(a), e = toMin(b);
    if (e > s ? p.minutes >= s && p.minutes < e : p.minutes >= s) return true;
  }
  const yesterday = hours[String((p.dow + 6) % 7)] ?? [];
  for (const [a, b] of yesterday) {
    const s = toMin(a), e = toMin(b);
    if (e <= s && p.minutes < e) return true;
  }
  return false;
}

/** Start of a Baghdad calendar day/week/month as a UTC Date. Weeks start on Saturday (Iraqi work week). */
export function periodStart(kind: "day" | "week" | "month", d = new Date()): Date {
  const p = localParts(d);
  let start = Date.UTC(p.y, p.m - 1, p.d) - 3 * 3600_000; // Baghdad midnight in UTC
  if (kind === "week") start -= ((p.dow + 1) % 7) * 86400_000;
  if (kind === "month") start = Date.UTC(p.y, p.m - 1, 1) - 3 * 3600_000;
  return new Date(start);
}

export function addPeriod(kind: "day" | "week" | "month", d: Date, n: number): Date {
  if (kind === "day") return new Date(d.getTime() + n * 86400_000);
  if (kind === "week") return new Date(d.getTime() + n * 7 * 86400_000);
  const local = new Date(d.getTime() + 3 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + n, 1) - 3 * 3600_000);
}
