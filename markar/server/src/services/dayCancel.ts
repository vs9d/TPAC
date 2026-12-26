import { one, q, tx } from "../db/pool.js";
import { humanCode } from "../lib/crypto.js";
import { AppError, bad } from "../lib/errors.js";
import { inRange } from "./finance.js";
import { notify, notifyAdmins } from "./notify.js";
import { cancelOrder } from "./orders.js";

/*
 * Calling off a whole day's bookings («ظروف قاهرة»): every booking of that Baghdad day not yet reached by the captain
 * is cancelled (money and subscription washes go back as with any cancellation), and each customer gets one message
 * with their own discount code. Bookings staff had already cancelled one by one can be included in the message.
 */
const OPEN = ["awaiting_payment", "scheduled", "searching", "no_captain", "accepted", "en_route"];
const dayWhere = `scheduled_at IS NOT NULL AND ${inRange("o.scheduled_at", 1, 1)} AND ($2::int IS NULL OR o.zone_id = $2)`;

/** `reach`: the customer has the app's notifications on; the others only see the message when they open the app. */
export async function dayBookings(day: string, zoneId: number | null) {
  const rows = await q(
    `SELECT o.id, o.order_no, o.status, o.scheduled_at, o.user_id, o.cancelled_by, u.name AS customer_name, u.phone AS customer_phone, s.name_ar AS service_name_ar, s.name_en AS service_name_en,
            EXISTS (SELECT 1 FROM booking_apologies a WHERE a.day=$1::date AND a.user_id=o.user_id) AS apologised,
            (EXISTS (SELECT 1 FROM native_push_tokens t WHERE t.subject_type='customer' AND t.subject_id=o.user_id)
              OR EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.subject_type='customer' AND p.subject_id=o.user_id)) AS reach
       FROM orders o JOIN users u ON u.id=o.user_id JOIN services s ON s.id=o.service_id
      WHERE ${dayWhere} ORDER BY o.scheduled_at, o.group_seq NULLS FIRST`, [day, zoneId]);
  return {
    open: rows.filter((r: any) => OPEN.includes(r.status)),
    // Cancelled by staff before, and the customer has not had this message yet.
    cancelled: rows.filter((r: any) => r.status === "cancelled" && r.cancelled_by === "admin" && !r.apologised),
    underway: rows.filter((r: any) => ["arrived", "washing"].includes(r.status)),
  };
}

export type DayCancelInput = { day: string; zoneId: number | null; includeCancelled: boolean; closeDay: boolean; discount: number; maxDiscount: number | null; validDays: number; title: string; body: string };

export async function cancelDay(adminId: string, i: DayCancelInput) {
  const found = await dayBookings(i.day, i.zoneId);
  if (!found.open.length && !(i.includeCancelled && found.cancelled.length)) throw bad("no_bookings", "ماكو حجوزات بهذا اليوم");
  // Closed first, so nobody books the day while its bookings are being called off.
  if (i.closeDay) {
    await q(`INSERT INTO booking_blocks(day, zone_id, reason, created_by) SELECT $1,$2,$3,$4
              WHERE NOT EXISTS (SELECT 1 FROM booking_blocks WHERE day=$1 AND start_time IS NULL AND kind='closed' AND (zone_id IS NULL OR zone_id=$2))`, [i.day, i.zoneId, "ظروف قاهرة", adminId]);
  }
  const people = new Map<string, { id: string; name: string | null; phone: string; reach: boolean; refund: number; subscription: boolean; cancelled: number }>();
  const person = (o: any) => {
    let p = people.get(o.user_id);
    if (!p) people.set(o.user_id, p = { id: o.user_id, name: o.customer_name, phone: o.customer_phone, reach: o.reach, refund: 0, subscription: false, cancelled: 0 });
    return p;
  };
  const failed: string[] = [];
  let cancelled = 0;
  // Last cars of a family first: cancelling an earlier one would otherwise send its captain to the next.
  for (const o of [...found.open].reverse()) {
    try { await cancelOrder(o.id, { type: "admin", id: adminId }, "ظروف قاهرة", { quiet: true }); }
    catch (e) { if (!(e instanceof AppError)) console.error("day cancel", o.id, e); failed.push(o.order_no); continue; } // e.g. the captain has just arrived
    cancelled++;
    const p = person(o); p.cancelled++;
    const now = await one("SELECT refunded_amount, payment_status, payment_method FROM orders WHERE id=$1", [o.id]);
    if (now.payment_status === "refunded") p.refund += Number(now.refunded_amount);
    if (["subscription", "credit"].includes(now.payment_method)) p.subscription = true;
  }
  if (i.includeCancelled) for (const o of found.cancelled) person(o);

  const dayText = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${i.day}T12:00:00+03:00`));
  let codes = 0;
  const sent = [];
  for (const p of people.values()) {
    const gift = await apologise(adminId, i, p.id);
    if (!gift.first && !p.cancelled) continue; // someone else sent it a moment ago
    if (gift.first && gift.code) codes++;
    const until = gift.ends_at ? new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", day: "numeric", month: "long" }).format(new Date(gift.ends_at)) : "";
    let body = i.body.replaceAll("{day}", dayText).replaceAll("{code}", gift.code ?? "").replaceAll("{until}", until).trim();
    if (gift.code && !body.includes(gift.code)) body += `\nكود الخصم: ${gift.code}`;
    if (p.refund > 0) body += `\nورجع مبلغك ${p.refund.toLocaleString("en")} د.ع لمحفظتك.`;
    if (p.subscription) body += "\nورجعت غسلتك لرصيدك.";
    const link = gift.code ? `/order?code=${encodeURIComponent(gift.code)}` : "/order";
    await notify({ to: { type: "customer", id: p.id }, kind: "apology", title: i.title.replaceAll("{day}", dayText), body, data: { link, url: link } });
    sent.push({ id: p.id, name: p.name, phone: p.phone, reach: p.reach });
  }
  await notifyAdmins("order_cancelled", `انلغت حجوزات ${dayText}`, `${cancelled} حجز • انرسل الاعتذار لـ ${sent.length} زبون${i.discount ? ` • خصم ${i.discount}%` : ""}`, {});
  return { cancelled, customers: sent.length, codes, failed, unreachable: sent.filter((p) => !p.reach) };
}

/** The customer's one gift for that day: a new personal code, or the one they already have. */
async function apologise(adminId: string, i: DayCancelInput, userId: string): Promise<{ first: boolean; code: string | null; ends_at: string | null }> {
  return tx(async (c) => {
    const row = await one("INSERT INTO booking_apologies(day, user_id, admin_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING day", [i.day, userId, adminId], c);
    if (!row) {
      const old = await one("SELECT p.code, p.ends_at FROM booking_apologies a JOIN promo_codes p ON p.id=a.promo_id WHERE a.day=$1 AND a.user_id=$2 AND p.used_count = 0", [i.day, userId], c);
      return { first: false, code: old?.code ?? null, ends_at: old?.ends_at ?? null };
    }
    if (!i.discount) return { first: true, code: null, ends_at: null };
    for (let n = 0; n < 5; n++) {
      const p = await one(`INSERT INTO promo_codes(code, title_ar, title_en, kind, value, max_discount, min_order, max_uses, per_user_limit, ends_at, is_active, owner_user_id)
                           VALUES ($1,'هدية اعتذار','Apology gift','percent',$2,$3,0,1,1, now() + make_interval(days => $4), true, $5) ON CONFLICT (code) DO NOTHING RETURNING id, code, ends_at`,
        [`S${humanCode(6)}`, i.discount, i.maxDiscount, i.validDays, userId], c);
      if (!p) continue;
      await q("UPDATE booking_apologies SET promo_id=$3 WHERE day=$1 AND user_id=$2", [i.day, userId, p.id], c);
      return { first: true, code: p.code, ends_at: p.ends_at };
    }
    throw new Error("no free code");
  });
}
