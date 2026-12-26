import { one, type Db } from "../db/pool.js";
import { bad } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";

const EARN_REASONS = new Set(["order", "subscription", "referral", "admin_bonus"]);

/**
 * Adds (or removes, with negative points) loyalty points. Idempotent per (user, reason, refId):
 * returns null if that exact movement was already recorded. Recomputes the tier on earning.
 */
export async function addPoints(db: Db, userId: string, points: number, reason: string, refId: string, note?: string) {
  points = Math.trunc(points);
  if (points === 0) return null;
  const u = await one<{ points_balance: number; lifetime_points: number }>(
    "SELECT points_balance, lifetime_points FROM users WHERE id=$1 FOR UPDATE", [userId], db);
  if (!u) throw new Error("user not found");
  if (u.points_balance + points < 0) throw bad("points_insufficient", "رصيد النقاط غير كافٍ");
  const ins = await one(
    `INSERT INTO loyalty_entries(user_id, points, reason, ref_id, note, balance_after) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id, reason, ref_id) DO NOTHING RETURNING id`,
    [userId, points, reason, refId, note ?? null, u.points_balance + points], db);
  if (!ins) return null;
  const lifetimeDelta = points > 0 && EARN_REASONS.has(reason) ? points : 0;
  await one(
    `UPDATE users SET points_balance = points_balance + $2, lifetime_points = lifetime_points + $3,
            tier_id = (SELECT id FROM loyalty_tiers WHERE min_points <= lifetime_points + $3 ORDER BY min_points DESC LIMIT 1)
      WHERE id=$1 RETURNING id`, [userId, points, lifetimeDelta], db);
  return { points, balance: u.points_balance + points };
}

/** Points a paid amount earns for this user (tier multiplier applied). */
export async function pointsForAmount(db: Db, userId: string, amount: number) {
  const s = await getSettings(db);
  if (!s.loyalty.enabled || amount <= 0) return 0;
  const t = await one<{ m: number }>(
    "SELECT COALESCE(t.points_multiplier, 1) m FROM users u LEFT JOIN loyalty_tiers t ON t.id=u.tier_id WHERE u.id=$1", [userId], db);
  return Math.floor((amount / 1000) * s.loyalty.points_per_1000 * Number(t?.m ?? 1));
}
