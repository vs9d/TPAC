import { useWindowDimensions, View, FlatList } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useInfiniteQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Sparkles } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { DesignTile, type DesignTileData } from "@/components/creators/bits";

const PAGE = 24;

/** Creator designs (thetpac.com/creators/designs): every approved, published design, newest first. */
export default function CreatorDesigns() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const q = useInfiniteQuery({
    queryKey: ["creators-showcase"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => rpcPublic<{ items: DesignTileData[]; total: number }>("creators.showcase", { limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, all) => { const n = all.reduce((a, p) => a + p.items.length, 0); return n < last.total ? n : undefined; },
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const col = (width - 16 * 2 - 12) / 2;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={isAr ? "تصاميم المبدعين" : "Creator designs"} />
      <FlatList
        testID="creators-designs"
        data={items}
        keyExtractor={(x) => x.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
        ListHeaderComponent={<T v="small" color="mute">{isAr ? "قطع من تصميم مبدعين عراقيين، نطبعها ونوصلها إحنا. 💚 كل قطعة تطلبها تدعم المصمم مباشرة." : "Pieces designed by Iraqi creators, printed and delivered by us. 💚 Every piece backs its designer."}</T>}
        ListEmptyComponent={q.isLoading ? <ProductGridSkeleton /> : q.isError ? <ErrorState onRetry={() => void q.refetch()} /> : <Empty icon={Sparkles} title={isAr ? "أول تصاميم المبدعين جاية قريباً." : "The first creator designs are coming soon."} action={isAr ? "صير مبدع بـ TPAC" : "Become a TPAC creator"} onAction={() => router.push("/creators")} />}
        ListFooterComponent={
          <View style={{ marginTop: 16, backgroundColor: c.bone, borderRadius: radius.lg, padding: 18, gap: 10 }}>
            <T v="label">{isAr ? "تصمم؟ افتح متجرك داخل TPAC واربح من كل قطعة." : "Do you design? Open your store inside TPAC and earn from every piece."}</T>
            <Button size="sm" title={isAr ? "انضم كمبدع" : "Join as a creator"} onPress={() => router.push("/creators")} style={{ alignSelf: "flex-start" }} />
          </View>
        }
        renderItem={({ item }) => <DesignTile d={item} width={col} />}
      />
    </View>
  );
}
