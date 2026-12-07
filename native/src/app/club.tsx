import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Gift, ShoppingBag, Sparkles, Ticket, Truck, type LucideIcon } from "lucide-react-native";
import { rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { TierBadge, type Tier } from "@/components/club/tier-badge";

interface Info { enabled: boolean; points_per_1000: number; point_value: number; welcome_bonus: number; tiers: Tier[] }

/** TPAC Club (thetpac.com/club): how points work and the tiers; members jump to their points. */
export default function ClubLanding() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const me = useSession((s) => s.me);
  const q = useQuery({ queryKey: ["club-info"], staleTime: 30 * 60_000, queryFn: () => rpcPublic<Info>("app.clubInfo") });
  const s = q.data;
  const money = (n: number) => formatIQD(n, locale);
  if (q.isLoading) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title="TPAC Club" /><View style={{ padding: 16, gap: 12 }}><Skeleton h={220} r={radius.xl} /><Skeleton h={120} r={radius.lg} /></View></View>;
  if (q.isError || !s) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title="TPAC Club" /><ErrorState onRetry={() => void q.refetch()} /></View>;
  if (!s.enabled) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title="TPAC Club" /><Empty icon={Gift} title={isAr ? "النادي متوقف حالياً" : "The club is paused right now"} /></View>;
  const back = Math.round((s.points_per_1000 * s.point_value) / 10);
  const steps: [LucideIcon, string, string][] = [
    [ShoppingBag, isAr ? "اطلب" : "Order", isAr ? `كل ١٬٠٠٠ د.ع = ${s.points_per_1000} نقطة، تنضاف لمن يتسلم طلبك.` : `Every 1,000 IQD = ${s.points_per_1000} point, added when your order is delivered.`],
    [Ticket, isAr ? "حوّل" : "Redeem", isAr ? `كل نقطة تساوي ${money(s.point_value)} — حوّلها لكوبون خصم بضغطة.` : `Each point is worth ${money(s.point_value)} — turn them into a discount code in one tap.`],
    [Sparkles, isAr ? "ارتقِ" : "Level up", isAr ? "كل ما تشتري أكثر بالسنة يرتفع مستواك وتكسب نقاط أكثر." : "Spend more in a year, climb a tier, earn more per order."],
    [Gift, isAr ? "هدية الانضمام" : "Welcome gift", isAr ? `${s.welcome_bonus} نقطة هدية أول ما تفتح صفحة النادي بحسابك.` : `${s.welcome_bonus} points as soon as you open the club in your account.`],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title="TPAC Club" />
      <ScrollView testID="club" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
        <Animated.View entering={FadeInDown} style={{ backgroundColor: c.bar, borderRadius: radius.xl, padding: 22, gap: 10 }}>
          <T v="caption" style={{ color: c.amber }}>TPAC Club</T>
          <T v="hero" style={{ color: "#FFF" }}>{isAr ? "كل طلب يرجعلك" : "Every order pays you back"}</T>
          <T style={{ color: "rgba(255,255,255,0.75)" }}>{isAr ? `اجمع نقاط من كل قطعة (~${back}٪ ترجعلك)، حوّلها لخصم، ووصل للذهبي وخذ توصيل مجاني كل شهر.` : `Earn points on every piece (~${back}% back), turn them into discounts, reach Gold for free delivery every month.`}</T>
          {me ? (
            <Button testID="club-mine" kind="amber" size="lg" title={isAr ? "شوف نقاطك" : "See your points"} onPress={() => router.push("/account/club")} style={{ marginTop: 6 }} />
          ) : (
            <View style={{ gap: 10, marginTop: 6 }}>
              <Button kind="amber" size="lg" title={isAr ? "انضم مجاناً" : "Join free"} onPress={() => router.push({ pathname: "/account/register", params: { next: "/account/club" } })} />
              <Button kind="soft" title={isAr ? "عندي حساب" : "I have an account"} onPress={() => router.push({ pathname: "/account/login", params: { next: "/account/club" } })} />
            </View>
          )}
        </Animated.View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {steps.map(([I, t, d], i) => (
            <Animated.View key={t} entering={FadeInDown.delay(60 * (i + 1))} style={{ width: "48.5%", backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 14, gap: 6 }}>
              <I size={24} color={c.pine} />
              <T v="label">{t}</T>
              <T v="caption" color="mute">{d}</T>
            </Animated.View>
          ))}
        </View>
        <T v="title" style={{ marginTop: 6 }}>{isAr ? "المستويات" : "Tiers"}</T>
        {s.tiers.map((t) => (
          <View key={t.key} style={{ backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, padding: 16, gap: 8 }}>
            <TierBadge tier={t} />
            <T v="small">{t.min_spend ? (isAr ? `من ${money(t.min_spend)} مشتريات خلال سنة` : `From ${money(t.min_spend)} spent in a year`) : (isAr ? "من أول ما تسجّل" : "From the moment you sign up")}</T>
            <T v="small"><T v="label">{`×${t.multiplier} ${isAr ? "نقاط" : "points"}`}</T> — {isAr ? `${s.points_per_1000 * t.multiplier} نقطة لكل ١٬٠٠٠ د.ع` : `${s.points_per_1000 * t.multiplier} per 1,000 IQD`}</T>
            {t.free_delivery_monthly ? <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Truck size={16} color={c.pine} /><T v="small">{isAr ? "كوبون توصيل مجاني كل شهر" : "A free-delivery code every month"}</T></View> : null}
          </View>
        ))}
        <T v="caption" color="mute">{isAr ? "النقاط تنضاف بعد تسليم الطلب، وتنشال إذا انلغى. المستوى يتحسب من مشترياتك المسلّمة خلال آخر ١٢ شهر." : "Points are added after delivery and removed if an order is cancelled. Your tier counts delivered orders in the last 12 months."}</T>
      </ScrollView>
    </View>
  );
}
