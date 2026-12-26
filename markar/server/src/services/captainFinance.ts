import { one, pool, q, tx } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { addPeriod, periodStart } from "../lib/time.js";
import { emit, rooms } from "../realtime/bus.js";
import { captainAcc, captainBalances, post, sys } from "./ledger.js";
import { notify, notifyAdmins } from "./notify.js";

/** Moves earnings from electronically-paid jobs from "pending" to "available" after the hold period. */
export async function releasePendingEarnings() {
  const s = await getSettings();
  const rows = await q(
    `SELECT o.id, o.order_no, o.captain_id, o.captain_earning FROM orders o
      WHERE o.status='closed' AND o.payment_method <> 'cash' AND o.captain_earning > 0
        AND o.closed_at <= now() - make_interval(hours => $1)
        AND NOT EXISTS (SELECT 1 FROM ledger_transactions t WHERE t.idempotency_key = 'order:' || o.id || ':release')
      LIMIT 500`, [s.captain_wallet.pending_hold_hours]);
  for (const o of rows) {
    await tx(async (c) => post(c, { kind: "earning_release", key: `order:${o.id}:release`, description: `تحرير أرباح الطلب ${o.order_no}`, orderId: o.id,
      entries: [{ account: await captainAcc(c, o.captain_id, "pending"), amount: -o.captain_earning },
        { account: await captainAcc(c, o.captain_id, "available"), amount: o.captain_earning }] }));
    emit(rooms.captain(o.captain_id), "wallet:update", {});
  }
  return rows.length;
}

export async function requestWithdrawal(captainId: string, amount: number, method: string, details: Record<string, unknown>) {
  const s = await getSettings();
  if (!Number.isSafeInteger(amount) || amount < s.captain_wallet.min_withdrawal) throw bad("amount_invalid", `الحد الأدنى للسحب ${s.captain_wallet.min_withdrawal.toLocaleString("en")} د.ع`);
  if (!["cash_office", "zaincash", "qi_card", "bank"].includes(method)) throw bad("method_invalid", "طريقة السحب غير مدعومة");
  const w = await tx(async (c) => {
    const open = await one("SELECT 1 FROM withdrawals WHERE captain_id=$1 AND status='requested'", [captainId], c);
    if (open) throw conflict("withdrawal_open", "لديك طلب سحب قيد المعالجة");
    const avail = await captainAcc(c, captainId, "available");
    const bal = await one("SELECT balance FROM ledger_accounts WHERE id=$1 FOR UPDATE", [avail], c);
    if (bal.balance < amount) throw bad("insufficient_balance", "المبلغ أكبر من الرصيد القابل للسحب");
    const w = await one("INSERT INTO withdrawals(captain_id, amount, method, details) VALUES ($1,$2,$3,$4) RETURNING *", [captainId, amount, method, JSON.stringify(details ?? {})], c);
    await post(c, { kind: "withdrawal_hold", key: `withdrawal:${w.id}:hold`, description: "حجز مبلغ طلب السحب", actorType: "captain", actorId: captainId,
      entries: [{ account: avail, amount: -amount }, { account: await captainAcc(c, captainId, "withdrawal_hold"), amount }] });
    return w;
  });
  const cap = await one("SELECT name FROM captains WHERE id=$1", [captainId]);
  await notifyAdmins("withdrawal", `طلب سحب من ${cap?.name}`, `${amount.toLocaleString("en")} د.ع`, { withdrawal_id: w.id });
  return w;
}

export async function processWithdrawal(id: string, adminId: string, action: "paid" | "rejected", note?: string) {
  const w = await tx(async (c) => {
    const w = await one("SELECT * FROM withdrawals WHERE id=$1 FOR UPDATE", [id], c);
    if (!w) throw notFound();
    if (w.status !== "requested") throw conflict("already_processed", "تمت معالجة هذا الطلب مسبقاً");
    const hold = await captainAcc(c, w.captain_id, "withdrawal_hold");
    const to = action === "paid" ? await sys(c, "captain_payouts") : await captainAcc(c, w.captain_id, "available");
    await post(c, { kind: action === "paid" ? "withdrawal_paid" : "withdrawal_rejected", key: `withdrawal:${w.id}:${action}`,
      description: action === "paid" ? "صرف طلب السحب" : "رفض طلب السحب وإرجاع المبلغ", reason: note ?? null, actorType: "admin", actorId: adminId,
      entries: [{ account: hold, amount: -w.amount }, { account: to, amount: w.amount }] });
    return one("UPDATE withdrawals SET status=$2, processed_at=now(), processed_by=$3, note=$4 WHERE id=$1 RETURNING *", [id, action, adminId, note ?? null], c);
  });
  await notify({ to: { type: "captain", id: w.captain_id }, kind: "withdrawal", title: action === "paid" ? "تم صرف طلب السحب ✅" : "تم رفض طلب السحب",
    body: action === "paid" ? `${w.amount.toLocaleString("en")} د.ع` : (note ?? "أعيد المبلغ إلى رصيدك"), data: { withdrawal_id: id } });
  emit(rooms.captain(w.captain_id), "wallet:update", {});
  return w;
}

/** Captain hands cash commission to the office: their (negative) balance goes back up. */
export async function settleCash(captainId: string, amount: number, adminId: string, note: string, key: string) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw bad("amount_invalid", "المبلغ غير صالح");
  await tx(async (c) => post(c, { kind: "cash_settlement", key, description: "تسوية نقدية مع الشركة", reason: note, actorType: "admin", actorId: adminId,
    entries: [{ account: await sys(c, "captain_payouts"), amount: -amount }, { account: await captainAcc(c, captainId, "available"), amount }] }));
  await notify({ to: { type: "captain", id: captainId }, kind: "settlement", title: "تم تسجيل تسوية نقدية", body: `${amount.toLocaleString("en")} د.ع — ${note}`, data: {} });
  emit(rooms.captain(captainId), "wallet:update", {});
  return captainBalances(pool, captainId);
}

/** Pays a bonus once per (rule, captain, period). */
export async function grantReward(ruleId: number | null, captainId: string, periodKey: string, amount: number, metric: number | null, note: string, adminId?: string) {
  const g = await tx(async (c) => {
    const g = await one(
      `INSERT INTO captain_reward_grants(rule_id, captain_id, period_key, amount, metric, granted_by, note) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT DO NOTHING RETURNING *`, [ruleId, captainId, periodKey, amount, metric, adminId ?? null, note], c);
    if (!g) return null;
    const t = await post(c, { kind: "captain_reward", key: `reward-grant:${g.id}`, description: `مكافأة: ${note}`, actorType: adminId ? "admin" : "system", actorId: adminId ?? null,
      entries: [{ account: await sys(c, "rewards_expense"), amount: -amount }, { account: await captainAcc(c, captainId, "available"), amount }] });
    await q("UPDATE captain_reward_grants SET transaction_id=$2 WHERE id=$1", [g.id, t.transactionId], c);
    return g;
  });
  if (g) {
    await notify({ to: { type: "captain", id: captainId }, kind: "reward", title: "حصلت على مكافأة 🏆", body: `${note} — ${amount.toLocaleString("en")} د.ع`, data: {} });
    emit(rooms.captain(captainId), "wallet:update", {});
  }
  return g;
}

/** Evaluates automatic reward rules for the last completed day / week / month. */
export async function evaluateRewards(now = new Date()) {
  const rules = await q("SELECT * FROM captain_reward_rules WHERE is_active AND period <> 'campaign'");
  let granted = 0;
  for (const r of rules) {
    const kind = r.period === "daily" ? "day" : r.period === "weekly" ? "week" : "month";
    const end = periodStart(kind, now);
    const start = addPeriod(kind, end, -1);
    if (r.starts_at && new Date(r.starts_at) > start) continue;
    if (r.ends_at && new Date(r.ends_at) < end) continue;
    const key = `${r.period}:${start.toISOString().slice(0, 10)}`;
    let rows: { captain_id: string; metric: number; n: number }[] = [];
    if (r.kind === "orders_count") {
      rows = await q(`SELECT captain_id, count(*)::numeric AS metric, count(*)::int AS n FROM orders
                       WHERE status='closed' AND closed_at >= $1 AND closed_at < $2 GROUP BY captain_id`, [start, end]);
    } else if (r.kind === "rating") {
      rows = await q(`SELECT captain_id, avg(rating)::numeric(4,2) AS metric, count(*)::int AS n FROM orders
                       WHERE status='closed' AND rating IS NOT NULL AND closed_at >= $1 AND closed_at < $2 GROUP BY captain_id`, [start, end]);
    } else if (r.kind === "online_hours") {
      rows = await q(`SELECT captain_id, (sum(extract(epoch FROM (LEAST(COALESCE(ended_at, now()), $2) - GREATEST(started_at, $1)))) / 3600)::numeric(10,2) AS metric, 0 AS n
                        FROM captain_shifts WHERE started_at < $2 AND COALESCE(ended_at, now()) > $1 GROUP BY captain_id`, [start, end]);
    }
    for (const row of rows) {
      if (Number(row.metric) >= Number(r.threshold) && row.n >= r.min_orders) {
        if (await grantReward(r.id, row.captain_id, key, r.amount, Number(row.metric), r.name_ar)) granted++;
      }
    }
  }
  return granted;
}
