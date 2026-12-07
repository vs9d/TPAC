import { create } from "zustand";
import { I18nManager } from "react-native";
import { getLocales } from "expo-localization";
import { kv } from "./storage";

export type Locale = "ar" | "en";
export type ThemePref = "system" | "light" | "dark";

interface Settings {
  locale: Locale;
  theme: ThemePref;
  /** The welcome slides were seen (first launch only). */
  onboarded: boolean;
  ready: boolean;
  finishOnboarding: () => void;
  setLocale: (l: Locale) => void;
  setTheme: (t: ThemePref) => void;
  load: () => Promise<void>;
}

const KEY = "tpac:settings";
const save = (s: { locale: Locale; theme: ThemePref; onboarded: boolean }) => kv.set(KEY, { locale: s.locale, theme: s.theme, onboarded: s.onboarded });
// Arabic first; English only when the phone itself is in English and nothing was chosen yet
const deviceLocale = (): Locale => (getLocales()[0]?.languageCode === "en" ? "en" : "ar");

/**
 * Language and appearance. The layout direction switches at once (the root view's `direction`);
 * the system direction (back swipe, native headers) follows from the next launch.
 */
export const useSettings = create<Settings>()((set, get) => ({
  locale: "ar",
  theme: "system",
  onboarded: true,
  ready: false,
  finishOnboarding: () => {
    set({ onboarded: true });
    void save(get());
  },
  setLocale: (locale) => {
    set({ locale });
    void save({ ...get(), locale });
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(locale === "ar");
  },
  setTheme: (theme) => {
    set({ theme });
    void save({ ...get(), theme });
  },
  load: async () => {
    const saved = await kv.get<{ locale?: Locale; theme?: ThemePref; onboarded?: boolean }>(KEY);
    const locale = saved?.locale ?? deviceLocale();
    I18nManager.allowRTL(true);
    if (I18nManager.isRTL !== (locale === "ar")) I18nManager.forceRTL(locale === "ar");
    // people who used the app before this screen existed skip it (they already chose a language)
    set({ locale, theme: saved?.theme ?? "system", onboarded: saved?.onboarded ?? !!saved, ready: true });
  },
}));
