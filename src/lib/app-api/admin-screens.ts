import "server-only";
import { getSession, isStaffRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { queryOrders } from "@/lib/data/admin-orders";
import { orderLineLinks, orderLinksReady, type LinkedItem } from "@/lib/data/order-links";
import { currentItemImages } from "@/lib/data/ordered-images";
import { groupDesigns, previewPaths, type DesignRow } from "@/lib/design-admin";
import { OPEN_STATUSES } from "@/lib/urgent";
import { nextStatuses, type OrderStatus } from "@/lib/order-status";
import { signedUrls } from "@/lib/storage";
import type { OrderItem } from "@/lib/types";

/**
 * The phone dashboard (TPAC app → الإدارة): the same queries as thetpac.com/admin, behind the same staff check
 * and the database's staff-only row rules.
 */
async function staff() {
  const s = await getSession();
  return s && isStaffRole(s.profile?.role) ? s : null;
}

const STAGES = {
  new: ["received"],
  making: ["confirmed", "preparing", "printing", "quality_check", "packaging"],
  shipping: ["ready_to_ship", "shipped"],
  delivered: ["delivered"],
  cancelled: ["cancelled"],
} as const;

interface Stats { total_orders?: number; total_sales?: number; revenue?: number; customers?: number; new_bulk_requests?: number; pending_orders?: number; daily?: { day: string; total: number; orders: number }[]; low_stock?: { variant_id: string; sku: string; name_ar: string; name_en: string; quantity: number }[] }

export async function adminHome(daysRaw: unknown) {
  const s = await staff();
  if (!s) return null;
  const days = [1, 7, 30, 90].includes(Number(daysRaw)) ? Number(daysRaw) : 7;
  const supabase = await createClient();
  const now = Date.now();
  const to = new Date(now).toISOString();
  const from = new Date(now - days * 86400000).toISOString();
  const prevFrom = new Date(now - 2 * days * 86400000).toISOString();
  const count = (st: readonly string[]) => supabase.from("orders").select("id", { count: "exact", head: true }).in("status", st as string[]).gte("created_at", from).lte("created_at", to);
  const [{ data: cur }, { data: prev }, { data: recent }, { data: urgent, count: urgentCount }, unread, ...stages] = await Promise.all([
    supabase.rpc("admin_dashboard_stats", { p_from: from, p_to: to }),
    supabase.rpc("admin_dashboard_stats", { p_from: prevFrom, p_to: from }),
    supabase.from("orders").select("id, order_number, customer_name, total, status, delivery_method, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("orders").select("id, order_number, customer_name, status, created_at", { count: "exact" }).eq("delivery_method", "express")
      .in("status", OPEN_STATUSES as unknown as string[]).order("created_at", { ascending: true }).limit(5),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("audience", "admin").eq("channel", "in_app").is("read_at", null),
    ...Object.values(STAGES).map(count),
  ]);
  const c = (cur ?? {}) as Stats;
  const p = (prev ?? {}) as Stats;
  return {
    days,
    role: s.profile?.role ?? "staff",
    sales: Number(c.total_sales ?? 0), prevSales: Number(p.total_sales ?? 0),
    orders: Number(c.total_orders ?? 0), prevOrders: Number(p.total_orders ?? 0),
    customers: Number(c.customers ?? 0), bulk: Number(c.new_bulk_requests ?? 0),
    daily: (c.daily ?? []).map((d) => ({ day: String(d.day).slice(0, 10), total: Number(d.total), orders: Number(d.orders) })),
    lowStock: (c.low_stock ?? []).slice(0, 6),
    stages: Object.fromEntries(Object.keys(STAGES).map((k, i) => [k, stages[i]?.count ?? 0])) as Record<keyof typeof STAGES, number>,
    recent: recent ?? [],
    urgent: urgent ?? [], urgentCount: urgentCount ?? 0,
    unread: unread.count ?? 0,
  };
}

export async function adminOrders(input: unknown) {
  if (!(await staff())) return null;
  const f = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : undefined);
  const page = Math.max(1, Math.min(500, Number(f.page) || 1));
  const { data, count } = await queryOrders({ q: str(f.q), status: str(f.status), source: str(f.source), urgent: f.urgent === true, page, pageSize: 30 },
    "id, order_number, customer_name, phone, governorate, total, status, payment_status, has_custom_items, delivery_method, created_at");
  return { items: (data ?? []) as unknown as Record<string, unknown>[], total: count ?? 0, page };
}

interface Design extends DesignRow { id: string; garment_type: string; size_code: string; print_locations: string[]; notes: string | null; name: string | null }

export async function adminOrder(id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || !(await staff())) return null;
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle<Record<string, unknown> & { status: OrderStatus; governorate: string }>();
  if (!order) return null;
  const [{ data: items }, { data: history }, { data: notes }, { data: wa }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id).returns<OrderItem[]>(),
    supabase.from("order_status_history").select("to_status, note, created_at").eq("order_id", id).order("created_at"),
    supabase.from("order_notes").select("id, body, created_at, author_id").eq("order_id", id).order("created_at", { ascending: false }),
    supabase.from("notifications").select("id, event, status, error, created_at").eq("order_id", id).eq("channel", "whatsapp").order("created_at", { ascending: false }).limit(10),
  ]);
  const list = items ?? [];
  const authorIds = [...new Set((notes ?? []).map((n) => n.author_id).filter(Boolean))] as string[];
  const designIds = list.map((i) => i.custom_design_id).filter(Boolean) as string[];
  const [{ data: authors }, { data: designRows }, links, linksReady, current] = await Promise.all([
    authorIds.length ? supabase.from("customer_profiles").select("id, full_name").in("id", authorIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    designIds.length ? supabase.from("custom_designs").select("*").in("id", designIds) : Promise.resolve({ data: [] as Design[] }),
    orderLineLinks(list as unknown as LinkedItem[]),
    orderLinksReady(),
    currentItemImages(supabase as never, list),
  ]);
  const designs = (designRows ?? []) as Design[];
  const artIds = [...new Set(designs.flatMap((d) => [
    ...((d.config?.objects ?? []) as { artwork_id?: string }[]).map((o) => o.artwork_id).filter(Boolean) as string[],
    ...(((d.config as { reference?: { artwork_ids?: string[] } } | null)?.reference?.artwork_ids) ?? []),
  ]))];
  const { data: art } = artIds.length ? await supabase.from("uploaded_artwork").select("id, storage_path, original_name").in("id", artIds) : { data: [] as { id: string; storage_path: string; original_name: string | null }[] };
  const groups = groupDesigns(designs as unknown as DesignRow[]);
  const privateItemPaths = list.filter((i) => i.custom_design_id && i.image_url && !i.image_url.startsWith("/") && !i.image_url.startsWith("http")).map((i) => i.image_url!);
  const urls = await signedUrls([
    ...groups.flatMap((g) => previewPaths(g.primary).map((p) => p.path)),
    ...(art ?? []).map((a) => a.storage_path),
    ...privateItemPaths,
  ]);
  const authorName = new Map((authors ?? []).map((a) => [a.id, a.full_name]));
  return {
    order,
    allowed: nextStatuses(order.status).filter((s) => linksReady || s !== "packaging"),
    items: list.map((it) => {
      const l = links[it.id];
      const img = it.image_url ? (it.image_url.startsWith("/") || it.image_url.startsWith("http") ? it.image_url : urls[it.image_url]) : null;
      return {
        id: it.id, name_ar: it.name_ar, name_en: it.name_en, sku: it.sku, size_code: it.size_code, color_name_ar: it.color_name_ar, color_name_en: it.color_name_en,
        color_hex: it.color_hex, quantity: it.quantity, unit_price: it.unit_price, line_total: it.line_total, options: it.options ?? null,
        image: img ?? current[it.id] ?? null,
        source: l?.source ?? (it.custom_design_id ? "custom" : "store"),
        product: l?.current ? { slug: l.current.slug, published: l.current.published } : null,
        creator: l?.creator ? { username: l.creator.username, display_name: l.creator.display_name, title: l.creator.title } : null,
        files: (l?.files ?? []).map((f) => ({ url: f.url, area_ar: f.area_ar, area_en: f.area_en, cm_w: f.cm_w, cm_h: f.cm_h })),
      };
    }),
    designs: groups.map((g) => ({
      key: g.key, garment: g.primary.garment_type, sizes: g.rows.map((r) => `${r.size_code}`), locations: g.primary.print_locations ?? [], notes: g.primary.notes ?? null,
      name: g.primary.name ?? null,
      previews: previewPaths(g.primary).map((p) => ({ key: p.key, url: urls[p.path] ?? null })).filter((p) => p.url),
      texts: ((g.primary.config?.objects ?? []) as { type: string; text?: string; location: string; fontFamily?: string; fill?: string }[])
        .filter((o) => o.text).map((o) => ({ text: o.text!, location: o.location, font: o.fontFamily ?? null, color: o.fill ?? null })),
      reference: (g.primary.config as { reference?: { note?: string } } | null)?.reference?.note ?? null,
    })),
    uploads: (art ?? []).filter((a) => urls[a.storage_path]).map((a) => ({ id: a.id, name: a.original_name ?? a.id, url: urls[a.storage_path]! })),
    history: ((history ?? []) as { to_status: string; note: string | null; created_at: string }[]).map((h) => ({ status: h.to_status, note: h.note, at: h.created_at })),
    notes: (notes ?? []).map((n) => ({ id: n.id, body: n.body as string, at: n.created_at as string, author: authorName.get(n.author_id as string) ?? null })),
    whatsapp: wa ?? [],
  };
}


