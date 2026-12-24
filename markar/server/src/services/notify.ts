import * as webpush from "web-push";
import { config } from "../config.js";
import { one, q } from "../db/pool.js";
import { emit, rooms } from "../realtime/bus.js";
import { sendNative } from "./nativePush.js";
import { forwardAlert } from "./alerts.js";

export type Recipient = { type: "customer" | "captain" | "admin"; id: string | null };
export type NotifyInput = { to: Recipient; kind: string; title: string; body: string; data?: Record<string, unknown>; campaignId?: string; push?: boolean; forward?: boolean };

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

function roomFor(r: Recipient, branchId?: number | null) {
  if (r.type === "admin") return branchId ? [rooms.admins, rooms.branch(branchId)] : rooms.admins;
  return r.type === "customer" ? rooms.customer(r.id!) : rooms.captain(r.id!);
}

/** Stores the notification, delivers it over the socket immediately and as a web push in the background. */
/** The branch a staff notification is about (its order, captain or withdrawal), so the branch's staff see it too. */
async function staffBranch(data?: Record<string, unknown>): Promise<number | null> {
  if (!data) return null;
  if (typeof data.branch_id === "number") return data.branch_id;
  const r = await one<{ b: number | null }>(
    `SELECT COALESCE((SELECT branch_id FROM orders WHERE id = $1::uuid),
                     (SELECT branch_id FROM captains WHERE id = $2::uuid),
                     (SELECT c.branch_id FROM withdrawals w JOIN captains c ON c.id=w.captain_id WHERE w.id = $3::uuid)) AS b`,
    [typeof data.order_id === "string" ? data.order_id : null, typeof data.captain_id === "string" ? data.captain_id : null,
      typeof data.withdrawal_id === "string" ? data.withdrawal_id : null]).catch(() => null);
  return r?.b ?? null;
}

export async function notify(n: NotifyInput) {
  if (n.to.type === "admin") {
    const b = await staffBranch(n.data);
    if (b) n = { ...n, data: { ...(n.data ?? {}), branch_id: b } };
  }
  const row = await one(
    `INSERT INTO notifications(recipient_type, recipient_id, kind, title, body, data, campaign_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [n.to.type, n.to.id, n.kind, n.title, n.body, JSON.stringify(n.data ?? {}), n.campaignId ?? null]);
  emit(roomFor(n.to, (n.data as any)?.branch_id), "notification", row);
  if (n.to.type === "admin" && n.forward !== false) void forwardAlert(n.kind, n.title, n.body, n.data);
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
