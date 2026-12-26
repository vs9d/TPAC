import { one, q } from "../db/pool.js";
import { bad } from "../lib/errors.js";
import { addDays } from "./booking.js";

/** Whole Baghdad days, both ends included. A missing end is open: from the beginning / until now. */
export type DateRange = { from: string | null; to: string | null };

/** Reads ?from=&to= (YYYY-MM-DD). A day that does not exist, or an end before the start, is refused rather than guessed: these are money figures. */
export function dateRange(query: Record<string, unknown>): DateRange {
  const day = (v: unknown) => {
    if (v == null || v === "") return null;
    const s = String(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || addDays(s, 0) !== s) throw bad("bad_date", "التاريخ غير صحيح");
    return s;
  };
  const r = { from: day(query.from), to: day(query.to) };
  if (r.from && r.to && r.from > r.to) throw bad("bad_range", "تاريخ البداية بعد تاريخ النهاية");
  return r;
}

/** SQL condition for a timestamptz column inside the range held in parameters $a (from) and $b (to). */
export const inRange = (col: string, a: number, b: number) =>
  `($${a}::date IS NULL OR ${col} >= ($${a}::date::timestamp AT TIME ZONE 'Asia/Baghdad'))
   AND ($${b}::date IS NULL OR ${col} < (($${b}::date + 1)::timestamp AT TIME ZONE 'Asia/Baghdad'))`;

/** What happened between two dates. Read-only: balances and history are never touched. */
export async function financePeriod(r: DateRange) {
  const p = [r.from, r.to];
  const [orders, methods, moves, subs] = await Promise.all([
    one(`SELECT count(*) FILTER (WHERE status='closed' AND ${inRange("closed_at", 1, 2)})::int AS washes,
                count(*) FILTER (WHERE status='cancelled' AND ${inRange("cancelled_at", 1, 2)})::int AS cancelled,
                COALESCE(sum(COALESCE(captain_earning,0) + COALESCE(helper_earning,0)) FILTER (WHERE status='closed' AND ${inRange("closed_at", 1, 2)}),0)::bigint AS captain_earnings
           FROM orders`, p),
    q(`SELECT payment_method AS method, count(*)::int AS n, COALESCE(sum(total - refunded_amount),0)::bigint AS sales
         FROM orders WHERE status='closed' AND ${inRange("closed_at", 1, 2)} GROUP BY 1 ORDER BY 3 DESC, 2 DESC`, p),
    q(`SELECT a.kind, COALESCE(sum(e.amount),0)::bigint AS amount FROM ledger_entries e JOIN ledger_accounts a ON a.id=e.account_id
        WHERE a.owner_type='system' AND ${inRange("e.created_at", 1, 2)} GROUP BY 1`, p),
    one(`SELECT count(*)::int AS n, COALESCE(sum((plan_snapshot->>'price')::bigint),0)::bigint AS total
           FROM customer_subscriptions WHERE source IN ('purchase','renewal') AND ${inRange("created_at", 1, 2)}`, p),
  ]);
  const movement: Record<string, number> = Object.fromEntries(moves.map((m) => [m.kind, Number(m.amount)]));
  const m = (k: string) => movement[k] ?? 0;
  return {
    from: r.from, to: r.to, washes: orders.washes, cancelled: orders.cancelled, captain_earnings: Number(orders.captain_earnings),
    sales: methods.reduce((a, x) => a + Number(x.sales), 0), methods,
    commission: m("company_revenue"),
    // Expense accounts go down when the company pays, so these are positive costs.
    promo_cost: -m("promo_expense"), captain_bonuses: -m("rewards_expense"), goodwill: -m("refund_expense"),
    net: m("company_revenue") + m("promo_expense") + m("rewards_expense") + m("refund_expense"),
    subscriptions: { n: subs.n, total: Number(subs.total) },
    movement,
  };
}
