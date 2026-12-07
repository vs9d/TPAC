import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Paintbrush, Zap, Palette, Printer, Truck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { OPEN_STATUSES, ageText } from "@/lib/urgent";
import { cn } from "@/lib/format";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { adminT } from "@/lib/admin-i18n";
import { queryOrders, ORDER_SOURCES } from "@/lib/data/admin-orders";
import { PageHeader, Pill, STATUS_TONE, Pagination, Empty } from "@/components/admin/ui";
import { ORDER_STATUSES } from "@/lib/order-status";
import { formatIQD, formatDate } from "@/lib/format";
import { formatIraqiPhone } from "@/lib/phone";
import { governorateName } from "@/lib/iraq";

const PAGE_SIZE = 30;

export default async function AdminOrders({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = adminT(locale);
  const dict = getDictionary(locale);
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const urgent = sp.urgent === "1";
  const supabase = await createClient();
  const source = ORDER_SOURCES.find((s) => s === sp.source);
  const filters = { q: sp.q, urgent, source, status: sp.status, from: sp.from, to: sp.to, page, pageSize: PAGE_SIZE };
  let [{ data, count, error }, { count: urgentCount }] = await Promise.all([
    queryOrders(filters),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("delivery_method", "express").in("status", OPEN_STATUSES as unknown as string[]),
  ]);
  // the source filter needs add-order-links.sql — until then show every order with a note
  const needsSql = !!error && error.code === "42703" && !!source;
  if (needsSql) ({ data, count, error } = await queryOrders({ ...filters, source: undefined }));
  const orders = (data ?? []) as unknown as { id: string; order_number: string; customer_name: string; phone: string; governorate: string; total: number; status: string; payment_status: string; has_custom_items: boolean; delivery_method: string; created_at: string }[];
  // the creator behind each order's creator products (saved at the sale)
  const creatorsByOrder = new Map<string, { id: string; display_name: string; avatar_url: string | null }[]>();
  if (orders.length) {
    const { data: lines } = await supabase.from("order_items").select("order_id, creator_snapshot").in("order_id", orders.map((o) => o.id)).not("creator_id", "is", null);
    for (const l of (lines ?? []) as { order_id: string; creator_snapshot: { id: string; display_name: string; avatar_url: string | null } | null }[]) {
      if (!l.creator_snapshot) continue;
      const list = creatorsByOrder.get(l.order_id) ?? [];
      if (!list.some((c) => c.id === l.creator_snapshot!.id)) list.push(l.creator_snapshot);
      creatorsByOrder.set(l.order_id, list);
    }
  }
  const tab = (on: boolean) => cn("inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors", on ? "bg-ink text-paper" : "text-mute hover:text-ink");
  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...extra }).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
    return `?${p.toString()}`;
  };
  const exportQs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]).toString();
  return (
    <div>
      <PageHeader title={t("الطلبات", "Orders")} subtitle={`${count ?? 0} ${t("طلب", "orders")}`} actions={<>
        <Link href={`/${locale}/admin/orders/sheets?status=${sp.status && sp.status !== "all" ? sp.status : "confirmed"}`} target="_blank" className="btn btn-outline btn-sm" data-sheets><Printer className="size-4" /> {t("أوراق الشغل", "Job sheets")}</Link>
        <a href={`/api/admin/barq?status=${sp.status || "ready_to_ship"}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}${sp.source ? `&source=${sp.source}` : ""}`} className="btn btn-outline btn-sm" data-barq-export><Truck className="size-4" /> {sp.status ? t("Excel البرق", "Al-Barq Excel") : t("Excel البرق (الجاهزة)", "Al-Barq Excel (ready)")}</a>
        <a href={`/api/admin/orders?${exportQs}`} className="btn btn-outline btn-sm"><Download className="size-4" /> CSV</a>
      </>} />
      <nav aria-label={t("نوع الطلبات", "Order view")} className="mb-4 flex w-full gap-1 rounded-full border border-line/70 bg-paper p-1 sm:w-fit">
        <Link href={`/${locale}/admin/orders`} aria-current={!urgent ? "page" : undefined} className={cn(tab(!urgent), "flex-1 justify-center sm:flex-none")}>{t("كل الطلبات", "All orders")}</Link>
        <Link href={`/${locale}/admin/orders?urgent=1`} aria-current={urgent ? "page" : undefined} className={cn(tab(urgent), "flex-1 justify-center sm:flex-none", urgent && "bg-danger")}>
          <Zap className="size-4 fill-current" />{t("المستعجلة", "Express")}
          {!!urgentCount && <span className={cn("min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5", urgent ? "bg-white/25 text-white" : "bg-danger text-white")}>{urgentCount}</span>}
        </Link>
      </nav>
      {urgent && <p className="mb-4 rounded-2xl bg-danger/8 px-4 py-3 text-sm text-danger">{t("طلبات التوصيل السريع اللي لسه ما طلعت للتوصيل — الأقدم بالأول. تختفي من هنا لمن تحوّلها «تم الشحن».", "Express-delivery orders not shipped yet — oldest first. They leave this list once marked shipped.")}</p>}
      <form className="card-admin mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        {urgent && <input type="hidden" name="urgent" value="1" />}
        <input name="q" defaultValue={sp.q} placeholder={t("رقم الطلب، الاسم أو الهاتف", "Order #, name or phone")} className="field h-10 text-sm lg:col-span-2" />
        <select name="source" defaultValue={source ?? ""} className="field h-10 text-sm" aria-label={t("مصدر الطلب", "Order source")}>
          <option value="">{t("كل المصادر", "All sources")}</option>
          <option value="store">{t("متجر TPAC", "TPAC Store")}</option>
          <option value="creator">{t("سوق المبدعين", "Creator Marketplace")}</option>
          <option value="custom">{t("تصميم خاص", "Custom Design")}</option>
        </select>
        <select name="status" defaultValue={sp.status ?? ""} className="field h-10 text-sm">
          <option value="">{t("كل الحالات", "All statuses")}</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{dict.status[s]}</option>)}
        </select>
        <div className="flex gap-2 lg:col-span-2">
          <input type="date" name="from" defaultValue={sp.from} className="field h-10 text-sm" aria-label={t("من", "From")} />
          <input type="date" name="to" defaultValue={sp.to} className="field h-10 text-sm" aria-label={t("إلى", "To")} />
          <button className="btn btn-primary btn-sm h-10">{t("بحث", "Filter")}</button>
        </div>
      </form>
      {needsSql && <p className="mb-4 rounded-2xl bg-amber/15 px-4 py-3 text-sm">{t("فلتر المصدر يحتاج تشغيل ملف supabase/add-order-links.sql مرة وحدة — هسه تنعرض كل الطلبات.", "The source filter needs supabase/add-order-links.sql to be run once — showing all orders for now.")}</p>}
      <div className="card-admin overflow-x-auto">
        {orders.length === 0 ? <Empty>{urgent ? t("ماكو طلبات مستعجلة هسه 👌", "No express orders waiting 👌") : t("لا توجد طلبات", "No orders")}</Empty> : (
          <table className="table-admin">
            <thead><tr><th>{t("الطلب", "Order")}</th><th>{t("العميل", "Customer")}</th><th>{t("المحافظة", "Governorate")}</th><th>{t("الحالة", "Status")}</th><th>{t("الدفع", "Payment")}</th><th>{t("التاريخ", "Date")}</th><th className="text-end">{t("المجموع", "Total")}</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className={o.delivery_method === "express" && (OPEN_STATUSES as readonly string[]).includes(o.status) ? "bg-danger/[0.04]" : undefined}>
                  <td>
                    <Link href={`/${locale}/admin/orders/${o.id}`} className="inline-flex items-center gap-1.5 font-semibold hover:underline" dir="ltr">{o.order_number}{o.has_custom_items && <Paintbrush className="size-3.5 text-amber-deep" aria-label="custom" />}</Link>
                    {(creatorsByOrder.get(o.id) ?? []).map((c) => (
                      <span key={c.id} className="mt-1 flex w-fit max-w-[14rem] items-center gap-1.5 rounded-full bg-pine-soft py-0.5 pe-2 ps-0.5 text-[11px] font-bold text-pine-deep" data-creator-badge>
                        {c.avatar_url
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={c.avatar_url} alt="" className="size-5 rounded-full object-cover" />
                          : <span className="inline-flex size-5 items-center justify-center rounded-full bg-pine/20"><Palette className="size-3" /></span>}
                        <span className="truncate">{t("منتج مبدع", "Creator Product")} · {c.display_name}</span>
                      </span>
                    ))}
                    {o.delivery_method === "express" && <span className="mt-1 flex w-fit items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-bold text-danger"><Zap className="size-3 fill-current" />{t("سريع", "Express")}{urgent && ` · ${ageText(o.created_at, locale)}`}</span>}
                  </td>
                  <td>{o.customer_name}<span className="block text-xs text-mute" dir="ltr">{formatIraqiPhone(o.phone)}</span></td>
                  <td>{governorateName(o.governorate, locale)}</td>
                  <td><Pill tone={STATUS_TONE[o.status]}>{dict.status[o.status]}</Pill></td>
                  <td><Pill tone={o.payment_status === "paid" ? "good" : "neutral"}>{o.payment_status}</Pill></td>
                  <td className="whitespace-nowrap text-xs text-mute">{formatDate(o.created_at, locale, true)}</td>
                  <td className="text-end font-semibold tabular-nums">{formatIQD(o.total, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} href={(p) => qs({ page: p })} />
      </div>
    </div>
  );
}
