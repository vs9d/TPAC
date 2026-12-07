import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Package, ShieldCheck } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD, formatNumber } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";

interface Row { id: string; order_number: string; product_name: string; size_code: string | null; quantity: number; amount: number; created_at: string; void: boolean; delivered: boolean; label: [string, string]; earning: "removed" | "pending" | "waiting" | "available"; available_at: string | null }

/** Orders of my designs (thetpac.com/creator-studio/orders) — order status and my earning only, never the customer. */
export default function StudioOrders() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["studio-orders", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<Row[] | null>("app.studio.orders") });
  const tr = (a: string, e: string) => (isAr ? a : e);
  const note = (r: Row) =>
    r.earning === "removed" ? tr("انشال الربح", "Earning removed")
      : r.earning === "pending" ? tr("الربح يتأكد لمن يتسلم الزبون", "Confirmed when the customer receives it")
        : r.earning === "waiting" ? tr(`يصير قابل للسحب ${r.available_at ? formatDate(r.available_at, locale) : ""}`, `Withdrawable ${r.available_at ? formatDate(r.available_at, locale) : "soon"}`)
          : tr("قابل للسحب ✓", "Withdrawable ✓");
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("الطلبات", "Orders")} cart={false} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={90} r={radius.lg} /><Skeleton h={90} r={radius.lg} /></View>
      ) : q.isError || !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          testID="studio-orders"
          data={q.data}
          keyExtractor={(x) => x.id}
          onRefresh={() => void q.refetch()}
          refreshing={q.isRefetching}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={<View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 4 }}><ShieldCheck size={16} color={c.pine} /><T v="caption" color="mute" style={{ flex: 1 }}>{tr("بيانات الزبائن الشخصية ما تظهر هنا — بس حالة الطلب وربحك.", "Customers' personal details never show here — only the order status and your earning.")}</T></View>}
          ListEmptyComponent={<Empty icon={Package} title={tr("ما وصلت طلبات بعد", "No orders yet")} body={tr("شارك تصاميمك وروابطك حتى توصلك أول طلبات.", "Share your designs and links to get your first orders.")} />}
          renderItem={({ item: r }) => (
            <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 4, opacity: r.void ? 0.65 : 1 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <T v="label" style={{ writingDirection: "ltr" }}>#{r.order_number}</T>
                <T v="label" color={r.void ? "mute" : "pine"} style={r.void ? { textDecorationLine: "line-through" } : undefined}>{formatIQD(r.amount, locale)}</T>
              </View>
              <T v="small" numberOfLines={1}>{r.product_name}{r.size_code ? ` · ${r.size_code}` : ""} × {formatNumber(r.quantity, locale)}</T>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <T v="caption" color={r.void ? "danger" : r.delivered ? "pine" : "mute"}>{isAr ? r.label[0] : r.label[1]}</T>
                <T v="caption" color="mute">{formatDate(r.created_at, locale)}</T>
              </View>
              <T v="caption" color="mute">{note(r)}</T>
            </View>
          )}
        />
      )}
    </View>
  );
}
