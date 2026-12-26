import type { Db } from "../db/pool.js";
import { one, q } from "../db/pool.js";
import { AppError } from "../lib/errors.js";

export type OwnerType = "customer" | "captain" | "system";
export type SystemAccount = "escrow" | "company_revenue" | "promo_expense" | "deferred_revenue" | "gift_liability"
  | "gateway_clearing" | "captain_payouts" | "rewards_expense" | "refund_expense" | "adjustments"
  | "company_receivable" | "company_receipts";

const NEGATIVE_OK: Record<string, boolean> = { wallet: false, pending: false, withdrawal_hold: false, available: true };

export async function accountId(db: Db, ownerType: OwnerType, ownerId: string | null, kind: string): Promise<string> {
  const find = () => one<{ id: string }>(
    "SELECT id FROM ledger_accounts WHERE owner_type=$1 AND owner_id IS NOT DISTINCT FROM $2 AND kind=$3", [ownerType, ownerId, kind], db);
  const found = await find();
  if (found) return found.id;
  if (ownerType === "system") throw new Error(`system account ${kind} missing`);
  await q("INSERT INTO ledger_accounts(owner_type, owner_id, kind, allow_negative) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
    [ownerType, ownerId, kind, NEGATIVE_OK[kind] ?? false], db);
  return (await find())!.id;
}

export const sys = (db: Db, kind: SystemAccount) => accountId(db, "system", null, kind);
export const walletOf = (db: Db, userId: string) => accountId(db, "customer", userId, "wallet");
export const captainAcc = (db: Db, captainId: string, kind: "available" | "pending" | "withdrawal_hold") =>
  accountId(db, "captain", captainId, kind);

export type PostInput = {
  kind: string;
  key: string;                // idempotency key — the same key never posts twice
  description: string;
  entries: { account: string; amount: number }[];
  orderId?: string | null;
  reason?: string | null;
  actorType?: string;
  actorId?: string | null;
  meta?: Record<string, unknown>;
};

/** Posts a balanced transaction. Throws `insufficient_balance` if a non-negative account would go below zero. */
export async function post(db: Db, p: PostInput): Promise<{ transactionId: string; created: boolean }> {
  const entries = p.entries.filter((e) => e.amount !== 0);
  if (entries.length < 2) throw new Error("ledger post needs at least two non-zero entries");
  for (const e of entries) if (!Number.isSafeInteger(e.amount)) throw new Error("ledger amounts must be integers");
  try {
    const r = await one<{ transaction_id: string; created: boolean }>(
      "SELECT * FROM post_ledger_transaction($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9::jsonb)",
      [p.kind, p.key, p.description, JSON.stringify(entries), p.orderId ?? null, p.reason ?? null,
        p.actorType ?? "system", p.actorId ?? null, JSON.stringify(p.meta ?? {})], db);
    return { transactionId: r!.transaction_id, created: r!.created };
  } catch (e: any) {
    if (e?.code === "23514" && String(e?.constraint ?? e?.message).includes("ledger_accounts")) {
      throw new AppError(402, "insufficient_balance", "الرصيد غير كافٍ لإتمام العملية");
    }
    throw e;
  }
}

export async function balanceOf(db: Db, accId: string): Promise<number> {
  const r = await one<{ balance: number }>("SELECT balance FROM ledger_accounts WHERE id=$1", [accId], db);
  return r?.balance ?? 0;
}

export async function walletBalance(db: Db, userId: string) {
  const r = await one<{ balance: number }>(
    "SELECT balance FROM ledger_accounts WHERE owner_type='customer' AND owner_id=$1 AND kind='wallet'", [userId], db);
  return r?.balance ?? 0;
}

export async function captainBalances(db: Db, captainId: string) {
  const rows = await q<{ kind: string; balance: number }>(
    "SELECT kind, balance FROM ledger_accounts WHERE owner_type='captain' AND owner_id=$1", [captainId], db);
  const m = Object.fromEntries(rows.map((r) => [r.kind, r.balance]));
  return { available: m.available ?? 0, pending: m.pending ?? 0, withdrawal_hold: m.withdrawal_hold ?? 0 };
}

/** Statement lines for one account, newest first. */
export async function statement(db: Db, accId: string, limit = 50, before?: number) {
  return q(
    `SELECT e.id, e.amount, e.balance_after, e.created_at, t.kind, t.description, t.reason, t.order_id, o.order_no
       FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
       LEFT JOIN orders o ON o.id = t.order_id
      WHERE e.account_id = $1 AND ($3::bigint IS NULL OR e.id < $3)
      ORDER BY e.id DESC LIMIT $2`, [accId, limit, before ?? null], db);
}
