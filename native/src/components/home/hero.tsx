import { useRef, useState } from "react";
import { FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeft, Star } from "lucide-react-native";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { openLink } from "@/lib/links";
import { formatNumber } from "@/lib/format";
import type { Banner, ReviewStats } from "@/types/api";
import { Img } from "../ui/img";
import { T } from "../ui/text";
import { Pressy } from "../ui/pressy";

/** Hero banners from Admin → Marketing (hero placement), swipeable, same as the website slider. */
export function Hero({ banners, stats }: { banners: Banner[]; stats: ReviewStats | null }) {
  const { width } = useWindowDimensions();
  const { t, locale, isAr } = useI18n();
  const { c } = useTheme();
  const [i, setI] = useState(0);
  const w = Math.min(width, 640) - 32;
  const slides = banners.length
    ? banners.map((b) => ({ id: b.id, title: loc(b as never, "title", locale) || t.home.heroTitle, subtitle: loc(b as never, "subtitle", locale) || t.home.heroSubtitle, cta: loc(b as never, "cta_label", locale) || t.home.heroCtaPrimary, link: b.link, image: b.image_url }))
    : [{ id: "default", title: t.home.heroTitle, subtitle: t.home.heroSubtitle, cta: t.home.heroCtaPrimary, link: "/shop", image: null as string | null }];
  const list = useRef<FlatList>(null);
  return (
    <View testID="home-hero">
      <FlatList
        ref={list}
        data={slides}
        horizontal
        pagingEnabled={false}
        snapToInterval={w + 12}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        keyExtractor={(s) => s.id}
        onMomentumScrollEnd={(e) => setI(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / (w + 12)))}
        renderItem={({ item }) => (
          <Pressy scale={0.98} onPress={() => openLink(item.link, "/shop")} style={[s.card, { width: w, backgroundColor: c.pine }]} accessibilityLabel={item.title}>
            {item.image ? <Img src={item.image} style={StyleSheet.absoluteFill} /> : null}
            <LinearGradient colors={["rgba(11,17,15,0)", "rgba(11,17,15,0.25)", "rgba(11,17,15,0.88)"]} style={StyleSheet.absoluteFill} />
            {!item.image ? <View style={[s.blob, { backgroundColor: c.amber }]} /> : null}
            <View style={s.body}>
              <T v="caption" style={{ color: c.amber, letterSpacing: 1 }}>{t.home.heroEyebrow}</T>
              <T v="hero" style={{ color: "#FFFFFF", fontSize: 30, lineHeight: 40 }} numberOfLines={3}>{item.title}</T>
              <T v="small" style={{ color: "rgba(255,255,255,0.82)" }} numberOfLines={2}>{item.subtitle}</T>
              <View style={s.row}>
                <View style={[s.cta, { backgroundColor: "#FFFFFF" }]}>
                  <T v="label" style={{ color: "#0C1210" }}>{item.cta}</T>
                  <View style={{ transform: [{ scaleX: isAr ? 1 : -1 }] }}><ArrowLeft size={16} color="#0C1210" /></View>
                </View>
                {stats && stats.count > 0 ? (
                  <View style={s.rating}>
                    <Star size={14} color={c.amber} fill={c.amber} />
                    <T v="small" style={{ color: "#FFFFFF" }}>{stats.average.toFixed(1)} · {formatNumber(stats.count, locale)}</T>
                  </View>
                ) : null}
              </View>
            </View>
          </Pressy>
        )}
      />
      {slides.length > 1 ? (
        <View style={s.dots}>
          {slides.map((x, k) => <View key={x.id} style={[s.dot, { backgroundColor: k === i ? c.ink : c.stone, width: k === i ? 18 : 6 }]} />)}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { height: 420, borderRadius: radius.xl, overflow: "hidden", justifyContent: "flex-end" },
  blob: { position: "absolute", width: 260, height: 260, borderRadius: 130, top: -60, end: -70, opacity: 0.9 },
  body: { padding: 22, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10, gap: 10 },
  cta: { flexDirection: "row", alignItems: "center", gap: 8, height: 46, paddingHorizontal: 20, borderRadius: 999 },
  rating: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 12 },
  dot: { height: 6, borderRadius: 3 },
});
