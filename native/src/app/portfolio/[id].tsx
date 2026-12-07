import { useState } from "react";
import { FlatList, Linking, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Camera, FileQuestion, X } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABEL, clientName, type Project } from "@/lib/portfolio";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { IconButton } from "@/components/ui/icon-button";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";

/** One project (thetpac.com/portfolio/[id]): swipeable photos, full-screen viewer, the client and the story. */
export default function ProjectPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const q = useQuery({ queryKey: ["project", id], queryFn: () => rpcPublic<Project | null>("portfolio.project", String(id)) });
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const p = q.data;
  if (q.isLoading) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><Skeleton h={width * 0.8} r={0} /><View style={{ padding: 16, gap: 10 }}><Skeleton h={30} w="70%" /><Skeleton h={80} /></View></View>;
  if (q.isError) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><ErrorState onRetry={() => void q.refetch()} /></View>;
  if (!p) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><Empty icon={FileQuestion} title={isAr ? "المشروع غير موجود" : "Project not found"} action={isAr ? "أعمالنا" : "Our work"} onAction={() => router.replace("/portfolio")} /></View>;
  const title = isAr ? p.title_ar : p.title_en ?? p.title_ar;
  const desc = isAr ? p.description_ar : p.description_en ?? p.description_ar;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={title} />
      <ScrollView testID="project" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {p.photos.length ? (
          <View>
            <FlatList
              data={p.photos}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(x, i) => x.url + i}
              onMomentumScrollEnd={(e) => setPage(Math.round(Math.abs(e.nativeEvent.contentOffset.x) / width))}
              renderItem={({ item, index }) => (
                <Pressy scale={1} onPress={() => setZoom(index)} accessibilityLabel={isAr ? "كبّر الصورة" : "Open photo"}>
                  <Img src={item.url} style={{ width, height: width * 0.85 }} />
                </Pressy>
              )}
            />
            {p.photos.length > 1 ? (
              <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 10 }}>
                {p.photos.map((_, i) => <View key={i} style={{ width: i === page ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? c.ink : c.stone }} />)}
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ padding: 16, gap: 12 }}>
          <T v="caption" color="pine">{isAr ? CATEGORY_LABEL[p.category]?.ar : CATEGORY_LABEL[p.category]?.en}{p.completed_on ? ` · ${formatDate(p.completed_on, locale)}` : ""}</T>
          <T v="display">{title}</T>
          {p.client ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 12 }}>
              {p.client.logo_url ? <Img src={p.client.logo_url} contentFit="contain" style={{ width: 60, height: 44, backgroundColor: "transparent" }} /> : null}
              <T v="label" style={{ flex: 1 }}>{clientName(p.client, isAr)}</T>
            </View>
          ) : null}
          {desc ? <T style={{ lineHeight: 28 }}>{desc}</T> : null}
          {p.instagram_url ? <Button kind="outline" icon={Camera} title={isAr ? "شوف الصور على إنستغرام" : "See the photos on Instagram"} onPress={() => void Linking.openURL(p.instagram_url!).catch(() => undefined)} /> : null}
          <View style={{ backgroundColor: c.bone, borderRadius: radius.xl, padding: 18, gap: 10, marginTop: 6 }}>
            <T v="h3">{isAr ? "تريد شغل مثله لجهتكم؟" : "Want the same for your team?"}</T>
            <Button title={isAr ? "اطلب عرض سعر" : "Request a quotation"} onPress={() => router.push("/bulk")} />
          </View>
        </View>
      </ScrollView>
      <Modal visible={zoom !== null} transparent animationType="fade" onRequestClose={() => setZoom(null)}>
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          <FlatList
            data={p.photos}
            horizontal
            pagingEnabled
            initialScrollIndex={zoom ?? 0}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(x, i) => x.url + i}
            renderItem={({ item }) => <Img src={item.url} contentFit="contain" style={{ width, height, backgroundColor: "#000" }} />}
          />
          <View style={[StyleSheet.absoluteFill, { pointerEvents: "box-none" }]}>
            <View style={{ position: "absolute", top: insets.top + 8, end: 12 }}>
              <IconButton icon={X} label={isAr ? "سكّر" : "Close"} onPress={() => setZoom(null)} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
