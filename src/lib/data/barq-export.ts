import "server-only";
import { createClient } from "@/lib/supabase/server";
import { queryOrders } from "@/lib/data/admin-orders";
import { isOrderStatus } from "@/lib/order-status";
import { BARQ_FIELDS, barqRow, type BarqItem, type BarqOrder } from "@/lib/barq";
import { buildXlsx } from "@/lib/xlsx";

export interface BarqExportFilters { status?: string; ids?: string[]; q?: string; source?: string; from?: string; to?: string }

const COLS = "id, order_number, customer_name, phone, governorate, city, address_line, delivery_notes, delivery_method, payment_status, total, status, created_at";
const UUID = /^[0-9a-f-]{36}$/;

/**
 * The Al-Barq sheet for a set of orders (staff session; RLS applies).
 * Without filters: the orders that are ready for delivery.
 */
export async function barqExport(f: BarqExportFilters): Promise<{ name: string; count: number; bytes: Uint8Array }> {
  const ids = (f.ids ?? []).filter((x) => UUID.test(x)).slice(0, 500);
  let orders: (BarqOrder & { id: string })[] = [];
  if (ids.length) {
    const supabase = await createClient();
    const { data } = await supabase.from("orders").select(COLS).in("id", ids).order("created_at");
    orders = (data ?? []) as unknown as typeof orders;
  } else {
    const status = f.status && (isOrderStatus(f.status) || f.status === "all") ? f.status : "ready_to_ship";
    const { data } = await queryOrders({ q: f.q, source: f.source, from: f.from, to: f.to, status: status === "all" ? undefined : status, pageSize: 500, page: 1 }, COLS);
    // oldest first, the order they were made in
    orders = ((data ?? []) as unknown as (BarqOrder & { id: string; status: string; created_at: string })[]).filter((o) => o.status !== "cancelled").reverse();
  }
  const items = new Map<string, BarqItem[]>();
  if (orders.length) {
    const supabase = await createClient();
    const { data } = await supabase.from("order_items").select("order_id, name_ar, size_code, color_name_ar, quantity").in("order_id", orders.map((o) => o.id));
    for (const it of (data ?? []) as (BarqItem & { order_id: string })[]) items.set(it.order_id, [...(items.get(it.order_id) ?? []), it]);
  }
  const rows = orders.map((o) => {
    const r = barqRow(o, items.get(o.id) ?? []);
    return BARQ_FIELDS.map((fld) => (fld.key === "total" || fld.key === "quantity" ? Number(r[fld.key]) : r[fld.key]));
  });
  const bytes = buildXlsx("البرق", BARQ_FIELDS.map((x) => x.ar), rows, { rtl: true, widths: [22, 16, 14, 18, 28, 12, 8, 60, 28, 10] });
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  return { name: `barq-${day}.xlsx`, count: orders.length, bytes };
}
