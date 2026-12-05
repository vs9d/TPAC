import { PushToggle } from "@/components/pwa/push-toggle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Wallet, ShoppingBag, Hourglass, BadgeCheck, Receipt, Users, Building2, PackageX, Bell, Zap, Clock } from "lucide-react";
import { OPEN_STATUSES, ageText } from "@/lib/urgent";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { adminT } from "@/lib/admin-i18n";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Pill, STATUS_TONE } from "@/components/admin/ui";
import { SalesChart, type SalesBucket } from "@/components/admin/sales-chart";
import { Stagger, Rise, Panel, Trend, KpiCard, MiniTile, RateRing, ShareRows } from "@/components/admin/dashboard";
import { formatIQD, formatNumber, formatDate, cn } from "@/lib/format";

interface Stats {
  total_orders: number; pending_orders: number; completed_orders: number; cancelled_orders: number;
  total_sales: number; revenue: number; customers: number; new_bulk_requests: number;
  daily: { day: string; total: number; orders: number }[];
  best_sellers: { product_id: string; name_ar: string; name_en: string; units: number; revenue: number }[];
  low_stock: { variant_id: string; sku: string; name_ar: string; name_en: string; quantity: number; low_stock_threshold: number }[];
}

const PERIODS = [7, 30, 90, 365] as const;
const STAGES = [
  { key: "new", statuses: ["received"], ar: "جديدة تنتظر التأكيد", en: "New, awaiting confirmation" },
  { key: "making", statuses: ["confirmed", "preparing", "printing", "quality_check", "packaging"], ar: "قيد التجهيز والطباعة", en: "Being made" },
  { key: "shipping", statuses: ["ready_to_ship", "shipped"], ar: "بالطريق للزبون", en: "On the way" },
  { key: "delivered", statuses: ["delivered"], ar: "وصلت", en: "Delivered" },
  { key: "cancelled", statuses: ["cancelled"], ar: "ملغية", en: "Cancelled" },
] as const;

const utcDay = (iso: string) => new Date(`${iso}T12:00:00Z`);
const fmt = (locale: Locale, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ar" ? "ar-IQ" : "en-GB", { timeZone: "UTC", ...o });

/** Days → bars: daily for a week or month, weekly for 90 days, monthly for a year. */
function buckets(series: { day: string; total: number; orders: number }[], days: number, locale: Locale): SalesBucket[] {
  const full = fmt(locale, { weekday: "long", day: "numeric", month: "long" });
  if (days <= 30) {
    const lab = days === 7 ? fmt(locale, { weekday: "short" }) : fmt(locale, { day: "numeric" });
    return series.map((d) => ({ key: d.day, label: lab.format(utcDay(d.day)), title: full.format(utcDay(d.day)), total: d.total, orders: d.orders }));
  }
  const groups = new Map<string, { days: string[]; total: number; orders: number }>();
  series.forEach((d, i) => {
    const k = days <= 90 ? `w${Math.floor((series.length - 1 - i) / 7)}` : d.day.slice(0, 7);
    const g = groups.get(k) ?? { days: [], total: 0, orders: 0 };
    g.days.push(d.day); g.total += Number(d.total); g.orders += Number(d.orders);
    groups.set(k, g);
  });
  const short = fmt(locale, { day: "numeric", month: "short" });
  const month = fmt(locale, { month: "short" });
  const monthYear = fmt(locale, { month: "long", year: "numeric" });
  return [...groups.entries()].map(([k, g]) => {
    const a = utcDay(g.days[0]!);
    const b = utcDay(g.days[g.days.length - 1]!);
    return days <= 90
      ? { key: k, label: short.format(a), title: `${short.format(a)} – ${short.format(b)}`, total: g.total, orders: g.orders }
      : { key: k, label: month.format(a), title: monthYear.format(a), total: g.total, orders: g.orders };
  });
}

export default async function AdminHome({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ days?: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = adminT(locale);
  const ar = locale === "ar";
  const dict = getDictionary(locale);
  const { days: daysRaw } = await searchParams;
  const days = (PERIODS as readonly number[]).includes(Number(daysRaw)) ? Number(daysRaw) : 30;
  const supabase = await createClient();
  const now = Date.now();
  const to = new Date(now).toISOString();
  const from = new Date(now - days * 86400000).toISOString();
  const prevFrom = new Date(now - 2 * days * 86400000).toISOString();
  const countStage = (statuses: readonly string[]) =>
    supabase.from("orders").select("id", { count: "exact", head: true }).in("status", statuses as string[]).gte("created_at", from).lte("created_at", to);
  const [session, { data: statsRaw }, { data: prevRaw }, { data: recent }, { data: activity }, { data: urgent, count: urgentCount }, ...stageCounts] = await Promise.all([
    getSession(),
    supabase.rpc("admin_dashboard_stats", { p_from: from, p_to: to }),
    supabase.rpc("admin_dashboard_stats", { p_from: prevFrom, p_to: from }),
    supabase.from("orders").select("id, order_number, customer_name, total, status, created_at").order("created_at", { ascending: false }).limit(6),
    supabase.from("notifications").select("id, title, body, link, created_at, read_at").eq("audience", "admin").eq("channel", "in_app").order("created_at", { ascending: false }).limit(6),
    supabase.from("orders").select("id, order_number, customer_name, status, created_at", { count: "exact" }).eq("delivery_method", "express")
      .in("status", OPEN_STATUSES as unknown as string[]).order("created_at", { ascending: true }).limit(4),
    ...STAGES.map((s) => countStage(s.statuses)),
  ]);
  const s = (statsRaw ?? {}) as Stats;
  const p = (prevRaw ?? {}) as Partial<Stats>;
  // every day of the range (Baghdad time), so gaps show as zero
  const byDay = new Map((s.daily ?? []).map((d) => [String(d.day).slice(0, 10), d]));
  const series = Array.from({ length: days }, (_, i) => {
    const day = new Date(now + 3 * 3600000 - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
    const d = byDay.get(day);
    return { day, total: Number(d?.total ?? 0), orders: Number(d?.orders ?? 0) };
  });
  const chart = buckets(series, days, locale);

  const live = (x: Partial<Stats>) => Math.max(0, (x.total_orders ?? 0) - (x.cancelled_orders ?? 0));
  const aov = live(s) ? Math.round((s.total_sales ?? 0) / live(s)) : 0;
  const prevAov = live(p) ? Math.round((p.total_sales ?? 0) / live(p)) : 0;
  const stages = STAGES.map((st, i) => ({ key: st.key, label: ar ? st.ar : st.en, count: stageCounts[i]?.count ?? 0 }));
  const stageTotal = stages.reduce((a, b) => a + b.count, 0);
  const delivered = stages.find((x) => x.key === "delivered")!.count;
  const cancelled = stages.find((x) => x.key === "cancelled")!.count;
  const deliveryRate = stageTotal - cancelled > 0 ? delivered / (stageTotal - cancelled) : 0;

  const hour = (new Date(now).getUTCHours() + 3) % 24;
  const first = (session?.profile?.full_name ?? "").trim().split(/\s+/)[0] ?? "";
  const hello = hour < 12 ? t("صباح الخير", "Good morning") : t("مساء الخير", "Good evening");
  const today = new Intl.DateTimeFormat(ar ? "ar-IQ" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Baghdad" }).format(new Date(now));
  const vsLabel = t(`عن الـ${formatNumber(days, locale)} يوم اللي قبلها`, `vs previous ${days} days`);
  const periodName = (d: number) => (d === 7 ? t("أسبوع", "Week") : d === 30 ? t("شهر", "Month") : d === 90 ? t("٣ أشهر", "3 months") : t("سنة", "Year"));
  const base = `/${locale}/admin`;
  const nameOf = (x: { name_ar: string; name_en: string }) => (ar ? x.name_ar : x.name_en) || x.name_ar;
  const topUnits = Math.max(1, ...(s.best_sellers ?? []).map((b) => Number(b.units)));
  const lowCount = s.low_stock?.length ?? 0;

  return (
    <Stagger className="space-y-4 md:space-y-5">
      {/* greeting + period */}
      <Rise className="flex flex-col gap-4 pt-2 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm text-mute">{today}</p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-[1.75rem] font-bold leading-tight md:text-4xl">
            {hello}{first ? `، ${first}` : ""} <span aria-hidden>👋</span>
          </h1>
          <p className="mt-1 text-sm text-mute">{t(`هذا ملخّص متجرك لآخر ${formatNumber(days, locale)} يوم`, `Here's your store over the last ${days} days`)}</p>
        </div>
        <nav aria-label={t("الفترة", "Period")} className="flex w-full rounded-full border border-line/70 bg-paper p-1 shadow-[0_1px_2px_rgba(12,18,16,.04)] md:w-auto">
          {PERIODS.map((d) => (
            <Link key={d} href={`?days=${d}`} aria-current={d === days ? "true" : undefined} scroll={false}
              className={cn("flex h-10 flex-1 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors md:flex-none", d === days ? "bg-ink text-paper shadow" : "text-mute hover:text-ink")}>
              {periodName(d)}
            </Link>
          ))}
        </nav>
      </Rise>

      {!!urgentCount && (
        <Rise>
          <section className="overflow-hidden rounded-[24px] border border-danger/25 bg-paper shadow-[0_14px_34px_-24px_rgba(192,57,43,.6)]" data-urgent-panel>
            <div className="flex flex-wrap items-center justify-between gap-3 bg-danger px-5 py-3.5 text-white">
              <div className="flex items-center gap-3">
                <span className="inline-flex size-10 items-center justify-center rounded-full bg-white/20"><Zap className="size-5 fill-current" /></span>
                <div>
                  <h2 className="text-base font-bold">{t(`${formatNumber(urgentCount, locale)} ${urgentCount === 1 ? "طلب مستعجل" : "طلبات مستعجلة"} تنتظر`, `${urgentCount} express ${urgentCount === 1 ? "order" : "orders"} waiting`)}</h2>
                  <p className="text-xs text-white/80">{t("توصيل سريع — جهّزها قبل غيرها", "Express delivery — do these first")}</p>
                </div>
              </div>
              <Link href={`${base}/orders?urgent=1`} className="inline-flex h-10 items-center rounded-full bg-white px-4 text-sm font-bold text-danger">{t("شوف الكل", "See all")}</Link>
            </div>
            <ul className="grid divide-y divide-line/70 md:grid-cols-2 md:divide-y-0">
              {(urgent ?? []).map((o) => (
                <li key={o.id} className="md:border-b md:border-line/70 md:odd:border-e">
                  <Link href={`${base}/orders/${o.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-bone/70">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{o.customer_name}</p>
                      <p className="truncate text-xs text-mute"><span dir="ltr">{o.order_number}</span> · {dict.status[o.status as keyof typeof dict.status]}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-bold text-danger"><Clock className="size-3" />{ageText(o.created_at, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </Rise>
      )}

      <Rise><PushToggle context="staff" /></Rise>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <Rise lift className="col-span-2 xl:col-span-1">
          <KpiCard dark icon={<Wallet className="size-5" />} label={t("إجمالي المبيعات", "Total sales")} value={formatIQD(s.total_sales ?? 0, locale)} href={`${base}/orders`}>
            <Trend onDark now={s.total_sales ?? 0} before={p.total_sales ?? 0} label={vsLabel} />
          </KpiCard>
        </Rise>
        <Rise lift>
          <KpiCard icon={<ShoppingBag className="size-5" />} label={t("إجمالي الطلبات", "Total orders")} value={formatNumber(s.total_orders ?? 0, locale)} href={`${base}/orders`}>
            <Trend now={s.total_orders ?? 0} before={p.total_orders ?? 0} label={t("عن قبل", "vs before")} />
          </KpiCard>
        </Rise>
        <Rise lift>
          <KpiCard icon={<Hourglass className="size-5" />} label={t("قيد التنفيذ", "In progress")} value={formatNumber(s.pending_orders ?? 0, locale)} href={`${base}/orders`}>
            <p className="text-[11px] text-mute">{t("طلبات مفتوحة هسه", "Open right now")}</p>
          </KpiCard>
        </Rise>
        <Rise lift className="col-span-2 xl:col-span-1">
          <KpiCard icon={<BadgeCheck className="size-5" />} label={t("الإيرادات المحققة", "Realised revenue")} value={formatIQD(s.revenue ?? 0, locale)}>
            <Trend now={s.revenue ?? 0} before={p.revenue ?? 0} label={t("المسلّمة بدون التوصيل", "Delivered, excl. delivery")} />
          </KpiCard>
        </Rise>
      </div>

      {/* small tiles */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <Rise><MiniTile icon={<Receipt className="size-[18px]" />} label={t("متوسط قيمة الطلب", "Average order")} value={formatIQD(aov, locale)}
          note={prevAov ? `${aov >= prevAov ? "▲" : "▼"} ${t("قبلها", "before")} ${formatIQD(prevAov, locale)}` : undefined} /></Rise>
        <Rise><MiniTile icon={<Users className="size-[18px]" />} label={t("العملاء المسجلون", "Registered customers")} value={formatNumber(s.customers ?? 0, locale)} href={`${base}/customers`} /></Rise>
        <Rise><MiniTile icon={<Building2 className="size-[18px]" />} label={t("طلبات جملة جديدة", "New bulk requests")} value={formatNumber(s.new_bulk_requests ?? 0, locale)} href={`${base}/bulk`} warn={(s.new_bulk_requests ?? 0) > 0} /></Rise>
        <Rise><MiniTile icon={<PackageX className="size-[18px]" />} label={t("مخزون منخفض", "Low stock")} value={lowCount >= 10 ? `+${formatNumber(10, locale)}` : formatNumber(lowCount, locale)} href={`${base}/inventory?low=1`} warn={lowCount > 0} /></Rise>
      </div>

      {/* chart + where the orders stand */}
      <div className="grid gap-3 md:gap-4 xl:grid-cols-3">
        <Rise className="xl:col-span-2">
          <Panel title={t("تقرير المبيعات", "Sales report")}
            subtitle={days <= 30 ? t("حسب اليوم — مرّر أو اضغط على أي عمود", "By day — hover or tap any bar") : days <= 90 ? t("حسب الأسبوع", "By week") : t("حسب الشهر", "By month")}>
            <SalesChart data={chart} />
          </Panel>
        </Rise>
        <Rise>
          <Panel title={t("وين واصلة الطلبات", "Where orders stand")} subtitle={t(`طلبات آخر ${formatNumber(days, locale)} يوم: ${formatNumber(stageTotal, locale)}`, `Orders in the last ${days} days: ${stageTotal}`)} href={`${base}/orders`} hrefLabel={t("الطلبات", "Orders")}>
            <RateRing value={deliveryRate} label={t("نسبة التسليم", "Delivery rate")} sub={t("نسبة التسليم (بدون الملغية)", "Delivered (excl. cancelled)")} />
            <div className="mt-6"><ShareRows rows={stages} total={stageTotal} /></div>
          </Panel>
        </Rise>
      </div>

      {/* recent orders + best sellers */}
      <div className="grid gap-3 md:gap-4 xl:grid-cols-3">
        <Rise className="xl:col-span-2">
          <Panel title={t("أحدث الطلبات", "Recent orders")} href={`${base}/orders`} hrefLabel={t("الكل", "All")} bodyClassName="px-2 pb-2 pt-3 md:px-3">
            {recent?.length ? (
              <ul className="divide-y divide-line/70">
                {recent.map((o) => (
                  <li key={o.id}>
                    <Link href={`${base}/orders/${o.id}`} className="flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-bone/70">
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-bone text-sm font-bold">{(o.customer_name ?? "?").trim().charAt(0) || "?"}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{o.customer_name}</p>
                        <p className="truncate text-xs text-mute"><span dir="ltr">{o.order_number}</span> · {formatDate(o.created_at, locale, true)}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-sm font-bold tabular-nums">{formatIQD(o.total, locale)}</span>
                        <Pill tone={STATUS_TONE[o.status]}>{dict.status[o.status as keyof typeof dict.status]}</Pill>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="py-10 text-center text-sm text-mute">{t("ماكو طلبات بعد", "No orders yet")}</p>}
          </Panel>
        </Rise>
        <Rise>
          <Panel title={t("الأكثر مبيعاً", "Best sellers")} subtitle={t("بالقطع", "By pieces")} href={`${base}/products`} hrefLabel={t("المنتجات", "Products")}>
            {s.best_sellers?.length ? (
              <ol className="space-y-4">
                {s.best_sellers.map((b, i) => (
                  <li key={b.product_id}>
                    <Link href={`${base}/products/${b.product_id}`} className="group block">
                      <div className="mb-1.5 flex items-center gap-2.5">
                        <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold", i === 0 ? "bg-amber text-ink" : "bg-bone text-mute")}>{formatNumber(i + 1, locale)}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold group-hover:underline">{nameOf(b)}</span>
                        <span className="shrink-0 text-xs tabular-nums text-mute">{formatNumber(Number(b.units), locale)} {dict.common.pieces}</span>
                      </div>
                      <div className="ms-[2.375rem] h-1.5 overflow-hidden rounded-full bg-bone"><div className="h-full rounded-full bg-pine" style={{ width: `${(Number(b.units) / topUnits) * 100}%` }} /></div>
                      <p className="ms-[2.375rem] mt-1 text-[11px] tabular-nums text-mute">{formatIQD(Number(b.revenue), locale)}</p>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : <p className="py-10 text-center text-sm text-mute">—</p>}
          </Panel>
        </Rise>
      </div>

      {/* activity + low stock */}
      <div className="grid gap-3 md:gap-4 xl:grid-cols-3">
        <Rise className="xl:col-span-2">
          <Panel title={t("النشاط الأخير", "Recent activity")} href={`${base}/notifications`} hrefLabel={t("الكل", "All")} bodyClassName="px-2 pb-2 pt-3 md:px-3">
            {activity?.length ? (
              <ul className="divide-y divide-line/70">
                {activity.map((n) => {
                  const body = (
                    <div className="flex items-start gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-bone/70">
                      <span className={cn("mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full", n.read_at ? "bg-bone text-mute" : "bg-amber/20 text-amber-deep")}><Bell className="size-4" /></span>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</p>
                        {n.body && <p className="line-clamp-2 text-xs text-mute">{n.body}</p>}
                      </div>
                      <span className="shrink-0 text-[11px] text-mute">{formatDate(n.created_at, locale, true)}</span>
                    </div>
                  );
                  return <li key={n.id}>{n.link ? <Link href={`/${locale}${n.link}`}>{body}</Link> : body}</li>;
                })}
              </ul>
            ) : <p className="py-10 text-center text-sm text-mute">—</p>}
          </Panel>
        </Rise>
        <Rise>
          <Panel title={t("تنبيهات المخزون المنخفض", "Low-stock alerts")} href={`${base}/inventory?low=1`} hrefLabel={t("الكل", "All")}>
            {s.low_stock?.length ? (
              <ul className="space-y-2.5">
                {s.low_stock.slice(0, 5).map((v) => (
                  <li key={v.variant_id} className="flex items-center gap-3 rounded-2xl bg-bone/60 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{nameOf(v)}</p>
                      <p className="truncate text-[11px] text-mute" dir="ltr">{v.sku}</p>
                    </div>
                    <Pill tone={v.quantity === 0 ? "bad" : "warn"}>{v.quantity === 0 ? t("نفد", "Out") : `${formatNumber(v.quantity, locale)} ${t("باقي", "left")}`}</Pill>
                  </li>
                ))}
              </ul>
            ) : <p className="py-10 text-center text-sm text-mute">{t("لا توجد تنبيهات", "No alerts")}</p>}
          </Panel>
        </Rise>
      </div>
    </Stagger>
  );
}
