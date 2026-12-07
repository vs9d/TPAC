import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Brush, Printer, Search, Zap } from "lucide-react-native";
import { ORDER_STATUSES } from "@site/order-status";
import { governorateName } from "@site/iraq";
import { rpc } from "@/lib/api";
import { useStaff, openSiteAdmin, type AdminOrderRow } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { ErrorState } from "@/components/state";
import { StatusBadge } from "@/components/order/badge";
import { Button } from "@/components/ui/button";
import { useBarqExcel } from "@/components/admin/barq";

type Page = { items: AdminOrderRow[]; total: number; page: number };

/** All orders (thetpac.com/admin/orders): search by number, phone or name; filter by status, source and express. */
export default function AdminOrders() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const barq = useBarqExcel();
  const params = useLocalSearchParams<{ status?: string; urgent?: string; source?: string }>();
  const { ready, isStaff } = useStaff();
  const [text, setText] = useState("");
  const [qText, setQText] = useState("");
  const [status, setStatus] = useState(params.status ?? "");
  const [source, setSource] = useState(params.source ?? "");
  const [urgent, setUrgent] = useState(params.urgent === "1");
  useEffect(() => { const h = setTimeout(() => setQText(text.trim()), 350); return () => clearTimeout(h); }, [text]);

  const filters = useMemo(() => ({ q: qText || undefined, status: status || undefined, source: source || undefined, urgent }), [qText, status, source, urgent]);
  const q = useInfiniteQuery({
    queryKey: ["admin-orders", filters],
    enabled: ready && isStaff,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => rpc<Page | null>("app.admin.orders", { ...filters, page: pageParam }).then((r) => r ?? { items: [], total: 0, page: 1 }),
    getNextPageParam: (last) => (last.page * 30 < last.total ? last.page + 1 : undefined),
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("الطلبات", "Orders")} cart={false} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
        <Input testID="admin-orders-search" value={text} onChangeText={setText} placeholder={tr("رقم الطلب، الهاتف أو الاسم", "Order no., phone or name")} returnKeyType="search" autoCapitalize="none" />
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 6 }}>
          <Chip testID="admin-filter-urgent" label={tr("⚡ مستعجل", "⚡ Express")} active={urgent} onPress={() => setUrgent(!urgent)} />
          {([["", "كل المصادر", "All sources"], ["store", "متجر TPAC", "TPAC Store"], ["creator", "المبدعين", "Creators"], ["custom", "تصميم خاص", "Custom"]] as const).map(([k, ar, en]) => (
            <Chip key={`src-${k}`} label={isAr ? ar : en} active={source === k} onPress={() => setSource(k)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 8 }}>
          <Chip label={tr("كل الحالات", "All statuses")} active={!status} onPress={() => setStatus("")} />
          {ORDER_STATUSES.map((s) => <Chip key={s} testID={`admin-status-${s}`} label={t.status[s] ?? s} active={status === s} onPress={() => setStatus(s)} />)}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Button testID="admin-barq-excel" size="sm" kind="soft" icon={barq.icon} loading={barq.busy} full
              title={status ? tr("Excel البرق", "Al-Barq Excel") : tr("Excel البرق (الجاهزة)", "Al-Barq Excel (ready)")}
              onPress={() => void barq.share({ status: status || "ready_to_ship" })} />
          </View>
          <View style={{ flex: 1 }}>
            <Button testID="admin-job-sheets" size="sm" kind="outline" icon={Printer} full title={tr("أوراق الشغل", "Job sheets")}
              onPress={() => openSiteAdmin(`orders/sheets?status=${status || "confirmed"}`, locale)} />
          </View>
        </View>
      </View>
      {q.isError ? <ErrorState onRetry={() => void q.refetch()} /> : q.isLoading || !ready ? (
        <View style={{ padding: 16, gap: 10 }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={76} r={radius.lg} />)}</View>
      ) : (
        <FlatList
          testID="admin-orders"
          data={rows}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 10, paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
          ListHeaderComponent={<T v="caption" color="mute">{tr(`${total} طلب`, `${total} orders`)}</T>}
          ListEmptyComponent={<Empty icon={Search} title={tr("ماكو طلبات بهالفلتر", "No orders match")} />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={c.pine} style={{ marginVertical: 12 }} /> : undefined}
          renderItem={({ item: o }) => (
            <Pressy testID="admin-order-row" onPress={() => router.push(`/admin/orders/${o.id}`)}
              style={{ padding: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: o.delivery_method === "express" ? c.danger : c.line, gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                {o.delivery_method === "express" ? <Zap size={14} color={c.danger} fill={c.danger} /> : null}
                <T v="label" style={{ flex: 1 }}>{o.order_number}</T>
                <StatusBadge status={o.status} />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <T v="small" style={{ flex: 1 }} numberOfLines={1}>{o.customer_name} · {governorateName(o.governorate, locale)}</T>
                {o.has_custom_items ? <Brush size={13} color={c.amberDeep} /> : null}
                <T v="label">{formatIQD(o.total, locale)}</T>
              </View>
              <T v="caption" color="mute">{formatDate(o.created_at, locale, true)}{o.payment_status === "paid" ? ` · ${tr("مدفوع", "Paid")}` : ""}</T>
            </Pressy>
          )}
        />
      )}
    </View>
  );
}
