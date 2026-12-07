import "server-only";
import { createClient } from "@/lib/supabase/server";
import { queryOrders } from "@/lib/data/admin-orders";
import { isOrderStatus } from "@/lib/order-status";
import { BARQ_SHEET_HEADER, BARQ_SHEET_WIDTHS, barqSheetRow, type BarqItem, type BarqOrder } from "@/lib/barq";
import { BARQ_AREAS } from "@/lib/barq-areas";
import { buildXlsx, colName } from "@/lib/xlsx";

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
  const bytes = barqWorkbook(orders.map((o) => barqSheetRow(o, items.get(o.id) ?? [])));
  const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  return { name: `barq-${day}.xlsx`, count: orders.length, bytes };
}

/**
 * Al-Barq's upload template: the "Template" sheet with their columns, and their hidden "Lists" sheet
 * so the governorate and area cells keep their dropdowns when someone fixes a row in Excel.
 */
export function barqWorkbook(rows: (string | number)[][]): Uint8Array {
  const govs = Object.keys(BARQ_AREAS);
  const columns = [govs, ...govs.map((g) => [...BARQ_AREAS[g]])];
  const abs = (i: number, n: number) => `Lists!$${colName(i)}$1:$${colName(i)}$${Math.max(1, n)}`;
  const names = [{ name: "Governorates", ref: abs(0, govs.length) }, ...govs.map((g, i) => ({ name: g.replace(/ /g, "_"), ref: abs(i + 1, BARQ_AREAS[g].length) }))];
  return buildXlsx("Template", [...BARQ_SHEET_HEADER], rows, {
    widths: BARQ_SHEET_WIDTHS,
    thousands: [4],
    lists: { name: "Lists", columns },
    names,
    validations: [
      { col: 1, formula: "Governorates", title: "اختر المحافظة", prompt: "اختر المحافظة من القائمة" },
      { col: 2, formula: 'INDIRECT(SUBSTITUTE(B2," ","_"))', title: "المنطقة", prompt: "اختر المنطقة من قائمة البرق", strict: false },
    ],
  });
}
