import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Eye, EyeOff, Star } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useStaff } from "@/lib/admin";
import { useI18n, loc } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Pressy } from "@/components/ui/pressy";
import { AdminPage, EmptyList, Filters, Pill, useAdminAct } from "@/components/admin/kit";

export interface AdminProductRow {
  id: string; slug: string; name_ar: string; name_en: string; base_price: number; is_published: boolean; is_featured: boolean; is_new_arrival: boolean;
  sales_count: number; image: string | null; stock: number; variants: number;
}
type Page = { items: AdminProductRow[]; total: number; page: number };
type Status = "all" | "published" | "hidden" | "low" | "out";

/** Products (thetpac.com/admin/products): search, published/hidden, low or no stock, publish or hide in one tap. */
export default function AdminProducts() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { ready, isStaff } = useStaff();
  const { run, busy } = useAdminAct();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status>("all");
  useEffect(() => { const h = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(h); }, [text]);
  const params = useMemo(() => ({ q: q || undefined, status: status === "published" || status === "hidden" ? status : undefined, stock: status === "low" || status === "out" ? status : undefined }), [q, status]);
  const list = useInfiniteQuery({
    queryKey: ["admin-section", "products", params],
    enabled: ready && isStaff,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => rpc<Page | null>("app.admin.section", "products", { ...params, page: pageParam }).then((r) => r ?? { items: [], total: 0, page: 1 }),
    getNextPageParam: (last) => (last.page * 30 < last.total ? last.page + 1 : undefined),
  });
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <AdminPage title={tr("المنتجات", "Products")} site="products" scroll={false} loading={list.isLoading} error={list.isError} onRefresh={() => void list.refetch()}>
      <View style={{ paddingHorizontal: 16 }}>
        <Input testID="admin-products-search" value={text} onChangeText={setText} placeholder={tr("ابحث بالاسم أو الرابط", "Search name or slug")} autoCapitalize="none" />
      </View>
      <Filters value={status} onChange={setStatus} testPrefix="admin-products" options={[
        { key: "all", label: tr("الكل", "All") }, { key: "published", label: tr("منشور", "Published") }, { key: "hidden", label: tr("مخفي", "Hidden") },
        { key: "low", label: tr("مخزون قليل", "Low stock") }, { key: "out", label: tr("خلص", "Out of stock") },
      ]} />
      <FlatList
        testID="admin-products"
        data={rows}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 10, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void list.refetch()} tintColor={c.pine} colors={[c.pine]} />}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage(); }}
        ListHeaderComponent={<T v="caption" color="mute">{tr(`${list.data?.pages[0]?.total ?? 0} منتج`, `${list.data?.pages[0]?.total ?? 0} products`)}</T>}
        ListEmptyComponent={<EmptyList text={tr("ماكو منتجات بهالفلتر", "No products match")} />}
        ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={c.pine} style={{ marginVertical: 12 }} /> : undefined}
        renderItem={({ item: p }) => (
          <Pressy testID="admin-product-row" onPress={() => router.push(`/admin/products/${p.id}`)}
            style={{ flexDirection: "row", gap: 12, padding: 10, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
            <Img src={p.image} style={{ width: 64, height: 76, borderRadius: radius.md }} />
            <View style={{ flex: 1, gap: 4 }}>
              <T v="label" numberOfLines={2}>{loc(p as never, "name", locale)}</T>
              <T v="small">{formatIQD(p.base_price, locale)}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Pill label={p.is_published ? tr("منشور", "Live") : tr("مخفي", "Hidden")} tone={p.is_published ? "good" : "neutral"} />
                <Pill label={p.stock === 0 ? tr("خلص", "Out") : tr(`${p.stock} قطعة`, `${p.stock} pcs`)} tone={p.stock === 0 ? "bad" : p.stock < 10 ? "warn" : "neutral"} />
                {p.is_featured ? <Star size={16} color={c.amber} fill={c.amber} /> : null}
              </View>
            </View>
            <Pressy accessibilityLabel={p.is_published ? tr("إخفاء", "Hide") : tr("نشر", "Publish")} disabled={busy === p.id}
              onPress={() => void run(p.id, "admin.products.bulkProducts", { ids: [p.id], op: p.is_published ? "hide" : "publish" }, p.is_published ? tr("انخفى", "Hidden") : tr("انشر", "Published"))}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", alignSelf: "center" }}>
              {busy === p.id ? <ActivityIndicator color={c.pine} /> : p.is_published ? <Eye size={20} color={c.pine} /> : <EyeOff size={20} color={c.mute} />}
            </Pressy>
          </Pressy>
        )}
      />
    </AdminPage>
  );
}
