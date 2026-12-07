import { create } from "zustand";
import { I18nManager } from "react-native";
import { getLocales } from "expo-localization";
import { kv } from "./storage";

export type Locale = "ar" | "en";
export type ThemePref = "system" | "light" | "dark";

interface Settings {
  locale: Locale;
  theme: ThemePref;
  ready: boolean;
  setLocale: (l: Locale) => void;
  setTheme: (t: ThemePref) => void;
  load: () => Promise<void>;
}

const KEY = "tpac:settings";
// Arabic first; English only when the phone itself is in English and nothing was chosen yet
const deviceLocale = (): Locale => (getLocales()[0]?.languageCode === "en" ? "en" : "ar");

/**
 * Language and appearance. The layout direction switches at once (the root view's `direction`);
 * the system direction (back swipe, native headers) follows from the next launch.
 */
export const useSettings = create<Settings>()((set, get) => ({
  locale: "ar",
  theme: "system",
  ready: false,
  setLocale: (locale) => {
    set({ locale });
    void kv.set(KEY, { locale, theme: get().theme });
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(locale === "ar");
  },
  setTheme: (theme) => {
    set({ theme });
    void kv.set(KEY, { locale: get().locale, theme });
  },
  load: async () => {
    const saved = await kv.get<{ locale?: Locale; theme?: ThemePref }>(KEY);
    const locale = saved?.locale ?? deviceLocale();
    I18nManager.allowRTL(true);
    if (I18nManager.isRTL !== (locale === "ar")) I18nManager.forceRTL(locale === "ar");
    set({ locale, theme: saved?.theme ?? "system", ready: true });
  },
}));
