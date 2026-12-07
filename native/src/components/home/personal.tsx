import { StyleSheet, View, ScrollView } from "react-native";
import { router, type Href } from "expo-router";
import { Brush, Building2, Sparkles, Truck, Ruler, Users } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { useRecent } from "@/lib/recent";
import { useCatalog } from "@/lib/queries";
import type { ProductCard as Card } from "@/types/api";
import { T } from "../ui/text";
import { Pressy } from "../ui/pressy";
import { ProductRail } from "./sections";

/** Round shortcuts under the search bar: the places people go most, one tap away. */
export function QuickLinks() {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const items: { key: string; icon: typeof Brush; label: string; to: Href; tint: string; bg: string }[] = [
    { key: "design", icon: Brush, label: isAr ? "صمّم" : "Design", to: "/design", tint: "#1A1206", bg: c.amber },
    { key: "creators", icon: Sparkles, label: isAr ? "المبدعين" : "Creators", to: "/creators", tint: c.pineDeep, bg: c.pineSoft },
    { key: "group", icon: Users, label: isAr ? "طلب جماعي" : "Group order", to: "/group", tint: c.pineDeep, bg: c.pineSoft },
    { key: "bulk", icon: Building2, label: isAr ? "جامعات وشركات" : "Universities", to: "/bulk", tint: c.pineDeep, bg: c.pineSoft },
    { key: "size", icon: Ruler, label: isAr ? "مقاسي" : "My size", to: "/size-finder", tint: c.pineDeep, bg: c.pineSoft },
    { key: "track", icon: Truck, label: isAr ? "تتبّع طلب" : "Track order", to: "/track", tint: c.pineDeep, bg: c.pineSoft },
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }} testID="home-quick">
      {items.map(({ key, icon: Icon, label, to, tint, bg }) => (
        <Pressy key={key} testID={`quick-${key}`} accessibilityLabel={label} onPress={() => router.push(to)} style={s.quick}>
          <View style={[s.circle, { backgroundColor: bg }]}>
            <Icon size={24} color={tint} strokeWidth={2} />
          </View>
          <T v="caption" center numberOfLines={1} style={{ fontSize: 11.5 }}>{label}</T>
        </Pressy>
      ))}
    </ScrollView>
  );
}

/** Products this phone opened lately. */
export function RecentRail() {
  const { isAr } = useI18n();
  const items = useRecent((s) => s.items);
  if (items.length < 2) return null;
  return <ProductRail testID="home-recent" title={isAr ? "شاهدتها مؤخراً" : "Recently viewed"} items={items as Card[]} />;
}

/** More from the category of the last product opened, minus what was already seen. */
export function RecommendedRail() {
  const { isAr } = useI18n();
  const recent = useRecent((s) => s.items);
  const category = recent.find((r) => r.category_slug)?.category_slug ?? undefined;
  const q = useCatalog({ category, sort: "popular" }, !!category);
  const seen = new Set(recent.map((r) => r.id));
  const items = (q.data?.pages[0]?.items ?? []).filter((p) => !seen.has(p.id)).slice(0, 10);
  if (!category || items.length < 2) return null;
  return <ProductRail testID="home-recommended" title={isAr ? "مقترحة إلك" : "Picked for you"} subtitle={isAr ? "على ذوق آخر قطع شفتها" : "Based on what you looked at"} items={items} onMore={() => router.push({ pathname: "/shop", params: { category } })} />;
}

/** Limited pieces and real markdowns (a compare-at price above the price), when there are any. */
export function DropsRails() {
  const { isAr } = useI18n();
  const limited = useCatalog({ limited: true, sort: "newest" });
  const latest = useCatalog({ sort: "newest" });
  const lim = limited.data?.pages[0]?.items ?? [];
  const sale = (latest.data?.pages.flatMap((p) => p.items) ?? []).filter((p) => p.compare_at_price && p.compare_at_price > p.price);
  return (
    <>
      {lim.length >= 2 ? <ProductRail testID="home-limited" title={isAr ? "إصدارات محدودة" : "Limited drops"} subtitle={isAr ? "كمية محدودة، ما تتكرر" : "Small runs that won't come back"} items={lim} onMore={() => router.push({ pathname: "/shop", params: { limited: "1" } })} /> : null}
      {sale.length >= 2 ? <ProductRail testID="home-offers" title={isAr ? "عروض" : "Offers"} items={sale} /> : null}
    </>
  );
}

const s = StyleSheet.create({
  quick: { width: 76, alignItems: "center", gap: 6, paddingVertical: 4 },
  circle: { width: 60, height: 60, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
});
