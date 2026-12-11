import { randomInt } from "node:crypto";
import { one, q, tx, type Db } from "../db/pool.js";
import { humanCode } from "../lib/crypto.js";
import { bad, conflict } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { post, sys, walletOf } from "./ledger.js";
import { addPoints } from "./loyalty.js";
import { Effects, notify } from "./notify.js";

/*
 * Wheel of fortune: one free spin per customer per Baghdad day. The server picks the prize by weight (skipping prizes
 * that reached their daily limit), grants it in the same transaction and records the spin; the app only animates the
 * wheel to the slice it is told. Spinning never costs anything, so it stays a promotion, not a game of chance for money.
 */
const OFFSET_MS = 3 * 3600_000; // Asia/Baghdad, no DST
export const baghdadDay = (t = Date.now()) => new Date(t + OFFSET_MS).toISOString().slice(0, 10);
/** When the next spin opens: the coming Baghdad midnight. */
export const nextSpinAt = (t = Date.now()) => new Date(Date.parse(baghdadDay(t) + "T00:00:00Z") - OFFSET_MS + 86400_000).toISOString();

type Prize = { id: number; label_ar: string; label_en: string; kind: "wash" | "percent" | "wallet" | "points" | "none"; value: string;
  max_discount: number | null; service_id: number | null; weight: number; daily_limit: number | null; color: string; sort: number };

const publicPrize = (p: Prize) => ({ id: p.id, label_ar: p.label_ar, label_en: p.label_en, kind: p.kind, color: p.color });
/** A prize staff set up incompletely (a free wash with no service, a percent outside 1–100) is left off the wheel. */
const usable = (p: Prize) => (p.kind !== "wash" || p.service_id != null) && (p.kind !== "percent" || (Number(p.value) > 0 && Number(p.value) <= 100));
const activePrizes = async (db?: Db) => (await q<Prize>("SELECT * FROM wheel_prizes WHERE is_active ORDER BY sort, id", [], db)).filter(usable);

/** What a won prize turned into, for the customer's "my prizes" list. */
async function myPrizes(userId: string) {
  return q(`SELECT s.id, s.kind, s.label_ar, s.label_en, s.value, s.created_at, p.code, p.ends_at AS promo_expires_at,
                   (SELECT count(*)::int FROM promo_redemptions r WHERE r.promo_id=p.id AND r.reversed_at IS NULL) > 0 AS promo_used,
                   w.status AS credit_status, w.expires_at AS credit_expires_at
              FROM wheel_spins s LEFT JOIN promo_codes p ON p.id=s.promo_id LEFT JOIN wash_credits w ON w.id=s.credit_id
             WHERE s.user_id=$1 AND s.kind <> 'none' ORDER BY s.created_at DESC LIMIT 20`, [userId]);
}

export async function wheelState(userId: string) {
  const s = (await getSettings()).wheel ?? { enabled: false, expiry_days: 7 };
  const today = await one("SELECT id FROM wheel_spins WHERE user_id=$1 AND spin_day=$2", [userId, baghdadDay()]);
  const prizes = await activePrizes();
  return { enabled: !!s.enabled && prizes.length > 1, can_spin: !today, next_spin_at: nextSpinAt(), expiry_days: s.expiry_days,
    prizes: prizes.map(publicPrize), my_prizes: await myPrizes(userId) };
}

function pick(prizes: Prize[]) {
  const total = prizes.reduce((n, p) => n + p.weight, 0);
  let r = randomInt(total);
  for (const p of prizes) { if ((r -= p.weight) < 0) return p; }
  return prizes[prizes.length - 1];
}

export async function spin(userId: string) {
  const fx = new Effects();
  const out = await tx(async (c) => {
    const s = (await getSettings(c)).wheel ?? { enabled: false, expiry_days: 7 };
    if (!s.enabled) throw bad("wheel_off", "عجلة الحظ غير متاحة حالياً");
    await one("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId], c); // one spin at a time per customer
    const day = baghdadDay();
    if (await one("SELECT id FROM wheel_spins WHERE user_id=$1 AND spin_day=$2", [userId, day], c)) throw conflict("already_spun", "دوّرت العجلة اليوم، ارجع باجر 🎡");
    const prizes = await activePrizes(c);
    if (prizes.length < 2) throw bad("wheel_off", "عجلة الحظ غير متاحة حالياً");
    // Prizes that hit today's limit drop out; lock the rows so two winners can't both take the last one.
    await q("SELECT id FROM wheel_prizes WHERE is_active AND daily_limit IS NOT NULL ORDER BY id FOR UPDATE", [], c);
    const given = new Map((await q<{ prize_id: number; n: number }>("SELECT prize_id, count(*)::int n FROM wheel_spins WHERE spin_day=$1 GROUP BY prize_id", [day], c))
      .map((r) => [r.prize_id, r.n]));
    const open = prizes.filter((p) => p.weight > 0 && (p.daily_limit == null || (given.get(p.id) ?? 0) < p.daily_limit));
    const fallback = prizes.find((p) => p.kind === "none");
    const prize = open.length ? pick(open) : fallback;
    if (!prize) throw bad("wheel_off", "عجلة الحظ غير متاحة حالياً");

    const spinRow = await one<{ id: string }>(`INSERT INTO wheel_spins(user_id, spin_day, prize_id, kind, label_ar, label_en, value) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [userId, day, prize.id, prize.kind, prize.label_ar, prize.label_en, prize.value], c);
    const sid = spinRow!.id;
    const value = Number(prize.value);
    const expires = `now() + make_interval(days => ${Math.max(1, Math.min(90, Math.trunc(s.expiry_days || 7)))})`;
    let reward: Record<string, unknown> = {};
    if (prize.kind === "wash") {
      const price = await one<{ p: number }>("SELECT max(price)::bigint AS p FROM service_prices WHERE service_id=$1", [prize.service_id], c);
      const cr = await one<{ id: string; expires_at: string }>(`INSERT INTO wash_credits(user_id, service_id, unit_value, funding, source, expires_at)
                               VALUES ($1,$2,$3,'promo','wheel', ${expires}) RETURNING id, expires_at`, [userId, prize.service_id, price?.p ?? 0], c);
      await q("UPDATE wheel_spins SET credit_id=$2 WHERE id=$1", [sid, cr!.id], c);
      reward = { expires_at: cr!.expires_at };
    } else if (prize.kind === "percent") {
      let promo: any = null;
      for (let i = 0; !promo && i < 5; i++) {
        promo = await one(`INSERT INTO promo_codes(code, title_ar, title_en, kind, value, max_discount, min_order, max_uses, per_user_limit, ends_at, is_active, owner_user_id)
                           VALUES ($1,$2,$3,'percent',$4,$5,0,1,1, ${expires}, true, $6) ON CONFLICT (code) DO NOTHING RETURNING id, code, ends_at`,
          [`W${humanCode(7)}`, `عجلة الحظ: ${prize.label_ar}`, `Wheel: ${prize.label_en}`, value, prize.max_discount, userId], c);
      }
      await q("UPDATE wheel_spins SET promo_id=$2 WHERE id=$1", [sid, promo.id], c);
      reward = { code: promo.code, expires_at: promo.ends_at };
    } else if (prize.kind === "wallet" && value > 0) {
      await post(c, { kind: "wheel_prize", key: `wheel:${sid}`, description: `عجلة الحظ: ${prize.label_ar}`,
        entries: [{ account: await sys(c, "promo_expense"), amount: -value }, { account: await walletOf(c, userId), amount: value }] });
    } else if (prize.kind === "points" && value > 0) {
      await addPoints(c, userId, value, "wheel", sid, prize.label_ar);
    }
    if (prize.kind !== "none") {
      fx.add(() => notify({ to: { type: "customer", id: userId }, kind: "wheel", title: "ربحت بعجلة الحظ 🎉", body: prize.label_ar, data: { url: "/wheel" } }));
    }
    return { spin_id: sid, prize: publicPrize(prize), won: prize.kind !== "none", reward };
  });
  await fx.flush();
  return { ...out, next_spin_at: nextSpinAt(), my_prizes: await myPrizes(userId) };
}

/** Staff view: today's spins and what was given, plus the last week. */
export async function wheelStats() {
  const day = baghdadDay();
  const today = await q(`SELECT p.id, p.label_ar, p.kind, p.daily_limit, count(s.id)::int AS given
                           FROM wheel_prizes p LEFT JOIN wheel_spins s ON s.prize_id=p.id AND s.spin_day=$1
                          GROUP BY p.id ORDER BY p.sort, p.id`, [day]);
  const week = await q(`SELECT spin_day::text AS day, count(*)::int AS spins, count(*) FILTER (WHERE kind<>'none')::int AS wins
                          FROM wheel_spins WHERE spin_day > $1::date - 7 GROUP BY spin_day ORDER BY spin_day`, [day]);
  return { day, spins_today: today.reduce((n: number, r: any) => n + r.given, 0), today, week };
}
