/**
 * «الإحصائيات»: what the customer app reports about itself — opened, screens seen, order steps reached, the
 * sign-in wall. Batched and sent in the background; it never slows a screen or shows an error. The phone is
 * known only by a random id kept on it (no name, no number) until the customer signs in.
 */

let device = "";
export function deviceId() {
  if (device) return device;
  try {
    device = localStorage.getItem("markar.device") ?? "";
    if (!/^[A-Za-z0-9-]{8,64}$/.test(device)) {
      device = (crypto as any).randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem("markar.device", device);
    }
  } catch { device = ""; }
  return device;
}

export function platform(): "ios" | "android" | "web" {
  const C = (window as any).Capacitor;
  if ((window as any).androidBridge) return "android"; // our Android app, also where the Capacitor script itself isn't on the page
  if (!C?.isNativePlatform?.()) return "web";
  return C.getPlatform?.() === "android" ? "android" : "ios";
}

/** Sent with every API call, so a refusal the server gives can be put on the right phone. */
export const trackHeaders = (): Record<string, string> => {
  const d = deviceId();
  return d ? { "x-device": d, "x-platform": platform() } : { "x-platform": platform() };
};

type Ev = { name: string; props?: Record<string, string | number | boolean> };
const queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let token: () => string = () => "";

/** The customer app passes its session, so events after sign-in count for the customer. */
export function setTrackToken(fn: () => string) { token = fn; }

function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return;
  const events = queue.splice(0, 20);
  const t = token();
  void fetch("/api/events", {
    method: "POST", keepalive: true,
    headers: { "content-type": "application/json", ...trackHeaders(), ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: JSON.stringify({ events }),
  }).catch(() => {});
  if (queue.length) flush();
}

export function track(name: string, props?: Ev["props"]) {
  queue.push({ name, props });
  if (queue.length >= 20) return flush();
  timer ??= setTimeout(flush, 2000);
}

if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });

/** Once per launch (a new launch after the app was closed or the page reloaded). */
export function trackOpen() {
  try { if (sessionStorage.getItem("markar.opened")) return; sessionStorage.setItem("markar.opened", "1"); } catch { /* private mode */ }
  track("app_open", { lang: document.documentElement.lang || "ar" });
}

/** A screen's address without the ids in it: /orders/5f1c… → /orders/:id. */
export const screenOf = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:id").slice(0, 80) || "/";
