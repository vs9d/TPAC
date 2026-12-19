/** iPhone alternate app icons: the native AppIcon plugin (store app 1.0.2+) swaps the home-screen icon. */
export type AppIconDef = { key: string; native: string; ar: string; en: string; subscribers?: boolean };

export const APP_ICONS: AppIconDef[] = [
  { key: "classic", native: "default", ar: "الكلاسيك", en: "Classic" },
  { key: "dark", native: "AppIcon-Dark", ar: "الداكنة", en: "Dark" },
  { key: "aqua", native: "AppIcon-Aqua", ar: "التركوازي", en: "Aqua" },
  { key: "bubbles", native: "AppIcon-Bubbles", ar: "الفقاعات", en: "Bubbles" },
  { key: "rain", native: "AppIcon-Rain", ar: "المطر", en: "Rain" },
  { key: "ramadan", native: "AppIcon-Ramadan", ar: "رمضان", en: "Ramadan" },
  { key: "eid", native: "AppIcon-Eid", ar: "العيد", en: "Eid" },
  { key: "iraq", native: "AppIcon-Iraq", ar: "العراق", en: "Iraq" },
  { key: "football", native: "AppIcon-Football", ar: "كرة القدم", en: "Football" },
  { key: "gold", native: "AppIcon-Gold", ar: "الذهبية", en: "Gold", subscribers: true },
];

const plugin = () => (window as any).Capacitor?.Plugins?.AppIcon as
  | { get(): Promise<{ supported: boolean; name: string }>; set(o: { name: string }): Promise<void> }
  | undefined;

/** True only inside a store build that ships the plugin (older versions simply don't show the option). */
export function appIconAvailable() {
  const C = (window as any).Capacitor;
  return !!(C?.isNativePlatform?.() && C?.getPlatform?.() === "ios" && C?.isPluginAvailable?.("AppIcon") !== false && plugin());
}

export async function currentAppIcon(): Promise<string | null> {
  try { const r = await plugin()!.get(); return r.supported ? r.name || "default" : null; } catch { return null; }
}

export async function setAppIcon(native: string) {
  await plugin()!.set({ name: native });
}
