import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Locale = "ar" | "en";
const KEY = "markar.locale";

let current: Locale = (localStorage.getItem(KEY) as Locale) || "ar";

function apply(l: Locale) {
  document.documentElement.lang = l;
  document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
}
apply(current);

/** Bilingual string: Arabic first (default), English second. */
export const L = (ar: string, en: string) => (current === "ar" ? ar : en);
export const pick = <T extends Record<string, any>>(o: T | null | undefined, base: string): string =>
  o ? (current === "ar" ? o[`${base}_ar`] : o[`${base}_en`] ?? o[`${base}_ar`]) ?? "" : "";
export const isRtl = () => current === "ar";
export const locale = () => current;

const Ctx = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({ locale: current, setLocale: () => {} });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [l, setL] = useState<Locale>(current);
  useEffect(() => apply(l), [l]);
  const setLocale = (n: Locale) => { current = n; localStorage.setItem(KEY, n); apply(n); setL(n); };
  return <Ctx.Provider value={{ locale: l, setLocale }}><div key={l} style={{ display: "contents" }}>{children}</div></Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);

// ----------------------------------------------------------- formatting
export const money = (n: number | null | undefined) => `${Math.round(Number(n ?? 0)).toLocaleString("en")} ${L("د.ع", "IQD")}`;
export const num = (n: number | null | undefined) => Number(n ?? 0).toLocaleString("en");
export const km = (m: number | null | undefined) => (m == null ? "—" : m < 1000 ? `${Math.round(m)} ${L("م", "m")}` : `${(m / 1000).toFixed(1)} ${L("كم", "km")}`);
export const mins = (s: number | null | undefined) => (s == null ? "—" : s < 60 ? L("أقل من دقيقة", "< 1 min") : `${Math.round(s / 60)} ${L("دقيقة", "min")}`);

const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(current === "ar" ? "ar-IQ-u-nu-latn" : "en-GB", { timeZone: "Asia/Baghdad", ...o });
export const date = (d: string | Date | null | undefined) => (d ? dtf({ day: "numeric", month: "short", year: "numeric" }).format(new Date(d)) : "—");
export const time = (d: string | Date | null | undefined) => (d ? dtf({ hour: "numeric", minute: "2-digit" }).format(new Date(d)) : "—");
export const dateTime = (d: string | Date | null | undefined) => (d ? dtf({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(d)) : "—");

export function ago(d: string | Date | null | undefined, now = Date.now()) {
  if (!d) return "—";
  const s = Math.max(0, Math.round((now - new Date(d).getTime()) / 1000));
  if (s < 10) return L("الآن", "just now");
  if (s < 60) return L(`قبل ${s} ث`, `${s}s ago`);
  const m = Math.round(s / 60);
  if (m < 60) return L(`قبل ${m} د`, `${m}m ago`);
  const h = Math.round(m / 60);
  if (h < 24) return L(`قبل ${h} س`, `${h}h ago`);
  return date(d);
}
