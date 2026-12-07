import { governorateName } from "./iraq";

/**
 * Al-Barq delivery receipt ("إضافة طلب" in the Al-Barq app), filled from a TPAC order.
 * Al-Barq has no public API, so the team copies these fields (or uploads the Excel sheet) in the same order as their form.
 * Shared by the website dashboard, the Excel export and the phone app — no server-only imports here.
 */

export interface BarqOrder {
  order_number: string;
  customer_name: string;
  phone: string;
  governorate: string;
  city: string;
  address_line: string;
  delivery_notes: string | null;
  delivery_method: string;
  payment_status: string;
  total: number;
}
export interface BarqItem { name_ar: string; size_code: string | null; color_name_ar: string | null; quantity: number }

export type BarqKey = "name" | "phone" | "governorate" | "area" | "landmark" | "total" | "quantity" | "details" | "notes" | "type";

/** The fields in the order of Al-Barq's form. */
export const BARQ_FIELDS: { key: BarqKey; ar: string; en: string; required?: boolean }[] = [
  { key: "name", ar: "اسم الزبون", en: "Customer name" },
  { key: "phone", ar: "هاتف الزبون", en: "Customer phone", required: true },
  { key: "governorate", ar: "المحافظة", en: "Governorate", required: true },
  { key: "area", ar: "المنطقة", en: "Area", required: true },
  { key: "landmark", ar: "اقرب نقطة دالة", en: "Nearest landmark" },
  { key: "total", ar: "السعر الكلي", en: "Total price", required: true },
  { key: "quantity", ar: "الكمية", en: "Quantity" },
  { key: "details", ar: "تفاصيل الطلب", en: "Order details" },
  { key: "notes", ar: "ملاحظات الطلب", en: "Order notes" },
  { key: "type", ar: "نوع الطلب", en: "Order type" },
];

/**
 * Governorate names as Al-Barq lists them, when they differ from ours.
 * Empty until the team spots a difference in the Al-Barq app — then add it here, e.g. qadisiyah: "الديوانية".
 */
export const BARQ_GOVERNORATE: Record<string, string> = {};

/** 9647701234567 → 07701234567 (how Iraqi delivery apps take numbers). */
export function barqPhone(phone: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.startsWith("964") && d.length >= 12) return `0${d.slice(3)}`;
  if (d.length === 10 && d.startsWith("7")) return `0${d}`;
  return d;
}

/** What the courier collects from the customer: nothing when it was paid online. */
export const barqAmount = (o: Pick<BarqOrder, "payment_status" | "total">) => (o.payment_status === "paid" ? 0 : o.total);

export function barqDetails(orderNumber: string, items: BarqItem[]): string {
  const lines = items.map((i) => {
    const extra = [i.color_name_ar, i.size_code].filter(Boolean).join(" ");
    return `${i.name_ar}${extra ? ` (${extra})` : ""}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`;
  });
  const text = `${orderNumber} — ${lines.join("، ")}`;
  return text.length > 250 ? `${text.slice(0, 247)}…` : text;
}

/** Every Al-Barq field for one order, as text ready to paste. */
export function barqRow(o: BarqOrder, items: BarqItem[]): Record<BarqKey, string> {
  const notes = [o.delivery_method === "express" ? "مستعجل" : "", o.payment_status === "paid" ? "مدفوع مسبقاً" : "", o.delivery_notes ?? ""].filter(Boolean).join(" — ");
  return {
    name: o.customer_name ?? "",
    phone: barqPhone(o.phone),
    governorate: BARQ_GOVERNORATE[o.governorate] ?? governorateName(o.governorate, "ar"),
    area: o.city ?? "",
    landmark: o.address_line ?? "",
    total: String(barqAmount(o)),
    quantity: String(items.reduce((n, i) => n + (i.quantity || 0), 0)),
    details: barqDetails(o.order_number, items),
    notes,
    type: "NORMAL",
  };
}
