import { one, pool, q, tx } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { post, sys, walletOf } from "./ledger.js";
import { notify } from "./notify.js";
import { emit, rooms } from "../realtime/bus.js";

const SELECT = `SELECT cb.*, o.order_no, o.total, o.refunded_amount, o.status AS order_status, o.payment_method, o.completed_at,
                       u.name AS customer_name, u.phone AS customer_phone, p.code AS promo_code, a.name AS decided_by_name
                  FROM cashbacks cb JOIN orders o ON o.id = cb.order_id JOIN users u ON u.id = cb.user_id
                  LEFT JOIN promo_codes p ON p.id = cb.promo_id LEFT JOIN admins a ON a.id = cb.decided_by`;

export async function listCashbacks(status: string | null) {
  const rows = await q(`${SELECT} ${status ? "WHERE cb.status = $1" : ""} ORDER BY (cb.status='ready') DESC, cb.created_at DESC LIMIT 500`, status ? [status] : []);
  const sum = await one(`SELECT count(*) FILTER (WHERE status='ready')::int AS ready, count(*) FILTER (WHERE status='pending')::int AS pending,
                                COALESCE(sum(amount) FILTER (WHERE status='ready'),0)::bigint AS ready_amount,
                                COALESCE(sum(amount) FILTER (WHERE status='approved'),0)::bigint AS paid_amount FROM cashbacks`);
  return { rows, summary: sum };
}

/** The admin confirms the wash was really done: the cashback goes into the customer's wallet, once. */
export async function decideCashback(id: string, adminId: string, decision: "approve" | "reject", note: string | null) {
  const r = await tx(async (c) => {
    const cb = await one("SELECT * FROM cashbacks WHERE id=$1 FOR UPDATE", [id], c);
    if (!cb) throw notFound("الكاش باك غير موجود");
    if (cb.status !== "ready") throw conflict("cashback_not_ready", cb.status === "pending" ? "الغسلة بعدها ما خلصت" : "هذا الكاش باك انحسم قبل");
    const o = await one("SELECT order_no, total, refunded_amount FROM orders WHERE id=$1", [cb.order_id], c);
    if (decision === "reject") {
      if (!note || note.trim().length < 3) throw bad("reason_required", "اكتب سبب الرفض");
      await q("UPDATE cashbacks SET status='rejected', decided_at=now(), decided_by=$2, note=$3 WHERE id=$1", [id, adminId, note.trim().slice(0, 300)], c);
      return { cb, o, amount: 0 };
    }
    // Never more than what the customer actually paid and kept.
    const amount = Math.min(Number(cb.amount), Math.max(0, Number(o.total) - Number(o.refunded_amount)));
    if (amount <= 0) throw conflict("cashback_nothing", "مبلغ الطلب انرجع للزبون، فما يبقى كاش باك");
    await post(c, { kind: "cashback", key: `cashback:${id}`, description: `كاش باك الطلب ${o.order_no}`, orderId: cb.order_id,
      actorType: "admin", actorId: adminId, reason: note ?? undefined,
      entries: [{ account: await sys(c, "promo_expense"), amount: -amount }, { account: await walletOf(c, cb.user_id), amount }] });
    await q("UPDATE cashbacks SET status='approved', amount=$4, decided_at=now(), decided_by=$2, note=$3 WHERE id=$1", [id, adminId, note?.trim().slice(0, 300) || null, amount], c);
    return { cb, o, amount };
  });
  if (decision === "approve") {
    await notify({ to: { type: "customer", id: r.cb.user_id }, kind: "wallet", title: "انضاف الكاش باك لمحفظتك 🎉",
      body: `${r.amount.toLocaleString("en")} د.ع من الطلب ${r.o.order_no}. تكدر تستخدمها بغسلتك الجاية`, data: { order_id: r.cb.order_id, url: "/wallet" } });
    emit(rooms.customer(r.cb.user_id), "wallet:update", {});
  } else {
    await notify({ to: { type: "customer", id: r.cb.user_id }, kind: "wallet", title: "ما انضاف الكاش باك",
      body: `الطلب ${r.o.order_no}: ${note}. للاستفسار تواصل ويا الدعم`, data: { order_id: r.cb.order_id } });
  }
  return one(`${SELECT} WHERE cb.id=$1`, [id], pool);
}
