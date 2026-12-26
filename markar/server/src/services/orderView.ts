import { one, q, type Db } from "../db/pool.js";
import { emit, rooms, emitStaff } from "../realtime/bus.js";
import { liveOnOrder, liveState } from "./liveActivity.js";

export const ACTIVE_CAPTAIN_STATUSES = ["accepted", "en_route", "arrived", "washing"] as const;
export const OPEN_STATUSES = ["awaiting_payment", "received", "searching", "no_captain", ...ACTIVE_CAPTAIN_STATUSES] as const;

export const STATUS_TEXT: Record<string, { ar: string; en: string }> = {
  awaiting_payment: { ar: "بانتظار الدفع", en: "Awaiting payment" },
  received: { ar: "تم استلام الطلب", en: "Order received" },
  searching: { ar: "جاري البحث عن أقرب كابتن", en: "Finding the nearest captain" },
  no_captain: { ar: "لا يوجد كابتن متاح حالياً", en: "No captain available right now" },
  accepted: { ar: "تم قبول الطلب", en: "Order accepted" },
  en_route: { ar: "الكابتن في الطريق", en: "Captain on the way" },
  arrived: { ar: "وصل الكابتن إلى الموقع", en: "Captain has arrived" },
  washing: { ar: "بدأت عملية الغسيل", en: "Washing in progress" },
  completed: { ar: "اكتملت عملية الغسيل", en: "Wash completed" },
  closed: { ar: "تم إنهاء الطلب", en: "Order finished" },
  cancelled: { ar: "تم إلغاء الطلب", en: "Order cancelled" },
};

/** Full order view used by all three apps (fields are filtered per audience by `forAudience`). */
export async function loadOrder(db: Db, id: string) {
  return one(
    `SELECT o.*, s.name_ar AS service_name_ar, s.name_en AS service_name_en,
            vt.name_ar AS vehicle_type_ar, vt.name_en AS vehicle_type_en,
            u.name AS customer_name, u.phone AS customer_phone,
            c.name AS captain_name, c.phone AS captain_phone, c.photo_url AS captain_photo,
            c.rating_avg AS captain_rating, c.rating_count AS captain_rating_count, c.vehicle AS captain_vehicle,
            c.lat AS captain_lat, c.lng AS captain_lng, c.heading AS captain_heading, c.location_at AS captain_location_at,
            z.name_ar AS zone_name_ar, co.name AS company_name,
            h.name AS helper_name, h.phone AS helper_phone, h.photo_url AS helper_photo, h.rating_avg AS helper_rating,
            br.name_ar AS branch_name_ar, br.name_en AS branch_name_en, br.support_phone AS branch_support_phone, br.support_whatsapp AS branch_support_whatsapp,
            cb.amount AS cashback_amount, cb.status AS cashback_status, pc.code AS promo_code, wc.source AS credit_source,
            CASE WHEN o.group_id IS NULL THEN NULL ELSE (SELECT count(*)::int FROM orders g WHERE g.group_id = o.group_id AND g.group_lane = o.group_lane AND g.status <> 'cancelled') END AS group_lane_cars
       FROM orders o
       JOIN services s ON s.id = o.service_id
       JOIN vehicle_types vt ON vt.id = o.vehicle_type_id
       JOIN users u ON u.id = o.user_id
       LEFT JOIN captains c ON c.id = o.captain_id
       LEFT JOIN captains h ON h.id = o.helper_id
       LEFT JOIN zones z ON z.id = o.zone_id
       LEFT JOIN companies co ON co.id = o.company_id
       LEFT JOIN branches br ON br.id = o.branch_id
       LEFT JOIN cashbacks cb ON cb.order_id = o.id
       LEFT JOIN promo_codes pc ON pc.id = o.promo_id
       LEFT JOIN wash_credits wc ON wc.id = o.credit_id
      WHERE o.id = $1`, [id], db);
}

const CREDIT_SOURCE: Record<string, string> = { gift: "هدية", loyalty: "نقاط الولاء", stamps: "بطاقة الغسلات", wheel: "عجلة الحظ", package: "باقة", admin: "من الإدارة" };
/** What staff should know about how an order (or a family's orders) is priced: discounts, cashback, balance, free washes. "" when it's a plain order. */
export function orderPerks(orders: any[]): string {
  const sum = (k: string) => orders.reduce((a, o) => a + Number(o[k] ?? 0), 0);
  const iqd = (n: number) => `${n.toLocaleString("en")} د.ع`;
  const first = orders[0], code = orders.find((o) => o.promo_code)?.promo_code, by = code ? ` (كود ${code})` : "";
  const out: string[] = [];
  if (sum("promo_discount")) out.push(`🏷️ خصم ${iqd(sum("promo_discount"))}${by}`);
  if (sum("tier_discount")) out.push(`🏅 خصم المستوى ${iqd(sum("tier_discount"))}`);
  if (sum("points_discount")) out.push(`⭐ خصم نقاط ${iqd(sum("points_discount"))}`);
  if (sum("company_discount")) out.push(`🏢 خصم الشركة ${iqd(sum("company_discount"))}`);
  if (sum("cashback_amount")) out.push(`💸 كاش باك ${iqd(sum("cashback_amount"))}${by}`);
  if (first.payment_method === "wallet") out.push(`👛 مدفوع من رصيد المحفظة ${iqd(sum("total"))}`);
  if (first.payment_method === "credit") out.push(`🎁 غسلة مجانية${CREDIT_SOURCE[first.credit_source] ? ` (${CREDIT_SOURCE[first.credit_source]})` : ""}`);
  if (first.payment_method === "subscription") out.push("🎫 من الاشتراك");
  return out.length ? `\n${out.join("\n")}` : "";
}

export function forAudience(o: any, audience: "customer" | "captain" | "admin") {
  if (!o) return o;
  const tracking = ACTIVE_CAPTAIN_STATUSES.includes(o.status);
  const base = { ...o, status_text: STATUS_TEXT[o.status] };
  if (audience === "admin") return base;
  if (audience === "customer") {
    const { customer_phone, commission, captain_earning, excluded_captains, gross_value, issue_flag, client_key, ...rest } = base;
    if (!tracking) { rest.captain_lat = null; rest.captain_lng = null; rest.captain_heading = null; }
    if (!o.captain_id) rest.captain_phone = null;
    if (!o.helper_joined_at) rest.helper_phone = null;
    delete rest.helper_earning;
    rest.live_state = liveState(o);
    return rest;
  }
  // captain: sees the customer's contact only while the job is theirs and active
  const { commission: _c, excluded_captains, client_key, points_redeemed, promo_id, promo_code, credit_source, cashback_amount, cashback_status, ...rest } = base;
  if (!tracking) rest.customer_phone = null;
  return rest;
}

export async function orderEvents(db: Db, orderId: string) {
  return q("SELECT id, status, actor_type, note, created_at, lat, lng, CASE WHEN status='rescheduled' THEN data END AS data FROM order_events WHERE order_id=$1 ORDER BY id", [orderId], db);
}

export async function addEvent(db: Db, orderId: string, status: string, actorType: string, actorId: string | null,
  note?: string | null, data?: unknown, at?: { lat?: number | null; lng?: number | null }) {
  await q(`INSERT INTO order_events(order_id, status, actor_type, actor_id, note, data, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [orderId, status, actorType, actorId, note ?? null, data ? JSON.stringify(data) : null, at?.lat ?? null, at?.lng ?? null], db);
}

/** Pushes the latest order state to the customer, the assigned captain, everyone watching the order, and staff. */
export async function broadcastOrder(db: Db, orderId: string) {
  const o = await loadOrder(db, orderId);
  if (!o) return;
  emit([rooms.customer(o.user_id), rooms.order(o.id)], "order:update", forAudience(o, "customer"));
  if (o.captain_id) emit(rooms.captain(o.captain_id), "order:update", forAudience(o, "captain"));
  if (o.helper_id) emit(rooms.captain(o.helper_id), "order:update", { ...forAudience(o, "captain"), role: "helper" });
  emitStaff(o.branch_id, "admin:order", forAudience(o, "admin"));
  void liveOnOrder(o).catch((e) => console.error("live activity", (e as Error).message));
  return o;
}
