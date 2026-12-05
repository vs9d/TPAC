/** Express-delivery orders that still need work — shared by the server and the admin's browser. */

export const OPEN_STATUSES = ["received", "confirmed", "preparing", "printing", "quality_check", "packaging", "ready_to_ship"] as const;

export interface UrgentSettings {
  /** remind the team about open express orders */
  enabled: boolean;
  /** how often (minutes) */
  every_minutes: number;
  /** no phone reminders between midnight and 8am Baghdad time */
  quiet_night: boolean;
}

export const EVERY_CHOICES = [5, 10, 15, 30, 60, 120, 240] as const;
export const DEFAULT_URGENT: UrgentSettings = { enabled: true, every_minutes: 240, quiet_night: true };

export const normalizeUrgent = (v: Partial<UrgentSettings> | null | undefined): UrgentSettings => ({
  enabled: v?.enabled ?? DEFAULT_URGENT.enabled,
  every_minutes: (EVERY_CHOICES as readonly number[]).includes(Number(v?.every_minutes)) ? Number(v!.every_minutes) : DEFAULT_URGENT.every_minutes,
  quiet_night: v?.quiet_night ?? DEFAULT_URGENT.quiet_night,
});

export const baghdadHour = (now = Date.now()) => (new Date(now).getUTCHours() + 3) % 24;
export const isQuietHour = (s: UrgentSettings, now = Date.now()) => s.quiet_night && baghdadHour(now) < 8;

export interface UrgentOrder { id: string; order_number: string; customer_name: string; status: string; created_at: string; governorate: string; total: number }

/** "من ٣ ساعات" / "3h ago" */
export function ageText(iso: string, locale: "ar" | "en", now = Date.now()) {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  const rtf = new Intl.RelativeTimeFormat(locale === "ar" ? "ar-IQ" : "en", { numeric: "auto", style: "short" });
  if (min < 60) return rtf.format(-min, "minute");
  if (min < 48 * 60) return rtf.format(-Math.round(min / 60), "hour");
  return rtf.format(-Math.round(min / 1440), "day");
}
