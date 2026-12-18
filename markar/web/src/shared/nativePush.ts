import type { Api } from "./api";
import { enablePush } from "./push";

const TOKEN_KEY = "markar.native.push";
const TONES = ["chime", "bell", "horn", "alert", "soft"];

/** The Capacitor bridge, present only inside the store apps (iPhone / Android). */
const cap = () => (window as any).Capacitor as any | undefined;
export const isNativeApp = () => !!cap()?.isNativePlatform?.();
export const nativeToken = () => localStorage.getItem(TOKEN_KEY);

/**
 * Registers this phone for push notifications from the store app (APNs on iPhone, FCM on Android), so order alerts arrive
 * while the app is in the background or closed. A no-op in the browser, or when the server has no push keys configured.
 */
export async function registerNativePush(api: Api, base: "/customer" | "/captain", app: "customer" | "captain") {
  const C = cap();
  const P = C?.Plugins?.PushNotifications;
  if (!C?.isNativePlatform?.() || !P) return "unsupported";
  const platform = C.getPlatform?.() === "android" ? "android" : "ios";
  try {
    const cfg = await api.get("/config");
    if (platform === "ios" ? !cfg.push?.apns : !cfg.push?.fcm) return "unsupported";
    // Android registers through Firebase, and calling register() in a build without it crashes the app. Only builds
    // that carry the PushSupport plugin can answer; older ones (and flavors without google-services.json) skip push.
    if (platform === "android") {
      const S = C.Plugins?.PushSupport;
      if (!S || !C.isPluginAvailable?.("PushSupport")) return "unsupported";
      const r = await S.check().catch(() => null);
      if (!r?.firebase) return "unsupported";
    }
    let perm = await P.checkPermissions();
    if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await P.requestPermissions();
    if (perm.receive !== "granted") return "denied";
    if (platform === "android") {
      // One channel per tone: Android plays a channel's sound, so the operator's choice maps to a channel.
      await P.createChannel?.({ id: "mrcar_default", name: "mrcar", importance: 5, vibration: true, visibility: 1 }).catch(() => {});
      for (const t of TONES) await P.createChannel?.({ id: `mrcar_${t}`, name: t, importance: 5, sound: t, vibration: true, visibility: 1 }).catch(() => {});
    }
    await P.removeAllListeners?.();
    await P.addListener("registration", (t: { value: string }) => {
      localStorage.setItem(TOKEN_KEY, t.value);
      void api.post(`${base}/push/native`, { token: t.value, platform, app }).catch(() => {});
    });
    await P.addListener("pushNotificationActionPerformed", (a: any) => {
      const url = a?.notification?.data?.url;
      if (typeof url === "string" && url.startsWith("/")) {
        // Open the page inside the running app when it listens (no full reload); otherwise load it.
        const handled = !window.dispatchEvent(new CustomEvent("mrcar:navigate", { detail: url, cancelable: true }));
        if (!handled) location.href = url;
      }
    });
    await P.register();
    return "granted";
  } catch { return "unsupported"; }
}

/** The "enable notifications" button: the store app's own notifications inside the iPhone/Android app, web push in a browser. */
export async function enableNotifications(api: Api, base: "/customer" | "/captain", app: "customer" | "captain"): Promise<"granted" | "denied" | "unsupported"> {
  if (isNativeApp()) return registerNativePush(api, base, app);
  return enablePush(api, base).catch(() => "unsupported" as const);
}
