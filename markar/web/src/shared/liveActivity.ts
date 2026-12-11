import type { Api } from "./api";

/*
 * iPhone Live Activity: the order card on the lock screen and in the Dynamic Island (customer app, iOS 16.2+).
 * The app starts it while the order is open; the phone sends the card's push tokens to the server by itself, so the
 * server keeps it current — and on iOS 17.2+ starts it when a captain accepts — even with the app closed.
 * A no-op in the browser, on Android, and in older iPhones.
 */
const KEY = "markar.live.key";
const plugin = () => (window as any).Capacitor?.Plugins?.LiveActivity as any | undefined;
const ACTIVE = ["accepted", "en_route", "arrived", "washing"];
const DONE = ["completed", "closed", "cancelled"];

/** After sign-in: gives the phone its key and the server address, so it can send tokens with the app closed. */
export async function setupLiveActivity(api: Api) {
  const P = plugin();
  if (!P) return;
  try {
    const a = await P.isAvailable();
    if (!a?.available && !a?.pushToStart) return;
    let key = localStorage.getItem(KEY);
    if (!key || !a.configured) {
      key = (await api.post("/customer/live-activity/device")).key as string;
      localStorage.setItem(KEY, key);
    }
    await P.configure({ url: location.origin, key });
  } catch { /* not available on this phone */ }
}

/** On sign-out: the key is dropped on the server, and the phone forgets it. */
export function liveKeyForLogout() {
  const key = localStorage.getItem(KEY);
  localStorage.removeItem(KEY);
  void plugin()?.configure({ url: "", key: "" }).catch(() => {});
  void plugin()?.end({}).catch(() => {});
  return key ?? undefined;
}

/** Shows / updates / ends the order's card to match the order (called by the tracking screen). */
export async function syncLiveActivity(order: any) {
  const P = plugin();
  const state = order?.live_state;
  if (!P || !state) return;
  try {
    if (ACTIVE.includes(order.status)) {
      await P.start({ orderId: order.id, code: order.order_no ?? "", service: order.service_name_ar ?? "", state });
    } else if (DONE.includes(order.status)) {
      await P.end({ orderId: order.id, state, dismissAfterMinutes: order.status === "cancelled" ? 2 : 30 });
    }
  } catch { /* Live Activities switched off in Settings */ }
}
