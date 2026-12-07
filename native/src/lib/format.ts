import type { Locale } from "./settings";

const nf = (l: Locale) => new Intl.NumberFormat(l === "ar" ? "ar-IQ" : "en-US", { maximumFractionDigits: 0 });

/** Same as the website: Arabic digits and "د.ع" in Arabic. */
export function formatIQD(amount: number, locale: Locale): string {
  const n = nf(locale).format(amount);
  return locale === "ar" ? `${n} د.ع` : `${n} IQD`;
}
export const formatNumber = (n: number, locale: Locale) => nf(locale).format(n);
export function formatDate(d: string | Date, locale: Locale, withTime = false): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-IQ" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Asia/Baghdad",
  }).format(typeof d === "string" ? new Date(d) : d);
}
