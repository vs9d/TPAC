import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn } from "react-native-reanimated";
import { Repeat2, Sparkles } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { ReportMenu } from "@/components/report-menu";
import { authorKey, useVisible } from "@/lib/moderation";

interface Design { id: string; title: string; designer_name: string; garment_type: string; image_front: string | null; image_back: string | null }

function Card({ d, width }: { d: Design; width: number }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const [back, setBack] = useState(false);
  const src = back && d.image_back ? d.image_back : d.image_front;
  const order = () => router.push({ pathname: "/design", params: { community: d.id, garment: d.garment_type } });
  return (
    <View style={{ width, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface }}>
      <Pressy scale={0.98} onPress={order} accessibilityLabel={d.title} style={{ aspectRatio: 6 / 7, backgroundColor: c.bone }}>
        <Animated.View key={src ?? "none"} entering={FadeIn.duration(220)} style={StyleSheet.absoluteFill}>
          <Img src={src} contentFit="contain" style={{ width: "100%", height: "100%", backgroundColor: "transparent" }} />
        </Animated.View>
        {d.image_back ? (
          <Pressy hitSlop={8} accessibilityLabel={isAr ? "اقلب للوجه الثاني" : "Flip to the other side"} onPress={() => { setBack((b) => !b); void Haptics.selectionAsync().catch(() => undefined); }} style={{ position: "absolute", top: 8, end: 8, width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" }}>
            <Repeat2 size={16} color="#0C1210" />
          </Pressy>
        ) : null}
        <View style={{ position: "absolute", top: 8, start: 8 }}><ReportMenu kind="community" id={d.id} author={authorKey("community", d.designer_name)} authorName={d.designer_name} tone="glass" /></View>
      </Pressy>
      <View style={{ padding: 10, gap: 2 }}>
        <T v="label" numberOfLines={1}>{d.title}</T>
        <T v="caption" color="mute" numberOfLines={1}>{isAr ? `تصميم ${d.designer_name}` : `by ${d.designer_name}`}</T>
        <Button size="sm" title={isAr ? "اطلبه وادعم المصمم" : "Order & support"} onPress={order} style={{ marginTop: 8 }} />
      </View>
    </View>
  );
}

/** Customer designs (thetpac.com/community): approved designs, ordered exactly as their designer made them. */
export default function Community() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const q = useQuery({ queryKey: ["community"], staleTime: 5 * 60_000, queryFn: () => rpcPublic<Design[]>("community.list") });
  const visible = useVisible();
  const list = (q.data ?? []).filter((d) => visible("community", d.id, authorKey("community", d.designer_name)));
  const col = (width - 16 * 2 - 12) / 2;
  if (q.isError) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title={isAr ? "تصاميم الزبائن" : "Customer designs"} /><ErrorState onRetry={() => void q.refetch()} /></View>;
  const box = (title: string, body: string) => (
    <View style={{ borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(255,255,255,0.05)", borderRadius: radius.lg, padding: 14, gap: 6 }}>
      <T v="label" style={{ color: c.amber }}>{title}</T>
      <T v="small" style={{ color: "rgba(255,255,255,0.8)", lineHeight: 22 }}>{body}</T>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={isAr ? "تصاميم الزبائن" : "Customer designs"} />
      <FlatList
        testID="community"
        data={list}
        keyExtractor={(d) => d.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{ gap: 12, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
            <View style={{ backgroundColor: c.bar, marginHorizontal: 16, borderRadius: radius.xl, padding: 20, gap: 12 }}>
              <T v="caption" style={{ color: c.amber }}>{isAr ? "من صنع زبائننا" : "Made by our customers"}</T>
              <T v="display" style={{ color: "#FFF" }}>{isAr ? "تصاميم الزبائن" : "Customer designs"}</T>
              <T v="small" style={{ color: "rgba(255,255,255,0.7)" }}>{isAr ? "تصاميم صمّمها ناس مثلك بالاستوديو ونشروها. كل قطعة تطلبها توصلك مثل ما صمّمها صاحبها بالضبط — وهو ياخذ مكافأة على كل بيعة." : "Made in our studio by people like you. Every piece arrives exactly as its designer made it — and they get a reward for every sale."}</T>
              {box(isAr ? "إذا تصمّم 🎨" : "If you design 🎨", isAr ? "فكرتك تستاهل تنلبس. ارفع تصميمك، وخلّي الناس تلبسه بكل العراق، واكسب مكافأة على كل قطعة تنباع منه — بدون ما تطبع أو توصّل شي، إحنا نتكفل بكلشي." : "Your idea deserves to be worn. Publish it, let people across Iraq wear it, and earn a reward for every piece sold — we print and deliver, you just create.")}
              <Button kind="amber" icon={Sparkles} title={isAr ? "صمّم مالتك وانشره" : "Design yours and share it"} onPress={() => router.push("/community/new")} />
              {box(isAr ? "إذا تشتري 💚" : "If you shop 💚", isAr ? "لما تطلب من هنا، أنت مو بس تاخذ قطعة مميزة ما موجودة بمكان ثاني — أنت تدعم مبدع عراقي يكمل ويصمّم أكثر. كل طلب يفرق وياه." : "Ordering here gets you a one-of-a-kind piece — and backs a local creator so they keep designing. Every order makes a difference.")}
            </View>
            {q.isLoading ? <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16 }}><Skeleton h={col * 1.5} w={col} r={radius.lg} /><Skeleton h={col * 1.5} w={col} r={radius.lg} /></View> : null}
          </View>
        }
        ListEmptyComponent={q.isLoading ? undefined : <Empty icon={Sparkles} title={isAr ? "قريباً — أول التصاميم بالطريق" : "Coming soon"} body={isAr ? "كون أول واحد: صمّم مالتك وانشره." : "Be the first: design yours and publish it."} />}
        renderItem={({ item }) => <Card d={item} width={col} />}
      />
    </View>
  );
}
