import { governorateName } from "./iraq";
import { BARQ_AREAS } from "./barq-areas";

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
 * Governorate names as Al-Barq lists them, when they differ from ours (their template has no Halabja: it goes with Sulaymaniyah).
 */
export const BARQ_GOVERNORATE: Record<string, string> = { qadisiyah: "القادسية", halabja: "السليمانية" };

export const barqGovernorate = (code: string) => BARQ_GOVERNORATE[code] ?? governorateName(code, "ar");

/** Arabic spelling variants folded together, "ال" dropped from each word, so "الكرادة" meets "كرادة". */
export function barqNorm(s: string): string {
  return (s ?? "")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ").filter(Boolean)
    .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w))
    .filter((w) => w !== "حي" && w !== "منطقه" && w !== "محله")
    .join(" ");
}

export interface BarqAreaMatch { area: string; matched: boolean; suggestions: string[] }

/**
 * The order's area as it appears in Al-Barq's list for that governorate.
 * Exact name first, then an Al-Barq area named inside the customer's city or address (the first one named wins),
 * then up to 5 close names to pick from. Unmatched: the customer's own text stays, flagged.
 */
export function barqArea(governorate: string, city: string, address = ""): BarqAreaMatch {
  const list = BARQ_AREAS[governorate] ?? [];
  const c = barqNorm(city);
  const own = (city ?? "").trim();
  if (!list.length || !c) return { area: own, matched: false, suggestions: [] };
  const norm = list.map((a) => [a, barqNorm(a)] as const);
  const within = (hay: string) => {
    const h = ` ${hay} `;
    // the first area named wins (people write the area before the landmark), the longer name on a tie
    return norm
      .map(([a, n]) => [a, n, n.length >= 3 ? h.indexOf(` ${n} `) : -1] as const)
      .filter(([, , i]) => i >= 0)
      .sort((a, b) => a[2] - b[2] || b[1].length - a[1].length)[0]?.[0];
  };
  // "City: Baghdad" says nothing about the area: look in the address first.
  const fromAddress = c === barqNorm(governorate) ? within(barqNorm(address)) : undefined;
  if (fromAddress) return { area: fromAddress, matched: true, suggestions: [] };
  const tight = (s: string) => s.replace(/ /g, "");
  const exact = norm.find(([, n]) => n === c) ?? norm.find(([, n]) => tight(n) === tight(c));
  if (exact) return { area: exact[0], matched: true, suggestions: [] };
  const inside = within(c) ?? within(barqNorm(address));
  if (inside) return { area: inside, matched: true, suggestions: [] };
  const words = c.split(" ").filter((w) => w.length >= 3);
  const suggestions = norm
    .map(([a, n]) => [a, words.filter((w) => n.split(" ").some((x) => x.startsWith(w) || (x.length >= 3 && w.startsWith(x)))).length] as const)
    .filter(([, k]) => k > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([a]) => a);
  return { area: own, matched: false, suggestions };
}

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
    governorate: barqGovernorate(o.governorate),
    area: barqArea(barqGovernorate(o.governorate), o.city, o.address_line).area,
    landmark: o.address_line ?? "",
    total: String(barqAmount(o)),
    quantity: String(items.reduce((n, i) => n + (i.quantity || 0), 0)),
    details: barqDetails(o.order_number, items),
    notes,
    type: "NORMAL",
  };
}

/** The card data: the fields plus how sure we are about the area. */
export function barqInfo(o: BarqOrder, items: BarqItem[]) {
  return { row: barqRow(o, items), area: barqArea(barqGovernorate(o.governorate), o.city, o.address_line) };
}

/** Columns of Al-Barq's order-upload template ("Template" sheet), in their order. */
export const BARQ_SHEET_HEADER = ["رقم الهاتف", "المحافظة", "المنطقة", "العنوان", "المبلغ الكلي", "الملاحظات", "رقم الطلب", "اسم الزبون", "الكمية"] as const;
export const BARQ_SHEET_WIDTHS = [15, 20, 20, 30, 15, 25, 25, 22, 10];

/** One template row. Notes carry what to deliver (pieces, colour, size) plus express / paid / customer notes. */
export function barqSheetRow(o: BarqOrder, items: BarqItem[]): (string | number)[] {
  const r = barqRow(o, items);
  const pieces = barqDetails(o.order_number, items).replace(`${o.order_number} — `, "");
  const notes = [r.notes, pieces].filter(Boolean).join(" — ");
  return [r.phone, r.governorate, r.area, [o.address_line, o.city && r.area !== o.city && barqNorm(o.city) !== barqNorm(r.governorate) ? o.city : ""].filter(Boolean).join(" — "), barqAmount(o), notes, o.order_number, (o.customer_name ?? "").slice(0, 100), Math.max(1, Number(r.quantity) || 1)];
}
