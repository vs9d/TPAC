import { useMemo, useState } from "react";
import { Modal, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { BadgeCheck, MessageSquareHeart, PenLine, X } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { fmt, loc, useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatNumber } from "@/lib/format";
import type { PublicReview, ReviewStats } from "@/types/api";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { IconButton } from "@/components/ui/icon-button";
import { ErrorState } from "@/components/state";
import { Stars } from "@/components/reviews/stars";
import { ReportMenu } from "@/components/report-menu";
import { authorKey, useVisible } from "@/lib/moderation";

type Filter = "all" | "photos" | "5" | "4";
const PAGE = 30;

function Card({ r, onPhoto }: { r: PublicReview; onPhoto: (url: string) => void }) {
  const { c } = useTheme();
  const { t, locale } = useI18n();
  return (
    <Animated.View entering={FadeInDown.duration(320)} style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      {r.photos?.length ? (
        <Pressy scale={0.98} onPress={() => onPhoto(r.photos[0]!)} accessibilityLabel={t.reviews.photos}>
          <Img src={r.photos[0]} style={{ width: "100%", aspectRatio: 0.85, borderRadius: radius.md }} />
          {r.photos.length > 1 ? <View style={[s.more, { backgroundColor: c.overlay }]}><T v="caption" style={{ color: "#FFF" }}>+{r.photos.length - 1}</T></View> : null}
        </Pressy>
      ) : null}
      <Stars value={r.rating} size={13} />
      {r.body ? <T v="small">{r.body}</T> : null}
      {r.product ? <Pressy onPress={() => router.push(`/product/${r.product!.slug}`)}><T v="caption" color="pine">{t.reviews.productLink} {loc(r.product as unknown as Record<string, unknown>, "name", locale)}</T></Pressy> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
        {r.avatar_url ? <Img src={r.avatar_url} style={{ width: 28, height: 28, borderRadius: 14 }} /> : <View style={[s.initial, { backgroundColor: c.pineSoft }]}><T v="caption" color="pine">{(r.author_name ?? "T").charAt(0)}</T></View>}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>{r.author_name ?? "TPAC"}</T>
            {r.is_verified ? <BadgeCheck size={14} color={c.pine} accessibilityLabel={t.reviews.verified} /> : null}
          </View>
          {r.author_city || r.label ? <T v="caption" color="mute" numberOfLines={1}>{r.label ?? `${t.reviews.from} ${r.author_city}`}</T> : null}
        </View>
        <ReportMenu kind="review" id={r.id} author={authorKey("review", r.author_name)} authorName={r.author_name} />
      </View>
    </Animated.View>
  );
}

/** Customer reviews (thetpac.com/reviews): real reviews only, approved by staff — with photos, stars and verified buyers. */
export default function Reviews() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [photo, setPhoto] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["reviews-wall", filter, limit],
    placeholderData: (p) => p,
    queryFn: () => rpcPublic<{ reviews: PublicReview[]; stats: ReviewStats }>("reviews.store", { filter: filter === "all" ? undefined : filter, limit }),
  });
  const visible = useVisible();
  const shown = useMemo(() => (q.data?.reviews ?? []).filter((r) => visible("review", r.id, authorKey("review", r.author_name))), [q.data?.reviews, visible]);
  const d = q.data;
  // two columns that fill evenly (a masonry wall like the website)
  const cols = useMemo(() => {
    const a: PublicReview[] = [];
    const b: PublicReview[] = [];
    let ha = 0;
    let hb = 0;
    for (const r of shown) {
      const h = (r.photos?.length ? 220 : 0) + Math.min(r.body?.length ?? 0, 400) * 0.6 + 90;
      if (ha <= hb) { a.push(r); ha += h; } else { b.push(r); hb += h; }
    }
    return [a, b];
  }, [shown]);
  const colW = (width - 16 * 2 - 10) / 2;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.reviews.title} right={<IconButton icon={PenLine} label={t.reviews.write} onPress={() => router.push("/reviews/new")} />} cart={false} />
      {q.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={150} r={radius.xl} /><View style={{ flexDirection: "row", gap: 10 }}><Skeleton w={colW} h={260} r={radius.lg} /><Skeleton w={colW} h={200} r={radius.lg} /></View></View>
      ) : q.isError || !d ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView testID="reviews" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 100 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}
          onScroll={(e) => { const n = e.nativeEvent; if (n.layoutMeasurement.height + n.contentOffset.y > n.contentSize.height - 600 && d.reviews.length >= limit && !q.isFetching && limit < 600) setLimit((l) => l + PAGE); }} scrollEventThrottle={200}>
          <T v="caption" color="pine" center style={{ letterSpacing: 4, writingDirection: "ltr" }}>{t.reviews.tagline}</T>
          <T v="display" center>{t.reviews.heroTitle}</T>
          {d.stats.count > 0 ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={[s.statBox, { backgroundColor: c.pine }]}>
                <T v="hero" style={{ color: "#FFF", writingDirection: "ltr" }}>{Math.round(d.stats.satisfaction ?? 0)}%</T>
                <T v="small" center style={{ color: "rgba(255,255,255,0.85)" }}>{t.reviews.satisfaction}</T>
              </View>
              <View style={[s.statBox, { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }]}>
                <T v="hero" style={{ writingDirection: "ltr" }}>{(d.stats.average || 0).toFixed(1)}<T v="h3" color="mute">/5</T></T>
                <Stars value={d.stats.average} size={15} />
                <T v="small" color="mute" center>{t.reviews.avgLabel}</T>
              </View>
            </View>
          ) : null}
          {d.stats.count > 0 ? <T v="caption" color="mute" center>{fmt(t.reviews.basedOn, { n: formatNumber(d.stats.count, locale) })}</T> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label={t.reviews.all} active={filter === "all"} onPress={() => { setFilter("all"); setLimit(PAGE); }} />
            <Chip label={t.reviews.withPhotos} active={filter === "photos"} onPress={() => { setFilter("photos"); setLimit(PAGE); }} />
            <Chip label={fmt(t.reviews.stars, { n: 5 })} active={filter === "5"} onPress={() => { setFilter("5"); setLimit(PAGE); }} />
            <Chip label={fmt(t.reviews.stars, { n: 4 })} active={filter === "4"} onPress={() => { setFilter("4"); setLimit(PAGE); }} />
          </ScrollView>
          {shown.length === 0 ? (
            <Empty icon={MessageSquareHeart} title={t.reviews.empty} action={t.reviews.write} onAction={() => router.push("/reviews/new")} />
          ) : (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              {cols.map((col, i) => <View key={i} style={{ width: colW, gap: 10 }}>{col.map((r) => <Card key={r.id} r={r} onPhoto={setPhoto} />)}</View>)}
            </View>
          )}
          <View style={[s.write, { backgroundColor: c.bar }]}>
            <T v="caption" style={{ color: c.amber }}>{t.reviews.write}</T>
            <T v="title" style={{ color: "#FBFAF7" }}>{t.reviews.formTitle}</T>
            <T v="small" style={{ color: "rgba(251,250,247,0.65)" }}>{t.reviews.formBody}</T>
            <Button kind="amber" icon={PenLine} title={t.reviews.write} onPress={() => router.push("/reviews/new")} testID="write-review" />
          </View>
        </ScrollView>
      )}
      <Modal visible={!!photo} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.92)", justifyContent: "center" }}>
          {photo ? <Img src={photo} contentFit="contain" style={{ width: "100%", height: "80%", backgroundColor: "transparent" }} /> : null}
          <View style={{ position: "absolute", top: insets.top + 10, end: 16 }}><IconButton icon={X} label="✕" tone="glass" onPress={() => setPhoto(null)} /></View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: 10, gap: 8 },
  more: { position: "absolute", bottom: 8, end: 8, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  initial: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  statBox: { flex: 1, borderRadius: radius.xl, paddingVertical: 20, paddingHorizontal: 10, alignItems: "center", gap: 6 },
  write: { borderRadius: radius.xl, padding: 20, gap: 10, marginTop: 8 },
});
