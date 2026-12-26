import type pg from "pg";
import { one, pool, q, tx, type Db } from "../db/pool.js";
import { AppError, bad, conflict, forbidden, notFound } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { emit, rooms } from "../realtime/bus.js";
import { dispatchOrder, emitPoolGone, restartSearch } from "./dispatch.js";
import { captainAcc, post, sys, walletOf } from "./ledger.js";
import { addPoints, pointsForAmount } from "./loyalty.js";
import { Effects, notify, notifyAdmins } from "./notify.js";
import { subscriptionWashDone } from "./commerce.js";
import { addEvent, broadcastOrder, loadOrder, orderPerks, STATUS_TEXT } from "./orderView.js";
import { quote, type PaymentMethod } from "./pricing.js";
import { assertCoverage } from "./zones.js";
import { emitHelperGone, requestHelper } from "./helpers.js";
import { assertCompanyCredit, companyRefund, MY_VEHICLE } from "./company.js";
import { estimate } from "./routing.js";
import { chainNextCar, promoteNextCar } from "./family.js";
import { assertBookable, emitScheduleChange, holdOnDemand, jobMinutes, releaseBooking, reserveCaptain, reserveExact, reserveForStaff, reserveHelper } from "./booking.js";

export type CreateOrderInput = {
  vehicleId: string;
  serviceId: number;
  addonIds?: number[];
  lat: number;
  lng: number;
  addressText?: string | null;
  notes?: string | null;
  paymentMethod: PaymentMethod;
  gateway?: string | null;
  promoCode?: string | null;
  pointsToUse?: number;
  subscriptionId?: string | null;
  creditId?: string | null;
  clientKey?: string | null;
  scheduledAt?: string | null;
  secondCaptain?: boolean;
};

export async function createOrder(userId: string, input: CreateOrderInput) {
  const s = await getSettings();
  if (input.paymentMethod === "cash" && !s.orders.allow_cash) throw bad("method_disabled", "الدفع النقدي غير متاح حالياً");
  if (input.paymentMethod === "wallet" && !s.orders.allow_wallet) throw bad("method_disabled", "الدفع من المحفظة غير متاح حالياً");
  if (input.paymentMethod === "gateway" && !s.orders.allow_gateway) throw bad("method_disabled", "الدفع الإلكتروني غير متاح حالياً");

  if (input.clientKey) {
    const dup = await one("SELECT id FROM orders WHERE user_id=$1 AND client_key=$2", [userId, input.clientKey]);
    if (dup) return { orderId: dup.id as string, duplicate: true };
  }

  const fx = new Effects();
  const orderId = await tx(async (c) => (await placeOrder(c, fx, userId, input)).id);
  await fx.flush();
  return { orderId, duplicate: false };
}

/** A car of a family order: its captain («lane»), its turn with that captain, and that captain's fee when it is the lane's first car. */
export type GroupSlot = {
  id: string; lane: number; seq: number; captains: number; fee: number;
  /** On-demand cars after the lane's first wait in 'received' until their captain finishes the car before. */
  queued: boolean;
  /** Scheduled: the lane's captain (cars after the first) and the captains of the other lanes. */
  captainId?: string | null; exclude?: string[];
};

/** Creates one order inside the caller's transaction. Payment and entitlements are taken atomically with the row. */
export async function placeOrder(c: Db, fx: Effects, userId: string, input: CreateOrderInput & { group?: GroupSlot }) {
  const s = await getSettings(c);
  const g = input.group;
  {
    const vehicle = await one(
      `SELECT v.*, t.name_ar AS type_ar, t.name_en AS type_en FROM customer_vehicles v JOIN vehicle_types t ON t.id=v.vehicle_type_id
        WHERE v.id=$1 AND v.deleted_at IS NULL AND ${MY_VEHICLE}`, [input.vehicleId, userId], c);
    if (!vehicle) throw bad("vehicle_not_found", "اختر سيارة من سياراتك المحفوظة");
    if (vehicle.company_id && input.paymentMethod !== "company") throw bad("company_car_payment", "سيارات الشركة تُحجز على حساب الشركة");
    if (input.paymentMethod === "company" && !vehicle.company_id) throw bad("company_car_required", "الدفع على حساب الشركة لسيارات الشركة فقط");
    const start = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (start && Number.isNaN(start.getTime())) throw bad("slot_invalid", "موعد غير صالح");
    // The admin can stop on-demand orders («وقف الطلب الآن»); booking a later time keeps working.
    if (!start && s.orders.instant_enabled === false) throw new AppError(422, "instant_off", s.orders.instant_off_ar || "الطلب الفوري متوقف حالياً");
    const zone = await assertCoverage(c, input.lat, input.lng, start ?? undefined);
    const minutes = await jobMinutes(c, input.serviceId, input.addonIds ?? []);
    // A family booking checks the slot once, for all its captains; the later cars follow at shifted times.
    if (start && (!g || (g.lane === 1 && g.seq === 1))) await assertBookable(c, start, zone?.id ?? null, minutes, zone?.hours, g ? g.captains : input.secondCaptain ? 2 : 1);
    const qt = await quote(c, userId, {
      vehicleTypeId: vehicle.vehicle_type_id, serviceId: input.serviceId, addonIds: input.addonIds,
      paymentMethod: input.paymentMethod, promoCode: input.promoCode, pointsToUse: input.pointsToUse,
      subscriptionId: input.subscriptionId, vehicleId: vehicle.id, creditId: input.creditId, secondCaptain: input.secondCaptain, branchId: zone?.branch_id ?? null,
      familyCaptain: g && g.seq === 1 && g.fee > 0 ? { index: g.lane, fee: g.fee } : null,
    }, true);
    if (input.paymentMethod === "gateway" && qt.total <= 0) throw bad("nothing_to_pay", "المبلغ صفر، اختر طريقة دفع أخرى");
    if (qt.company) await assertCompanyCredit(c, qt.company.id, qt.total); // the company row is locked by quote()

    const status = input.paymentMethod === "gateway" ? "awaiting_payment" : start ? "scheduled" : "received";
    let o: any;
    try {
      o = await one(
        `INSERT INTO orders(user_id, vehicle_id, vehicle_type_id, vehicle_snapshot, service_id, addon_ids, items, lat, lng, address_text, notes,
                            zone_id, status, payment_method, payment_status, gateway, subtotal, promo_discount, tier_discount, points_discount, total,
                            promo_id, points_redeemed, subscription_id, credit_id, gross_value, client_key, scheduled_at, duration_min,
                            company_id, company_discount, captains_needed, extra_captain_fee, branch_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34) RETURNING *`,
        [userId, vehicle.id, vehicle.vehicle_type_id,
          JSON.stringify({ make: vehicle.make, model: vehicle.model, year: vehicle.year, color: vehicle.color, plate: vehicle.plate, type_ar: vehicle.type_ar, type_en: vehicle.type_en,
            ...(qt.company ? { company: qt.company.name } : {}) }),
          input.serviceId, input.addonIds ?? [], JSON.stringify(qt.items), input.lat, input.lng, input.addressText ?? null, input.notes?.slice(0, 500) ?? null,
          zone?.id ?? null, status, input.paymentMethod, input.paymentMethod === "gateway" ? "pending" : "unpaid",
          input.paymentMethod === "gateway" ? (input.gateway ?? null) : null,
          qt.subtotal, qt.promoDiscount, qt.tierDiscount, qt.pointsDiscount, qt.total, qt.promoId, qt.pointsUsed,
          input.paymentMethod === "subscription" ? input.subscriptionId : null, input.paymentMethod === "credit" ? input.creditId : null,
          qt.grossValue, input.clientKey ?? null, start, minutes, qt.company?.id ?? null, qt.companyDiscount, qt.captainsNeeded, qt.extraCaptainFee,
          zone?.branch_id ?? null], c);
    } catch (e: any) {
      if (e?.code === "23505" && e?.constraint === "orders_client_key") throw conflict("duplicate_order", "تم إرسال هذا الطلب مسبقاً");
      throw e;
    }
    if (g) await q("UPDATE orders SET group_id=$2, group_lane=$3, group_seq=$4 WHERE id=$1", [o.id, g.id, g.lane, g.seq], c);
    // A customer's first order in a branch city makes them that branch's customer.
    if (zone?.branch_id) await q("UPDATE users SET branch_id=$2 WHERE id=$1 AND branch_id IS NULL", [userId, zone.branch_id], c);

    // An appointment takes a captain's time now (released again if payment never arrives).
    let captainId: string | null = null;
    if (start) {
      const cap = await reserveCaptain(c, o.id, start, minutes, zone?.id ?? null, g?.captainId ?? null, "main", g?.exclude ?? []);
      if (g?.captainId && cap.id !== g.captainId)
        throw conflict("slot_full", "وقت الكابتن ما يكفي لكل السيارات بهذا الموعد، اختر وقت ثاني أو زيد عدد الكباتن");
      captainId = cap.id;
      await q("UPDATE orders SET captain_id=$2 WHERE id=$1", [o.id, cap.id], c);
      if (qt.captainsNeeded === 2) await reserveHelper(c, o.id, start, minutes, zone?.id ?? null, cap.id);
    }

    // Take payment / consume entitlements atomically with the order row.
    if (input.paymentMethod === "wallet" && qt.total > 0) {
      await post(c, { kind: "order_payment", key: `order:${o.id}:pay`, description: `دفع الطلب ${o.order_no}`, orderId: o.id,
        actorType: "customer", actorId: userId,
        entries: [{ account: await walletOf(c, userId), amount: -qt.total }, { account: await sys(c, "escrow"), amount: qt.total }] });
    }
    if (input.paymentMethod === "subscription") {
      const used = await one(
        `UPDATE customer_subscriptions SET washes_used = washes_used + 1,
                status = CASE WHEN washes_used + 1 >= washes_total THEN 'exhausted' ELSE status END
          WHERE id=$1 AND user_id=$2 AND status='active' AND washes_used < washes_total AND expires_at > now() RETURNING id`,
        [input.subscriptionId, userId], c);
      if (!used) throw bad("subscription_exhausted", "لا توجد غسلات متبقية في الاشتراك");
      await q("INSERT INTO subscription_usages(subscription_id, order_id) VALUES ($1,$2)", [input.subscriptionId, o.id], c);
      const left = await one<{ n: number; name: string }>("SELECT washes_total - washes_used AS n, plan_snapshot->>'name_ar' AS name FROM customer_subscriptions WHERE id=$1", [input.subscriptionId], c);
      fx.add(() => notify({ to: { type: "customer", id: userId }, kind: "subscription", title: "انحجزت غسلتك من الاشتراك ✅",
        body: `${left?.name ?? ""}: ما ندفعك شي. الغسلة تنحسب بعد ما تخلص، وتبقى عندك ${left?.n ?? 0} غسلة للحجز`, data: { order_id: o.id } }));
    }
    if (input.paymentMethod === "credit") {
      const used = await one(`UPDATE wash_credits SET status='used', order_id=$2 WHERE id=$1 AND status='available' RETURNING id`, [input.creditId, o.id], c);
      if (!used) throw bad("credit_unavailable", "الغسلة غير متاحة");
    }
    const paidNow = ["wallet", "subscription", "credit"].includes(input.paymentMethod);
    if (paidNow) await q("UPDATE orders SET payment_status='paid', paid_at=now() WHERE id=$1", [o.id], c);
    if (qt.promoId) {
      await q("INSERT INTO promo_redemptions(promo_id, user_id, order_id, amount) VALUES ($1,$2,$3,$4)", [qt.promoId, userId, o.id, qt.promoDiscount], c);
      await q("UPDATE promo_codes SET used_count = used_count + 1 WHERE id=$1", [qt.promoId], c);
      if (qt.cashback > 0) await q("INSERT INTO cashbacks(order_id, user_id, promo_id, amount) VALUES ($1,$2,$3,$4)", [o.id, userId, qt.promoId, qt.cashback], c);
    }
    if (qt.pointsUsed > 0) await addPoints(c, userId, -qt.pointsUsed, "redeem_order", o.id, `خصم على الطلب ${o.order_no}`);

    await addEvent(c, o.id, status, "customer", userId, g?.queued ? "بالدور: ينتظر الكابتن يخلص السيارة اللي قبلها" : null);
    if (status === "received" && !g?.queued) await startSearch(c, o.id);
    if (!g) fx.add(() => afterPlaced(o.id)); // a family order announces itself once, for all its cars
    return { id: o.id as string, captainId, minutes };
  }
}

export async function startSearch(c: Db, orderId: string) {
  await q("UPDATE orders SET status='searching', search_started_at=now(), updated_at=now() WHERE id=$1", [orderId], c);
  await addEvent(c, orderId, "searching", "system", null);
}

/** Effects once an order is live (paid or pay-on-delivery): alert staff, confirm to the customer, dispatch. */
export async function afterPlaced(orderId: string) {
  const o = await loadOrder(pool, orderId);
  if (!o) return;
  // Each step on its own: a problem telling the customer must not leave the staff (or the captain) without their alert.
  const step = async (fn: () => unknown) => { try { await fn(); } catch (e) { console.error("after placed", o.order_no, e); } };
  await step(() => broadcastOrder(pool, orderId));
  if (o.status === "awaiting_payment") return;
  if (o.status === "scheduled") {
    const when = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(o.scheduled_at));
    await step(() => notifyAdmins("booking_new", `حجز جديد ${o.order_no}`, `${o.service_name_ar} • ${when} • ${o.captain_name ?? ""}${orderPerks([o])}`, { order_id: o.id }));
    await step(() => notify({ to: { type: "customer", id: o.user_id }, kind: "booking_confirmed", title: "تم تأكيد موعدك ✅",
      body: `غسلتك ${o.service_name_ar} يوم ${when}. سنذكّرك قبل الموعد`, data: { order_id: o.id } }));
    if (o.captain_id) await step(() => {
      emitScheduleChange(o.captain_id);
      return notify({ to: { type: "captain", id: o.captain_id }, kind: "booking_new", title: "حجز جديد في جدولك",
        body: `${o.service_name_ar} • ${when}${o.address_text ? ` • ${o.address_text}` : ""}`, data: { order_id: o.id } });
    });
    return;
  }
  await step(() => notifyAdmins("order_new", `طلب جديد ${o.order_no}`, `${o.service_name_ar} • ${o.vehicle_type_ar} • ${o.total.toLocaleString("en")} د.ع • ${o.customer_name ?? ""}${orderPerks([o])}`, { order_id: o.id }));
  await step(() => notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "تم استلام طلبك",
    body: `طلبك ${o.order_no} قيد المعالجة، نبحث الآن عن أقرب كابتن`, data: { order_id: o.id } }));
  await dispatchOrder(orderId);
}

/** Called by the payment module once a gateway confirms payment for an order. */
export async function markOrderPaid(c: pg.PoolClient, orderId: string, paymentId: string, amount: number) {
  const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
  if (!o) throw notFound();
  if (o.total !== amount) throw new AppError(422, "amount_mismatch", "المبلغ المدفوع لا يطابق قيمة الطلب");
  await post(c, { kind: "order_payment", key: `order:${o.id}:pay`, description: `دفع إلكتروني للطلب ${o.order_no}`, orderId: o.id,
    meta: { payment_id: paymentId },
    entries: [{ account: await sys(c, "gateway_clearing"), amount: -amount }, { account: await sys(c, "escrow"), amount }] });
  if (o.status === "awaiting_payment" && o.scheduled_at) {
    await q("UPDATE orders SET status='scheduled', payment_status='paid', paid_at=now(), updated_at=now() WHERE id=$1", [orderId], c);
    await addEvent(c, orderId, "scheduled", "system", null, "تم تأكيد الدفع الإلكتروني");
    return true;
  }
  if (o.status === "awaiting_payment") {
    await q("UPDATE orders SET status='received', payment_status='paid', paid_at=now(), updated_at=now() WHERE id=$1", [orderId], c);
    await addEvent(c, orderId, "received", "system", null, "تم تأكيد الدفع الإلكتروني");
    await startSearch(c, orderId);
    return true;
  }
  // Paid after the order was cancelled (late webhook): money goes straight back to the wallet.
  await q("UPDATE orders SET payment_status='refunded', refunded_amount=$2 WHERE id=$1", [orderId, amount], c);
  await post(c, { kind: "order_refund", key: `order:${o.id}:late-payment-refund`, description: `استرداد دفعة متأخرة للطلب ${o.order_no}`, orderId: o.id,
    entries: [{ account: await sys(c, "escrow"), amount: -amount }, { account: await walletOf(c, o.user_id), amount }] });
  return false;
}

// ------------------------------------------------------------- captain flow
const NEXT: Record<string, { from: string[]; at: string; title: string; body: string }> = {
  en_route: { from: ["accepted"], at: "en_route_at", title: "الكابتن في الطريق إليك", body: "يمكنك متابعة موقعه مباشرة على الخريطة" },
  arrived: { from: ["en_route", "accepted"], at: "arrived_at", title: "وصل الكابتن إلى موقعك", body: "الكابتن بانتظارك عند السيارة" },
  washing: { from: ["arrived"], at: "started_at", title: "بدأت عملية الغسيل", body: "سنخبرك فور الانتهاء" },
};

export async function advanceOrder(captainId: string, orderId: string, to: "en_route" | "arrived" | "washing") {
  const step = NEXT[to];
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o) throw notFound("الطلب غير موجود");
    if (o.captain_id !== captainId) throw forbidden("هذا الطلب ليس مسنداً إليك");
    if (!step.from.includes(o.status)) throw conflict("invalid_transition", `لا يمكن الانتقال من «${STATUS_TEXT[o.status].ar}» إلى «${STATUS_TEXT[to].ar}»`);
    if (to === "washing" && o.captains_needed === 2 && !o.helper_joined_at)
      throw conflict("helper_missing", "بانتظار الكابتن الثاني. إذا ما توفر، اختر «إكمال بدون كابتن ثاني» ويرجع مبلغه للزبون");
    const cap = await one("SELECT lat, lng FROM captains WHERE id=$1", [captainId], c);
    await q(`UPDATE orders SET status=$2, ${step.at}=now(), updated_at=now() ${to === "arrived" ? ", en_route_at = COALESCE(en_route_at, now())" : ""} WHERE id=$1`, [orderId, to], c);
    await addEvent(c, orderId, to, "captain", captainId, null, null, cap ?? undefined);
    fx.add(async () => {
      await broadcastOrder(pool, orderId);
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: step.title, body: step.body, data: { order_id: orderId, status: to } });
      if (to === "arrived") await notifyAdmins("order_arrived", `وصل الكابتن — ${o.order_no}`, "", { order_id: orderId });
      if (to === "en_route") {
        const who = await one("SELECT c.name, u.name AS customer FROM captains c, users u WHERE c.id=$1 AND u.id=$2", [captainId, o.user_id]).catch(() => null);
        await notifyAdmins("order_en_route", `الكابتن ${who?.name ?? ""} توجه للزبون — ${o.order_no}`, who?.customer ? `الزبون: ${who.customer}` : "", { order_id: orderId });
      }
    });
  });
  await fx.flush();
}

/** The captain-share rule for an order: car type + service first, then the service, then the car type. */
export async function shareRuleFor(db: Db, vehicleTypeId: number, serviceId: number) {
  return one<{ share_type: "percent" | "fixed"; share_value: string }>(
    `SELECT share_type, share_value FROM captain_share_rules
      WHERE (vehicle_type_id = $1 OR vehicle_type_id IS NULL) AND (service_id = $2 OR service_id IS NULL)
        AND NOT (vehicle_type_id IS NULL AND service_id IS NULL)
      ORDER BY (service_id IS NOT NULL AND vehicle_type_id IS NOT NULL) DESC, (service_id IS NOT NULL) DESC
      LIMIT 1`, [vehicleTypeId, serviceId], db);
}

/**
 * Company commission on a finished wash. A captain's own commission (set on their profile) wins; then a captain-share
 * rule for the car type / service (the captain gets a percent of the wash or a fixed amount); then the default commission.
 */
export function commissionFor(gross: number, captain: any, s: Awaited<ReturnType<typeof getSettings>>, rule?: { share_type: string; share_value: string | number } | null) {
  let c: number;
  if (!captain.commission_type && rule) {
    const v = Number(rule.share_value);
    const share = rule.share_type === "percent" ? Math.round((gross * v) / 100) : Math.round(v);
    c = gross - Math.min(gross, share);
  } else {
    const type = captain.commission_type ?? s.commission.type;
    const value = Number(captain.commission_type ? captain.commission_value : s.commission.value);
    c = type === "percent" ? Math.round((gross * value) / 100) : Math.round(value);
  }
  return Math.max(0, Math.min(gross, c));
}

/**
 * Captain finishes the job. In one transaction: status → completed, settlement entries (captain earning,
 * company commission, discount funding), status → closed, loyalty points and referral reward.
 */
export async function completeOrder(captainId: string, orderId: string) {
  const s = await getSettings();
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o) throw notFound("الطلب غير موجود");
    if (o.captain_id !== captainId) throw forbidden("هذا الطلب ليس مسنداً إليك");
    if (o.status !== "washing") throw conflict("invalid_transition", "يجب بدء الغسيل قبل إكمال الطلب");
    const captain = await one("SELECT * FROM captains WHERE id=$1", [captainId], c);
    const cap = { lat: captain.lat, lng: captain.lng };
    const gross = o.gross_value as number;
    const commission = commissionFor(gross, captain, s, await shareRuleFor(c, o.vehicle_type_id, o.service_id));
    const earning = gross - commission;
    const discounts = gross - o.total;
    // Two captains share the captains' part of the wash.
    const helperPct = Math.min(100, Math.max(0, Number(s.two_captains?.helper_share_percent ?? 50)));
    const helperEarning = o.helper_id && o.helper_joined_at ? Math.round((earning * helperPct) / 100) : 0;
    const mainEarning = earning - helperEarning;

    await q(`UPDATE orders SET status='completed', completed_at=now(), commission=$2, captain_earning=$3, helper_earning=$4, updated_at=now() WHERE id=$1`,
      [orderId, commission, mainEarning, helperEarning || null], c);
    await addEvent(c, orderId, "completed", "captain", captainId, null, null, cap);
    await releaseBooking(c, orderId, "finish");

    const revenue = await sys(c, "company_revenue");
    let entries: { account: string; amount: number }[];
    if (o.payment_method === "cash") {
      // The captain keeps the cash (o.total); their wallet is credited the earning minus that cash.
      entries = [
        { account: await captainAcc(c, captainId, "available"), amount: mainEarning - o.total },
        { account: await sys(c, "promo_expense"), amount: -discounts },
        { account: revenue, amount: commission },
      ];
    } else if (o.payment_method === "company") {
      // Nothing is collected now: the company owes the total and pays it with its monthly invoice.
      entries = [
        { account: await sys(c, "company_receivable"), amount: -o.total },
        { account: await sys(c, "promo_expense"), amount: -discounts },
        { account: await captainAcc(c, captainId, "pending"), amount: mainEarning },
        { account: revenue, amount: commission },
      ];
    } else if (o.payment_method === "wallet" || o.payment_method === "gateway") {
      entries = [
        { account: await sys(c, "escrow"), amount: -o.total },
        { account: await sys(c, "promo_expense"), amount: -discounts },
        { account: await captainAcc(c, captainId, "pending"), amount: mainEarning },
        { account: revenue, amount: commission },
      ];
    } else {
      const credit = o.credit_id ? await one("SELECT funding FROM wash_credits WHERE id=$1", [o.credit_id], c) : null;
      const source = credit?.funding === "promo" ? "promo_expense" : "deferred_revenue";
      entries = [
        { account: await sys(c, source), amount: -gross },
        { account: await captainAcc(c, captainId, "pending"), amount: mainEarning },
        { account: revenue, amount: commission },
      ];
    }
    if (helperEarning > 0) entries.push({ account: await captainAcc(c, o.helper_id, "pending"), amount: helperEarning });
    if (entries.filter((e) => e.amount !== 0).length >= 2) {
      await post(c, { kind: "order_settlement", key: `order:${orderId}:settle`, description: `تسوية الطلب ${o.order_no}`, orderId,
        meta: { gross, commission, earning, total: o.total, method: o.payment_method, ...(helperEarning ? { helper_earning: helperEarning } : {}) }, entries });
    }
    // A company order stays unpaid until its invoice is settled.
    await q(`UPDATE orders SET status='closed', closed_at=now(),
                    payment_status = CASE WHEN payment_status='unpaid' AND payment_method<>'company' THEN 'paid' ELSE payment_status END,
                    paid_at = CASE WHEN payment_method='company' THEN paid_at ELSE COALESCE(paid_at, now()) END, updated_at=now() WHERE id=$1`, [orderId], c);
    await addEvent(c, orderId, "closed", "system", null, "تمت تسوية المستحقات");
    if (o.payment_method === "subscription") await subscriptionWashDone(c, fx, orderId);
    // Cashback promo: the wash is done, now it waits for an admin to confirm it.
    const cb = await one<{ id: string; amount: number }>(
      "UPDATE cashbacks SET status='ready', ready_at=now() WHERE order_id=$1 AND status='pending' RETURNING id, amount", [orderId], c);
    if (cb) fx.add(async () => {
      const amt = Number(cb.amount).toLocaleString("en");
      await notify({ to: { type: "customer", id: o.user_id }, kind: "wallet", title: "الكاش باك بالطريق 💸",
        body: `${amt} د.ع ترجعلك بالمحفظة بعد ما تأكد الإدارة غسلتك`, data: { order_id: orderId } });
      await notifyAdmins("cashback_ready", `كاش باك ينتظر التأكيد: ${o.order_no}`, `${amt} د.ع للزبون`, { order_id: orderId, url: "/admin/cashbacks" });
    });
    // Family order: the captain's next car at the same place becomes their job now.
    await chainNextCar(c, o, captainId, fx);

    // Stamp card: every N paid washes, the next one is free.
    const st = s.stamps;
    if (st?.enabled && !o.company_id && ["cash", "wallet", "gateway"].includes(o.payment_method) && o.total > 0 && st.service_id) {
      const need = Math.max(1, Math.trunc(st.washes_needed || 4));
      const u = await one<{ stamps: number }>("UPDATE users SET stamps = stamps + 1 WHERE id=$1 RETURNING stamps", [o.user_id], c);
      await q("UPDATE orders SET stamped=true WHERE id=$1", [orderId], c);
      if ((u?.stamps ?? 0) >= need) {
        await q("UPDATE users SET stamps = stamps - $2 WHERE id=$1", [o.user_id, need], c);
        const price = await one<{ p: number }>("SELECT max(price)::bigint AS p FROM service_prices WHERE service_id=$1", [st.service_id], c);
        await q(`INSERT INTO wash_credits(user_id, service_id, unit_value, funding, source, expires_at)
                 VALUES ($1,$2,$3,'promo','stamps', now() + make_interval(days => $4))`,
          [o.user_id, st.service_id, price?.p ?? 0, Math.max(1, Math.min(365, Math.trunc(st.expiry_days || 60)))], c);
        fx.add(() => notify({ to: { type: "customer", id: o.user_id }, kind: "stamps", title: "غسلتك الجاية مجانية 🎁",
          body: `كملت ${need} غسلات، فالغسلة الجاية علينا. تلگاها بطرق الدفع وقت الحجز`, data: { stamps: true } }));
      }
      fx.add(() => emit(rooms.customer(o.user_id), "stamps:update", {}));
    }

    let earned = 0;
    if (o.total > 0 && !o.company_id) { // company money earns no personal points
      earned = await pointsForAmount(c, o.user_id, o.total);
      if (earned > 0) await addPoints(c, o.user_id, earned, "order", orderId, `نقاط الطلب ${o.order_no}`);
    }
    // Referral reward on the referee's first finished order.
    const ref = await one("SELECT * FROM referrals WHERE referee_id=$1 AND rewarded_at IS NULL FOR UPDATE", [o.user_id], c);
    if (ref && s.loyalty.enabled) {
      await addPoints(c, ref.referrer_id, s.loyalty.referral_referrer, "referral", o.user_id, "مكافأة دعوة صديق");
      await addPoints(c, o.user_id, s.loyalty.referral_referee, "referral", o.user_id, "مكافأة التسجيل عبر دعوة");
      await q("UPDATE referrals SET rewarded_at=now() WHERE referee_id=$1", [o.user_id], c);
      fx.add(() => notify({ to: { type: "customer", id: ref.referrer_id }, kind: "points", title: "حصلت على نقاط دعوة 🎉",
        body: `أكمل صديقك أول غسلة وحصلت على ${s.loyalty.referral_referrer} نقطة`, data: {} }));
    }

    fx.add(async () => {
      await broadcastOrder(pool, orderId);
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "اكتملت غسلتك ✨",
        body: earned > 0 ? `حصلت على ${earned} نقطة ولاء. قيّم تجربتك مع الكابتن` : "قيّم تجربتك مع الكابتن", data: { order_id: orderId, rate: true } });
      if (earned > 0) emit(rooms.customer(o.user_id), "points:update", { earned });
      emit(rooms.captain(captainId), "wallet:update", {});
      if (o.helper_id) emit(rooms.captain(o.helper_id), "wallet:update", {});
      await notifyAdmins("order_completed", `اكتمل الطلب ${o.order_no}`, `عمولة الشركة ${commission.toLocaleString("en")} د.ع`, { order_id: orderId });
    });
  });
  await fx.flush();
}

// ---------------------------------------------------------- cancellation
const CUSTOMER_CANCEL_ORDER = ["awaiting_payment", "scheduled", "received", "searching", "no_captain", "accepted", "en_route", "arrived"];

/** `quiet`: no message to the customer or staff, because the caller sends one of its own for many orders. Captains are always told. */
export async function cancelOrder(orderId: string, actor: { type: "customer" | "admin" | "system"; id: string | null }, reason: string, opts: { quiet?: boolean } = {}) {
  const s = await getSettings();
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o) throw notFound("الطلب غير موجود");
    if (actor.type === "customer" && o.user_id !== actor.id) throw notFound("الطلب غير موجود");
    if (["completed", "closed", "cancelled"].includes(o.status)) throw conflict("not_cancellable", "لا يمكن إلغاء هذا الطلب");
    if (actor.type === "customer") {
      const limit = CUSTOMER_CANCEL_ORDER.indexOf(s.orders.customer_cancel_until);
      if (CUSTOMER_CANCEL_ORDER.indexOf(o.status) > limit) throw conflict("not_cancellable", "لا يمكن الإلغاء بعد وصول الكابتن، تواصل مع خدمة العملاء");
      if (o.status === "scheduled" && new Date(o.scheduled_at).getTime() - Date.now() < s.booking.customer_cancel_until_min * 60_000) {
        throw conflict("not_cancellable", `يمكن إلغاء الحجز حتى ${s.booking.customer_cancel_until_min} دقيقة قبل موعده، تواصل مع الدعم`);
      }
    }
    await q(`UPDATE orders SET status='cancelled', cancelled_at=now(), cancel_reason=$2, cancelled_by=$3, updated_at=now() WHERE id=$1`,
      [orderId, reason.slice(0, 300), actor.type], c);
    const offers = await q("UPDATE dispatch_offers SET status='cancelled', responded_at=now() WHERE order_id=$1 AND status='pending' RETURNING captain_id", [orderId], c);
    await addEvent(c, orderId, "cancelled", actor.type, actor.id, reason);
    await releaseBooking(c, orderId, "drop");
    // Family order: the next car of that captain does not wait for a car that will never be washed.
    await promoteNextCar(c, o, fx);

    // Give everything back.
    if (o.payment_status === "paid" && (o.payment_method === "wallet" || o.payment_method === "gateway") && o.total > 0) {
      await post(c, { kind: "order_refund", key: `order:${o.id}:cancel-refund`, description: `استرداد الطلب الملغى ${o.order_no}`, orderId,
        actorType: actor.type, actorId: actor.id, reason,
        entries: [{ account: await sys(c, "escrow"), amount: -o.total }, { account: await walletOf(c, o.user_id), amount: o.total }] });
      await q("UPDATE orders SET payment_status='refunded', refunded_amount=total WHERE id=$1", [orderId], c);
    } else if (o.payment_status === "pending") {
      await q("UPDATE orders SET payment_status='failed' WHERE id=$1", [orderId], c);
      await q("UPDATE payments SET status='cancelled', updated_at=now() WHERE purpose='order' AND ref_id=$1 AND status IN ('created','pending')", [orderId], c);
    }
    if (o.payment_method === "subscription" && o.subscription_id) {
      const u = await one("UPDATE subscription_usages SET reversed_at=now() WHERE order_id=$1 AND reversed_at IS NULL RETURNING id", [orderId], c);
      if (u) await q(`UPDATE customer_subscriptions SET washes_used = washes_used - 1,
                        status = CASE WHEN status='exhausted' AND expires_at > now() THEN 'active' ELSE status END WHERE id=$1`, [o.subscription_id], c);
    }
    if (o.payment_method === "credit" && o.credit_id) {
      await q("UPDATE wash_credits SET status='available', order_id=NULL WHERE id=$1 AND order_id=$2", [o.credit_id, orderId], c);
    }
    if (o.promo_id) {
      const r = await one("UPDATE promo_redemptions SET reversed_at=now() WHERE order_id=$1 AND reversed_at IS NULL RETURNING id", [orderId], c);
      if (r) await q("UPDATE promo_codes SET used_count = GREATEST(used_count - 1, 0) WHERE id=$1", [o.promo_id], c);
    }
    await q("UPDATE cashbacks SET status='cancelled', decided_at=now(), note='الطلب انلغى' WHERE order_id=$1 AND status IN ('pending','ready')", [orderId], c);
    if (o.points_redeemed > 0) await addPoints(c, o.user_id, o.points_redeemed, "redeem_order_reversal", orderId, `إعادة نقاط الطلب ${o.order_no}`);

    fx.add(async () => {
      await broadcastOrder(pool, orderId);
      for (const off of offers) emit(rooms.captain(off.captain_id), "offer:cancelled", { order_id: orderId, reason: "cancelled" });
      if (o.pool_until) emitPoolGone(orderId, "cancelled");
      if (o.helper_id) {
        emitScheduleChange(o.helper_id);
        emit(rooms.captain(o.helper_id), "order:cancelled", { order_id: orderId });
        await notify({ to: { type: "captain", id: o.helper_id }, kind: "order_cancelled", title: "تم إلغاء الطلب", body: `الطلب ${o.order_no} أُلغي`, data: { order_id: orderId } });
      }
      if (o.captains_needed === 2 && !o.helper_id) emitHelperGone(orderId);
      if (o.captain_id) {
        emitScheduleChange(o.captain_id);
        emit(rooms.captain(o.captain_id), "order:cancelled", { order_id: orderId });
        await notify({ to: { type: "captain", id: o.captain_id }, kind: "order_cancelled", title: "تم إلغاء الطلب", body: `الطلب ${o.order_no} أُلغي`, data: { order_id: orderId } });
      }
      if (opts.quiet) return;
      if (actor.type !== "customer") {
        await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "تم إلغاء طلبك",
          body: `${reason}${o.payment_status === "paid" && o.total > 0 && o.payment_method !== "cash" ? " — أعيد المبلغ إلى محفظتك" : ""}`, data: { order_id: orderId } });
      }
      await notifyAdmins("order_cancelled", `أُلغي الطلب ${o.order_no}`, `${actor.type === "customer" ? "بواسطة الزبون" : actor.type === "admin" ? "بواسطة الإدارة" : "تلقائياً"}: ${reason}`, { order_id: orderId });
    });
  });
  await fx.flush();
}

export async function retrySearch(orderId: string, actor: { type: "customer" | "admin"; id: string }) {
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o || (actor.type === "customer" && o.user_id !== actor.id)) throw notFound("الطلب غير موجود");
    if (o.status !== "no_captain") throw conflict("invalid_transition", "الطلب ليس بانتظار كابتن");
    await restartSearch(c, orderId);
    await addEvent(c, orderId, "searching", actor.type, actor.id, "إعادة البحث");
  });
  await broadcastOrder(pool, orderId);
  await dispatchOrder(orderId);
}

export async function rateOrder(userId: string, orderId: string, rating: number, comment?: string | null) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad("rating_invalid", "التقييم من 1 إلى 5");
  await tx(async (c) => {
    const o = await one(`UPDATE orders SET rating=$3, rating_comment=$4, rated_at=now()
                          WHERE id=$1 AND user_id=$2 AND status='closed' AND rated_at IS NULL RETURNING captain_id`,
      [orderId, userId, rating, comment?.slice(0, 500) ?? null], c);
    if (!o) throw conflict("rating_unavailable", "لا يمكن تقييم هذا الطلب");
    await q(`UPDATE captains SET rating_count = rating_count + 1,
                    rating_avg = ROUND(((rating_avg * rating_count) + $2) / (rating_count + 1), 2) WHERE id=$1`, [o.captain_id, rating], c);
  });
  const o = await loadOrder(pool, orderId);
  if (o?.captain_id) {
    await notify({ to: { type: "captain", id: o.captain_id }, kind: "rating", title: `تقييم جديد: ${"★".repeat(rating)}`,
      body: comment ? comment.slice(0, 120) : `قيّم الزبون الطلب ${o.order_no}`, data: { order_id: orderId } });
  }
  if (rating <= 2) await notifyAdmins("order_issue", `تقييم منخفض (${rating}) للطلب ${o?.order_no}`, comment ?? "", { order_id: orderId });
}

// ------------------------------------------------------------- admin ops
export async function adminRefund(orderId: string, amount: number, reason: string, adminId: string) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw bad("amount_invalid", "المبلغ غير صالح");
  return tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o) throw notFound();
    if (o.company_id) return companyRefund(c, o, amount, reason, adminId);
    if (o.payment_status !== "paid" && o.payment_status !== "partially_refunded") throw conflict("not_refundable", "لا يوجد مبلغ مدفوع قابل للاسترداد");
    if (!["closed", "completed"].includes(o.status)) throw conflict("not_refundable", "ألغِ الطلب الجاري بدلاً من الاسترداد الجزئي");
    const refundable = o.total - o.refunded_amount;
    if (amount > refundable) throw bad("amount_exceeds", `الحد الأقصى للاسترداد ${refundable.toLocaleString("en")} د.ع`);
    const n = await one<{ n: number }>("SELECT count(*)::int n FROM ledger_transactions WHERE order_id=$1 AND kind='order_goodwill_refund'", [orderId], c);
    await post(c, { kind: "order_goodwill_refund", key: `order:${orderId}:refund:${(n?.n ?? 0) + 1}`, description: `استرداد للطلب ${o.order_no}`,
      orderId, reason, actorType: "admin", actorId: adminId,
      entries: [{ account: await sys(c, "refund_expense"), amount: -amount }, { account: await walletOf(c, o.user_id), amount }] });
    const refunded = o.refunded_amount + amount;
    await q("UPDATE orders SET refunded_amount=$2, payment_status=$3, updated_at=now() WHERE id=$1",
      [orderId, refunded, refunded >= o.total ? "refunded" : "partially_refunded"], c);
    await addEvent(c, orderId, "refund", "admin", adminId, `${amount} — ${reason}`);
    return { refunded };
  }).then(async (r) => {
    const o = await loadOrder(pool, orderId);
    if (o.company_id) { await broadcastOrder(pool, orderId); return r; }
    await notify({ to: { type: "customer", id: o.user_id }, kind: "wallet", title: "تم إرجاع مبلغ إلى محفظتك",
      body: `${amount.toLocaleString("en")} د.ع للطلب ${o.order_no}`, data: { order_id: orderId } });
    await broadcastOrder(pool, orderId);
    return r;
  });
}

const whenText = (d: Date) => new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", weekday: "long", hour: "numeric", minute: "2-digit" }).format(d);

/**
 * Staff's own choice of time: any minute from now on, whatever the slot grid, notice period, hours and closures say.
 * What still holds: no captain is ever booked twice. A job the captain already started preparing for goes back to
 * «scheduled» when the new time is later than his set-off time or another captain takes it; it starts again by itself.
 */
async function staffReschedule(c: Db, fx: Effects, o: any, adminId: string, start: Date, leadMin: number) {
  const orderId = o.id as string;
  if (!o.scheduled_at || !STAFF_MOVABLE.includes(o.status)) {
    throw conflict("not_reschedulable", ["arrived", "washing"].includes(o.status) ? "الكابتن وصل للزبون، ما يمكن تغيير الموعد هسه" : "لا يمكن تعديل موعد هذا الطلب");
  }
  const t = start.getTime();
  if (Number.isNaN(t)) throw bad("slot_invalid", "موعد غير صالح");
  if (t < Date.now() - 60_000) throw bad("slot_past", "هذا الوقت فات، اختر وقت جاي");
  if (t > Date.now() + STAFF_MAX_DAYS * 86400_000) throw bad("slot_too_far", `أبعد موعد ممكن هو بعد ${STAFF_MAX_DAYS} يوم`);
  if (t === new Date(o.scheduled_at).getTime()) throw bad("same_time", "هذا نفس الموعد الحالي");

  const prev = o.captain_id as string | null, prevHelper = o.helper_id as string | null;
  const minutes = o.duration_min ?? await jobMinutes(c, o.service_id, o.addon_ids);
  // It had fallen back to searching for a captain: that search ends, a captain is booked for the new time.
  if (["searching", "no_captain"].includes(o.status)) {
    const offered = await q<{ captain_id: string }>("UPDATE dispatch_offers SET status='cancelled', responded_at=now() WHERE order_id=$1 AND status='pending' RETURNING captain_id", [orderId], c);
    fx.add(() => { for (const f of offered) emit(rooms.captain(f.captain_id), "offer:cancelled", { order_id: orderId, reason: "reassigned" }); if (o.pool_until) emitPoolGone(orderId, "gone"); });
  }
  await releaseBooking(c, orderId, "drop");
  const cap = await reserveForStaff(c, orderId, start, minutes, o.zone_id, prev);
  const helper = o.captains_needed === 2 ? await reserveForStaff(c, orderId, start, minutes, o.zone_id, prevHelper, "helper", [cap.id]) : null;

  const started = ["accepted", "en_route"].includes(o.status);
  const goesOn = started && cap.id === prev && (helper?.id ?? null) === prevHelper && t - leadMin * 60_000 <= Date.now();
  const status = goesOn || o.status === "awaiting_payment" ? o.status : "scheduled";
  await q(`UPDATE orders SET scheduled_at=$2, captain_id=$3, helper_id=$4, status=$5, late_alerted_at=NULL, updated_at=now() WHERE id=$1`, [orderId, start, cap.id, helper?.id ?? null, status], c);
  if (!goesOn) await q(`UPDATE orders SET accepted_at=NULL, en_route_at=NULL, helper_joined_at=NULL, eta_seconds=NULL, distance_m=NULL, pool_until=NULL WHERE id=$1`, [orderId], c);
  await addEvent(c, orderId, "rescheduled", "admin", adminId, null, { from: o.scheduled_at, to: start.toISOString() });

  fx.add(async () => {
    const when = whenText(start);
    const before = [prev, prevHelper].filter(Boolean) as string[], after = [cap.id, helper?.id].filter(Boolean) as string[];
    for (const id of new Set([...before, ...after])) emitScheduleChange(id);
    for (const id of after) await notify({ to: { type: "captain", id }, kind: "booking_changed", title: "تغيّر موعد حجز", body: `الطلب ${o.order_no} أصبح ${when}`, data: { order_id: orderId } });
    for (const id of before.filter((x) => !after.includes(x))) {
      if (started) emit(rooms.captain(id), "order:cancelled", { order_id: orderId, reason: "reassigned" });
      await notify({ to: { type: "captain", id }, kind: "order_reassigned", title: "أُزيل حجز من جدولك", body: `الحجز ${o.order_no} انتقل إلى كابتن آخر`, data: {} });
    }
    await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "تغيّر موعد غسلتك", body: `الموعد الجديد ${when}`, data: { order_id: orderId } });
    await notifyAdmins("booking_changed", `تعديل موعد ${o.order_no}`, when, { order_id: orderId });
  });
}

/** Admin moves an order to another captain: a specific one, or back to automatic search excluding the current one. */
export async function adminReassign(orderId: string, adminId: string, targetCaptainId: string | null, reason: string) {
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o) throw notFound();
    if (!["scheduled", "searching", "no_captain", "accepted", "en_route"].includes(o.status)) throw conflict("not_reassignable", "لا يمكن تغيير الكابتن في هذه المرحلة");
    const prev = o.captain_id as string | null;
    if (targetCaptainId && targetCaptainId === prev) throw bad("same_captain", "الطلب أصلاً عند هذا الكابتن");
    if (o.status === "scheduled") {
      await releaseBooking(c, orderId, "drop");
      const cap = targetCaptainId
        ? await reserveExact(c, orderId, targetCaptainId, new Date(o.scheduled_at), o.duration_min ?? 45)
        : await reserveCaptain(c, orderId, new Date(o.scheduled_at), o.duration_min ?? 45, o.zone_id, null, "main", [prev]);
      await q("UPDATE orders SET captain_id=$2, updated_at=now() WHERE id=$1", [orderId, cap.id], c);
      if (o.captains_needed === 2) await reserveHelper(c, orderId, new Date(o.scheduled_at), o.duration_min ?? 45, o.zone_id, cap.id, o.helper_id === cap.id ? null : o.helper_id);
      await addEvent(c, orderId, "reassigned", "admin", adminId, reason, { from: prev, to: cap.id });
      fx.add(async () => {
        emitScheduleChange(prev); emitScheduleChange(cap.id);
        await notify({ to: { type: "captain", id: cap.id }, kind: "booking_new", title: "حجز جديد في جدولك", body: `أُسند إليك الحجز ${o.order_no}`, data: { order_id: orderId } });
        if (prev && prev !== cap.id) await notify({ to: { type: "captain", id: prev }, kind: "order_reassigned", title: "تم تحويل حجز", body: `حُوّل الحجز ${o.order_no} إلى كابتن آخر`, data: {} });
      });
      return;
    }
    await releaseBooking(c, orderId, "drop");
    // Whoever is looking at this order's offer right now must see it go away.
    const offered = await q<{ captain_id: string }>("UPDATE dispatch_offers SET status='cancelled', responded_at=now() WHERE order_id=$1 AND status='pending' RETURNING captain_id", [orderId], c);
    fx.add(() => { for (const f of offered) emit(rooms.captain(f.captain_id), "offer:cancelled", { order_id: orderId, reason: f.captain_id === targetCaptainId ? "assigned" : "reassigned" }); });
    if (o.pool_until) fx.add(() => emitPoolGone(orderId, targetCaptainId ? "taken" : "gone"));
    const restarted = await restartSearch(c, orderId, prev);
    await addEvent(c, orderId, "reassigned", "admin", adminId, reason, { from: prev, to: targetCaptainId });
    if (targetCaptainId) {
      const cap = await one("SELECT * FROM captains WHERE id=$1", [targetCaptainId], c);
      if (!cap || cap.status !== "active") throw bad("captain_unavailable", "الكابتن غير متاح");
      // A first arrival estimate, only from a recent position (the previous captain's must not linger).
      const near = cap.lat != null && cap.location_at && Date.now() - new Date(cap.location_at).getTime() < 10 * 60_000
        ? { distanceM: Math.round(haversine(cap, o)), durationS: estimate(cap, o).durationS } : null;
      // An offer for another order he hadn't answered moves on to the next captain.
      const others = await q<{ order_id: string }>("UPDATE dispatch_offers SET status='cancelled', responded_at=now() WHERE captain_id=$1 AND status='pending' RETURNING order_id", [targetCaptainId], c);
      for (const x of others) fx.add(async () => { emit(rooms.captain(targetCaptainId), "offer:cancelled", { order_id: x.order_id, reason: "assigned" }); await dispatchOrder(x.order_id); });
      try {
        await q(`INSERT INTO dispatch_offers(order_id, captain_id, attempt, round, distance_m, status, expires_at, responded_at)
                 VALUES ($1,$2,0,$3,$4,'accepted', now(), now())`,
          [orderId, targetCaptainId, restarted.dispatch_round, cap.lat ? Math.round(haversine(cap, o)) : 0], c);
        await q(`UPDATE orders SET status='accepted', captain_id=$2, accepted_at=now(), distance_m=$3, eta_seconds=$4, updated_at=now() WHERE id=$1`,
          [orderId, targetCaptainId, near?.distanceM ?? null, near?.durationS ?? null], c);
        await holdOnDemand(c, orderId, targetCaptainId, (o.duration_min ?? 45) + 30);
        if (o.helper_id === targetCaptainId) await q("UPDATE orders SET helper_id=NULL, helper_joined_at=NULL WHERE id=$1", [orderId], c);
      } catch (e: any) {
        if (e?.code === "23505") throw conflict("captain_busy", `الكابتن ${cap.name} عنده طلب شغّال هسه`);
        throw e;
      }
      await addEvent(c, orderId, "accepted", "admin", adminId, `تعيين يدوي: ${cap.name}`);
      fx.add(() => notify({ to: { type: "captain", id: targetCaptainId }, kind: "assigned", title: "تم إسناد طلب إليك",
        body: `الإدارة وجّهت لك الطلب ${o.order_no}${o.address_text ? ` • ${o.address_text}` : ""}`, data: { order_id: orderId } }));
      fx.add(() => notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: prev ? "تغيّر كابتن طلبك" : "تم تعيين كابتن لطلبك",
        body: `الكابتن ${cap.name} راح يتوجه إليك قريباً`, data: { order_id: orderId } }));
      if (o.captains_needed === 2) fx.add(() => requestHelper(orderId));
    }
    if (prev) fx.add(async () => {
      emit(rooms.captain(prev), "order:cancelled", { order_id: orderId, reason: "reassigned" });
      await notify({ to: { type: "captain", id: prev }, kind: "order_reassigned", title: "تم تحويل الطلب", body: `حُوّل الطلب ${o.order_no} إلى كابتن آخر`, data: {} });
    });
  });
  await fx.flush();
  await broadcastOrder(pool, orderId);
  const now = await one("SELECT status FROM orders WHERE id=$1", [orderId]);
  if (!targetCaptainId && now?.status === "searching") await dispatchOrder(orderId);
}

function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function reportIssue(actor: { type: "captain" | "customer"; id: string }, orderId: string, text: string) {
  const o = await one("SELECT * FROM orders WHERE id=$1", [orderId]);
  if (!o || (actor.type === "captain" ? o.captain_id !== actor.id : o.user_id !== actor.id)) throw notFound();
  await q("UPDATE orders SET issue_flag=$2, updated_at=now() WHERE id=$1", [orderId, text.slice(0, 300)]);
  await addEvent(pool, orderId, "issue", actor.type, actor.id, text.slice(0, 300));
  await notifyAdmins("order_issue", `مشكلة في الطلب ${o.order_no}`, `${actor.type === "captain" ? "من الكابتن" : "من الزبون"}: ${text.slice(0, 200)}`, { order_id: orderId });
}

export async function listOrderTrail(db: Db, orderId: string) {
  return q("SELECT lat, lng, recorded_at FROM captain_location_history WHERE order_id=$1 ORDER BY recorded_at", [orderId], db);
}

/** Moves an appointment to another slot, keeping the same captain when they are free then. */
/** Until the captain arrives, staff can still move a booked order. Customers are limited to `customer_change_until_min` before it. */
const STAFF_MOVABLE = ["awaiting_payment", "scheduled", "searching", "no_captain", "accepted", "en_route"];
const STAFF_MAX_DAYS = 60; // catches a mistyped date

export async function rescheduleOrder(orderId: string, actor: { type: "customer" | "admin"; id: string }, newStart: Date) {
  const s = await getSettings();
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o || (actor.type === "customer" && o.user_id !== actor.id)) throw notFound("الطلب غير موجود");
    if (actor.type === "admin") { await staffReschedule(c, fx, o, actor.id, newStart, s.booking.start_lead_min); return; }
    if (o.status !== "scheduled" && !(o.status === "awaiting_payment" && o.scheduled_at)) throw conflict("not_reschedulable", "لا يمكن تعديل موعد هذا الطلب");
    if (new Date(o.scheduled_at).getTime() - Date.now() < s.booking.customer_change_until_min * 60_000) {
      throw conflict("too_late_to_change", `يمكن تعديل الموعد حتى ${s.booking.customer_change_until_min} دقيقة قبله، تواصل مع الدعم`);
    }
    if (Number.isNaN(newStart.getTime())) throw bad("slot_invalid", "موعد غير صالح");
    const zone = await assertCoverage(c, o.lat, o.lng, newStart);
    const minutes = o.duration_min ?? await jobMinutes(c, o.service_id, o.addon_ids);
    await releaseBooking(c, orderId, "drop");
    await assertBookable(c, newStart, zone?.id ?? null, minutes, zone?.hours, o.captains_needed);
    const prev = o.captain_id as string | null;
    const cap = await reserveCaptain(c, orderId, newStart, minutes, zone?.id ?? null, prev);
    await q("UPDATE orders SET scheduled_at=$2, captain_id=$3, late_alerted_at=NULL, updated_at=now() WHERE id=$1", [orderId, newStart, cap.id], c);
    if (o.captains_needed === 2) {
      const h = await reserveHelper(c, orderId, newStart, minutes, zone?.id ?? null, cap.id, o.helper_id);
      if (o.helper_id && h.id !== o.helper_id) fx.add(() => emitScheduleChange(o.helper_id));
      fx.add(() => emitScheduleChange(h.id));
    }
    await addEvent(c, orderId, "rescheduled", actor.type, actor.id, null, { from: o.scheduled_at, to: newStart.toISOString() });
    fx.add(async () => {
      const when = whenText(newStart);
      emitScheduleChange(prev); emitScheduleChange(cap.id);
      await notify({ to: { type: "captain", id: cap.id }, kind: "booking_changed", title: "تغيّر موعد حجز", body: `الطلب ${o.order_no} أصبح ${when}`, data: { order_id: orderId } });
      if (prev && prev !== cap.id) await notify({ to: { type: "captain", id: prev }, kind: "order_reassigned", title: "أُزيل حجز من جدولك", body: `الحجز ${o.order_no} انتقل إلى كابتن آخر`, data: {} });
      await notifyAdmins("booking_changed", `تعديل موعد ${o.order_no}`, when, { order_id: orderId });
    });
  });
  await fx.flush();
  await broadcastOrder(pool, orderId);
}
