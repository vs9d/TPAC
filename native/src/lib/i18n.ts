import ar from "@site/i18n/dictionaries/ar";
import en from "@site/i18n/dictionaries/en";
import { appAr, appEn } from "./strings";
import { useSettings, type Locale } from "./settings";

/** The website's own texts (thetpac.com), plus the app's extra ones under `app`. */
const dicts = { ar: { ...ar, app: appAr }, en: { ...en, app: appEn } };
export type Dict = (typeof dicts)["ar"];

export function useI18n() {
  const locale = useSettings((s) => s.locale);
  return { locale, t: dicts[locale] as Dict, isAr: locale === "ar", dir: locale === "ar" ? "rtl" : "ltr" } as const;
}
export const dictFor = (l: Locale): Dict => dicts[l] as Dict;

/** "باقي {n} فقط" + {n: 3} */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** Row field in the current language, falling back to Arabic: loc(product, "name") → name_ar / name_en */
export function loc(row: Record<string, unknown> | null | undefined, field: string, locale: Locale): string {
  if (!row) return "";
  const v = row[`${field}_${locale}`] ?? row[`${field}_ar`];
  return typeof v === "string" ? v : "";
}
