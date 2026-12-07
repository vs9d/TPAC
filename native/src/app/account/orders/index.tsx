import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Package } from "lucide-react-native";
import { getSupabase } from "@/lib/supabase";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { ErrorState } from "@/components/state";
import { StatusBadge } from "@/components/order/badge";
import { Segmented } from "@/components/ui/segmented";

type Tab = "active" | "done" | "cancelled";
const tabOf = (status: string): Tab => (status === "cancelled" ? "cancelled" : status === "delivered" ? "done" : "active");

export interface OrderRow { id: string; order_number: string; status: string; total: number; created_at: string }

/** My orders (thetpac.com/account/orders) — read under RLS, so only the person's own orders. */
export function useMyOrders(limit = 100) {
  const me = useRequireUser();
  return useQuery({
    queryKey: ["my-orders", me?.id, limit],
    enabled: !!me,
    refetchOnMount: "always",
    queryFn: async () => {
      const sb = await getSupabase();
      if (!sb) throw new Error("offline");
      const { data, error } = await sb.from("orders").select("id, order_number, status, total, created_at").eq("user_id", me!.id).order("created_at", { ascending: false }).limit(limit);
      if (error) throw error;
      return (data ?? []) as OrderRow[];
    },
  });
}

export function OrderCard({ o }: { o: OrderRow }) {
  const { c } = useTheme();
  const { locale } = useI18n();
  return (
    <Pressy testID={`order-${o.order_number}`} onPress={() => router.push(`/account/orders/${o.id}`)} scale={0.98} style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={[s.icon, { backgroundColor: c.bone }]}><Package size={20} color={c.pine} /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <T v="label" style={{ writingDirection: "ltr" }}>{o.order_number}</T>
        <T v="caption" color="mute">{formatDate(o.created_at, locale)}</T>
      </View>
      <View style={{ alignItems: "flex-end", gap: 6 }}>
        <StatusBadge status={o.status} />
        <T v="label">{formatIQD(o.total, locale)}</T>
      </View>
    </Pressy>
  );
}

export default function Orders() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const q = useMyOrders();
  const [tab, setTab] = useState<Tab>("active");
  const all = q.data ?? [];
  const count = (k: Tab) => all.filter((o) => tabOf(o.status) === k).length;
  const shown = all.filter((o) => tabOf(o.status) === tab);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.account.orders} />
      {q.isLoading || !q.data && !q.isError ? (
        <View style={{ padding: 16, gap: 12 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={78} r={radius.lg} />)}</View>
      ) : q.isError && !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !q.data?.length ? (
        <Empty icon={Package} title={t.account.noOrders} action={t.common.shopNow} onAction={() => router.push("/shop")} />
      ) : (
        <FlatList
          testID="orders"
          data={shown}
          ListHeaderComponent={
            <Segmented testID="orders-tabs" value={tab} onChange={setTab} items={[
              { key: "active", label: isAr ? "الحالية" : "Active", count: count("active") },
              { key: "done", label: isAr ? "المكتملة" : "Completed", count: count("done") },
              { key: "cancelled", label: isAr ? "الملغية" : "Cancelled", count: count("cancelled") },
            ]} />
          }
          ListEmptyComponent={<T v="small" color="mute" center style={{ paddingVertical: 40 }}>{isAr ? "ماكو طلبات هنا" : "No orders here"}</T>}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item }) => <OrderCard o={item} />}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
