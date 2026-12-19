import { L } from "./i18n";
import { Badge } from "./ui";

export const CUSTOMER_STEPS = ["received", "searching", "accepted", "en_route", "arrived", "washing", "completed", "closed"] as const;

export const STATUS: Record<string, { ar: string; en: string; tone: string }> = {
  awaiting_payment: { ar: "بانتظار الدفع", en: "Awaiting payment", tone: "warning" },
  scheduled: { ar: "موعد محجوز", en: "Booked", tone: "info" },
  received: { ar: "تم استلام الطلب", en: "Received", tone: "info" },
  searching: { ar: "جاري البحث عن كابتن", en: "Finding a captain", tone: "info" },
  no_captain: { ar: "لا يوجد كابتن متاح", en: "No captain available", tone: "danger" },
  accepted: { ar: "تم قبول الطلب", en: "Accepted", tone: "aqua" },
  en_route: { ar: "الكابتن في الطريق", en: "On the way", tone: "aqua" },
  arrived: { ar: "وصل الكابتن", en: "Arrived", tone: "aqua" },
  washing: { ar: "جاري الغسيل", en: "Washing", tone: "aqua" },
  completed: { ar: "اكتمل الغسيل", en: "Wash done", tone: "success" },
  closed: { ar: "منتهي", en: "Finished", tone: "success" },
  cancelled: { ar: "ملغى", en: "Cancelled", tone: "" },
};

export const statusLabel = (s: string) => (STATUS[s] ? L(STATUS[s].ar, STATUS[s].en) : s);
export const StatusBadge = ({ status }: { status: string }) => {
  const live = ["searching", "en_route", "washing"].includes(status);
  return <Badge tone={STATUS[status]?.tone ?? ""} dot>{live ? <span className="pulse">{statusLabel(status)}</span> : statusLabel(status)}</Badge>;
};

export const PAYMENT: Record<string, { ar: string; en: string }> = {
  cash: { ar: "نقداً عند الاستلام", en: "Cash" }, wallet: { ar: "المحفظة", en: "Wallet" }, gateway: { ar: "دفع إلكتروني", en: "Online" },
  subscription: { ar: "اشتراك", en: "Subscription" }, credit: { ar: "غسلة مجانية", en: "Free wash" },
  company: { ar: "على حساب الشركة", en: "Company account" },
};
export const paymentLabel = (m: string) => (PAYMENT[m] ? L(PAYMENT[m].ar, PAYMENT[m].en) : m);

export const PAY_STATUS: Record<string, { ar: string; en: string }> = {
  unpaid: { ar: "غير مدفوع", en: "Unpaid" }, pending: { ar: "بانتظار الدفع", en: "Pending" }, paid: { ar: "مدفوع", en: "Paid" },
  refunded: { ar: "مسترد", en: "Refunded" }, partially_refunded: { ar: "مسترد جزئياً", en: "Partly refunded" }, failed: { ar: "فشل الدفع", en: "Failed" },
};
export const payStatusLabel = (s: string) => (PAY_STATUS[s] ? L(PAY_STATUS[s].ar, PAY_STATUS[s].en) : s);

export const LEDGER_KIND: Record<string, { ar: string; en: string }> = {
  order_payment: { ar: "دفع طلب", en: "Order payment" }, order_refund: { ar: "استرداد طلب", en: "Order refund" },
  order_goodwill_refund: { ar: "تعويض", en: "Goodwill refund" }, order_settlement: { ar: "تسوية طلب", en: "Order settlement" },
  wallet_topup: { ar: "شحن المحفظة", en: "Top-up" }, subscription_purchase: { ar: "شراء اشتراك", en: "Subscription" },
  subscription_breakage: { ar: "غسلات منتهية", en: "Expired washes" }, gift_purchase: { ar: "إرسال هدية", en: "Gift sent" },
  gift_claim: { ar: "استلام هدية", en: "Gift received" }, gift_refund: { ar: "استرجاع هدية", en: "Gift returned" },
  loyalty_reward: { ar: "مكافأة نقاط", en: "Points reward" }, admin_credit: { ar: "إضافة من فريق مركار", en: "Credit from mrcar" }, cashback: { ar: "كاش باك", en: "Cashback" },
  admin_debit: { ar: "خصم من فريق مركار", en: "Debit by mrcar" }, earning_release: { ar: "تحرير أرباح", en: "Earnings released" },
  withdrawal_hold: { ar: "طلب سحب", en: "Withdrawal requested" }, withdrawal_paid: { ar: "سحب مدفوع", en: "Withdrawal paid" },
  withdrawal_rejected: { ar: "سحب مرفوض", en: "Withdrawal rejected" }, cash_settlement: { ar: "تسوية نقدية", en: "Cash settlement" },
  captain_reward: { ar: "مكافأة", en: "Bonus" }, wheel_prize: { ar: "جائزة عجلة الحظ", en: "Wheel prize" },
  company_invoice_paid: { ar: "تسديد فاتورة شركة", en: "Company invoice paid" },
};
export const ledgerKind = (k: string) => (LEDGER_KIND[k] ? L(LEDGER_KIND[k].ar, LEDGER_KIND[k].en) : k);
