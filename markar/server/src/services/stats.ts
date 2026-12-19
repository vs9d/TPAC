import { one, q } from "../db/pool.js";
import { addPeriod, periodStart } from "../lib/time.js";

const onlineHoursSql = `SELECT COALESCE(sum(extract(epoch FROM (LEAST(COALESCE(ended_at, now()), $3) - GREATEST(started_at, $2)))) / 3600, 0)::numeric(10,2) AS h
                          FROM captain_shifts WHERE captain_id=$1 AND started_at < $3 AND COALESCE(ended_at, now()) > $2`;

async function captainPeriod(captainId: string, start: Date, end: Date) {
  const offers = await one(
    `SELECT count(*)::int AS received,
            count(*) FILTER (WHERE status='accepted')::int AS accepted,
            count(*) FILTER (WHERE status='declined')::int AS declined,
            count(*) FILTER (WHERE status='expired')::int AS expired
       FROM dispatch_offers WHERE captain_id=$1 AND created_at >= $2 AND created_at < $3 AND attempt > 0`, [captainId, start, end]);
  const orders = await one(
    `SELECT count(*) FILTER (WHERE status='closed')::int AS completed,
            count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
            COALESCE(sum(captain_earning) FILTER (WHERE status='closed'), 0)::bigint AS earnings,
            avg(rating)::numeric(3,2) AS rating
       FROM orders WHERE captain_id=$1 AND accepted_at >= $2 AND accepted_at < $3`, [captainId, start, end]);
  const rewards = await one(`SELECT COALESCE(sum(amount),0)::bigint AS r FROM captain_reward_grants WHERE captain_id=$1 AND created_at >= $2 AND created_at < $3`, [captainId, start, end]);
  const hours = await one(onlineHoursSql, [captainId, start, end]);
  const assigned = (orders.completed ?? 0) + (orders.cancelled ?? 0);
  return {
    offers_received: offers.received, accepted: offers.accepted, declined: offers.declined, expired: offers.expired,
    completed: orders.completed, earnings: orders.earnings, rewards: rewards.r,
    rating: orders.rating ? Number(orders.rating) : null, online_hours: Number(hours.h),
    acceptance_rate: offers.received ? Math.round((offers.accepted / offers.received) * 100) : null,
    completion_rate: assigned ? Math.round((orders.completed / assigned) * 100) : null,
  };
}

export async function captainStats(captainId: string, now = new Date()) {
  const dayStart = periodStart("day", now);
  const monthStart = periodStart("month", now);
  const prevMonthStart = addPeriod("month", monthStart, -1);
  const [today, month, prevMonth] = await Promise.all([
    captainPeriod(captainId, dayStart, addPeriod("day", dayStart, 1)),
    captainPeriod(captainId, monthStart, addPeriod("month", monthStart, 1)),
    captainPeriod(captainId, prevMonthStart, monthStart),
  ]);
  const daysElapsed = Math.max(1, Math.ceil((now.getTime() - monthStart.getTime()) / 86400_000));
  const daily = await q(
    `SELECT to_char(closed_at AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD') AS day, count(*)::int AS orders, COALESCE(sum(captain_earning),0)::bigint AS earnings
       FROM orders WHERE captain_id=$1 AND status='closed' AND closed_at >= $2 GROUP BY 1 ORDER BY 1`, [captainId, monthStart]);
  const week = await q(
    `SELECT to_char(closed_at AT TIME ZONE 'Asia/Baghdad', 'YYYY-MM-DD') AS day, count(*)::int AS orders, COALESCE(sum(captain_earning),0)::bigint AS earnings
       FROM orders WHERE captain_id=$1 AND status='closed' AND closed_at >= now() - interval '7 days' GROUP BY 1 ORDER BY 1`, [captainId]);
  const rank = await one(
    `WITH t AS (SELECT captain_id, count(*) n FROM orders WHERE status='closed' AND closed_at >= $2 GROUP BY captain_id)
     SELECT (SELECT count(*) FROM t WHERE n > COALESCE((SELECT n FROM t WHERE captain_id=$1), 0))::int + 1 AS rank,
            (SELECT count(*)::int FROM captains WHERE status='active') AS total`, [captainId, monthStart]);
  return {
    today, month, prev_month: prevMonth,
    month_avg_per_day: Math.round((month.completed / daysElapsed) * 10) / 10,
    daily, week, rank: rank.rank, rank_total: rank.total,
  };
}

export async function adminDashboard(branchId: number | null = null) {
  const dayStart = periodStart("day");
  // $2: a branch (only its orders, captains and customers), or null for everything.
  const O = "($2::int IS NULL OR branch_id = $2)";
  const counts = await one(
    `SELECT (SELECT count(*)::int FROM users u WHERE $2::int IS NULL OR u.branch_id = $2
               OR EXISTS (SELECT 1 FROM orders o WHERE o.user_id=u.id AND o.branch_id=$2)) AS customers,
            (SELECT count(*)::int FROM captains WHERE ${O}) AS captains,
            (SELECT count(*)::int FROM captains WHERE status='active' AND is_online AND ${O}
               AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.captain_id=captains.id AND o.status IN ('accepted','en_route','arrived','washing'))) AS captains_available,
            (SELECT count(*)::int FROM captains WHERE NOT is_online AND ${O}) AS captains_offline,
            (SELECT count(DISTINCT captain_id)::int FROM orders WHERE status IN ('accepted','en_route','arrived','washing') AND ${O}) AS captains_busy,
            (SELECT count(*)::int FROM orders WHERE status IN ('awaiting_payment','received','searching','no_captain') AND ${O}) AS orders_new,
            (SELECT count(*)::int FROM orders WHERE status IN ('accepted','en_route','arrived','washing') AND ${O}) AS orders_active,
            (SELECT count(*)::int FROM orders WHERE status='closed' AND ${O}) AS orders_completed,
            (SELECT count(*)::int FROM orders WHERE status='cancelled' AND ${O}) AS orders_cancelled,
            (SELECT count(*)::int FROM orders WHERE status='closed' AND closed_at >= $1 AND ${O}) AS washes_today,
            (SELECT COALESCE(sum(total - refunded_amount),0)::bigint FROM orders WHERE status='closed' AND ${O}) AS sales,
            (SELECT COALESCE(sum(total - refunded_amount),0)::bigint FROM orders WHERE status='closed' AND closed_at >= $1 AND ${O}) AS sales_today,
            (SELECT COALESCE(sum(subtotal),0)::bigint FROM orders WHERE status='closed' AND ${O}) AS gross_sales,
            CASE WHEN $2::int IS NULL THEN (SELECT balance FROM ledger_accounts WHERE owner_type='system' AND kind='company_revenue') END AS company_revenue,
            CASE WHEN $2::int IS NULL THEN (SELECT COALESCE(sum(balance),0)::bigint FROM ledger_accounts WHERE owner_type='customer' AND kind='wallet') END AS wallets_total,
            (SELECT COALESCE(sum(a.balance),0)::bigint FROM ledger_accounts a JOIN captains c ON c.id=a.owner_id
              WHERE a.owner_type='captain' AND ($2::int IS NULL OR c.branch_id = $2)) AS captain_balances,
            CASE WHEN $2::int IS NULL THEN (SELECT count(*)::int FROM customer_subscriptions WHERE status='active' AND expires_at > now()) END AS subscriptions_active,
            (SELECT count(*)::int FROM withdrawals w JOIN captains c ON c.id=w.captain_id WHERE w.status='requested' AND ($2::int IS NULL OR c.branch_id = $2)) AS withdrawals_pending`,
    [dayStart, branchId]);
  return counts;
}

export async function salesSeries(period: "daily" | "weekly" | "monthly", branchId: number | null = null) {
  const spec = { daily: { trunc: "day", n: 30, step: "1 day" }, weekly: { trunc: "week", n: 12, step: "1 week" }, monthly: { trunc: "month", n: 12, step: "1 month" } }[period];
  return q(
    `WITH buckets AS (
        SELECT generate_series(date_trunc('${spec.trunc}', now() AT TIME ZONE 'Asia/Baghdad') - interval '${spec.step}' * ${spec.n - 1},
                               date_trunc('${spec.trunc}', now() AT TIME ZONE 'Asia/Baghdad'), interval '${spec.step}') AS b)
     SELECT to_char(b, 'YYYY-MM-DD') AS bucket,
            COALESCE(sum(o.total - o.refunded_amount) FILTER (WHERE o.status='closed'), 0)::bigint AS sales,
            COALESCE(sum(o.commission) FILTER (WHERE o.status='closed'), 0)::bigint AS commission,
            count(o.id) FILTER (WHERE o.status='closed')::int AS orders,
            count(o.id) FILTER (WHERE o.status='cancelled')::int AS cancelled
       FROM buckets LEFT JOIN orders o ON date_trunc('${spec.trunc}', o.created_at AT TIME ZONE 'Asia/Baghdad') = b AND ($1::int IS NULL OR o.branch_id = $1)
      GROUP BY b ORDER BY b`, [branchId]);
}
