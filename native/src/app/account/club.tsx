import { useState } from "react";
import { Alert as RNAlert, Platform, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Check, Copy, Crown, Medal, Star, Truck } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { formatDate, formatIQD, formatNumber } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Pressy } from "@/components/ui/pressy";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";

interface Tier { key: string; name_ar: string; name_en: string; min_spend: number; multiplier: number; free_delivery_monthly: boolean }
interface Club {
  enabled: boolean;
  settings: { points_per_1000: number; point_value: number; redeem_options: number[]; coupon_days: number; tiers: Tier[] };
  member: {
    balance: number; pending: number; spend12m: number; tier: Tier; next: Tier | null; toNext: number; freeDeliveryThisMonth: boolean;
    ledger: { id: string; kind: string; points: number; order_number: string | null; note: string | null; created_at: string }[];
    coupons: { code: string; type: string; value: number; ends_at: string | null; used: boolean; expired: boolean }[];
  };
}
const KIND: Record<string, [string, string]> = { earn: ["من طلب", "Order"], reverse: ["طلب ملغي", "Order cancelled"], redeem: ["كوبون", "Coupon"], bonus: ["هدية", "Bonus"], adjust: ["تعديل", "Adjustment"] };
const ERR: Record<string, [string, string]> = {
  insufficient_points: ["نقاطك ما تكفي لهذا الكوبون", "Not enough points for this code"],
  already_claimed: ["أخذت كوبون التوصيل المجاني لهالشهر", "You already have this month's free delivery"],
  not_eligible: ["هذي الميزة للمستوى الذهبي", "This perk is for Gold members"],
  rate_limited: ["محاولات كثيرة — جرّب بعد شوي", "Too many tries — try again shortly"],
};
const TIER_COLORS: Record<string, [string, string, string]> = { bronze: ["#b87333", "#7a4a1f", "#fff"], silver: ["#d9dde3", "#8e96a3", "#0F1513"], gold: ["#f5d77a", "#c9932b", "#0F1513"] };

function TierBadge({ tier, small }: { tier: Tier; small?: boolean }) {
  const { locale } = useI18n();
  const [a, b, fg] = TIER_COLORS[tier.key] ?? ["#EEE", "#DDD", "#0F1513"];
  const I = tier.key === "gold" ? Crown : tier.key === "silver" ? Medal : Star;
  return (
    <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: small ? 10 : 14, paddingVertical: small ? 4 : 7, alignSelf: "flex-start" }}>
      <I size={small ? 14 : 17} color={fg} />
      <T v={small ? "caption" : "label"} style={{ color: fg }}>{locale === "ar" ? tier.name_ar : tier.name_en}</T>
    </LinearGradient>
  );
}

function CopyCode({ code }: { code: string }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <Pressy accessibilityLabel={isAr ? `انسخ الكود ${code}` : `Copy code ${code}`} onPress={() => { void Clipboard.setStringAsync(code); void Haptics.selectionAsync().catch(() => undefined); setDone(true); setTimeout(() => setDone(false), 1800); }} style={[s.copy, { borderColor: c.ink, backgroundColor: c.surface }]}>
      {done ? <Check size={16} color={c.pine} /> : <Copy size={16} color={c.ink} />}
      <T v="label" style={{ writingDirection: "ltr", letterSpacing: 1 }}>{code}</T>
    </Pressy>
  );
}

const ask = (msg: string) => new Promise<boolean>((resolve) => {
  if (Platform.OS === "web") return resolve(!!globalThis.confirm?.(msg));
  RNAlert.alert(msg, undefined, [{ text: "✕", style: "cancel", onPress: () => resolve(false) }, { text: "✓", onPress: () => resolve(true) }]);
});

/** TPAC Club (thetpac.com/account/club): balance, tier progress, points → codes, codes, history. */
export default function ClubScreen() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["club", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<Club | null>("app.club") });
  const [busy, setBusy] = useState<number | "free" | null>(null);
  const [made, setMade] = useState<{ code: string; value: number | null } | null>(null);
  const money = (n: number) => formatIQD(n, locale);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const d = q.data;

  const redeem = async (p: number) => {
    if (!d) return;
    if (!(await ask(tr(`تحوّل ${p} نقطة لكوبون ${money(p * d.settings.point_value)}؟`, `Turn ${p} points into a ${money(p * d.settings.point_value)} code?`)))) return;
    setBusy(p);
    const r = await rpc<{ ok: boolean; code?: string; value?: number; error?: string }>("club.redeemClubPoints", p).catch(() => ({ ok: false as const, error: "generic" }));
    setBusy(null);
    if (!r.ok || !r.code) return toast.error((ERR[r.error ?? ""] ?? ["ما صار — جرّب مرة ثانية", "Didn't work — try again"])[isAr ? 0 : 1]);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setMade({ code: r.code, value: r.value ?? p * d.settings.point_value });
    void q.refetch();
  };
  const claimFree = async () => {
    setBusy("free");
    const r = await rpc<{ ok: boolean; code?: string; error?: string }>("club.claimClubFreeDelivery").catch(() => ({ ok: false as const, error: "generic" }));
    setBusy(null);
    if (!r.ok || !r.code) return toast.error((ERR[r.error ?? ""] ?? ["ما صار — جرّب مرة ثانية", "Didn't work — try again"])[isAr ? 0 : 1]);
    setMade({ code: r.code, value: null });
    void q.refetch();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("نادي TPAC", "TPAC Club")} />
      {q.isLoading || (!d && !q.isError && !!me) ? (
        <View style={{ padding: 16, gap: 14 }}><Skeleton h={200} r={radius.xl} /><Skeleton h={140} r={radius.xl} /></View>
      ) : q.isError || !d ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !d.enabled ? (
        <View style={{ padding: 24 }}><T color="mute" center>{tr("نادي TPAC متوقف حالياً.", "TPAC Club is paused.")}</T></View>
      ) : (
        <ScrollView testID="club" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
          <Animated.View entering={FadeInDown} style={[s.hero, { backgroundColor: c.ink }]}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T v="caption" style={{ color: c.amber }}>{tr("نادي TPAC", "TPAC Club")}</T>
                <T v="hero" style={{ color: c.bg }} testID="club-balance">{formatNumber(d.member.balance, locale)}</T>
                <T v="small" style={{ color: c.bg, opacity: 0.7 }}>{tr(`نقطة · تساوي ${money(Math.max(0, d.member.balance) * d.settings.point_value)}`, `points · worth ${money(Math.max(0, d.member.balance) * d.settings.point_value)}`)}</T>
                {d.member.pending > 0 ? <T v="small" style={{ color: c.bg, opacity: 0.7, marginTop: 4 }}>{tr(`+${d.member.pending} نقطة جاية لمن تتسلم طلباتك`, `+${d.member.pending} points on the way when your orders are delivered`)}</T> : null}
              </View>
              <TierBadge tier={d.member.tier} />
            </View>
            <View style={[s.track, { backgroundColor: "rgba(251,250,247,0.15)" }]}>
              <View style={[s.fill, { backgroundColor: c.amber, width: `${d.member.next ? Math.min(100, Math.round((d.member.spend12m / d.member.next.min_spend) * 100)) : 100}%` }]} />
            </View>
            <T v="small" style={{ color: c.bg, opacity: 0.85 }}>
              {d.member.next
                ? tr(`باقيلك ${money(d.member.toNext)} مشتريات وتصير ${d.member.next.name_ar} — نقاطك ×${d.member.next.multiplier}${d.member.next.free_delivery_monthly ? " وتوصيل مجاني كل شهر" : ""}`, `${money(d.member.toNext)} more and you're ${d.member.next.name_en} — ×${d.member.next.multiplier} points${d.member.next.free_delivery_monthly ? " and free delivery every month" : ""}`)
                : tr("وصلت لأعلى مستوى 👑", "You're at the top tier 👑")}
            </T>
          </Animated.View>

          <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
            <T v="h3">{tr("حوّل نقاطك لكوبون خصم", "Turn points into a discount code")}</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {d.settings.redeem_options.map((p) => {
                const can = d.member.balance >= p;
                return (
                  <Pressy key={p} testID={`redeem-${p}`} disabled={!can || busy !== null} onPress={() => void redeem(p)} style={[s.opt, { borderColor: can ? c.pine : c.line, opacity: can ? 1 : 0.5 }]}>
                    <T v="label" center>{money(p * d.settings.point_value)}</T>
                    <T v="caption" color="mute" center>{busy === p ? "…" : `${p} ${tr("نقطة", "pts")}`}{!can ? tr(` · باقيلك ${p - d.member.balance}`, ` · ${p - d.member.balance} to go`) : ""}</T>
                  </Pressy>
                );
              })}
            </View>
            <T v="caption" color="mute">{tr(`الكوبون صالح ${d.settings.coupon_days} يوم ويستعمل مرة وحدة.`, `Codes are valid for ${d.settings.coupon_days} days and work once.`)}</T>
            {made ? (
              <View style={[s.made, { borderColor: c.pine, backgroundColor: c.pineSoft }]}>
                <T v="label" style={{ flex: 1 }}>{made.value ? tr(`كوبونك بـ ${money(made.value)} جاهز 🎉`, `Your ${money(made.value)} code is ready 🎉`) : tr("كوبون التوصيل المجاني جاهز 🎉", "Free delivery code ready 🎉")}</T>
                <CopyCode code={made.code} />
              </View>
            ) : null}
            {d.member.tier.free_delivery_monthly ? (
              d.member.freeDeliveryThisMonth ? (
                <View style={[s.made, { backgroundColor: c.bone }]}><Truck size={18} color={c.pine} /><T v="small" style={{ flex: 1 }}>{tr("أخذت كوبون التوصيل المجاني لهالشهر — تلكاه بكوبوناتك.", "This month's free delivery is in your codes.")}</T></View>
              ) : (
                <View style={[s.made, { borderColor: c.amber, backgroundColor: c.amberSoft }]}>
                  <Truck size={20} color={c.ink} />
                  <T v="label" style={{ flex: 1 }}>{tr("توصيل مجاني لهالشهر 👑", "Free delivery this month 👑")}</T>
                  <Button title={tr("خذ الكوبون", "Get the code")} kind="amber" size="sm" loading={busy === "free"} onPress={() => void claimFree()} />
                </View>
              )
            ) : null}
          </View>

          {d.member.coupons.filter((x) => !x.used && !x.expired).length ? (
            <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
              <T v="h3">{tr("كوبوناتك", "Your codes")}</T>
              {d.member.coupons.filter((x) => !x.used && !x.expired).map((x) => (
                <View key={x.code} style={[s.made, { backgroundColor: c.bone }]}>
                  <View style={{ flex: 1 }}>
                    <T v="label">{x.type === "free_shipping" ? tr("توصيل مجاني", "Free delivery") : money(x.value)}</T>
                    {x.ends_at ? <T v="caption" color="mute">{tr("صالح لغاية", "Valid until")} {formatDate(x.ends_at, locale)}</T> : null}
                  </View>
                  <CopyCode code={x.code} />
                </View>
              ))}
              <T v="caption" color="mute">{tr("اكتب الكود بخانة «كود الخصم» بصفحة إتمام الطلب. كل كود يستعمل مرة وحدة.", "Enter the code in “Discount code” at checkout. Each code works once.")}</T>
            </View>
          ) : null}

          <View style={{ gap: 10 }}>
            {d.settings.tiers.map((tier) => (
              <View key={tier.key} style={[s.card, { backgroundColor: tier.key === d.member.tier.key ? c.pineSoft : c.surface, borderColor: tier.key === d.member.tier.key ? c.pine : c.line, gap: 6 }]}>
                <TierBadge tier={tier} small />
                <T v="small">{tier.min_spend ? tr(`من ${money(tier.min_spend)} مشتريات بالسنة`, `From ${money(tier.min_spend)} a year`) : tr("أول ما تسجّل", "As soon as you sign up")}</T>
                <T v="small">{tr(`${d.settings.points_per_1000 * tier.multiplier} نقطة لكل ١٬٠٠٠ د.ع`, `${d.settings.points_per_1000 * tier.multiplier} points per 1,000 IQD`)}</T>
                {tier.free_delivery_monthly ? <T v="small">{tr("🚚 توصيل مجاني كل شهر", "🚚 Free delivery every month")}</T> : null}
              </View>
            ))}
          </View>

          <View style={{ gap: 10 }}>
            <T v="h3">{tr("سجل النقاط", "Points history")}</T>
            {!d.member.ledger.length ? (
              <View style={[s.card, { backgroundColor: c.bone, borderColor: c.bone }]}><T v="small" color="mute">{tr("اطلب أول قطعة وتبدي تجمع نقاط من أول ما يتسلم طلبك.", "Order your first piece — points arrive when it's delivered.")}</T></View>
            ) : (
              <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line, paddingVertical: 4 }]}>
                {d.member.ledger.map((r, i) => (
                  <View key={r.id} style={[s.ledger, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
                    <View style={{ flex: 1 }}>
                      <T v="label">{(KIND[r.kind] ?? [r.kind, r.kind])[isAr ? 0 : 1]}{r.order_number ? <T v="small" color="mute"> · {r.order_number}</T> : null}{r.note === "welcome" ? <T v="small" color="mute"> · {tr("هدية الانضمام 🎉", "Welcome gift 🎉")}</T> : null}</T>
                      <T v="caption" color="mute">{formatDate(r.created_at, locale)}</T>
                    </View>
                    <T v="label" color={r.points > 0 ? "pine" : "mute"} style={{ writingDirection: "ltr" }}>{r.points > 0 ? "+" : ""}{r.points}</T>
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: 20, gap: 14 },
  track: { height: 10, borderRadius: 5, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 5 },
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 12 },
  opt: { flex: 1, borderWidth: 2, borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 6, gap: 2, minHeight: 64, justifyContent: "center" },
  made: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: "transparent", flexWrap: "wrap" },
  copy: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, height: 40 },
  ledger: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
});
