import * as WebBrowser from "expo-web-browser";
import { useSession } from "./session";
import { useRequireUser } from "./require-user";
import { SITE_URL } from "./config";
import type { ResolvedOption } from "@/types/api";

/** The phone dashboard: staff only (the server checks again on every request, like thetpac.com/admin). */
export function useStaff() {
  const me = useRequireUser();
  const status = useSession((s) => s.status);
  return { me, ready: status !== "loading" && !!me, isStaff: !!me?.isStaff, isAdmin: me?.role === "admin" };
}

/** Desktop-sized tools (print-area editor, CSV import, invoice printing) stay on the website dashboard. */
export const openSiteAdmin = (path = "", locale: "ar" | "en" = "ar") =>
  void WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/admin${path ? `/${path.replace(/^\//, "")}` : ""}`).catch(() => undefined);

export interface AdminOrderRow {
  id: string; order_number: string; customer_name: string; phone: string; governorate: string; total: number; status: string;
  payment_status: string; has_custom_items: boolean; delivery_method: string; created_at: string;
}

export interface AdminHome {
  days: number; role: string;
  sales: number; prevSales: number; orders: number; prevOrders: number; customers: number; bulk: number;
  daily: { day: string; total: number; orders: number }[];
  lowStock: { variant_id: string; sku: string; name_ar: string; name_en: string; quantity: number }[];
  stages: Record<"new" | "making" | "shipping" | "delivered" | "cancelled", number>;
  recent: { id: string; order_number: string; customer_name: string; total: number; status: string; delivery_method: string; created_at: string }[];
  urgent: { id: string; order_number: string; customer_name: string; status: string; created_at: string }[];
  urgentCount: number; unread: number;
}

export interface AdminOrderDetail {
  order: {
    id: string; order_number: string; status: string; created_at: string; customer_name: string; phone: string; email: string | null;
    governorate: string; city: string; address_line: string; delivery_notes: string | null; delivery_method: string;
    payment_method: string; payment_status: string; subtotal: number; discount_total: number; discount_code: string | null;
    delivery_fee: number; total: number; customer_notes?: string | null;
  };
  allowed: string[];
  items: {
    id: string; name_ar: string; name_en: string; sku: string | null; size_code: string | null; color_name_ar: string | null; color_name_en: string | null;
    color_hex: string | null; quantity: number; unit_price: number; line_total: number; options: ResolvedOption[] | null;
    image: string | null; source: "store" | "creator" | "custom"; product: { slug: string; published: boolean } | null;
    creator: { username: string; display_name: string; title: string } | null;
    files: { url: string; area_ar: string; area_en: string; cm_w: number | null; cm_h: number | null }[];
  }[];
  designs: {
    key: string; garment: string; sizes: string[]; locations: string[]; notes: string | null; name: string | null;
    previews: { key: string; url: string }[]; texts: { text: string; location: string; font: string | null; color: string | null }[]; reference: string | null;
  }[];
  uploads: { id: string; name: string; url: string }[];
  history: { status: string; note: string | null; at: string }[];
  notes: { id: string; body: string; at: string; author: string | null }[];
  whatsapp: { id: string; event: string; status: string; error: string | null; created_at: string }[];
}

export const PAYMENT_STATUSES = ["unpaid", "pending", "paid", "refunded", "failed"] as const;
export const PAYMENT_LABEL: Record<string, [string, string]> = {
  unpaid: ["غير مدفوع", "Unpaid"], pending: ["بالانتظار", "Pending"], paid: ["مدفوع", "Paid"], refunded: ["مسترجع", "Refunded"], failed: ["فشل", "Failed"],
};
export const SOURCE_LABEL: Record<string, [string, string]> = {
  store: ["متجر TPAC", "TPAC Store"], creator: ["سوق المبدعين", "Creator Marketplace"], custom: ["تصميم خاص", "Custom Design"],
};
