import { createHash, randomBytes } from "node:crypto";
import { one, q } from "../db/pool.js";
import { bad, notFound } from "../lib/errors.js";
import { apnsLiveActivity, apnsReady } from "./nativePush.js";

/*
 * iPhone Live Activity for a customer's order: the lock screen / Dynamic Island card that follows the captain.
 * The app starts it (or the server does, with a push-to-start token on iOS 17.2+) and hands over its push token;
 * from then on the server keeps it current over APNs — status changes right away, the ETA at most once a minute —
 * and ends it when the order finishes or is cancelled, even while the app is closed.
 * The JSON keys of `LiveState` must match OrderAttributes.ContentState in the iOS app.
 */

export type LiveState = {
  status: string; step: number; title: string; subtitle: string;
  etaAt?: number; distanceM?: number; captainName?: string;
  /** Where the bike is on the line, 0 … 1. */
  progress: number;
};

const LIVE = ["accepted", "en_route", "arrived", "washing"];
const DONE = ["completed", "closed", "cancelled"];
const STEP: Record<string, number> = { accepted: 1, en_route: 2, arrived: 3, washing: 4, completed: 5, closed: 5, cancelled: 0 };
const TITLE: Record<string, string> = {
  accepted: "تم تأكيد طلبك", en_route: "الكابتن في الطريق إليك", arrived: "الكابتن وصل إلى موقعك",
  washing: "بدأت عملية غسل السيارة", completed: "اكتملت عملية الغسيل", closed: "تم إنهاء الطلب", cancelled: "تم إلغاء الطلب",
};

const FIXED: Record<string, number> = { accepted: 0.06, arrived: 0.8, washing: 0.9, completed: 1, closed: 1, cancelled: 0 };
// the distance an order's captain started driving from, so the bike moves as that distance shrinks
const startDist = new Map<string, number>();

function progressOf(o: any, dist: number | null) {
  if (o.status !== "en_route") { if (["completed", "closed", "cancelled"].includes(o.status)) startDist.delete(o.id); return FIXED[o.status] ?? 0; }
  if (dist == null) return 0.12;
  const from = Math.max(startDist.get(o.id) ?? 0, dist, 500);
  startDist.set(o.id, from);
  return Math.round((0.12 + 0.6 * (1 - dist / from)) * 100) / 100; // 0.12 … 0.72 while driving
}

export function minutesAr(sec: number) {
  const m = Math.max(1, Math.round(sec / 60));
  if (m === 1) return "دقيقة";
  if (m === 2) return "دقيقتين";
  return m <= 10 ? `${m} دقائق` : `${m} دقيقة`;
}

/** What the Live Activity shows for an order (null for orders a captain has not taken yet). */
export function liveState(o: any): LiveState | null {
  if (!o || !(LIVE.includes(o.status) || DONE.includes(o.status))) return null;
  if (o.status === "cancelled" && !o.captain_id) return null;
  const name = o.captain_name ? String(o.captain_name).split(" ")[0] : null;
  const eta = o.eta_seconds != null && (o.status === "accepted" || o.status === "en_route") ? Number(o.eta_seconds) : null;
  const dist = o.distance_m != null ? Number(o.distance_m) : null;
  let subtitle = "";
  switch (o.status) {
    case "accepted": subtitle = name ? `الكابتن ${name} يستعد للتوجه إليك` : "الكابتن يستعد للتوجه إليك"; break;
    case "en_route":
      subtitle = eta != null ? (eta < 90 ? "قريب جداً منك" : `يوصل خلال ${minutesAr(eta)}`) : (name ? `الكابتن ${name} بالطريق` : "بالطريق إليك");
      if (dist != null && eta != null && eta >= 90) subtitle += ` · ${(dist / 1000).toFixed(dist < 10_000 ? 1 : 0)} كم`;
      break;
    case "arrived": subtitle = name ? `الكابتن ${name} عند سيارتك` : "الكابتن عند سيارتك"; break;
    case "washing": subtitle = "سيارتك راح تلمع بعد شوي ✨"; break;
    case "completed": case "closed": subtitle = "شكراً لك! قيّم الكابتن من التطبيق"; break;
    case "cancelled": subtitle = "تقدر تطلب من جديد بأي وقت"; break;
  }
  const s: LiveState = { status: o.status, step: STEP[o.status] ?? 1, title: TITLE[o.status] ?? "", subtitle, progress: progressOf(o, dist) };
  if (eta != null) s.etaAt = Math.round(Date.now() / 1000 + eta);
  if (dist != null) s.distanceM = Math.round(dist);
  if (name) s.captainName = name;
  return s;
}

// ------------------------------------------------------------------ tokens
const hash = (k: string) => createHash("sha256").update(k).digest("hex");

/** A new key for this phone (the app keeps it and sends tokens with it, even with the web app closed). */
export async function newDeviceKey(userId: string) {
  const key = randomBytes(32).toString("hex");
  await q("INSERT INTO live_activity_devices(key_hash, user_id) VALUES ($1,$2)", [hash(key), userId]);
  return key;
}

export async function dropDeviceKey(key: string) {
  await q("DELETE FROM live_activity_devices WHERE key_hash=$1", [hash(key)]);
}

/** Saves a token sent by the app: kind 'start' (push-to-start, per phone) or 'activity' (one order's card). */
export async function saveToken(key: string, kind: "start" | "activity", token: string, orderId?: string | null) {
  const dev = await one<{ user_id: string }>("SELECT user_id FROM live_activity_devices WHERE key_hash=$1", [hash(key)]);
  if (!dev) throw notFound("الجهاز غير مسجّل");
  if (kind === "start") {
    await q(`INSERT INTO live_activity_tokens(kind, token, user_id) VALUES ('start',$1,$2)
             ON CONFLICT (kind, token) DO UPDATE SET user_id=EXCLUDED.user_id, order_id=NULL, updated_at=now()`, [token, dev.user_id]);
    return;
  }
  if (!orderId) throw bad("order_required", "الطلب مطلوب");
  const o = await one("SELECT id FROM orders WHERE id=$1 AND user_id=$2", [orderId, dev.user_id]);
  if (!o) throw notFound("الطلب غير موجود");
  await q(`INSERT INTO live_activity_tokens(kind, token, user_id, order_id) VALUES ('activity',$1,$2,$3)
           ON CONFLICT (kind, token) DO UPDATE SET order_id=EXCLUDED.order_id, user_id=EXCLUDED.user_id, updated_at=now()`,
    [token, dev.user_id, orderId]);
}

// ----------------------------------------------------------------- sending
const sent = new Map<string, { status: string; at: number; etaMin: number | null }>();
const now = () => Math.floor(Date.now() / 1000);
const ALERT: Record<string, true> = { en_route: true, arrived: true, completed: true, closed: true };

async function push(rows: { id: number; token: string }[], body: object, urgent: boolean) {
  await Promise.all(rows.map(async (r) => {
    const status = await apnsLiveActivity(r.token, body, urgent);
    if (status === 410 || status === 400) await q("DELETE FROM live_activity_tokens WHERE id=$1", [r.id]);
  }));
}

const activityTokens = (orderId: string) =>
  q<{ id: number; token: string }>("SELECT id, token FROM live_activity_tokens WHERE kind='activity' AND order_id=$1", [orderId]);

/** Called with every order change (broadcastOrder): pushes the new state, starts the activity remotely, or ends it. */
export async function liveOnOrder(o: any) {
  if (!apnsReady() || !o?.id) return;
  if (o.status === "scheduled") return liveBackToScheduled(o);
  const state = liveState(o);
  if (!state) return;
  const last = sent.get(o.id);
  if (last?.status === o.status) return; // ETA-only changes go through liveOnEta
  sent.set(o.id, { status: o.status, at: Date.now(), etaMin: state.etaAt ? Math.round((state.etaAt - now()) / 60) : null });
  const tokens = await activityTokens(o.id);

  if (DONE.includes(o.status)) {
    if (!tokens.length) return;
    const minutes = o.status === "cancelled" ? 5 : 30;
    await push(tokens, { aps: { timestamp: now(), event: "end", "content-state": state, "dismissal-date": now() + minutes * 60,
      ...(ALERT[o.status] ? { alert: { title: state.title, body: state.subtitle } } : {}) } }, true);
    await q("DELETE FROM live_activity_tokens WHERE kind='activity' AND order_id=$1", [o.id]);
    sent.delete(o.id);
    return;
  }

  if (tokens.length) {
    await push(tokens, { aps: { timestamp: now(), event: "update", "content-state": state, "stale-date": now() + 30 * 60,
      ...(ALERT[o.status] ? { alert: { title: state.title, body: state.subtitle } } : {}) } }, true);
    return;
  }

  // No activity on the phone yet (the app was closed when the captain accepted): start one remotely, once per order.
  if (o.status !== "accepted" && o.status !== "en_route") return;
  const starts = await q<{ id: number; token: string }>(
    "SELECT id, token FROM live_activity_tokens WHERE kind='start' AND user_id=$1 ORDER BY updated_at DESC LIMIT 3", [o.user_id]);
  if (!starts.length) return;
  const first = await q("INSERT INTO live_activity_started(order_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING order_id", [o.id]);
  if (!first.length) return;
  await push(starts, {
    aps: {
      timestamp: now(), event: "start", "content-state": state, "stale-date": now() + 30 * 60,
      "attributes-type": "OrderAttributes",
      attributes: { orderId: o.id, code: o.order_no ?? "", service: o.service_name_ar ?? "" },
      alert: { title: state.title, body: state.subtitle },
    },
  }, true);
}

/** Staff moved the appointment after it had started: the card goes away now and may start again at the new time. */
async function liveBackToScheduled(o: any) {
  sent.delete(o.id);
  await q("DELETE FROM live_activity_started WHERE order_id=$1", [o.id]);
  const tokens = await activityTokens(o.id);
  const state = tokens.length ? liveState({ ...o, status: "accepted" }) : null;
  if (!state) return;
  await push(tokens, { aps: { timestamp: now(), event: "end", "content-state": state, "dismissal-date": now() } }, true);
  await q("DELETE FROM live_activity_tokens WHERE kind='activity' AND order_id=$1", [o.id]);
}

/** Called with captain location updates: refreshes the ETA on the lock screen, at most once a minute per order. */
export async function liveOnEta(orderId: string, load: () => Promise<any>) {
  if (!apnsReady()) return;
  const last = sent.get(orderId);
  if (last && Date.now() - last.at < 60_000) return;
  const tokens = await activityTokens(orderId);
  if (!tokens.length) return;
  const o = await load();
  const state = liveState(o);
  if (!state || !LIVE.includes(o.status)) return;
  const etaMin = state.etaAt ? Math.round((state.etaAt - now()) / 60) : null;
  if (last && last.status === o.status && last.etaMin === etaMin) { last.at = Date.now(); return; }
  sent.set(orderId, { status: o.status, at: Date.now(), etaMin });
  // low priority: ETA refreshes do not count against the phone's Live Activity update budget
  await push(tokens, { aps: { timestamp: now(), event: "update", "content-state": state, "stale-date": now() + 30 * 60 } }, false);
}
