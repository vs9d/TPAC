import { one, q, type Db } from "../db/pool.js";
import { bad } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";

export type PaymentMethod = "cash" | "wallet" | "gateway" | "subscription" | "credit" | "company";

export type QuoteInput = {
  vehicleTypeId: number;
  serviceId: number;
  addonIds?: number[];
  paymentMethod: PaymentMethod;
  promoCode?: string | null;
  pointsToUse?: number;
  subscriptionId?: string | null;
  /** The customer's car being washed: a subscription tied to a car covers that car only. */
  vehicleId?: string | null;
  creditId?: string | null;
  /** VIP: a second captain for the service's extra fee. */
  secondCaptain?: boolean;
  /** Family order: this car carries the fee of captain number `index` (2nd, 3rd, ...). */
  familyCaptain?: { index: number; fee: number } | null;
  /** The branch serving the address: its own prices and the services it offers. */
  branchId?: number | null;
};

export type Quote = {
  items: { serviceId: number; kind: string; name_ar: string; name_en: string; price: number }[];
  subtotal: number;
  tierDiscount: number;
  promoDiscount: number;
  pointsDiscount: number;
  companyDiscount: number;
  pointsUsed: number;
  total: number;
  grossValue: number;
  promoId: number | null;
  /** Cashback promo: paid in full now, this much goes to the wallet after the wash once an admin confirms. */
  cashback: number;
  tier: { key: string; name_ar: string; discount_percent: number } | null;
  coveredBy: "subscription" | "credit" | null;
  company: { id: string; name: string; discount_percent: number } | null;
  captainsNeeded: 1 | 2;
  extraCaptainFee: number;
};

const ROUND = 250; // smallest practical cash denomination in IQD
const floorTo = (n: number, step = ROUND) => Math.max(0, Math.floor(n / step) * step);

/**
 * Prices an order. With `lock` the subscription / credit / promo / user rows are locked (call inside the
 * order-creation transaction) so concurrent orders cannot double-spend an entitlement.
 */
export async function quote(db: Db, userId: string, input: QuoteInput, lock = false): Promise<Quote> {
  const forUpdate = lock ? "FOR UPDATE" : "";
  const addonIds = [...new Set(input.addonIds ?? [])];
  const vt = await one("SELECT id FROM vehicle_types WHERE id=$1 AND is_active", [input.vehicleTypeId], db);
  if (!vt) throw bad("vehicle_type_unavailable", "نوع السيارة غير متاح");

  const rows = await q<{ id: number; kind: string; name_ar: string; name_en: string; is_active: boolean; price: number | null; extra_captain_fee: number | null }>(
    `SELECT s.id, s.kind, s.name_ar, s.name_en,
            s.is_active AND NOT EXISTS (SELECT 1 FROM branch_services_off f WHERE f.branch_id = $3 AND f.service_id = s.id) AS is_active,
            COALESCE(bp.price, p.price) AS price, s.extra_captain_fee FROM services s
       LEFT JOIN service_prices p ON p.service_id = s.id AND p.vehicle_type_id = $2
       LEFT JOIN branch_prices bp ON bp.branch_id = $3 AND bp.service_id = s.id AND bp.vehicle_type_id = $2
      WHERE s.id = ANY($1::int[])`, [[input.serviceId, ...addonIds], input.vehicleTypeId, input.branchId ?? null], db);
  const main = rows.find((r) => r.id === input.serviceId);
  if (!main || main.kind !== "main" || !main.is_active || main.price == null) throw bad("service_unavailable", "الخدمة غير متاحة لهذا النوع من السيارات");
  const addons = addonIds.map((id) => rows.find((r) => r.id === id));
  if (addons.some((a) => !a || a.kind !== "addon" || !a.is_active || a.price == null)) throw bad("addon_unavailable", "إحدى الخدمات الإضافية غير متاحة");

  const items = [main, ...(addons as typeof rows)].map((r) => ({ serviceId: r.id, kind: r.kind, name_ar: r.name_ar, name_en: r.name_en, price: r.price! }));
  let extraCaptainFee = 0;
  if (input.secondCaptain) {
    if (main.extra_captain_fee == null) throw bad("second_captain_unavailable", "خدمة الكابتن الثاني غير متاحة لهذه الغسلة");
    if (input.paymentMethod === "subscription" || input.paymentMethod === "credit") throw bad("second_captain_payment", "الكابتن الثاني غير متاح مع الاشتراك أو الغسلة المجانية");
    extraCaptainFee = Number(main.extra_captain_fee);
    items.push({ serviceId: main.id, kind: "extra_captain", name_ar: "كابتن ثاني", name_en: "Second captain", price: extraCaptainFee });
  }
  if (input.familyCaptain && input.familyCaptain.fee > 0) {
    const n = input.familyCaptain.index;
    items.push({ serviceId: main.id, kind: "family_captain", name_ar: `الكابتن رقم ${n}`, name_en: `Captain #${n}`, price: input.familyCaptain.fee });
  }
  const subtotal = items.reduce((s, i) => s + i.price, 0);
  const base: Quote = { items, subtotal, cashback: 0, tierDiscount: 0, promoDiscount: 0, pointsDiscount: 0, companyDiscount: 0, pointsUsed: 0, total: subtotal,
    grossValue: subtotal, promoId: null, tier: null, coveredBy: null, company: null,
    captainsNeeded: input.secondCaptain ? 2 : 1, extraCaptainFee };

  if (input.paymentMethod === "subscription") {
    if (!input.subscriptionId) throw bad("subscription_required", "اختر الاشتراك");
    const sub = await one(
      `SELECT * FROM customer_subscriptions WHERE id=$1 AND user_id=$2 ${forUpdate}`, [input.subscriptionId, userId], db);
    if (!sub || sub.status !== "active" || new Date(sub.expires_at) <= new Date()) throw bad("subscription_inactive", "الاشتراك غير فعّال أو منتهي");
    if (sub.washes_used >= sub.washes_total) throw bad("subscription_exhausted", "لا توجد غسلات متبقية في الاشتراك");
    const plan = sub.plan_snapshot;
    if (plan.vehicle_type_ids?.length && !plan.vehicle_type_ids.includes(input.vehicleTypeId)) throw bad("subscription_vehicle", "نوع السيارة غير مشمول بالاشتراك");
    if (sub.vehicle_id && input.vehicleId && sub.vehicle_id !== input.vehicleId) throw bad("subscription_car", "هذا الاشتراك مربوط بسيارة ثانية من سياراتك");
    const covered: number[] = plan.service_ids ?? [];
    if (!items.every((i) => covered.includes(i.serviceId))) throw bad("subscription_service", "الخدمة أو الإضافات المختارة غير مشمولة بالاشتراك");
    return { ...base, total: 0, grossValue: sub.unit_value, coveredBy: "subscription" };
  }

  if (input.paymentMethod === "credit") {
    if (!input.creditId) throw bad("credit_required", "اختر الغسلة المجانية");
    const c = await one(`SELECT * FROM wash_credits WHERE id=$1 AND user_id=$2 ${forUpdate}`, [input.creditId, userId], db);
    if (!c || c.status !== "available" || (c.expires_at && new Date(c.expires_at) <= new Date())) throw bad("credit_unavailable", "الغسلة غير متاحة");
    if (c.service_id !== input.serviceId || addonIds.length) throw bad("credit_service", "هذه الغسلة تشمل الخدمة الأساسية المحددة فقط بدون إضافات");
    if (c.vehicle_type_id && c.vehicle_type_id !== input.vehicleTypeId) throw bad("credit_vehicle", "نوع السيارة غير مشمول بهذه الغسلة");
    return { ...base, total: 0, grossValue: c.unit_value, coveredBy: "credit" };
  }

  // On the company's account: the company's own discount, no personal promos, tiers or points.
  if (input.paymentMethod === "company") {
    const co = await one(`SELECT c.id, c.name, c.status, c.discount_percent FROM company_members m JOIN companies c ON c.id=m.company_id
                           WHERE m.user_id=$1 ${lock ? "FOR UPDATE OF c" : ""}`, [userId], db);
    if (!co) throw bad("company_required", "حسابك غير مرتبط بشركة");
    if (co.status !== "active") throw bad("company_suspended", "حساب الشركة موقوف، تواصل مع الإدارة");
    const pct = Number(co.discount_percent);
    const d = Math.min(subtotal, floorTo((subtotal * pct) / 100));
    return { ...base, companyDiscount: d, total: subtotal - d, company: { id: co.id, name: co.name, discount_percent: pct } };
  }

  const settings = await getSettings(db);
  const user = await one(`SELECT u.points_balance, t.key, t.name_ar, t.discount_percent FROM users u
                            LEFT JOIN loyalty_tiers t ON t.id = u.tier_id WHERE u.id=$1 ${lock ? "FOR UPDATE OF u" : ""}`, [userId], db);
  let remaining = subtotal;
  if (user?.key) {
    base.tier = { key: user.key, name_ar: user.name_ar, discount_percent: Number(user.discount_percent) };
    base.tierDiscount = floorTo((subtotal * Number(user.discount_percent)) / 100);
    remaining -= base.tierDiscount;
  }

  let cashbackPromo: any = null;
  if (input.promoCode) {
    const code = input.promoCode.trim().toUpperCase();
    const p = await one(`SELECT * FROM promo_codes WHERE upper(code)=$1 ${forUpdate}`, [code], db);
    const now = new Date();
    if (p?.owner_user_id && p.owner_user_id !== userId) throw bad("promo_invalid", "كود الخصم غير صالح");
    if (!p || !p.is_active || (p.starts_at && new Date(p.starts_at) > now) || (p.ends_at && new Date(p.ends_at) <= now)) throw bad("promo_invalid", "كود الخصم غير صالح");
    if (p.max_uses != null && p.used_count >= p.max_uses) throw bad("promo_exhausted", "انتهى عدد استخدامات كود الخصم");
    if (subtotal < p.min_order) throw bad("promo_min_order", `الحد الأدنى للطلب لهذا الكود ${p.min_order.toLocaleString("en")} د.ع`);
    const used = await one<{ n: number }>("SELECT count(*)::int n FROM promo_redemptions WHERE promo_id=$1 AND user_id=$2 AND reversed_at IS NULL", [p.id, userId], db);
    if ((used?.n ?? 0) >= p.per_user_limit) throw bad("promo_used", "استخدمت هذا الكود مسبقاً");
    if (p.first_order_only && await one("SELECT 1 FROM orders WHERE user_id=$1 AND status<>'cancelled' LIMIT 1", [userId], db)) throw bad("promo_first_only", "هذا الكود لأول غسلة بس");
    if (p.reward === "cashback") {
      // Worked out on what is left to pay after the other discounts (points are taken off below).
      cashbackPromo = p;
    } else {
      let d = p.kind === "percent" ? (remaining * Number(p.value)) / 100 : Number(p.value);
      if (p.max_discount) d = Math.min(d, p.max_discount);
      base.promoDiscount = Math.min(remaining, floorTo(d));
      if (base.promoDiscount <= 0 && remaining > 0) throw bad("promo_too_small", "قيمة كود الخصم صغيرة، تواصل ويا الدعم");
      remaining -= base.promoDiscount;
    }
    base.promoId = p.id;
  }

  const want = Math.max(0, Math.floor(input.pointsToUse ?? 0));
  if (want > 0) {
    const L = settings.loyalty;
    if (!L.enabled) throw bad("loyalty_disabled", "نقاط الولاء غير مفعّلة حالياً");
    if (want < L.min_redeem_points) throw bad("points_min", `الحد الأدنى للاستبدال ${L.min_redeem_points} نقطة`);
    if (want > (user?.points_balance ?? 0)) throw bad("points_insufficient", "رصيد النقاط غير كافٍ");
    const cap = floorTo((remaining * L.max_redeem_percent) / 100);
    const discount = Math.min(cap, floorTo(want * L.point_value_iqd));
    base.pointsDiscount = discount;
    base.pointsUsed = discount > 0 ? Math.ceil(discount / L.point_value_iqd) : 0;
    remaining -= discount;
  }

  base.total = remaining;
  if (cashbackPromo) {
    if (remaining <= 0) throw bad("promo_cashback_free", "كود الكاش باك يشتغل على الطلبات المدفوعة بس");
    let d = cashbackPromo.kind === "percent" ? (remaining * Number(cashbackPromo.value)) / 100 : Number(cashbackPromo.value);
    if (cashbackPromo.max_discount) d = Math.min(d, cashbackPromo.max_discount);
    base.cashback = Math.min(remaining, floorTo(d));
    if (base.cashback <= 0) throw bad("promo_too_small", "قيمة كود الكاش باك صغيرة، تواصل ويا الدعم");
  }
  return base;
}
