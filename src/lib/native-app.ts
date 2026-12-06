/**
 * The store inside the TPAC phone app (App Store / Google Play, built with Capacitor).
 * The app loads thetpac.com; these helpers use the phone's own features when the page runs inside it,
 * and do nothing in a normal browser. The plugins are loaded only inside the app.
 */

type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string };
const cap = (): Cap | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Cap }).Capacitor);

/** True inside the iPhone / Android app. */
export function isNativeApp(): boolean {
  return !!cap()?.isNativePlatform?.();
}
export function nativePlatform(): "ios" | "android" | null {
  const p = cap()?.getPlatform?.();
  return isNativeApp() && (p === "ios" || p === "android") ? p : null;
}
/** The app's user agent ends with "TPACApp/<n>" (works on the server too). */
export const isAppUserAgent = (ua: string | null | undefined) => /\bTPACApp\/\d/.test(ua ?? "");

const TOKEN_KEY = "tpac:app-push-token";
export const savedAppToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
/** the token is also kept in a cookie, so signing out removes this phone from the account on the server */
export const APP_TOKEN_COOKIE = "tpac_app_push";
const rememberToken = (t: string | null) => {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
  document.cookie = t ? `${APP_TOKEN_COOKIE}=${encodeURIComponent(t)}; path=/; max-age=31536000; samesite=lax; secure` : `${APP_TOKEN_COOKIE}=; path=/; max-age=0`;
};

export type AppPushState = "on" | "off" | "denied";

/** Whether the app may show notifications (without asking). */
export async function appPushPermission(): Promise<AppPushState> {
  const { PushNotifications } = await import("@capacitor/push-notifications");
  const p = await PushNotifications.checkPermissions();
  if (p.receive === "granted") return savedAppToken() ? "on" : "off";
  return p.receive === "denied" ? "denied" : "off";
}

/**
 * Turns the app's notifications on: asks the phone (when `ask`), gets the token from Apple / Google and
 * saves it for the signed-in account. Returns the new state.
 */
export async function enableAppPush(locale: "ar" | "en", ask: boolean): Promise<AppPushState> {
  const platform = nativePlatform();
  if (!platform) return "off";
  const { PushNotifications } = await import("@capacitor/push-notifications");
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive !== "granted" && perm.receive !== "denied") {
    if (!ask) return "off";
    perm = await PushNotifications.requestPermissions();
  }
  if (perm.receive !== "granted") return perm.receive === "denied" ? "denied" : "off";
  if (platform === "android") {
    await PushNotifications.createChannel({
      id: "orders", name: locale === "ar" ? "طلبات TPAC" : "TPAC orders",
      description: locale === "ar" ? "حالة طلبك، البيعات والطلبات الجديدة" : "Order updates, sales and new orders",
      importance: 4, visibility: 1, vibration: true,
    }).catch(() => undefined);
  }
  const token = await new Promise<string>((resolve, reject) => {
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    const done = () => handles.forEach((h) => void h.then((x) => x.remove()));
    const timer = setTimeout(() => { done(); reject(new Error("push_timeout")); }, 20000);
    handles.push(PushNotifications.addListener("registration", ({ value }) => { clearTimeout(timer); done(); resolve(value); }));
    handles.push(PushNotifications.addListener("registrationError", (e) => { clearTimeout(timer); done(); reject(new Error(e.error)); }));
    void PushNotifications.register();
  });
  const { saveAppPushToken } = await import("@/lib/actions/push");
  const r = await saveAppPushToken({ token, platform, locale });
  if (!r.ok) throw new Error(r.error ?? "save_failed");
  rememberToken(token);
  return "on";
}

export async function disableAppPush(): Promise<void> {
  const token = savedAppToken();
  if (token) {
    const { deleteAppPushToken } = await import("@/lib/actions/push");
    await deleteAppPushToken(token).catch(() => undefined);
  }
  rememberToken(null);
  const { PushNotifications } = await import("@capacitor/push-notifications");
  await PushNotifications.unregister().catch(() => undefined);
}

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/**
 * Inside the app, a "download" goes to the phone's share sheet (Save to Files / Photos, WhatsApp, Instagram…),
 * since the app has no browser downloads. Returns false outside the app (the caller downloads as usual).
 */
export async function shareFileInApp(blob: Blob, name: string, title?: string): Promise<boolean> {
  if (!isNativeApp()) return false;
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const safe = name.replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 120) || "tpac-file";
  const { uri } = await Filesystem.writeFile({ path: `share/${Date.now()}-${safe}`, data: await toBase64(blob), directory: Directory.Cache, recursive: true });
  try {
    await Share.share({ title, files: [uri], dialogTitle: title });
  } catch (e) {
    // closing the share sheet isn't an error
    if (!/cancel/i.test(String((e as Error)?.message ?? e))) throw e;
  }
  return true;
}

/** A light tap on the phone (e.g. "added to bag"); nothing in a browser. */
export async function tapFeedback(): Promise<void> {
  if (!isNativeApp()) return;
  const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
  await Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}
