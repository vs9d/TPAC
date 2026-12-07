import { FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Layers } from "lucide-react-native";
import { useMeta } from "@/lib/queries";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { ErrorState } from "@/components/state";

/** All collections (thetpac.com/collections). */
export default function Collections() {
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const meta = useMeta();
  const list = meta.data?.collections ?? [];
  const h = Math.min(width - 32, 700) * 0.75;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.nav.collections} />
      {meta.isLoading ? (
        <View style={{ padding: 16, gap: 16 }}><Skeleton h={h} r={radius.xl} /><Skeleton h={h} r={radius.xl} /></View>
      ) : meta.isError && !meta.data ? (
        <ErrorState onRetry={() => void meta.refetch()} />
      ) : !list.length ? (
        <Empty icon={Layers} title={t.shop.noResults} />
      ) : (
        <FlatList
          testID="collections"
          data={list}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}
          renderItem={({ item, index }) => (
            <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 60)}>
              <Pressy onPress={() => router.push(`/collections/${item.slug}`)} scale={0.98} style={[s.card, { height: h, backgroundColor: c.bone }]}>
                {item.image_url ? <Img src={item.image_url} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                <LinearGradient colors={["transparent", "rgba(15,21,19,0.15)", "rgba(15,21,19,0.75)"]} style={StyleSheet.absoluteFill} />
                <View style={s.text}>
                  <T v="display" style={{ color: "#FBFAF7" }}>{loc(item as never, "name", locale)}</T>
                  {loc(item as never, "description", locale) ? <T v="small" numberOfLines={2} style={{ color: "rgba(251,250,247,0.8)" }}>{loc(item as never, "description", locale)}</T> : null}
                </View>
              </Pressy>
            </Animated.View>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.xl, overflow: "hidden", justifyContent: "flex-end" },
  text: { padding: 20, gap: 6 },
});
