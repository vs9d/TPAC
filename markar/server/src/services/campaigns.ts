import { one, q } from "../db/pool.js";
import { emit } from "../realtime/bus.js";
import { sendPush } from "./notify.js";
import { sendNative } from "./nativePush.js";

export type Segment = { tier?: string; has_subscription?: boolean; inactive_days?: number; min_orders?: number };

function audienceSql(c: any): { sql: string; params: unknown[]; type: "customer" | "captain" } {
  if (c.audience === "all_captains") return { sql: "SELECT id FROM captains WHERE status <> 'suspended'", params: [], type: "captain" };
  if (c.audience === "captains") return { sql: "SELECT id FROM captains WHERE id = ANY($1::uuid[])", params: [c.target_ids], type: "captain" };
  if (c.audience === "customers") return { sql: "SELECT id FROM users WHERE id = ANY($1::uuid[]) AND status='active'", params: [c.target_ids], type: "customer" };
  if (c.audience === "all_customers") return { sql: "SELECT id FROM users WHERE status='active'", params: [], type: "customer" };
  const s: Segment = c.segment ?? {};
  const where = ["u.status='active'"];
  const params: unknown[] = [];
  if (s.tier) { params.push(s.tier); where.push(`u.tier_id = (SELECT id FROM loyalty_tiers WHERE key=$${params.length})`); }
  if (s.has_subscription !== undefined) where.push(`${s.has_subscription ? "" : "NOT"} EXISTS (SELECT 1 FROM customer_subscriptions cs WHERE cs.user_id=u.id AND cs.status='active' AND cs.expires_at > now())`);
  if (s.inactive_days) { params.push(s.inactive_days); where.push(`NOT EXISTS (SELECT 1 FROM orders o WHERE o.user_id=u.id AND o.created_at > now() - make_interval(days => $${params.length}))`); }
  if (s.min_orders) { params.push(s.min_orders); where.push(`(SELECT count(*) FROM orders o WHERE o.user_id=u.id AND o.status='closed') >= $${params.length}`); }
  return { sql: `SELECT u.id FROM users u WHERE ${where.join(" AND ")}`, params, type: "customer" };
}

export async function countAudience(c: { audience: string; target_ids?: string[]; segment?: Segment }) {
  const a = audienceSql({ target_ids: [], ...c });
  const r = await one<{ n: number }>(`SELECT count(*)::int n FROM (${a.sql}) x`, a.params);
  return r?.n ?? 0;
}

export async function sendCampaign(id: string) {
  const c = await one("UPDATE notification_campaigns SET status='sending' WHERE id=$1 AND status='scheduled' AND scheduled_at <= now() RETURNING *", [id]);
  if (!c) return null;
  const a = audienceSql(c);
  const inserted = await q<{ recipient_id: string }>(
    `INSERT INTO notifications(recipient_type, recipient_id, kind, title, body, data, campaign_id)
     SELECT '${a.type}', x.id, 'campaign', $${a.params.length + 1}, $${a.params.length + 2}, $${a.params.length + 3}, $${a.params.length + 4}
       FROM (${a.sql}) x RETURNING recipient_id`,
    [...a.params, c.title, c.body, JSON.stringify(c.data ?? {}), c.id]);
  await q("UPDATE notification_campaigns SET status='sent', sent_at=now(), recipients_count=$2 WHERE id=$1", [c.id, inserted.length]);
  const payload = { kind: "campaign", title: c.title, body: c.body, data: c.data, created_at: new Date().toISOString(), campaign_id: c.id };
  for (const r of inserted) emit(`${a.type === "customer" ? "c" : "k"}:${r.recipient_id}`, "notification", { ...payload, recipient_id: r.recipient_id });
  // Phone notifications in the background, in small batches: the store apps (APNs / FCM) and web push in a browser.
  (async () => {
    for (let i = 0; i < inserted.length; i += 50) {
      await Promise.all(inserted.slice(i, i + 50).flatMap((r) => {
        const to = { type: a.type, id: r.recipient_id };
        return [
          sendPush(to, { title: c.title, body: c.body, data: c.data }),
          sendNative(to, { title: c.title, body: c.body, kind: "campaign", data: { ...(c.data ?? {}), campaign_id: c.id } }).catch((e) => console.error("campaign native push", e)),
        ];
      }));
    }
  })().catch((e) => console.error("campaign push", e));
  return inserted.length;
}

export async function sendDueCampaigns() {
  const due = await q<{ id: string }>("SELECT id FROM notification_campaigns WHERE status='scheduled' AND scheduled_at <= now() ORDER BY scheduled_at LIMIT 10");
  for (const d of due) await sendCampaign(d.id);
}
