"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  LayoutDashboard, Armchair, ShoppingCart, Package, Boxes, Users, Building2, Tag, Megaphone, Home, Settings, Bell, History, MessageSquare, Star,
  Palette, Menu, X, Store, Layers, Shirt, Brush, Frame, Images, MessageCircle, Sparkles, Crown, Search, Zap, PanelRightClose, PanelRightOpen, PanelLeftClose, PanelLeftOpen, Grid2x2,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { adminT } from "@/lib/admin-i18n";
import { cn } from "@/lib/format";
import { UrgentWatch } from "@/components/admin/urgent-watch";

type Item = { href: string; label: string; icon: typeof Home; badge?: number; adminOnly?: boolean; hot?: boolean };

const RAIL_KEY = "tpac:admin-rail";

export function AdminShell({ children, role, name, badges }: { children: React.ReactNode; role: string; name: string; badges: { notifications: number; bulk: number; orders: number; urgent: number } }) {
  const { locale } = useI18n();
  const t = adminT(locale);
  const ar = locale === "ar";
  const pathname = usePathname();
  const urgentView = useSearchParams().get("urgent") === "1";
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(false);
  // icon-only rail on computers — remembered per browser
  const [rail, setRail] = useState(false);
  useEffect(() => {
    try { setRail(localStorage.getItem(RAIL_KEY) === "1"); } catch { /* private mode */ }
  }, []);
  const toggleRail = () => setRail((r) => {
    try { localStorage.setItem(RAIL_KEY, r ? "0" : "1"); } catch { /* private mode */ }
    return !r;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const base = `/${locale}/admin`;
  const groups: { label: string; items: Item[] }[] = [
    { label: "", items: [{ href: base, label: t("نظرة عامة", "Overview"), icon: LayoutDashboard }, { href: `${base}/office`, label: t("مكتبي", "My office"), icon: Armchair, adminOnly: true }] },
    {
      label: t("المبيعات", "Sales"),
      items: [
        { href: `${base}/orders`, label: t("الطلبات", "Orders"), icon: ShoppingCart, badge: badges.orders },
        { href: `${base}/orders?urgent=1`, label: t("الطلبات المستعجلة", "Express orders"), icon: Zap, badge: badges.urgent, hot: true },
        { href: `${base}/bulk`, label: t("طلبات عروض الأسعار", "Quotation requests"), icon: Building2, badge: badges.bulk },
        { href: `${base}/customers`, label: t("العملاء", "Customers"), icon: Users },
      ],
    },
    {
      label: t("الكتالوج", "Catalog"),
      items: [
        { href: `${base}/products`, label: t("المنتجات", "Products"), icon: Package },
        { href: `${base}/product-types`, label: t("أنواع المنتجات والطباعة", "Product types & printing"), icon: Frame },
        { href: `${base}/inventory`, label: t("المخزون", "Inventory"), icon: Boxes },
        { href: `${base}/categories`, label: t("الفئات والمجموعات", "Categories & collections"), icon: Layers },
        { href: `${base}/attributes`, label: t("الألوان والمقاسات", "Colours & sizes"), icon: Palette },
        { href: `${base}/customizer`, label: t("أداة الطباعة", "Print designer"), icon: Shirt },
        { href: `${base}/designs`, label: t("تصاميم العملاء", "Customer designs"), icon: Brush },
        { href: `${base}/community`, label: t("صفحة تصاميم الزبائن", "Community designs"), icon: Sparkles },
        { href: `${base}/creators`, label: "TPAC Creators", icon: Brush },
        { href: `${base}/reviews`, label: t("التقييمات", "Reviews"), icon: Star },
      ],
    },
    {
      label: t("التسويق", "Marketing"),
      items: [
        { href: `${base}/discounts`, label: t("الكوبونات والخصومات", "Coupons & discounts"), icon: Tag },
        { href: `${base}/club`, label: t("نادي TPAC", "TPAC Club"), icon: Crown },
        { href: `${base}/portfolio`, label: t("أعمالنا والعملاء السابقين", "Portfolio & clients"), icon: Images },
        { href: `${base}/marketing`, label: t("البانرات والحملات", "Banners & campaigns"), icon: Megaphone },
        { href: `${base}/homepage`, label: t("الصفحة الرئيسية", "Homepage"), icon: Home },
        { href: `${base}/menus`, label: t("القوائم", "Menus"), icon: Menu },
      ],
    },
    {
      label: t("النظام", "System"),
      items: [
        { href: `${base}/notifications`, label: t("الإشعارات", "Notifications"), icon: Bell, badge: badges.notifications },
        { href: `${base}/whatsapp`, label: t("إشعارات الواتساب", "WhatsApp notifications"), icon: MessageCircle, adminOnly: true },
        { href: `${base}/inquiries`, label: t("الاستفسارات", "Inquiries"), icon: MessageSquare },
        { href: `${base}/activity`, label: t("سجل النشاط", "Activity log"), icon: History },
        { href: `${base}/settings`, label: t("الإعدادات", "Settings"), icon: Settings, adminOnly: true },
      ],
    },
  ];
  const isActive = (href: string) => {
    if (href === base) return pathname === base;
    if (href.endsWith("?urgent=1")) return pathname === `${base}/orders` && urgentView;
    if (href === `${base}/orders` && pathname === href && urgentView) return false;
    return pathname.startsWith(href);
  };
  const initials = (name.trim().charAt(0) || "A").toUpperCase();
  const roleLabel = role === "admin" ? t("مدير", "Admin") : t("موظف", "Staff");
  const onOrders = pathname === `${base}/orders`;
  const otherLocale = `/${ar ? "en" : "ar"}${pathname.slice(3)}`;

  const navList = (compact: boolean) => (
    <nav aria-label={t("قائمة الإدارة", "Admin menu")} className={cn("text-sm", compact ? "space-y-3 px-2" : "space-y-5 px-3")}>
      {groups.map((g, gi) => (
        <div key={g.label || gi}>
          {g.label && (compact
            ? <div className="mx-auto mb-3 h-px w-6 bg-line" aria-hidden />
            : <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wide text-mute/80">{g.label}</p>)}
          <ul className={cn(compact ? "flex flex-col items-center gap-1.5" : "space-y-0.5")}>
            {g.items.filter((i) => !i.adminOnly || role === "admin").map((i) => {
              const active = isActive(i.href);
              return (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    aria-label={compact ? i.label : undefined}
                    title={compact ? i.label : undefined}
                    className={cn(
                      "group relative flex items-center transition-colors duration-200",
                      compact ? "size-11 justify-center rounded-full" : "h-10 gap-3 rounded-full px-3",
                      active ? "bg-ink text-paper shadow-[0_6px_16px_-8px_rgba(12,18,16,.7)]" : "text-mute hover:bg-bone hover:text-ink",
                    )}
                  >
                    <i.icon className="size-[18px] shrink-0" strokeWidth={1.8} />
                    {!compact && <span className="flex-1 truncate">{i.label}</span>}
                    {!!i.badge && (compact
                      ? <span className={cn("absolute end-1.5 top-1.5 size-2.5 rounded-full ring-2 ring-paper", i.hot ? "bg-danger" : "bg-amber")} aria-label={String(i.badge)} />
                      : <span className={cn("min-w-5 rounded-full px-1.5 text-center text-[10px] font-bold leading-5", i.hot ? "bg-danger text-white" : "bg-amber text-ink")}>{i.badge}</span>)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const roundBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-line/70 bg-paper text-ink transition-colors hover:border-ink/30 hover:bg-bone";

  const searchForm = (
    <form action={`${base}/orders`} method="get" role="search" className="flex h-12 w-full items-center gap-2 rounded-full border border-line/70 bg-paper ps-5 pe-1.5 shadow-[0_1px_2px_rgba(12,18,16,.04)] focus-within:border-ink/40">
      <input name="q" type="search" placeholder={t("ابحث برقم الطلب، الاسم أو الهاتف…", "Search order #, name or phone…")} aria-label={t("بحث بالطلبات", "Search orders")}
        className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-mute/80" />
      <button type="submit" aria-label={t("ابحث بالطلبات", "Search orders")} className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-paper transition-transform hover:scale-105">
        <Search className="size-4" />
      </button>
    </form>
  );

  const mobileTabs: Item[] = [
    { href: base, label: t("الرئيسية", "Home"), icon: LayoutDashboard },
    { href: `${base}/orders`, label: t("الطلبات", "Orders"), icon: ShoppingCart, badge: badges.orders },
    { href: `${base}/products`, label: t("المنتجات", "Products"), icon: Package },
    { href: `${base}/customers`, label: t("العملاء", "Customers"), icon: Users },
  ];

  return (
    <div
      data-theme="light"
      data-admin-shell
      style={{ "--admin-side": rail ? "96px" : "276px" } as React.CSSProperties}
      className="min-h-dvh bg-[#f1f1ee] text-ink print:block print:bg-paper lg:grid lg:grid-cols-[var(--admin-side)_minmax(0,1fr)]"
    >
      {/* computer: a floating white panel; collapses to an icon rail */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:block lg:h-dvh lg:p-3 lg:pe-0">
        <div className="flex h-full flex-col overflow-hidden rounded-[28px] border border-line/70 bg-paper shadow-[0_1px_2px_rgba(12,18,16,.04),0_12px_32px_-20px_rgba(12,18,16,.18)]">
          <div className={cn("flex h-[72px] shrink-0 items-center", rail ? "justify-center" : "justify-between ps-6 pe-3")}>
            {!rail && (
              <Link href={base} className="flex items-center gap-2.5" aria-label="TPAC">
                <Image src="/brand/tpac-logo-orange.png" alt="TPAC" width={1512} height={806} className="h-7 w-auto" priority />
                <span className="rounded-full bg-bone px-2 py-0.5 text-[10px] font-bold tracking-wider text-mute">ADMIN</span>
              </Link>
            )}
            <button type="button" onClick={toggleRail} className="inline-flex size-10 items-center justify-center rounded-full text-mute transition-colors hover:bg-bone hover:text-ink"
              aria-label={rail ? t("وسّع القائمة", "Expand menu") : t("صغّر القائمة", "Collapse menu")} aria-pressed={rail}>
              {(() => { const I = ar ? (rail ? PanelRightOpen : PanelRightClose) : (rail ? PanelLeftOpen : PanelLeftClose); return <I className="size-[18px]" />; })()}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-4 [scrollbar-width:thin]">{navList(rail)}</div>
          <div className={cn("shrink-0 border-t border-line/70 p-3", rail && "flex justify-center")}>
            <div className={cn("flex items-center gap-3", !rail && "rounded-2xl bg-bone/70 p-2")}>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-pine text-sm font-bold text-white" title={name}>{initials}</span>
              {!rail && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{name}</p>
                  <p className="text-xs text-mute">{roleLabel}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* phone: side sheet with every section */}
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t("القائمة", "Menu")}>
            <motion.div className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={() => setOpen(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.2 }} />
            <motion.aside
              className="absolute inset-y-2 start-2 flex w-[min(20rem,calc(100%-3.5rem))] flex-col overflow-hidden rounded-[28px] bg-paper shadow-2xl"
              initial={{ x: reduce ? 0 : ar ? "110%" : "-110%" }} animate={{ x: 0 }} exit={{ x: reduce ? 0 : ar ? "110%" : "-110%" }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
            >
              <div className="flex h-16 shrink-0 items-center justify-between ps-5 pe-3">
                <Image src="/brand/tpac-logo-orange.png" alt="TPAC" width={1512} height={806} className="h-6 w-auto" />
                <button onClick={() => setOpen(false)} aria-label={t("إغلاق", "Close")} className="inline-flex size-10 items-center justify-center rounded-full bg-bone"><X className="size-5" /></button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto pb-4">{navList(false)}</div>
              <div className="shrink-0 border-t border-line/70 p-3">
                <div className="flex items-center gap-3 rounded-2xl bg-bone/70 p-2">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-pine text-sm font-bold text-white">{initials}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{name}</p><p className="text-xs text-mute">{roleLabel}</p></div>
                  <Link href={`/${locale}`} className="inline-flex size-10 items-center justify-center rounded-full bg-paper" aria-label={t("المتجر", "Store")}><Store className="size-4" /></Link>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="min-w-0">
        <header className="no-print sticky top-0 z-40 bg-[#f1f1ee]/85 backdrop-blur-md supports-[backdrop-filter]:bg-[#f1f1ee]/70">
          <div className="flex h-16 items-center gap-2 px-4 md:px-6 lg:h-[84px] lg:gap-3 lg:px-8">
            <button className={cn(roundBtn, "lg:hidden")} onClick={() => setOpen(true)} aria-label="menu" aria-expanded={open}><Menu className="size-5" /></button>
            <Link href={base} className="lg:hidden" aria-label="TPAC"><Image src="/brand/tpac-logo-orange.png" alt="TPAC" width={1512} height={806} className="h-6 w-auto" /></Link>
            {!onOrders && <div className="hidden w-full max-w-md lg:block">{searchForm}</div>}
            <div className="flex-1" />
            {!onOrders && <button type="button" className={cn(roundBtn, "lg:hidden")} onClick={() => setSearch((s) => !s)} aria-label={t("افتح البحث", "Open search")} aria-expanded={search}><Search className="size-[18px]" /></button>}
            <Link href={otherLocale} className={cn(roundBtn, "text-xs font-bold")} aria-label={ar ? "English" : "العربية"} title={ar ? "English" : "العربية"}>{ar ? "EN" : "ع"}</Link>
            <Link href={`/${locale}`} className={cn(roundBtn, "max-sm:hidden")} aria-label={t("المتجر", "Store")} title={t("المتجر", "Store")}><Store className="size-[18px]" /></Link>
            <Link href={`${base}/notifications`} className={cn(roundBtn, "relative")} aria-label={`${t("الإشعارات", "Notifications")}${badges.notifications ? ` (${badges.notifications})` : ""}`}>
              <Bell className="size-[18px]" />
              {!!badges.notifications && <span className="absolute -end-0.5 -top-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-5 text-white ring-2 ring-[#f1f1ee]">{badges.notifications > 99 ? "99+" : badges.notifications}</span>}
            </Link>
            <div className="hidden items-center gap-2.5 ps-1 xl:flex">
              <span className="inline-flex size-11 items-center justify-center rounded-full bg-pine text-sm font-bold text-white">{initials}</span>
              <div className="leading-tight"><p className="max-w-40 truncate text-sm font-semibold">{name}</p><p className="text-xs text-mute">{roleLabel}</p></div>
            </div>
          </div>
          {search && !onOrders && <div className="px-4 pb-3 md:px-6 lg:hidden">{searchForm}</div>}
        </header>
        <main className="px-4 pb-28 pt-2 md:px-6 lg:px-8 lg:pb-10 print:p-0">{children}</main>
      </div>

      <UrgentWatch initial={badges.urgent} />

      {/* phone: the four places used most + "more" */}
      <nav aria-label={t("تنقل سريع", "Quick navigation")} className="no-print fixed inset-x-3 bottom-3 z-30 lg:hidden" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <ul className="mx-auto flex max-w-md items-center justify-between rounded-full bg-ink p-1.5 text-paper shadow-[0_18px_40px_-12px_rgba(12,18,16,.55)]">
          {mobileTabs.map((i) => {
            const active = isActive(i.href);
            return (
              <li key={i.href} className="flex-1">
                <Link href={i.href} aria-current={active ? "page" : undefined}
                  className={cn("relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition-colors", active ? "bg-paper text-ink" : "text-paper/70")}>
                  <i.icon className="size-[18px]" strokeWidth={1.9} />
                  {i.label}
                  {!!i.badge && <span className="absolute end-[22%] top-1.5 min-w-4 rounded-full bg-amber px-1 text-center text-[9px] font-bold leading-4 text-ink">{i.badge}</span>}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button type="button" onClick={() => setOpen(true)} className="flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold text-paper/70">
              <Grid2x2 className="size-[18px]" strokeWidth={1.9} />
              {t("المزيد", "More")}
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
