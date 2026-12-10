import { L, locale } from "./i18n";

const TZ = "Asia/Baghdad";
export const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale() === "ar" ? "ar-IQ" : "en-GB", { timeZone: TZ, ...o });
export const localDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** «اليوم» / «غداً» / weekday for a YYYY-MM-DD in Baghdad. */
export function dayName(day: string) {
  const today = localDay(new Date());
  const tomorrow = localDay(new Date(Date.now() + 86400_000));
  if (day === today) return L("اليوم", "Today");
  if (day === tomorrow) return L("غداً", "Tomorrow");
  return fmt({ weekday: "long" }).format(new Date(`${day}T12:00:00+03:00`));
}
export const dayNum = (day: string) => fmt({ day: "numeric" }).format(new Date(`${day}T12:00:00+03:00`));
export const monthName = (day: string) => fmt({ month: "short" }).format(new Date(`${day}T12:00:00+03:00`));
export const clock = (iso: string) => fmt({ hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** "الخميس 12 كانون الأول • 10:00 ص" */
export function slotLabel(iso: string) {
  const day = localDay(new Date(iso));
  return `${dayName(day)} ${fmt({ day: "numeric", month: "long" }).format(new Date(iso))} • ${clock(iso)}`;
}

/** Time until an appointment, in words ("بعد 3 ساعات"). */
export function countdown(iso: string, now = Date.now()) {
  const m = Math.round((new Date(iso).getTime() - now) / 60000);
  if (m <= 0) return L("الآن", "now");
  if (m < 60) return L(`بعد ${m} دقيقة`, `in ${m} min`);
  const h = Math.round(m / 60);
  if (h < 24) return L(`بعد ${h} ساعة`, `in ${h} h`);
  const d = Math.round(h / 24);
  return L(d === 1 ? "بعد يوم" : `بعد ${d} أيام`, d === 1 ? "in 1 day" : `in ${d} days`);
}

