/**
 * Subscriptions, gifts, wallet top-ups and loyalty rewards: everything a customer buys besides a single wash.
 * Each purchase is a ledger movement with a deterministic idempotency key, so retries never charge twice.
 */
import type pg from "pg";
import { one, pool, q, tx, type Db } from "../db/pool.js";
import { humanCode } from "../lib/crypto.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { maskPhone, normalizeIraqiPhone } from "../lib/phone.js";
import { getSettings } from "../lib/settings.js";
import { post, sys, walletOf } from "./ledger.js";
import { addPoints } from "./loyalty.js";
import { Effects, notify } from "./notify.js";
import { sendSms } from "./sms.js";
import { config } from "../config.js";

// ----------------------------------------------------------- subscriptions
export async function activeSubscriptions(db: Db, userId: string) {
  return q(`SELECT s.*, (s.washes_total - s.washes_used) AS remaining FROM customer_subscriptions s
             WHERE s.user_id=$1 AND s.status='active' AND s.expires_at > now() ORDER BY s.expires_at`, [userId], db);
}

/**
 * What was added to a plan (a service, a car type) also reaches its current subscribers. What was removed stays with
 * the people who bought it. A plan priced by car size keeps covering only the size that was paid for.
 */
export async function syncPlanCoverage(planId: number) {
  await tx(async (c) => {
    const plan = await one("SELECT * FROM subscription_plans WHERE id=$1 AND deleted_at IS NULL", [planId], c);
    if (!plan) return;
    const perCar = Object.keys(plan.prices ?? {}).length > 0;
    for (const s of await q("SELECT id, plan_snapshot FROM customer_subscriptions WHERE plan_id=$1 AND expires_at > now() FOR UPDATE", [planId], c)) {
      const snap = s.plan_snapshot, services: number[] = snap.service_ids ?? [], cars: number[] = snap.vehicle_type_ids ?? [];
      const service_ids = [...new Set([...services, ...plan.service_ids])];
      const vehicle_type_ids = perCar || snap.vehicle_type_id != null || !cars.length ? cars
        : plan.vehicle_type_ids.length ? [...new Set([...cars, ...plan.vehicle_type_ids])] : [];
      if (service_ids.length === services.length && vehicle_type_ids.length === cars.length) continue;
      await q("UPDATE customer_subscriptions SET plan_snapshot = plan_snapshot || $2::jsonb WHERE id=$1", [s.id, JSON.stringify({ service_ids, vehicle_type_ids })], c);
    }
  });
}

/**
 * A plan priced by car size costs the chosen car type's price and then covers that car type only.
 * A plan without per-car prices keeps its single price and its own list of car types.
 */
export function planPrice(plan: any, vehicleTypeId?: number | null) {
  const prices: Record<string, number> = plan.prices ?? {};
  if (Object.keys(prices).length) {
    const p = vehicleTypeId != null ? Number(prices[String(vehicleTypeId)]) : NaN;
    if (!Number.isFinite(p) || p <= 0) throw bad("vehicle_type_required", "اختار حجم سيارتك حتى نحسب سعر الباقة");
    return { price: Math.trunc(p), vehicle_type_ids: [Number(vehicleTypeId)], vehicle_type_id: Number(vehicleTypeId) as number | null };
  }
  return { price: Number(plan.price), vehicle_type_ids: plan.vehicle_type_ids as number[], vehicle_type_id: null as number | null };
}

/**
 * The car a subscription is bought for: one of the customer's own registered cars. Its size sets the price, so the
 * size sent by the app must agree with the car (or is taken from it).
 */
export async function subscriptionCar(db: Db, userId: string, vehicleId?: string | null, vehicleTypeId?: number | null) {
  if (!vehicleId) return { vehicleId: null as string | null, vehicleTypeId: vehicleTypeId ?? null };
  const v = await one<{ id: string; vehicle_type_id: number }>(
    "SELECT id, vehicle_type_id FROM customer_vehicles WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL AND company_id IS NULL", [vehicleId, userId], db);
  if (!v) throw bad("vehicle_not_found", "اختار سيارة من سياراتك");
  if (vehicleTypeId != null && vehicleTypeId !== v.vehicle_type_id) throw bad("vehicle_type_mismatch", "حجم السيارة ما يطابق السيارة المختارة");
  return { vehicleId: v.id, vehicleTypeId: v.vehicle_type_id };
}

/** Creates the subscription and moves its price into deferred revenue (released wash by wash). */
export async function grantSubscription(c: pg.PoolClient, userId: string, planId: number, source: "purchase" | "gift" | "admin" | "renewal",
  fundingAccount: string, key: string, giftId?: string, vehicleTypeId?: number | null, paid?: number, vehicleId?: string | null) {
  const plan = await one("SELECT * FROM subscription_plans WHERE id=$1 AND deleted_at IS NULL", [planId], c);
  if (!plan) throw notFound("الباقة غير موجودة");
  const pp = planPrice(plan, vehicleTypeId);
  // What was actually paid wins (a gift bought before a price change), else today's price.
  const price = paid ?? pp.price;
  const unit = Math.floor(price / plan.washes);
  const breakage = price - unit * plan.washes; // rounding remainder is recognised immediately
  const sub = await one(
    `INSERT INTO customer_subscriptions(user_id, plan_id, plan_snapshot, washes_total, unit_value, expires_at, source, gift_id, vehicle_id, code)
     VALUES ($1,$2,$3,$4,$5, now() + make_interval(days => $6), $7, $8, $9, $10) RETURNING *`,
    [userId, plan.id, JSON.stringify({ name_ar: plan.name_ar, name_en: plan.name_en, price, washes: plan.washes,
      duration_days: plan.duration_days, vehicle_type_ids: pp.vehicle_type_ids, vehicle_type_id: pp.vehicle_type_id, service_ids: plan.service_ids, is_renewable: plan.is_renewable,
      tier: plan.tier ?? null, features: plan.features ?? [] }),
      plan.washes, unit, plan.duration_days, source, giftId ?? null, vehicleId ?? null, `SUB-${humanCode(8)}`], c);
  if (price > 0) {
    await post(c, { kind: "subscription_purchase", key, description: `اشتراك ${plan.name_ar}`, meta: { subscription_id: sub.id },
      entries: [{ account: fundingAccount, amount: -price }, { account: await sys(c, "deferred_revenue"), amount: unit * plan.washes },
        { account: await sys(c, "company_revenue"), amount: breakage }] });
  }
  return { sub, plan, price };
}

export async function buySubscriptionWithWallet(userId: string, planId: number, requestKey: string, vehicleTypeId?: number | null, vehicleId?: string | null) {
  const s = await getSettings();
  const fx = new Effects();
  const sub = await tx(async (c) => {
    const plan = await one("SELECT * FROM subscription_plans WHERE id=$1 AND is_active AND deleted_at IS NULL", [planId], c);
    if (!plan) throw bad("plan_unavailable", "الباقة غير متاحة");
    const done = await one("SELECT meta->>'subscription_id' AS id FROM ledger_transactions WHERE idempotency_key=$1", [`sub:${userId}:${requestKey}`], c);
    if (done) return one("SELECT * FROM customer_subscriptions WHERE id=$1", [done.id], c);
    const car = await subscriptionCar(c, userId, vehicleId, vehicleTypeId);
    const { sub } = await grantSubscription(c, userId, planId, "purchase", await walletOf(c, userId), `sub:${userId}:${requestKey}`, undefined, car.vehicleTypeId, undefined, car.vehicleId);
    if (s.loyalty.enabled && s.loyalty.subscription_bonus > 0) {
      await addPoints(c, userId, s.loyalty.subscription_bonus, "subscription", sub.id, `مكافأة اشتراك ${plan.name_ar}`);
    }
    fx.add(() => notify({ to: { type: "customer", id: userId }, kind: "subscription", title: "تم تفعيل اشتراكك 🎉",
      body: `${plan.name_ar}: ${plan.washes} غسلة حتى ${new Date(sub.expires_at).toLocaleDateString("ar-IQ")}. رقم الاشتراك ${sub.code}`, data: { subscription_id: sub.id, url: "/subscriptions" } }));
    return sub;
  });
  await fx.flush();
  return sub;
}

/**
 * A subscription wash is finished: it now counts as used. Sends the "10 left" / "5 left" reminder once each.
 * Runs inside the order's completion transaction; notifications go out after it commits.
 */
export async function subscriptionWashDone(c: pg.PoolClient, fx: Effects, orderId: string) {
  const u = await one<{ subscription_id: string }>(
    "UPDATE subscription_usages SET completed_at=now() WHERE order_id=$1 AND reversed_at IS NULL AND completed_at IS NULL RETURNING subscription_id", [orderId], c);
  if (!u) return;
  const sub = await one("SELECT * FROM customer_subscriptions WHERE id=$1 FOR UPDATE", [u.subscription_id], c);
  if (!sub) return;
  const left = sub.washes_total - sub.washes_used;
  const marks = [10, 5].filter((n) => left <= n && !sub.notified.includes(`left${n}`));
  if (!marks.length || left <= 0) return;
  await q("UPDATE customer_subscriptions SET notified = notified || $2::text[] WHERE id=$1", [sub.id, marks.map((n) => `left${n}`)], c);
  fx.add(() => notify({ to: { type: "customer", id: sub.user_id }, kind: "subscription", title: `باقي ${left} غسلات باشتراكك`,
    body: `${sub.plan_snapshot.name_ar}: ينتهي ${new Date(sub.expires_at).toLocaleDateString("ar-IQ")}`, data: { subscription_id: sub.id, url: "/subscriptions" } }));
}

/** Used = finished washes; held = booked and not finished yet; remaining = what can still be booked. */
export const SUB_COUNTS = `
  (SELECT count(*)::int FROM subscription_usages su WHERE su.subscription_id=s.id AND su.reversed_at IS NULL AND su.completed_at IS NOT NULL) AS washes_done,
  (SELECT count(*)::int FROM subscription_usages su WHERE su.subscription_id=s.id AND su.reversed_at IS NULL AND su.completed_at IS NULL) AS washes_held,
  s.washes_total - s.washes_used AS remaining`;

/** The admin pauses a subscription or brings it back (an exhausted or expired one stays as it is). */
export async function setSubscriptionStatus(subId: string, to: "active" | "suspended") {
  return tx(async (c) => {
    const sub = await one("SELECT * FROM customer_subscriptions WHERE id=$1 FOR UPDATE", [subId], c);
    if (!sub) throw notFound("الاشتراك غير موجود");
    if (to === "suspended" && sub.status !== "active") throw conflict("invalid_status", "الاشتراك مو فعّال حتى يتوقف");
    if (to === "active") {
      if (sub.status !== "suspended") throw conflict("invalid_status", "الاشتراك مو موقوف");
      if (new Date(sub.expires_at) <= new Date()) throw conflict("subscription_expired", "الاشتراك منتهي");
    }
    const status = to === "active" && sub.washes_used >= sub.washes_total ? "exhausted" : to;
    const r = await one("UPDATE customer_subscriptions SET status=$2 WHERE id=$1 RETURNING *", [subId, status], c);
    return { before: sub.status, after: r };
  });
}

export async function setAutoRenew(userId: string, subId: string, on: boolean) {
  const r = await one("UPDATE customer_subscriptions SET auto_renew=$3 WHERE id=$1 AND user_id=$2 AND status IN ('active','exhausted') RETURNING id", [subId, userId, on]);
  if (!r) throw notFound("الاشتراك غير موجود");
}

/** Expiry, breakage recognition, reminders and auto-renewal. */
export async function subscriptionHousekeeping() {
  const s = await getSettings();
  // Reminders 30 and 7 days before the end, each sent once.
  for (const days of [30, 7]) {
    const due = await q(
      `UPDATE customer_subscriptions SET notified = array_append(notified, $2)
        WHERE status='active' AND NOT ($2 = ANY(notified)) AND expires_at > now() AND expires_at < now() + make_interval(days => $1)
          AND created_at < now() - interval '1 day'
        RETURNING id, user_id, plan_snapshot, expires_at, washes_total - washes_used AS remaining`, [days, `days${days}`]);
    for (const r of due) {
      await notify({ to: { type: "customer", id: r.user_id }, kind: "subscription_expiring",
        title: days === 7 ? "باقي أسبوع على اشتراكك ⏳" : "باقي شهر على اشتراكك",
        body: `${r.plan_snapshot.name_ar}: ينتهي ${new Date(r.expires_at).toLocaleDateString("ar-IQ")}${r.remaining > 0 ? `، وعندك ${r.remaining} غسلة. احجزها قبل لا تنتهي` : ""}`,
        data: { subscription_id: r.id, url: "/subscriptions" } });
    }
  }
  // Expire, recognise unused washes as revenue, then try auto-renew.
  const expired = await q(`SELECT * FROM customer_subscriptions WHERE status IN ('active','exhausted','suspended') AND expires_at <= now() LIMIT 200`);
  for (const sub of expired) {
    await tx(async (c) => {
      const locked = await one("SELECT * FROM customer_subscriptions WHERE id=$1 AND status IN ('active','exhausted','suspended') FOR UPDATE", [sub.id], c);
      if (!locked) return;
      await q("UPDATE customer_subscriptions SET status='expired' WHERE id=$1", [sub.id], c);
      const unused = (locked.washes_total - locked.washes_used) * locked.unit_value;
      if (unused > 0) {
        await post(c, { kind: "subscription_breakage", key: `sub:${sub.id}:breakage`, description: "غسلات غير مستخدمة عند انتهاء الاشتراك",
          entries: [{ account: await sys(c, "deferred_revenue"), amount: -unused }, { account: await sys(c, "company_revenue"), amount: unused }] });
      }
    });
    if (sub.auto_renew && sub.plan_snapshot.is_renewable && sub.status !== "suspended") {
      try {
        await tx(async (c) => {
          const plan = await one("SELECT * FROM subscription_plans WHERE id=$1 AND is_active AND is_renewable AND deleted_at IS NULL", [sub.plan_id], c);
          if (!plan) throw bad("plan_unavailable", "الباقة لم تعد متاحة");
          const { sub: n } = await grantSubscription(c, sub.user_id, sub.plan_id, "renewal", await walletOf(c, sub.user_id), `sub:${sub.id}:renewal`, undefined, sub.plan_snapshot.vehicle_type_id ?? null, undefined, sub.vehicle_id ?? null);
          await q("UPDATE customer_subscriptions SET auto_renew=true WHERE id=$1", [n.id], c);
        });
        await notify({ to: { type: "customer", id: sub.user_id }, kind: "subscription", title: "تم تجديد اشتراكك تلقائياً", body: sub.plan_snapshot.name_ar, data: {} });
      } catch (e: any) {
        await notify({ to: { type: "customer", id: sub.user_id }, kind: "subscription_expiring", title: "تعذّر تجديد اشتراكك",
          body: e?.code === "insufficient_balance" ? "رصيد المحفظة غير كافٍ. اشحن المحفظة وجدّد من صفحة الاشتراكات" : (e?.message ?? ""), data: {} });
      }
    } else {
      await notify({ to: { type: "customer", id: sub.user_id }, kind: "subscription_expired", title: "انتهى اشتراكك", body: `${sub.plan_snapshot.name_ar} — جدّده من صفحة الاشتراكات`, data: {} });
    }
  }
}

// -------------------------------------------------------------------- gifts
export type GiftInput = { kind: "wash" | "subscription" | "balance" | "package"; recipientPhone: string; message?: string | null;
  serviceId?: number; vehicleTypeId?: number; planId?: number; amount?: number; quantity?: number; design?: string | null };

/** The designed gift cards the sender can pick (drawn by the apps); the title goes into the notification. */
export const GIFT_DESIGNS: Record<string, string> = {
  classic: "هدية من القلب", thanks: "شكراً لك", birthday: "عيد ميلاد سعيد", love: "مع حبي", congrats: "ألف مبروك",
  eid: "عيد مبارك", ramadan: "رمضان كريم", graduation: "مبروك التخرج",
};
export const giftDesign = (d?: string | null) => (d && d in GIFT_DESIGNS ? d : "classic");

export async function priceGift(db: Db, g: GiftInput) {
  const s = await getSettings(db);
  if (g.kind === "balance") {
    const amount = Math.floor(g.amount ?? 0);
    if (amount < 1000 || amount % 250 !== 0) throw bad("amount_invalid", "أدخل مبلغاً صحيحاً (من مضاعفات 250 د.ع)");
    if (amount > s.gifts.max_balance_gift) throw bad("amount_too_high", `الحد الأقصى لهدية الرصيد ${s.gifts.max_balance_gift.toLocaleString("en")} د.ع`);
    return { amount, unit: amount, quantity: 1 };
  }
  if (g.kind === "subscription") {
    const plan = await one("SELECT * FROM subscription_plans WHERE id=$1 AND is_active AND is_giftable AND deleted_at IS NULL", [g.planId], db);
    if (!plan) throw bad("plan_unavailable", "هذه الباقة غير متاحة كهدية");
    const { price } = planPrice(plan, g.vehicleTypeId);
    return { amount: price, unit: price, quantity: 1, plan };
  }
  const quantity = g.kind === "package" ? Math.floor(g.quantity ?? 2) : 1;
  if (g.kind === "package" && (quantity < 2 || quantity > 20)) throw bad("quantity_invalid", "عدد الغسلات في الباقة من 2 إلى 20");
  const p = await one(`SELECT p.price FROM service_prices p JOIN services s ON s.id=p.service_id
                        WHERE p.service_id=$1 AND p.vehicle_type_id=$2 AND s.is_active AND s.kind='main'`, [g.serviceId, g.vehicleTypeId], db);
  if (!p) throw bad("service_unavailable", "الخدمة غير متاحة لهذا النوع من السيارات");
  return { amount: p.price * quantity, unit: p.price, quantity };
}

export async function sendGift(senderId: string, g: GiftInput) {
  const phone = normalizeIraqiPhone(g.recipientPhone);
  if (!phone) throw bad("phone_invalid", "رقم هاتف المستلم غير صحيح");
  const s = await getSettings();
  const fx = new Effects();
  const gift = await tx(async (c) => {
    const sender = await one("SELECT phone, name FROM users WHERE id=$1", [senderId], c);
    if (sender.phone === phone) throw bad("self_gift", "لا يمكنك إرسال هدية لنفسك");
    const price = await priceGift(c, g);
    const recipient = await one("SELECT id FROM users WHERE phone=$1", [phone], c);
    const gift = await one(
      `INSERT INTO gifts(code, sender_id, recipient_phone, recipient_id, kind, service_id, vehicle_type_id, plan_id, quantity, amount, unit_value, message, status, expires_at, design)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending', now() + make_interval(days => $13), $14) RETURNING *`,
      [humanCode(8), senderId, phone, recipient?.id ?? null, g.kind, g.serviceId ?? null, g.vehicleTypeId ?? null, g.planId ?? null,
        price.quantity, price.amount, price.unit, g.message?.slice(0, 300) ?? null, s.gifts.expiry_days, giftDesign(g.design)], c);
    await post(c, { kind: "gift_purchase", key: `gift:${gift.id}:pay`, description: `هدية إلى ${maskPhone(phone)}`, actorType: "customer", actorId: senderId,
      entries: [{ account: await walletOf(c, senderId), amount: -price.amount }, { account: await sys(c, "gift_liability"), amount: price.amount }] });
    fx.add(() => announceGift(gift.id, sender.name));
    return gift;
  });
  await fx.flush();
  return gift;
}

async function announceGift(giftId: string, senderName: string | null) {
  const g = await one("SELECT * FROM gifts WHERE id=$1", [giftId]);
  const from = senderName || "صديقك";
  const what = await giftLabel(g);
  const occasion = g.design && g.design !== "classic" ? ` — ${GIFT_DESIGNS[g.design]}` : "";
  if (g.recipient_id) {
    await notify({ to: { type: "customer", id: g.recipient_id }, kind: "gift", title: `🎁 ${from} أرسل لك هدية${occasion}`,
      body: `${what}${g.message ? ` — «${g.message}»` : ""}. افتح الهدايا لاستلامها`, data: { gift_id: g.id } });
  } else {
    await sendSms(g.recipient_phone, `🎁 ${from} أرسل لك ${what} من مركار. حمّل التطبيق وسجّل بهذا الرقم لاستلامها: ${config.publicUrl}/gifts`).catch(() => {});
  }
}

export async function giftLabel(g: any) {
  if (g.kind === "balance") return `رصيد ${Number(g.amount).toLocaleString("en")} د.ع`;
  if (g.kind === "subscription") { const p = await one("SELECT name_ar FROM subscription_plans WHERE id=$1", [g.plan_id]); return `اشتراك «${p?.name_ar ?? ""}»`; }
  const s = await one("SELECT name_ar FROM services WHERE id=$1", [g.service_id]);
  return g.kind === "package" ? `باقة ${g.quantity} غسلات (${s?.name_ar ?? ""})` : `غسلة ${s?.name_ar ?? ""}`;
}

/** Only the owner of the verified recipient phone can claim (login is OTP-verified, so the phone is proven). */
export async function claimGift(userId: string, giftId: string) {
  const fx = new Effects();
  const out = await tx(async (c) => {
    const user = await one("SELECT phone FROM users WHERE id=$1", [userId], c);
    const g = await one("SELECT * FROM gifts WHERE id=$1 FOR UPDATE", [giftId], c);
    if (!g || g.recipient_phone !== user.phone) throw notFound("الهدية غير موجودة");
    if (g.status !== "pending") throw conflict("gift_unavailable", g.status === "claimed" ? "تم استلام هذه الهدية مسبقاً" : "انتهت صلاحية الهدية");
    if (new Date(g.expires_at) <= new Date()) throw conflict("gift_expired", "انتهت صلاحية الهدية");
    const liability = await sys(c, "gift_liability");
    if (g.kind === "balance") {
      await post(c, { kind: "gift_claim", key: `gift:${g.id}:claim`, description: "استلام هدية رصيد",
        entries: [{ account: liability, amount: -g.amount }, { account: await walletOf(c, userId), amount: g.amount }] });
    } else if (g.kind === "subscription") {
      await grantSubscription(c, userId, g.plan_id, "gift", liability, `gift:${g.id}:claim`, g.id, g.vehicle_type_id, Number(g.amount));
    } else {
      await post(c, { kind: "gift_claim", key: `gift:${g.id}:claim`, description: "استلام هدية غسلات",
        entries: [{ account: liability, amount: -g.amount }, { account: await sys(c, "deferred_revenue"), amount: g.amount }] });
      for (let i = 0; i < g.quantity; i++) {
        await q(`INSERT INTO wash_credits(user_id, service_id, vehicle_type_id, unit_value, funding, source, gift_id, expires_at)
                 VALUES ($1,$2,$3,$4,'deferred',$5,$6, now() + interval '180 days')`,
          [userId, g.service_id, g.vehicle_type_id, g.unit_value, g.kind === "package" ? "package" : "gift", g.id], c);
      }
    }
    await q("UPDATE gifts SET status='claimed', claimed_at=now(), recipient_id=$2 WHERE id=$1", [g.id, userId], c);
    fx.add(async () => notify({ to: { type: "customer", id: g.sender_id }, kind: "gift", title: "تم استلام هديتك 💚",
      body: `استلم ${maskPhone(g.recipient_phone)} هديتك`, data: { gift_id: g.id } }));
    return g;
  });
  await fx.flush();
  return out;
}

/** Unclaimed gifts past expiry go back to the sender's wallet. */
export async function expireGifts() {
  const rows = await q("SELECT id FROM gifts WHERE status='pending' AND expires_at <= now() LIMIT 200");
  for (const r of rows) {
    const g = await tx(async (c) => {
      const g = await one("SELECT * FROM gifts WHERE id=$1 AND status='pending' FOR UPDATE", [r.id], c);
      if (!g) return null;
      await post(c, { kind: "gift_refund", key: `gift:${g.id}:refund`, description: "استرجاع هدية لم تُستلم",
        entries: [{ account: await sys(c, "gift_liability"), amount: -g.amount }, { account: await walletOf(c, g.sender_id), amount: g.amount }] });
      await q("UPDATE gifts SET status='refunded' WHERE id=$1", [g.id], c);
      return g;
    });
    if (g) await notify({ to: { type: "customer", id: g.sender_id }, kind: "wallet", title: "أعيدت قيمة هديتك",
      body: `لم يستلم ${maskPhone(g.recipient_phone)} الهدية خلال المدة، وأعدنا ${g.amount.toLocaleString("en")} د.ع لمحفظتك`, data: {} });
  }
}

/** Links gifts sent to a phone before that person registered. */
export async function linkPendingGifts(userId: string, phone: string) {
  await q("UPDATE gifts SET recipient_id=$1 WHERE recipient_phone=$2 AND recipient_id IS NULL", [userId, phone]);
}

// ------------------------------------------------------------ loyalty shop
export async function redeemReward(userId: string, rewardId: number) {
  const fx = new Effects();
  const r = await tx(async (c) => {
    const rw = await one("SELECT * FROM loyalty_rewards WHERE id=$1 AND is_active", [rewardId], c);
    if (!rw) throw notFound("المكافأة غير متاحة");
    const u = await one("SELECT u.points_balance, t.min_points FROM users u LEFT JOIN loyalty_tiers t ON t.id=u.tier_id WHERE u.id=$1", [userId], c);
    if (rw.min_tier_id) {
      const need = await one("SELECT min_points, name_ar FROM loyalty_tiers WHERE id=$1", [rw.min_tier_id], c);
      if ((u.min_points ?? 0) < need.min_points) throw bad("tier_required", `هذه المكافأة لمستوى ${need.name_ar} فأعلى`);
    }
    const ref = `${rewardId}:${Date.now()}`;
    await addPoints(c, userId, -rw.points_cost, "reward", ref, rw.name_ar);
    if (rw.kind === "wallet") {
      await post(c, { kind: "loyalty_reward", key: `reward:${userId}:${ref}`, description: rw.name_ar,
        entries: [{ account: await sys(c, "promo_expense"), amount: -rw.amount }, { account: await walletOf(c, userId), amount: rw.amount }] });
    } else {
      const price = await one("SELECT max(price) AS p FROM service_prices WHERE service_id=$1 AND ($2::int IS NULL OR vehicle_type_id=$2)", [rw.service_id, rw.vehicle_type_id], c);
      await q(`INSERT INTO wash_credits(user_id, service_id, vehicle_type_id, unit_value, funding, source, expires_at)
               VALUES ($1,$2,$3,$4,'promo','loyalty', now() + interval '90 days')`, [userId, rw.service_id, rw.vehicle_type_id, price?.p ?? 0], c);
    }
    fx.add(() => notify({ to: { type: "customer", id: userId }, kind: "points", title: "تم استبدال النقاط ✅", body: rw.name_ar, data: {} }));
    return rw;
  });
  await fx.flush();
  return r;
}

// ------------------------------------------------------- admin adjustments
export async function adminAdjustWallet(db: pg.PoolClient, ownerType: "customer" | "captain", ownerId: string, amount: number, reason: string, adminId: string, key: string) {
  if (!Number.isSafeInteger(amount) || amount === 0) throw bad("amount_invalid", "المبلغ غير صالح");
  if (!reason || reason.trim().length < 3) throw bad("reason_required", "سبب العملية إلزامي");
  const { accountId } = await import("./ledger.js");
  const acc = await accountId(db, ownerType, ownerId, ownerType === "customer" ? "wallet" : "available");
  return post(db, { kind: amount > 0 ? "admin_credit" : "admin_debit", key, description: amount > 0 ? "إضافة رصيد من فريق مركار" : "خصم من فريق مركار",
    reason, actorType: "admin", actorId: adminId,
    entries: [{ account: acc, amount }, { account: await sys(db, "adjustments"), amount: -amount }] });
}

