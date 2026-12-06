import "server-only";
import { createClient } from "@/lib/supabase/server";
import { formatIQD, formatNumber } from "@/lib/format";
import type { Locale } from "@/lib/i18n/config";

/** One live figure on a desk card. `tone: "warn"` marks something waiting on the owner. */
export interface OfficeMetric { label: string; value: string; tone: "warn" | "good" | "neutral"; href?: string }
export interface OfficeDesk { badge: number; metrics: OfficeMetric[] }
/** Something on the site that waits for a decision right now (counted live, not stored). */
export interface OfficeWaiting { key: string; label: string; count: number; href: string; role: string }
export interface OfficeDecision { id: string; body: string; role: string | null; impact: string; suggestion: string | null; status: "pending" | "approved" | "rejected"; created_at: string; decided_at: string | null }
export interface OfficeLive {
  desks: Record<string, OfficeDesk>;
  waiting: OfficeWaiting[];
  /** null when the office_decisions table isn't installed yet (supabase/add-office.sql). */
  decisions: OfficeDecision[] | null;
  week: { orders: number | null; ordersPrev: number | null; revenue: number | null; revenuePrev: number | null };
  updatedAt: string;
}

interface Stats { total_orders: number; cancelled_orders: number; revenue: number; total_sales: number; low_stock: unknown[]; best_sellers: { name_ar: string; units: number }[] }

const IN_MAKING = ["confirmed", "preparing", "printing", "quality_check", "ready_to_ship"];
const OPEN = ["received", ...IN_MAKING];

/** Every number the office shows, read with the signed-in admin's session (RLS applies). A failed query shows "—", never a guess. */
export async function loadOfficeLive(locale: Locale): Promise<OfficeLive> {
  const supabase = await createClient();
  const now = Date.now();
  const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
  const day = 24;
  const n = async (q: PromiseLike<{ count: number | null; error: unknown }>) => { const { count, error } = await q; return error ? null : (count ?? 0); };
  const head = { count: "exact" as const, head: true };
  const orders = () => supabase.from("orders").select("id", head);
  const stats = async (fromH: number, toH: number) => {
    const { data, error } = await supabase.rpc("admin_dashboard_stats", { p_from: ago(fromH), p_to: ago(toH) });
    return error || !data ? null : (data as Stats);
  };

  const [
    week, prevWeek, month,
    newOrders, lateNew, lateMaking, express, onlinePending,
    bulkNew, bulkQuoted, creatorsPending, designsPending, reviewsPending, inquiriesOpen, unread,
    newCustomers, activeCodes, activeCampaigns, noDescription, decisionsRes,
  ] = await Promise.all([
    stats(7 * day, 0), stats(14 * day, 7 * day), stats(30 * day, 0),
    n(orders().eq("status", "received")),
    n(orders().eq("status", "received").lt("created_at", ago(day))),
    n(orders().in("status", IN_MAKING).lt("created_at", ago(2 * day))),
    n(orders().eq("delivery_method", "express").in("status", OPEN)),
    n(orders().eq("payment_method", "online").eq("payment_status", "pending").neq("status", "cancelled")),
    n(supabase.from("bulk_order_requests").select("id", head).eq("status", "new")),
    n(supabase.from("bulk_order_requests").select("id", head).eq("status", "quoted")),
    n(supabase.from("creators").select("id", head).eq("status", "pending")),
    n(supabase.from("creator_products").select("id", head).eq("status", "pending")),
    n(supabase.from("reviews").select("id", head).eq("is_approved", false)),
    n(supabase.from("contact_inquiries").select("id", head).eq("is_resolved", false)),
    n(supabase.from("notifications").select("id", head).eq("audience", "admin").eq("channel", "in_app").is("read_at", null)),
    n(supabase.from("customer_profiles").select("id", head).eq("role", "customer").gte("created_at", ago(30 * day))),
    n(supabase.from("discount_codes").select("id", head).eq("is_active", true)),
    n(supabase.from("campaigns").select("id", head).eq("is_active", true)),
    n(supabase.from("products").select("id", head).eq("is_published", true).or("description_ar.is.null,description_ar.eq.")),
    supabase.from("office_decisions").select("id, body, role, impact, suggestion, status, created_at, decided_at").order("created_at", { ascending: false }).limit(200),
  ]);

  const num = (v: number | null | undefined) => (v == null ? "—" : formatNumber(v, locale));
  const iqd = (v: number | null | undefined) => (v == null ? "—" : formatIQD(v, locale));
  const warn = (v: number | null) => (v && v > 0 ? "warn" : "neutral") as OfficeMetric["tone"];
  const pct = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? "—" : `${Math.round((a / b) * 100)}%`);
  const base = `/${locale}/admin`;
  const lowStock = month ? month.low_stock.length : null;
  const top = week?.best_sellers?.[0];
  const delivered30 = month ? month.total_orders - month.cancelled_orders : null;

  const desks: Record<string, OfficeDesk> = {
    "marketing-lead": { badge: activeCampaigns ?? 0, metrics: [
      { label: "طلبات آخر 7 أيام", value: num(week?.total_orders), tone: "neutral", href: base },
      { label: "الأسبوع اللي قبله", value: num(prevWeek?.total_orders), tone: "neutral" },
      { label: "حملات فعّالة", value: num(activeCampaigns), tone: "neutral", href: `${base}/marketing` },
      { label: "أكواد خصم فعّالة", value: num(activeCodes), tone: "neutral", href: `${base}/discounts` },
    ] },
    content: { badge: noDescription ?? 0, metrics: [
      { label: "منتجات منشورة بدون وصف عربي", value: num(noDescription), tone: warn(noDescription), href: `${base}/products` },
      { label: "الأكثر مبيعاً هالأسبوع", value: top ? `${top.name_ar} (${formatNumber(Number(top.units), locale)})` : "—", tone: "neutral" },
    ] },
    ads: { badge: 0, metrics: [
      { label: "مبيعات موصلة آخر 7 أيام", value: iqd(week?.revenue), tone: "good", href: base },
      { label: "الأسبوع اللي قبله", value: iqd(prevWeek?.revenue), tone: "neutral" },
      { label: "نسبة الإلغاء آخر 30 يوم", value: pct(month?.cancelled_orders, month?.total_orders), tone: "neutral" },
    ] },
    influencers: { badge: (creatorsPending ?? 0) + (designsPending ?? 0), metrics: [
      { label: "مصممين جدد بانتظار القبول", value: num(creatorsPending), tone: warn(creatorsPending), href: `${base}/creators` },
      { label: "تصاميم بانتظار المراجعة", value: num(designsPending), tone: warn(designsPending), href: `${base}/creators` },
    ] },
    retention: { badge: 0, metrics: [
      { label: "زباين جدد آخر 30 يوم", value: num(newCustomers), tone: "neutral", href: `${base}/customers` },
      { label: "طلبات غير ملغية آخر 30 يوم", value: num(delivered30), tone: "neutral" },
    ] },
    coordinator: { badge: unread ?? 0, metrics: [
      { label: "إشعارات ما انقرت", value: num(unread), tone: warn(unread), href: `${base}/notifications` },
    ] },
    service: { badge: (inquiriesOpen ?? 0) + (reviewsPending ?? 0), metrics: [
      { label: "استفسارات ما انحلت", value: num(inquiriesOpen), tone: warn(inquiriesOpen), href: `${base}/inquiries` },
      { label: "تقييمات بانتظار الموافقة", value: num(reviewsPending), tone: warn(reviewsPending), href: `${base}/reviews` },
    ] },
    orders: { badge: (lateNew ?? 0) + (lateMaking ?? 0), metrics: [
      { label: "طلبات جديدة بانتظار التأكيد", value: num(newOrders), tone: warn(newOrders), href: `${base}/orders?status=received` },
      { label: "منها أقدم من 24 ساعة", value: num(lateNew), tone: warn(lateNew), href: `${base}/orders?status=received` },
      { label: "بالتجهيز من أكتر من يومين", value: num(lateMaking), tone: warn(lateMaking), href: `${base}/orders` },
      { label: "طلبات مستعجلة مفتوحة", value: num(express), tone: warn(express), href: `${base}/orders?urgent=1` },
      { label: "قطع قرّبت تخلص", value: lowStock != null && lowStock >= 10 ? `${num(10)} أو أكتر` : num(lowStock), tone: warn(lowStock), href: `${base}/inventory` },
    ] },
    bulk: { badge: bulkNew ?? 0, metrics: [
      { label: "طلبات جملة جديدة", value: num(bulkNew), tone: warn(bulkNew), href: `${base}/bulk` },
      { label: "عروض مبعوتة بانتظار الرد", value: num(bulkQuoted), tone: "neutral", href: `${base}/bulk` },
    ] },
    analyst: { badge: 0, metrics: [
      { label: "مبيعات موصلة آخر 7 أيام", value: iqd(week?.revenue), tone: "good", href: base },
      { label: "قيمة الطلبات آخر 7 أيام", value: iqd(week?.total_sales), tone: "neutral" },
      { label: "متوسط الطلب", value: week && week.total_orders - week.cancelled_orders > 0 ? iqd(Math.round(week.total_sales / (week.total_orders - week.cancelled_orders))) : "—", tone: "neutral" },
      { label: "دفعات أونلاين معلّقة", value: num(onlinePending), tone: warn(onlinePending), href: `${base}/orders` },
    ] },
  };

  const waiting: OfficeWaiting[] = ([
    { key: "orders-new", label: "طلبات جديدة بانتظار تأكيدك", count: newOrders, href: `${base}/orders?status=received`, role: "orders" },
    { key: "orders-late", label: "طلبات بالتجهيز من أكتر من يومين", count: lateMaking, href: `${base}/orders`, role: "orders" },
    { key: "bulk-new", label: "طلبات جملة بدها عرض سعر", count: bulkNew, href: `${base}/bulk`, role: "bulk" },
    { key: "designs", label: "تصاميم مصممين بانتظار قبولك", count: designsPending, href: `${base}/creators`, role: "influencers" },
    { key: "creators", label: "مصممين جدد بانتظار قبولك", count: creatorsPending, href: `${base}/creators`, role: "influencers" },
    { key: "reviews", label: "تقييمات بانتظار موافقتك", count: reviewsPending, href: `${base}/reviews`, role: "service" },
    { key: "inquiries", label: "استفسارات زباين ما انحلت", count: inquiriesOpen, href: `${base}/inquiries`, role: "service" },
    { key: "payments", label: "دفعات أونلاين معلّقة", count: onlinePending, href: `${base}/orders`, role: "analyst" },
    { key: "stock", label: "قطع قرّبت تخلص", count: lowStock, href: `${base}/inventory`, role: "orders" },
  ] as const).filter((w): w is typeof w & { count: number } => !!w.count && w.count > 0).map((w) => ({ ...w }));

  return {
    desks, waiting,
    decisions: decisionsRes.error ? null : (decisionsRes.data as OfficeDecision[]),
    week: { orders: week?.total_orders ?? null, ordersPrev: prevWeek?.total_orders ?? null, revenue: week?.revenue ?? null, revenuePrev: prevWeek?.revenue ?? null },
    updatedAt: new Date(now).toISOString(),
  };
}
