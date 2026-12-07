import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { FileQuestion, MessageCircle } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";

interface Page { slug: string; title_ar: string; title_en: string; body_ar: string; body_en: string }
const OTHERS: [string, string, string][] = [["about", "قصة TPAC", "About TPAC"], ["shipping", "الشحن والتوصيل", "Shipping"], ["returns", "الاستبدال والإرجاع", "Returns"], ["faq", "الأسئلة الشائعة", "FAQ"], ["privacy", "الخصوصية", "Privacy"], ["terms", "الشروط", "Terms"]];

/** Info pages (thetpac.com/pages/…): the same text the admin edits for the website. */
export default function InfoPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const q = useQuery({ queryKey: ["page", slug], staleTime: 30 * 60_000, queryFn: () => rpcPublic<Page | null>("app.page", String(slug)) });
  const p = q.data;
  const title = p ? (isAr ? p.title_ar : p.title_en) : "";
  const body = p ? (isAr ? p.body_ar : p.body_en) : "";
  // "Q?\nA" blocks become cards on the FAQ page; elsewhere, paragraphs
  const blocks = body.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={title} cart={false} />
      {q.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={36} w="60%" /><Skeleton h={120} r={radius.lg} /><Skeleton h={120} r={radius.lg} /></View>
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !p ? (
        <Empty icon={FileQuestion} title={isAr ? "الصفحة غير موجودة" : "Page not found"} action={isAr ? "الرئيسية" : "Home"} onAction={() => router.replace("/")} />
      ) : (
        <ScrollView testID={`page-${slug}`} contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: insets.bottom + 40 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
          <Animated.View entering={FadeInDown}><T v="display">{title}</T></Animated.View>
          {blocks.map((b, i) => {
            const [first, ...rest] = b.split("\n");
            const isQ = slug === "faq" && rest.length > 0 && /[?؟]$/.test(first!.trim());
            return isQ ? (
              <View key={i} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 6 }}>
                <T v="label">{first}</T>
                <T v="small" style={{ opacity: 0.85 }}>{rest.join("\n")}</T>
              </View>
            ) : (
              <T key={i} style={{ lineHeight: 28, opacity: 0.9 }}>{b}</T>
            );
          })}
          <View style={{ backgroundColor: c.bone, borderRadius: radius.lg, padding: 16, gap: 10, marginTop: 8 }}>
            <T v="label">{isAr ? "عندك سؤال ثاني؟" : "Another question?"}</T>
            <Button size="sm" icon={MessageCircle} title={isAr ? "تواصل معنا" : "Contact us"} onPress={() => router.push("/contact")} style={{ alignSelf: "flex-start" }} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {OTHERS.filter(([s]) => s !== slug).map(([s, ar, en]) => (
              <Pressy key={s} onPress={() => router.replace(`/pages/${s}`)} style={{ borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 14, height: 38, justifyContent: "center" }}><T v="small">{isAr ? ar : en}</T></Pressy>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
