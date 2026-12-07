import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { Search, Bell } from "lucide-react-native";
import { useNetInfo } from "@react-native-community/netinfo";
import { useHome } from "@/lib/queries";
import { useI18n, fmt } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useSession } from "@/lib/session";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton, ProductGridSkeleton } from "@/components/ui/skeleton";
import { IconButton } from "@/components/ui/icon-button";
import { CartButton } from "@/components/cart-button";
import { ErrorState, OfflineBar } from "@/components/state";
import { TAB_BAR_SPACE } from "@/components/tab-bar";
import { Hero } from "@/components/home/hero";
import { QuickLinks, RecentRail, RecommendedRail, DropsRails } from "@/components/home/personal";
import { Bulk, Categories, Collections, Creators, CustomDesign, Featured, Newsletter, ProductRail, Reviews, Social, Story } from "@/components/home/sections";

/** Home: the website's homepage sections, in the order and with the texts set in Admin → Homepage. */
export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { c, scheme } = useTheme();
  const { t, locale } = useI18n();
  const me = useSession((s) => s.me);
  const home = useHome();
  const net = useNetInfo();
  const d = home.data;
  const pick = (k: string, f: "title" | "subtitle") => (d?.sections[k] ? (d.sections[k][`${f}_${locale}` as "title_ar"] ?? null) : null);
  const first = me?.profile?.full_name?.split(" ")[0];

  const render = (key: string) => {
    if (!d) return null;
    switch (key) {
      case "hero":
        return <Hero key={key} banners={d.banners.hero} stats={d.reviews?.stats ?? null} />;
      case "categories":
        return <Categories key={key} items={d.categories} section={d.sections[key]} />;
      case "collections":
        return <Collections key={key} items={d.collections} />;
      case "new_arrivals":
        return <ProductRail key={key} testID="home-new" title={pick(key, "title") ?? t.home.newArrivals} subtitle={pick(key, "subtitle")} items={d.newArrivals} onMore={() => router.push({ pathname: "/shop", params: { new: "1" } })} />;
      case "best_sellers":
        return <ProductRail key={key} testID="home-best" title={pick(key, "title") ?? t.home.bestSellers} subtitle={pick(key, "subtitle")} items={d.bestSellers} onMore={() => router.push({ pathname: "/shop", params: { sort: "popular" } })} />;
      case "featured_collection":
        return <Featured key={key} collection={d.featured} items={d.featuredItems} section={d.sections[key]} />;
      case "creators":
        return <Creators key={key} items={d.creators.items} faces={d.creators.faces} />;
      case "custom_design":
        return <CustomDesign key={key} section={d.sections[key]} />;
      case "reviews":
        return d.reviews ? <Reviews key={key} stats={d.reviews.stats} items={d.reviews.items} /> : null;
      case "bulk":
        return <Bulk key={key} section={d.sections[key]} clients={d.clients} />;
      case "story":
        return <Story key={key} section={d.sections[key]} />;
      case "social":
        return <Social key={key} section={d.sections[key]} instagram={d.settings.social?.instagram} />;
      case "newsletter":
        return <Newsletter key={key} section={d.sections[key]} />;
      default:
        return null;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Image source={scheme === "dark" ? require("@/assets/logo-white.png") : require("@/assets/logo-black.png")} style={{ width: 78, height: 42, alignSelf: "flex-start" }} contentFit="contain" accessibilityLabel="TPAC" />
        </View>
        {me ? <IconButton icon={Bell} label={t.app.notifications} badge={me.unread} onPress={() => router.push("/account/notifications")} /> : null}
        <CartButton />
      </View>
      <OfflineBar />
      <ScrollView
        testID="home"
        contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + insets.bottom + 16 }}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={() => void home.refetch()} tintColor={c.pine} colors={[c.pine]} />}
      >
        <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 14, gap: 12 }}>
          <View>
            <T v="small" color="mute">{first ? fmt(t.app.greetingName, { name: first }) : t.app.greeting} 👋</T>
            <T v="display" style={{ fontSize: 24 }}>{t.meta.tagline}</T>
          </View>
          <Pressy testID="home-search" scale={0.98} onPress={() => router.push("/search")} style={[s.search, { backgroundColor: c.surface, borderColor: c.line }]} accessibilityLabel={t.common.search}>
            <Search size={19} color={c.mute} />
            <T v="body" color="mute" style={{ flex: 1 }}>{t.app.searchHint}</T>
          </Pressy>
        </View>
        <View style={{ paddingBottom: 14 }}><QuickLinks /></View>
        {d ? (
          // the admin's order, with the phone's own rails slotted in: what you looked at after the first block,
          // limited drops / offers after the new arrivals (or at the end)
          [
            ...d.order.flatMap((k, idx) => [
              render(k),
              idx === 0 ? <RecentRail key="recent" /> : null,
              idx === 0 ? <RecommendedRail key="recommended" /> : null,
              k === "new_arrivals" ? <DropsRails key="drops" /> : null,
            ]),
            d.order.includes("new_arrivals") ? null : <DropsRails key="drops-end" />,
          ]
        ) : home.isError ? (
          <ErrorState offline={net.isConnected === false} onRetry={() => void home.refetch()} />
        ) : (
          <View style={{ gap: 20 }}>
            <View style={{ paddingHorizontal: 16 }}><Skeleton h={420} r={28} /></View>
            <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16 }}>{[0, 1, 2].map((i) => <Skeleton key={i} w={128} h={168} r={22} />)}</View>
            <ProductGridSkeleton count={2} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 52, borderRadius: 26, paddingHorizontal: 18, borderWidth: 1 },
});
