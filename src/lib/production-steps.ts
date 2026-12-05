import { canTransition, statusRank, type OrderStatus } from "@/lib/order-status";

/** The production steps the team follows, in order (confirmed / shipped sit between them). */
export const PRODUCTION_STEPS: { status: OrderStatus; ar: string; en: string }[] = [
  { status: "received", ar: "طلب جديد", en: "New order" },
  { status: "preparing", ar: "تجهيز التصميم", en: "Preparing design" },
  { status: "printing", ar: "الطباعة", en: "Printing" },
  { status: "quality_check", ar: "فحص الجودة", en: "Quality check" },
  { status: "packaging", ar: "التغليف", en: "Packaging" },
  { status: "ready_to_ship", ar: "جاهز للتوصيل", en: "Ready for delivery" },
  { status: "delivered", ar: "تم التسليم", en: "Delivered" },
];

/** Index of the last step this status has reached (confirmed counts as a new order, shipped as ready). */
export function reachedStep(status: OrderStatus): number {
  let idx = 0;
  PRODUCTION_STEPS.forEach((s, i) => { if (statusRank(s.status) <= statusRank(status)) idx = i; });
  return idx;
}

/** The next production step from here, skipping steps the database doesn't have yet. */
export function nextStep(status: OrderStatus, hasPackaging = true) {
  if (status === "cancelled" || status === "delivered") return null;
  return PRODUCTION_STEPS.find((s) => (hasPackaging || s.status !== "packaging") && canTransition(status, s.status)) ?? null;
}
