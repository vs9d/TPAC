import { useState } from "react";
import { FlatList, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Empty } from "@/components/ui/empty";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { CreatorCard, type CreatorCardData } from "@/components/creators/bits";

/** Top creators (thetpac.com/creators/top): this month or all time — ranked on the server, public fields only. */
export default function TopCreators() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const [range, setRange] = useState<"month" | "all">("month");
  const q = useQuery({ queryKey: ["creators-top", range], queryFn: () => rpcPublic<CreatorCardData[]>("creators.top", range) });
  const col = (width - 16 * 2 - 12) / 2;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={isAr ? "أفضل مبدعين TPAC" : "Top TPAC creators"} />
      <FlatList
        testID="creators-top"
        data={q.data ?? []}
        keyExtractor={(x) => x.user_id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12 }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 32 }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
            <T v="small" color="mute">{isAr ? "المبدعين الأكثر طلباً. ادعم مبدعك المفضل بطلب قطعة من تصاميمه." : "The most wanted creators. Back your favourite by ordering one of their pieces."}</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Chip label={isAr ? "هذا الشهر" : "This month"} active={range === "month"} onPress={() => setRange("month")} />
              <Chip label={isAr ? "كل الوقت" : "All time"} active={range === "all"} onPress={() => setRange("all")} />
            </View>
          </View>
        }
        ListEmptyComponent={q.isLoading ? <ProductGridSkeleton /> : q.isError ? <ErrorState onRetry={() => void q.refetch()} /> : <Empty icon={Trophy} title={isAr ? "قريباً." : "Coming soon."} />}
        renderItem={({ item, index }) => (
          <View>
            <CreatorCard c={item} width={col} />
            {index < 3 ? <View style={{ position: "absolute", top: 8, start: 8, backgroundColor: c.amber, borderRadius: 999, minWidth: 26, height: 26, alignItems: "center", justifyContent: "center" }}><T v="caption" style={{ color: "#1A1206" }}>{index + 1}</T></View> : null}
          </View>
        )}
      />
    </View>
  );
}
