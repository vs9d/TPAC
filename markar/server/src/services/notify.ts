import * as webpush from "web-push";
import { config } from "../config.js";
import { one, q } from "../db/pool.js";
import { emit, rooms } from "../realtime/bus.js";
import { sendNative } from "./nativePush.js";

export type Recipient = { type: "customer" | "captain" | "admin"; id: string | null };
export type NotifyInput = { to: Recipient; kind: string; title: string; body: string; data?: Record<string, unknown>; campaignId?: string; push?: boolean };

let pushReady = false;
let vapidPublic = "";

/** Web push needs a VAPID key pair: from the environment if set, otherwise one the server makes once and keeps in the database. */
export async function initWebPush() {
  let pub = config.vapidPublic, priv = config.vapidPrivate;
  if (!pub || !priv) {
    const fresh = webpush.generateVAPIDKeys();
    await q("INSERT INTO server_keys(key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING",
      [JSON.stringify({ publicKey: fresh.publicKey, privateKey: fresh.privateKey })]);
    const row = await one<{ value: { publicKey: string; privateKey: string } }>("SELECT value FROM server_keys WHERE key='vapid'");
    pub = row!.value.publicKey; priv = row!.value.privateKey;
  }
  webpush.setVapidDetails(config.vapidSubject, pub, priv);
  vapidPublic = pub;
  pushReady = true;
}

function roomFor(r: Recipient) {
  if (r.type === "admin") return rooms.admins;
  return r.type === "customer" ? rooms.customer(r.id!) : rooms.captain(r.id!);
}

/** Stores the notification, delivers it over the socket immediately and as a web push in the background. */
export async function notify(n: NotifyInput) {
  const row = await one(
    `INSERT INTO notifications(recipient_type, recipient_id, kind, title, body, data, campaign_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [n.to.type, n.to.id, n.kind, n.title, n.body, JSON.stringify(n.data ?? {}), n.campaignId ?? null]);
  emit(roomFor(n.to), "notification", row);
  if (n.push !== false && pushReady && n.to.id) void sendPush(n.to, { title: n.title, body: n.body, data: { ...(n.data ?? {}), kind: n.kind } });
  if (n.push !== false && n.to.id) void sendNative(n.to, { title: n.title, body: n.body, kind: n.kind, data: n.data }).catch(() => {});
  return row;
}

export async function sendPush(to: Recipient, payload: object) {
  const subs = await q<{ id: string; endpoint: string; keys: any }>(
    "SELECT id, endpoint, keys FROM push_subscriptions WHERE subject_type=$1 AND subject_id=$2", [to.type, to.id]);
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), { TTL: 3600 });
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await q("DELETE FROM push_subscriptions WHERE id=$1", [s.id]);
    }
  }));
}

export const pushPublicKey = () => (pushReady ? vapidPublic : null);

export const notifyAdmins = (kind: string, title: string, body: string, data?: Record<string, unknown>) =>
  notify({ to: { type: "admin", id: null }, kind, title, body, data, push: false });

/** Collects side effects (socket events, notifications) to run only after the DB transaction commits. */
export class Effects {
  private fns: (() => unknown)[] = [];
  add(fn: () => unknown) { this.fns.push(fn); }
  async flush() {
    for (const fn of this.fns.splice(0)) {
      try { await fn(); } catch (e) { console.error("effect failed", e); }
    }
  }
}
