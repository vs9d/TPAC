import { useMemo, useState } from "react";
import { FlatList, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { ArrowLeft, ArrowRight, Images } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { CATEGORIES, CATEGORY_LABEL, type Category, type Client, type Project } from "@/lib/portfolio";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { LogoWall, ProjectCard } from "@/components/portfolio";

/** Our work (thetpac.com/portfolio): client logos and the projects made for them. */
export default function Portfolio() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const q = useQuery({ queryKey: ["portfolio"], staleTime: 10 * 60_000, queryFn: () => rpcPublic<{ clients: Client[]; projects: Project[] }>("portfolio.list") });
  const [cat, setCat] = useState<Category | null>(null);
  const projects = q.data?.projects ?? [];
  const used = useMemo(() => CATEGORIES.filter((k) => projects.some((p) => p.category === k)), [projects]);
  const shown = cat ? projects.filter((p) => p.category === cat) : projects;
  const Arrow = isAr ? ArrowLeft : ArrowRight;
  if (q.isError) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title={isAr ? "أعمالنا" : "Our work"} /><ErrorState onRetry={() => void q.refetch()} /></View>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={isAr ? "أعمالنا" : "Our work"} />
      <FlatList
        testID="portfolio"
        data={q.isLoading ? [] : shown}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ gap: 14, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}
        ListHeaderComponent={
          <View style={{ gap: 16 }}>
            <View style={{ backgroundColor: c.bar, marginHorizontal: 16, borderRadius: radius.xl, padding: 20, gap: 10 }}>
              <T v="caption" style={{ color: c.amber }}>{isAr ? "أعمالنا" : "Our work"}</T>
              <T v="display" style={{ color: "#FFF" }}>{isAr ? "جهات وثقت بـ TPAC" : "Trusted by"}</T>
              <T v="small" style={{ color: "rgba(255,255,255,0.7)" }}>{isAr ? "جامعات، كليات، شركات ومنظمات — جهّزنالهم هوديات وتيشيرتات بتصاميمهم." : "Universities, colleges, companies and organizations — hoodies and tees made with their designs."}</T>
              {q.isLoading ? <Skeleton h={90} r={radius.md} /> : q.data?.clients.length ? <View style={{ marginTop: 8 }}><LogoWall clients={q.data.clients} cols={3} dark /></View> : null}
            </View>
            {used.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                <Chip label={isAr ? "الكل" : "All"} active={!cat} onPress={() => setCat(null)} />
                {used.map((k) => <Chip key={k} label={isAr ? CATEGORY_LABEL[k].ar : CATEGORY_LABEL[k].en} active={cat === k} onPress={() => setCat(k)} />)}
              </ScrollView>
            ) : null}
            {q.isLoading ? <View style={{ paddingHorizontal: 16, gap: 14 }}><Skeleton h={280} r={radius.xl} /><Skeleton h={280} r={radius.xl} /></View> : null}
          </View>
        }
        renderItem={({ item }) => <View style={{ paddingHorizontal: 16 }}><ProjectCard p={item} /></View>}
        ListEmptyComponent={q.isLoading ? undefined : <Empty icon={Images} title={projects.length ? (isAr ? "ماكو مشاريع بهذا التصنيف بعد." : "No projects in this category yet.") : (isAr ? "صور المشاريع جاية قريباً." : "Project photos are coming soon.")} />}
        ListFooterComponent={
          <View style={{ margin: 16, backgroundColor: c.bone, borderRadius: radius.xl, padding: 22, gap: 10, alignItems: "center" }}>
            <T v="title" center>{isAr ? "تريد شغل مثلهم لجهتكم؟" : "Want the same for your team?"}</T>
            <T v="small" color="mute" center>{isAr ? "أرسل طلب عرض سعر وراح نتواصل وياك على الواتساب." : "Send a quotation request and we'll get back to you on WhatsApp."}</T>
            <Button size="lg" icon={Arrow} title={isAr ? "اطلب عرض سعر" : "Request a quotation"} onPress={() => router.push("/bulk")} />
          </View>
        }
      />
    </View>
  );
}
