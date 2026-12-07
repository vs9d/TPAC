import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Linking, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { rpc } from "@/lib/api";
import { useStaff } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Pressy } from "@/components/ui/pressy";
import { AdminPage, EmptyList, Filters, Pill } from "@/components/admin/kit";

interface Customer { user_id: string | null; name: string | null; phone: string | null; email: string | null; role: string; created_at: string; order_count: number; total_spent: number; last_order_at: string | null }
type Page = { items: Customer[]; total: number; page: number };

/** Customers (thetpac.com/admin/customers): registered and guest buyers, search by name or phone, repeat buyers. */
export default function AdminCustomers() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { ready, isStaff } = useStaff();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [repeat, setRepeat] = useState<"all" | "repeat">("all");
  useEffect(() => { const h = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(h); }, [text]);
  const params = useMemo(() => ({ q: q || undefined, repeat: repeat === "repeat" }), [q, repeat]);
  const list = useInfiniteQuery({
    queryKey: ["admin-section", "customers", params],
    enabled: ready && isStaff,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => rpc<Page | null>("app.admin.section", "customers", { ...params, page: pageParam }).then((r) => r ?? { items: [], total: 0, page: 1 }),
    getNextPageParam: (last) => (last.page * 30 < last.total ? last.page + 1 : undefined),
  });
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const ROLE: Record<string, [string, string, "dark" | "good" | "neutral"]> = { admin: ["مدير", "Admin", "dark"], staff: ["فريق", "Staff", "good"], guest: ["ضيف", "Guest", "neutral"] };

  return (
    <AdminPage title={tr("الزبائن", "Customers")} site="customers" scroll={false} loading={list.isLoading} error={list.isError} onRefresh={() => void list.refetch()}>
      <View style={{ paddingHorizontal: 16 }}>
        <Input testID="admin-customers-search" value={text} onChangeText={setText} placeholder={tr("الاسم أو الرقم أو الإيميل", "Name, phone or email")} autoCapitalize="none" />
      </View>
      <Filters value={repeat} onChange={setRepeat} options={[{ key: "all", label: tr("الكل", "All") }, { key: "repeat", label: tr("رجعوا اشتروا", "Repeat buyers") }]} />
      <FlatList
        testID="admin-customers"
        data={rows}
        keyExtractor={(x, i) => x.user_id ?? `${x.phone}-${i}`}
        contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 10, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void list.refetch()} tintColor={c.pine} colors={[c.pine]} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage(); }}
        ListHeaderComponent={<T v="caption" color="mute">{tr(`${list.data?.pages[0]?.total ?? 0} زبون`, `${list.data?.pages[0]?.total ?? 0} customers`)}</T>}
        ListEmptyComponent={<EmptyList text={tr("ماكو نتائج", "No results")} />}
        ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={c.pine} style={{ marginVertical: 12 }} /> : undefined}
        renderItem={({ item: x }) => {
          const role = ROLE[x.role];
          return (
            <Pressy testID="admin-customer-row" disabled={!x.user_id} onPress={() => x.user_id && router.push(`/admin/customers/${x.user_id}`)}
              style={{ flexDirection: "row", gap: 12, padding: 12, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, alignItems: "center" }}>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>{x.name || x.email || tr("بدون اسم", "No name")}</T>
                  {role ? <Pill label={role[isAr ? 0 : 1]} tone={role[2]} /> : null}
                </View>
                {x.phone ? <T v="caption" color="mute" style={{ writingDirection: "ltr", textAlign: isAr ? "right" : "left" }}>{formatIraqiPhone(x.phone)}</T> : null}
                <T v="caption" color="mute">{tr(`${x.order_count} طلب · ${formatIQD(x.total_spent, locale)}`, `${x.order_count} orders · ${formatIQD(x.total_spent, locale)}`)}{x.last_order_at ? ` · ${formatDate(x.last_order_at, locale)}` : ""}</T>
              </View>
              {x.phone ? (
                <Pressy accessibilityLabel="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/${x.phone}`)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                  <MessageCircle size={20} color={c.pine} />
                </Pressy>
              ) : null}
            </Pressy>
          );
        }}
      />
    </AdminPage>
  );
}
