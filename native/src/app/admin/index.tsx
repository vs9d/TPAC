import { RefreshControl, ScrollView, View } from "react-native";
import { useState } from "react";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import Animated, { FadeInDown } from "react-native-reanimated";
import {
  Bell, Boxes, Building2, ChevronLeft, ChevronRight, ExternalLink, Image as ImageIcon, LayoutGrid, Megaphone, MessageCircle, Package, Palette,
  Mail, Receipt, Settings, ShoppingBag, Star, Tag, TrendingDown, TrendingUp, Truck, Users, Wallet, Zap,
} from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useStaff, openSiteAdmin, type AdminHome } from "@/lib/admin";
import { useI18n, loc } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD, formatNumber } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { ErrorState } from "@/components/state";
import { StatusBadge } from "@/components/order/badge";

const PERIODS = [1, 7, 30, 90] as const;

/** The phone dashboard (thetpac.com/admin): today's sales, orders by stage, express orders, and every section. */
export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { ready, isStaff, isAdmin } = useStaff();
  const [days, setDays] = useState<number>(7);
  const q = useQuery({ queryKey: ["admin-home", days], enabled: ready && isStaff, refetchInterval: 60_000, queryFn: () => rpc<AdminHome | null>("app.admin.home", days) });
  const d = q.data;
  const Chevron = isAr ? ChevronLeft : ChevronRight;
  const periodLabel = (n: number) => (n === 1 ? tr("اليوم", "Today") : tr(`${n} يوم`, `${n} days`));
  const trend = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

  if (ready && !isStaff) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr("الإدارة", "Admin")} />
        <Empty icon={Settings} title={tr("هذي الصفحة لفريق TPAC", "This page is for the TPAC team")} body={tr("حسابك ما عنده صلاحية الإدارة.", "Your account has no admin access.")} />
      </View>
    );
  }

  const sections: { icon: typeof Package; ar: string; en: string; path?: string; site?: string; admin?: boolean }[] = [
    { icon: ShoppingBag, ar: "الطلبات", en: "Orders", path: "/admin/orders" },
    { icon: Package, ar: "المنتجات", en: "Products", path: "/admin/products" },
    { icon: Boxes, ar: "المخزون", en: "Inventory", path: "/admin/inventory" },
    { icon: Palette, ar: "المبدعين", en: "Creators", path: "/admin/creators" },
    { icon: Tag, ar: "الكوبونات", en: "Coupons", path: "/admin/coupons" },
    { icon: ImageIcon, ar: "البانرات والرئيسية", en: "Banners & home", path: "/admin/banners" },
    { icon: Users, ar: "الزبائن", en: "Customers", path: "/admin/customers" },
    { icon: Building2, ar: "الجامعات والشركات", en: "Universities & companies", path: "/admin/bulk" },
    { icon: LayoutGrid, ar: "تصاميم المجتمع", en: "Community", path: "/admin/community" },
    { icon: Star, ar: "التقييمات", en: "Reviews", path: "/admin/reviews" },
    { icon: Mail, ar: "رسائل التواصل", en: "Messages", path: "/admin/inquiries" },
    { icon: Bell, ar: "إرسال إشعار", en: "Send notification", path: "/admin/push" },
    { icon: Wallet, ar: "نادي TPAC", en: "TPAC Club", path: "/admin/club", admin: true },
    { icon: Truck, ar: "التوصيل", en: "Delivery", path: "/admin/delivery" },
    { icon: MessageCircle, ar: "واتساب", en: "WhatsApp", site: "whatsapp" },
    { icon: Megaphone, ar: "الحملات والنشرة", en: "Campaigns", site: "marketing" },
    { icon: Settings, ar: "الإعدادات", en: "Settings", site: "settings" },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("الإدارة", "Admin")} cart={false}
        right={<Pressy accessibilityLabel={tr("إشعارات الإدارة", "Admin notifications")} onPress={() => router.push("/admin/notifications")} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Bell size={20} color={c.ink} />
          {d?.unread ? <View style={{ position: "absolute", top: 8, end: 8, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: c.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}><T v="caption" style={{ color: "#fff", fontSize: 9, lineHeight: 12 }}>{d.unread > 99 ? "99+" : d.unread}</T></View> : null}
        </Pressy>} />
      <ScrollView testID="admin-home" contentContainerStyle={{ paddingBottom: insets.bottom + 40, gap: 18 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingTop: 4 }}>
          {PERIODS.map((n) => <Chip key={n} testID={`admin-days-${n}`} label={periodLabel(n)} active={days === n} onPress={() => setDays(n)} />)}
        </ScrollView>

        {q.isError ? <ErrorState onRetry={() => void q.refetch()} /> : !d ? (
          <View style={{ paddingHorizontal: 16, gap: 12 }}><Skeleton h={120} r={radius.xl} /><Skeleton h={90} r={radius.lg} /><Skeleton h={200} r={radius.lg} /></View>
        ) : (
          <>
            {/* sales */}
            <Animated.View entering={FadeInDown} style={{ marginHorizontal: 16, padding: 18, borderRadius: radius.xl, backgroundColor: c.ink, gap: 6 }}>
              <T v="caption" style={{ color: c.amber }}>{tr("المبيعات", "Sales")} · {periodLabel(d.days)}</T>
              <T v="hero" testID="admin-sales" style={{ color: c.bg }}>{formatIQD(d.sales, locale)}</T>
              <Trend value={trend(d.sales, d.prevSales)} label={tr("عن الفترة اللي قبلها", "vs previous period")} light />
              <Spark data={d.daily.map((x) => x.total)} />
            </Animated.View>

            <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16 }}>
              <Kpi icon={Receipt} label={tr("الطلبات", "Orders")} value={formatNumber(d.orders, locale)} trend={trend(d.orders, d.prevOrders)} />
              <Kpi icon={Users} label={tr("زبائن جدد", "New customers")} value={formatNumber(d.customers, locale)} />
              <Kpi icon={Building2} label={tr("طلبات أسعار", "Quotes")} value={formatNumber(d.bulk, locale)} onPress={() => router.push("/admin/bulk")} />
            </View>

            {/* stages */}
            <View style={{ gap: 10 }}>
              <T v="title" style={{ paddingHorizontal: 16 }}>{tr("الطلبات حسب المرحلة", "Orders by stage")}</T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
                {([
                  ["new", "جديدة تنتظر التأكيد", "New", "received", c.amber],
                  ["making", "قيد التجهيز والطباعة", "Being made", null, c.pine],
                  ["shipping", "بالطريق للزبون", "On the way", "shipped", c.pineDeep],
                  ["delivered", "وصلت", "Delivered", "delivered", c.success],
                  ["cancelled", "ملغية", "Cancelled", "cancelled", c.danger],
                ] as const).map(([k, ar, en, st, col]) => (
                  <Pressy key={k} testID={`admin-stage-${k}`} onPress={() => router.push({ pathname: "/admin/orders", params: st ? { status: st } : {} })}
                    style={{ width: 138, padding: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 6 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col }} />
                    <T v="display">{formatNumber(d.stages[k], locale)}</T>
                    <T v="small" color="mute" numberOfLines={2}>{isAr ? ar : en}</T>
                  </Pressy>
                ))}
              </ScrollView>
            </View>

            {/* express */}
            {d.urgentCount > 0 ? (
              <View style={{ marginHorizontal: 16, padding: 14, borderRadius: radius.lg, backgroundColor: c.dangerSoft, gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Zap size={18} color={c.danger} fill={c.danger} />
                  <T v="label" style={{ color: c.danger, flex: 1 }}>{tr(`${d.urgentCount} طلب مستعجل ينتظر`, `${d.urgentCount} express orders waiting`)}</T>
                  <Pressy onPress={() => router.push({ pathname: "/admin/orders", params: { urgent: "1" } })}><T v="caption" style={{ color: c.danger, textDecorationLine: "underline" }}>{tr("الكل", "All")}</T></Pressy>
                </View>
                {d.urgent.map((o) => (
                  <Pressy key={o.id} onPress={() => router.push(`/admin/orders/${o.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <T v="label" style={{ flex: 1 }} numberOfLines={1}>{o.order_number} · {o.customer_name}</T>
                    <StatusBadge status={o.status} />
                  </Pressy>
                ))}
              </View>
            ) : null}

            {/* latest */}
            <View style={{ marginHorizontal: 16, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
              <Pressy onPress={() => router.push("/admin/orders")} style={{ flexDirection: "row", alignItems: "center", padding: 14 }}>
                <T v="title" style={{ flex: 1 }}>{tr("آخر الطلبات", "Latest orders")}</T>
                <T v="caption" color="mute">{tr("كل الطلبات", "All orders")}</T><Chevron size={16} color={c.mute} />
              </Pressy>
              {d.recent.length === 0 ? <T color="mute" style={{ padding: 14 }}>{tr("ماكو طلبات بعد", "No orders yet")}</T> : d.recent.map((o) => (
                <Pressy key={o.id} testID="admin-recent" onPress={() => router.push(`/admin/orders/${o.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {o.delivery_method === "express" ? <Zap size={13} color={c.danger} fill={c.danger} /> : null}
                      <T v="label">{o.order_number}</T>
                    </View>
                    <T v="small" color="mute" numberOfLines={1}>{o.customer_name} · {formatIQD(o.total, locale)}</T>
                  </View>
                  <StatusBadge status={o.status} />
                </Pressy>
              ))}
            </View>

            {/* low stock */}
            {d.lowStock.length ? (
              <View style={{ marginHorizontal: 16, padding: 14, borderRadius: radius.lg, backgroundColor: c.amberSoft, gap: 8 }}>
                <T v="label">{tr("مخزون قليل", "Low stock")}</T>
                {d.lowStock.map((v) => (
                  <View key={v.variant_id} style={{ flexDirection: "row", gap: 8 }}>
                    <T v="small" style={{ flex: 1 }} numberOfLines={1}>{loc(v as never, "name", locale)} · {v.sku}</T>
                    <T v="label" style={{ color: v.quantity <= 0 ? c.danger : c.amberDeep }}>{v.quantity}</T>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}

        {/* every section */}
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          <T v="title">{tr("الأقسام", "Sections")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {sections.filter((s) => !s.admin || isAdmin).map((s) => (
              <Pressy key={s.en} testID={`admin-section-${s.en.toLowerCase().split(" ")[0]}`} onPress={() => (s.path ? router.push(s.path as never) : openSiteAdmin(s.site, locale))}
                style={{ width: "48%", flexGrow: 1, minHeight: 64, padding: 12, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.pineSoft, alignItems: "center", justifyContent: "center" }}><s.icon size={18} color={c.pine} /></View>
                <T v="label" style={{ flex: 1 }} numberOfLines={2}>{isAr ? s.ar : s.en}</T>
                {s.site ? <ExternalLink size={14} color={c.mute} /> : null}
              </Pressy>
            ))}
          </View>
          <T v="caption" color="mute">{tr("الأقسام اللي عليها ↗ (أدوات الكمبيوتر) تنفتح بلوحة الموقع الكاملة.", "Sections marked ↗ (desktop tools) open in the full website dashboard.")}</T>
        </View>
      </ScrollView>
    </View>
  );
}

function Trend({ value, label, light }: { value: number | null; label: string; light?: boolean }) {
  const { c } = useTheme();
  if (value == null) return null;
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  const col = up ? (light ? "#7FD4A8" : c.success) : light ? "#FF9C8F" : c.danger;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon size={13} color={col} />
      <T v="caption" style={{ color: col }}>{up ? "+" : ""}{value}%</T>
      <T v="caption" style={{ color: light ? "rgba(255,255,255,0.6)" : c.mute }}>{label}</T>
    </View>
  );
}

function Kpi({ icon: Icon, label, value, trend, onPress }: { icon: typeof Receipt; label: string; value: string; trend?: number | null; onPress?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressy disabled={!onPress} onPress={onPress} style={{ flex: 1, padding: 12, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 4 }}>
      <Icon size={16} color={c.pine} />
      <T v="title">{value}</T>
      <T v="caption" color="mute" numberOfLines={1}>{label}</T>
      {trend != null ? <T v="caption" style={{ color: trend >= 0 ? c.success : c.danger }}>{trend >= 0 ? "+" : ""}{trend}%</T> : null}
    </Pressy>
  );
}

/** Daily sales as small bars. */
function Spark({ data }: { data: number[] }) {
  const { c } = useTheme();
  if (data.length < 2) return null;
  const max = Math.max(...data, 1);
  const bars = data.slice(-30);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 44, marginTop: 6 }}>
      {bars.map((v, i) => <View key={i} style={{ flex: 1, height: Math.max(3, (v / max) * 44), borderRadius: 3, backgroundColor: i === bars.length - 1 ? c.amber : "rgba(255,255,255,0.28)" }} />)}
    </View>
  );
}
