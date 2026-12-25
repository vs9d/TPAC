import { one, q } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { notify } from "./notify.js";

/** The stickers a customer can send. The drawings are in web/src/shared/thanks.tsx, under the same keys. */
export const STICKERS = {
  hand: "عاشت إيدك كابتن", star: "كفو منك يا بطل", crown: "ملك الغسيل",
  spark: "سيارتي تلمع بسببك", clean: "شغل مرتب ونظيف", one: "كابتن نمبر ون",
} as const;
export type Sticker = keyof typeof STICKERS;
export const STICKER_KEYS = Object.keys(STICKERS) as [Sticker, ...Sticker[]];

/** The captain only sees the customer's first name. */
const FIRST_NAME = "COALESCE(NULLIF(split_part(btrim(COALESCE(u.name,'')), ' ', 1), ''), 'زبون')";

export async function thankCaptain(userId: string, orderId: string, sticker: Sticker) {
  if (!(await getSettings()).thanks?.enabled) throw bad("thanks_off", "شكر الكابتن غير متاح حالياً");
  const o = await one(`SELECT o.id, o.status, o.rating, o.captain_id, ${FIRST_NAME} AS name
                         FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=$1 AND o.user_id=$2`, [orderId, userId]);
  if (!o) throw notFound();
  if (o.status !== "closed" || !o.captain_id || !(o.rating >= 4)) throw conflict("thanks_unavailable", "لا يمكن إرسال الشكر لهذا الطلب");
  const row = await one("INSERT INTO captain_thanks(order_id, captain_id, user_id, sticker) VALUES ($1,$2,$3,$4) ON CONFLICT (order_id) DO NOTHING RETURNING order_id",
    [orderId, o.captain_id, userId, sticker]);
  if (!row) throw conflict("thanks_sent", "أرسلت شكرك لهذا الطلب");
  await notify({ to: { type: "captain", id: o.captain_id }, kind: "thanks", title: `${o.name} يشكرك`, body: `دزلك ملصق «${STICKERS[sticker]}»`,
    data: { order_id: orderId, sticker, name: o.name } });
}

export async function orderThanks(orderId: string): Promise<Sticker | null> {
  return (await one<{ sticker: Sticker }>("SELECT sticker FROM captain_thanks WHERE order_id=$1", [orderId]))?.sticker ?? null;
}

export async function captainThanks(captainId: string) {
  const [counts, recent] = await Promise.all([
    q<{ sticker: string; count: number }>("SELECT sticker, count(*)::int AS count FROM captain_thanks WHERE captain_id=$1 GROUP BY sticker ORDER BY count DESC, sticker", [captainId]),
    q(`SELECT t.order_id, t.sticker, t.created_at, t.seen_at IS NOT NULL AS seen, ${FIRST_NAME} AS name
         FROM captain_thanks t JOIN users u ON u.id=t.user_id WHERE t.captain_id=$1 ORDER BY t.created_at DESC LIMIT 20`, [captainId]),
  ]);
  return { total: counts.reduce((s, c) => s + c.count, 0), counts, recent };
}

export const markThanksSeen = (captainId: string) => q("UPDATE captain_thanks SET seen_at=now() WHERE captain_id=$1 AND seen_at IS NULL", [captainId]);
