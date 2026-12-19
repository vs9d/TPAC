/**
 * Electronic payments. A payment is only ever marked successful after the gateway's confirmation has been
 * verified server-side (signature / server-to-server lookup) and its amount matches. Confirmation is
 * idempotent: the same callback delivered twice credits once.
 */
import { config } from "../../config.js";
import { one, q, tx } from "../../db/pool.js";
import { AppError, bad, notFound } from "../../lib/errors.js";
import { getSettings } from "../../lib/settings.js";
import { grantSubscription } from "../commerce.js";
import { post, sys, walletOf } from "../ledger.js";
import { addPoints } from "../loyalty.js";
import { Effects, notify } from "../notify.js";
import { afterPlaced, markOrderPaid } from "../orders.js";
import { alqasehGateway, alqasehLookup } from "./alqaseh.js";
import { sandboxGateway } from "./sandbox.js";
import { waylGateway, waylLookup } from "./wayl.js";
import { zaincashGateway } from "./zaincash.js";

export type Checkout = { redirectUrl: string; gatewayRef: string | null };
/** `gateway` is the gateway that vouched for this result: it must be the payment's own gateway. */
export type Verified = { gateway: string; paymentId: string; gatewayRef: string | null; status: "succeeded" | "failed" | "pending"; amount: number | null; raw: unknown };

export interface Gateway {
  key: string;
  available(): boolean;   // credentials present
  createCheckout(p: { id: string; amount: number; description: string; returnUrl: string }): Promise<Checkout>;
}

const gateways: Record<string, Gateway> = { sandbox: sandboxGateway, zaincash: zaincashGateway, alqaseh: alqasehGateway, wayl: waylGateway };

export async function enabledGateways() {
  const rows = await q("SELECT key, name_ar, name_en, is_enabled, sort FROM payment_gateways ORDER BY sort");
  return rows.filter((r) => r.is_enabled && gateways[r.key]?.available()).map(({ key, name_ar, name_en }) => ({ key, name_ar, name_en }));
}

export async function startPayment(userId: string, purpose: "order" | "topup" | "subscription", refId: string, amount: number, gatewayKey: string, description: string) {
  const row = await one("SELECT * FROM payment_gateways WHERE key=$1", [gatewayKey]);
  const gw = gateways[gatewayKey];
  if (!row?.is_enabled || !gw?.available()) throw bad("gateway_unavailable", "بوابة الدفع غير متاحة حالياً");
  const p = await one(
    `INSERT INTO payments(user_id, purpose, ref_id, gateway, amount, status) VALUES ($1,$2,$3,$4,$5,'pending') RETURNING *`,
    [userId, purpose, refId, gatewayKey, amount]);
  try {
    const co = await gw.createCheckout({ id: p.id, amount, description, returnUrl: `${config.apiPublicUrl}/api/payments/${gatewayKey}/return` });
    await q("UPDATE payments SET gateway_ref=$2, checkout_url=$3, updated_at=now() WHERE id=$1", [p.id, co.gatewayRef, co.redirectUrl]);
    return { paymentId: p.id, checkoutUrl: co.redirectUrl };
  } catch (e: any) {
    console.error(`[pay] ${gatewayKey} checkout failed:`, e?.message ?? e);
    await q("UPDATE payments SET status='failed', raw=$2, updated_at=now() WHERE id=$1", [p.id, JSON.stringify({ error: String(e?.message ?? e) })]);
    throw new AppError(502, "gateway_error", "تعذّر الاتصال ببوابة الدفع، حاول مجدداً أو اختر طريقة أخرى");
  }
}

export async function startTopup(userId: string, amount: number, gatewayKey: string) {
  const s = await getSettings();
  if (!Number.isSafeInteger(amount) || amount < s.wallet.min_topup || amount > s.wallet.max_topup) {
    throw bad("amount_invalid", `مبلغ الشحن بين ${s.wallet.min_topup.toLocaleString("en")} و ${s.wallet.max_topup.toLocaleString("en")} د.ع`);
  }
  const bal = await one("SELECT balance FROM ledger_accounts WHERE owner_type='customer' AND owner_id=$1 AND kind='wallet'", [userId]);
  if ((bal?.balance ?? 0) + amount > s.wallet.max_balance) throw bad("balance_limit", "تجاوزت الحد الأعلى لرصيد المحفظة");
  return startPayment(userId, "topup", userId, amount, gatewayKey, "شحن محفظة مركار");
}

/** Applies a verified gateway result. Safe to call any number of times for the same payment. */
export async function confirmPayment(v: Verified) {
  const fx = new Effects();
  const result = await tx(async (c) => {
    const p = await one("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [v.paymentId], c);
    if (!p) throw notFound("عملية الدفع غير موجودة");
    // A gateway may only settle its own payments: a test-gateway signature must never settle a card or ZainCash payment.
    if (v.gateway !== p.gateway) throw new AppError(409, "gateway_mismatch", "بوابة الدفع لا تطابق العملية");
    if (p.status === "succeeded" || p.status === "failed" || p.status === "cancelled") return p; // already final
    if (v.status === "pending") return p;
    if (v.status === "failed") {
      await q("UPDATE payments SET status='failed', raw=$2, updated_at=now() WHERE id=$1", [p.id, JSON.stringify(v.raw ?? null)], c);
      if (p.purpose === "order") fx.add(() => notify({ to: { type: "customer", id: p.user_id }, kind: "payment", title: "لم تكتمل عملية الدفع",
        body: "يمكنك المحاولة مجدداً أو اختيار طريقة دفع أخرى", data: { order_id: p.ref_id } }));
      return { ...p, status: "failed" };
    }
    if (v.amount !== null && v.amount !== p.amount) throw new AppError(422, "amount_mismatch", "مبلغ البوابة لا يطابق المبلغ المطلوب");
    await q(`UPDATE payments SET status='succeeded', verified_at=now(), gateway_ref=COALESCE($2, gateway_ref), raw=$3, updated_at=now() WHERE id=$1`,
      [p.id, v.gatewayRef, JSON.stringify(v.raw ?? null)], c);
    const clearing = await sys(c, "gateway_clearing");
    if (p.purpose === "topup") {
      await post(c, { kind: "wallet_topup", key: `payment:${p.id}`, description: "شحن المحفظة", meta: { payment_id: p.id, gateway: p.gateway },
        entries: [{ account: clearing, amount: -p.amount }, { account: await walletOf(c, p.user_id), amount: p.amount }] });
      fx.add(() => notify({ to: { type: "customer", id: p.user_id }, kind: "wallet", title: "تم شحن محفظتك",
        body: `أضيف ${p.amount.toLocaleString("en")} د.ع إلى رصيدك`, data: {} }));
    } else if (p.purpose === "order") {
      const live = await markOrderPaid(c, p.ref_id, p.id, p.amount);
      if (live) fx.add(() => afterPlaced(p.ref_id));
    } else if (p.purpose === "subscription") {
      // ref "planId", "planId:vehicleTypeId" (plan priced by car size) or "planId:vehicleTypeId:carId" (tied to one car).
      const [planRef, vtRef, carRef] = String(p.ref_id).split(":");
      const { sub, plan } = await grantSubscription(c, p.user_id, Number(planRef), "purchase", clearing, `payment:${p.id}`, undefined,
        Number(vtRef) || null, p.amount, carRef || null);
      const s = await getSettings(c);
      if (s.loyalty.enabled && s.loyalty.subscription_bonus > 0) await addPoints(c, p.user_id, s.loyalty.subscription_bonus, "subscription", sub.id, `مكافأة اشتراك ${plan.name_ar}`);
      fx.add(() => notify({ to: { type: "customer", id: p.user_id }, kind: "subscription", title: "تم تفعيل اشتراكك 🎉", body: `${plan.name_ar}: ${plan.washes} غسلة. رقم الاشتراك ${sub.code}`, data: { subscription_id: sub.id, url: "/subscriptions" } }));
    }
    return { ...p, status: "succeeded" };
  });
  await fx.flush();
  return result;
}

export function gateway(key: string) { return gateways[key]; }

/**
 * Asks the gateway for a still-pending payment's real state and applies it (used while the customer waits on the return
 * page, in case the redirect or webhook never arrives). Only gateways with a server-to-server lookup take part.
 */
export async function refreshPayment(paymentId: string) {
  const p = await one("SELECT id, gateway, gateway_ref, status FROM payments WHERE id=$1", [paymentId]);
  if (!p || !["created", "pending"].includes(p.status) || (!p.gateway_ref && p.gateway !== "wayl")) return;
  if (p.gateway === "alqaseh" && alqasehGateway.available()) {
    const v = await alqasehLookup(p.gateway_ref);
    if (v.paymentId === p.id) await confirmPayment(v);
  }
  if (p.gateway === "wayl" && waylGateway.available()) {
    const v = await waylLookup(p.id);
    if (v.paymentId === p.id) await confirmPayment(v);
  }
}
