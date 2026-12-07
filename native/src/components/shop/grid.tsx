import type { ReactElement } from "react";
import { ActivityIndicator, FlatList, RefreshControl, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SearchX } from "lucide-react-native";
import { useNetInfo } from "@react-native-community/netinfo";
import { useCatalog, type CatalogQuery } from "@/lib/queries";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { ProductCard } from "../product-card";
import { ProductGridSkeleton } from "../ui/skeleton";
import { Empty } from "../ui/empty";
import { ErrorState } from "../state";
import { T } from "../ui/text";
import { fmt } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";

/** Two-column product grid that loads more as you scroll (shop, search, collections). */
export function ProductGrid({ query, header, bottomSpace = 0, onClear, testID }: { query: CatalogQuery; header?: ReactElement; bottomSpace?: number; onClear?: () => void; testID?: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const net = useNetInfo();
  const r = useCatalog(query);
  const items = r.data?.pages.flatMap((p) => p.items) ?? [];
  const total = r.data?.pages[0]?.total ?? 0;
  const w = (Math.min(width, 900) - 16 * 2 - 12) / 2;
  return (
    <FlatList
      testID={testID}
      data={items}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
      contentContainerStyle={{ gap: 20, paddingBottom: bottomSpace + insets.bottom + 24 }}
      renderItem={({ item }) => <ProductCard p={item} width={w} />}
      onEndReachedThreshold={0.6}
      onEndReached={() => r.hasNextPage && !r.isFetchingNextPage && void r.fetchNextPage()}
      refreshControl={<RefreshControl refreshing={r.isRefetching && !r.isFetchingNextPage} onRefresh={() => void r.refetch()} tintColor={c.pine} colors={[c.pine]} />}
      ListHeaderComponent={
        <View>
          {header}
          {r.data ? <T v="small" color="mute" style={{ paddingHorizontal: 16, marginTop: 4 }} testID="results-count">{fmt(t.app.results, { n: formatNumber(total, locale) })}</T> : null}
        </View>
      }
      ListEmptyComponent={
        r.isPending ? <ProductGridSkeleton count={6} /> : r.isError ? <ErrorState offline={net.isConnected === false} onRetry={() => void r.refetch()} /> : <Empty icon={SearchX} title={t.shop.noResults} body={t.shop.noResultsBody} action={onClear ? t.shop.clearFilters : undefined} onAction={onClear} />
      }
      ListFooterComponent={r.isFetchingNextPage ? <ActivityIndicator color={c.pine} style={{ marginVertical: 16 }} /> : undefined}
    />
  );
}
