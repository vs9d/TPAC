import { useEffect } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import Animated, { ZoomIn, FadeInDown } from "react-native-reanimated";
import { CheckCircle2, Clock, XCircle, Star } from "lucide-react-native";
import { rpc, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { useCart } from "@/lib/cart";
import { useSession } from "@/lib/session";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useState } from "react";

interface Placed { order_number: string; payment: "none" | "pending" | "paid" | "failed" | null; cancelled: boolean; clubPoints: number }

/** After placing an order: same states as thetpac.com/checkout/success (paid / awaiting payment / failed). */
export default function Success() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const { order } = useLocalSearchParams<{ order?: string }>();
  const valid = !!order && /^TP\d{4,10}$/.test(order);
  const signedIn = useSession((s) => !!s.me);
  const clear = useCart((s) => s.clear);
  const [paying, setPaying] = useState(false);
  const q = useQuery({ queryKey: ["placed", order], enabled: valid, queryFn: () => rpc<Placed | null>("app.orderPlaced", order), gcTime: 0 });
  const p = q.data;
  // the payment went through: the bag can be emptied now (cash orders were emptied at checkout)
  useEffect(() => {
    if (p?.payment === "paid") clear();
  }, [p?.payment, clear]);

  const pay = async () => {
    setPaying(true);
    try {
      const r = await rpc<{ ok: boolean; url?: string | null; error?: string }>("app.payOrder", order);
      if (r.ok && r.url) await WebBrowser.openBrowserAsync(r.url, { dismissButtonStyle: "done" }).catch(() => undefined);
      else if (!r.ok) toast.error(r.error === "rate_limited" ? (isAr ? "محاولات كثيرة، انتظر قليلاً." : "Too many attempts, please wait a moment.") : (isAr ? "تعذّر فتح صفحة الدفع، حاول مرة ثانية." : "Couldn't open the payment page, please try again."));
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === "offline" ? t.app.offline : t.app.errorBody);
    } finally {
      setPaying(false);
      void q.refetch();
    }
  };

  const pending = p?.payment === "pending" && !p.cancelled;
  const failed = p?.payment === "failed" || (p?.payment === "pending" && p.cancelled);
  const Icon = failed ? XCircle : pending ? Clock : CheckCircle2;
  const tone = failed ? c.danger : pending ? c.mute : c.pine;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={[s.wrap, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 32 }]} testID="success">
      {q.isLoading ? (
        <View style={{ alignItems: "center", gap: 16, width: "100%" }}><Skeleton w={64} h={64} r={32} /><Skeleton w="70%" h={32} /><Skeleton w="85%" h={16} /></View>
      ) : (
        <>
          <Animated.View entering={ZoomIn.springify().damping(12)} style={[s.badge, { backgroundColor: failed ? c.dangerSoft : pending ? c.bone : c.pineSoft }]}>
            <Icon size={48} color={tone} strokeWidth={1.6} />
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(120)} style={{ alignItems: "center", gap: 10 }}>
            <T v="display" center>{failed ? (isAr ? "لم يكتمل الدفع" : "Payment not completed") : pending ? (isAr ? "طلبك بانتظار الدفع" : "Your order is awaiting payment") : t.checkout.successTitle}</T>
            {p?.payment === "paid" ? <View style={[s.pill, { backgroundColor: c.pineSoft }]}><T v="label" color="pine">{isAr ? "تم الدفع بنجاح ✓" : "Payment received ✓"}</T></View> : null}
            <T color="mute" center style={{ maxWidth: 340 }}>
              {failed
                ? isAr ? "ما وصلنا الدفع، فألغينا الطلب ورجّعنا القطع للمخزون. منتجاتك بعدها بالسلة — تكدر تطلب من جديد." : "We didn't receive the payment, so the order was cancelled. Your items are still in your bag — you can order again."
                : pending ? isAr ? "إذا دفعت توّك، انتظر لحظات وحدّث الصفحة. وإذا ما كملت الدفع تكدر تكمله الآن." : "If you just paid, wait a moment and refresh. If you didn't finish paying, you can complete it now."
                : t.checkout.successBody}
            </T>
          </Animated.View>
          {valid ? (
            <Animated.View entering={FadeInDown.delay(220)} style={[s.number, { borderColor: c.ink }]}>
              <T v="caption" color="mute" center>{t.checkout.orderNumber}</T>
              <T v="display" center testID="order-number" style={{ writingDirection: "ltr" }} selectable>{order}</T>
            </Animated.View>
          ) : null}
          {p && p.clubPoints > 0 && !pending && !failed ? (
            <Pressy onPress={() => router.push("/account/club")} style={[s.club, { backgroundColor: c.ink }]}>
              <Star size={22} color={c.amber} fill={c.amber} />
              <View style={{ flex: 1 }}>
                <T v="label" style={{ color: c.amber }}>{isAr ? `+${p.clubPoints} نقطة` : `+${p.clubPoints} points`}</T>
                <T v="small" style={{ color: c.bg, opacity: 0.8 }}>{isAr ? "تنضاف لنادي TPAC لمن يتسلم طلبك" : "Added to your TPAC Club when it's delivered"}</T>
              </View>
              <T v="label" style={{ color: c.bg }}>{isAr ? "النادي" : "Club"}</T>
            </Pressy>
          ) : null}
          <View style={s.actions}>
            {failed ? (
              <Button title={isAr ? "رجوع للسلة" : "Back to bag"} onPress={() => router.replace("/cart")} full size="lg" />
            ) : pending ? (
              <>
                <Button testID="pay-now" title={isAr ? "ادفع الآن" : "Pay now"} onPress={pay} loading={paying} full size="lg" />
                <Button title={isAr ? "تحديث" : "Refresh"} kind="outline" onPress={() => q.refetch()} full size="lg" />
              </>
            ) : (
              <>
                <Button testID="track" title={t.checkout.trackOrder} onPress={() => router.replace({ pathname: "/track", params: valid ? { order } : {} })} full size="lg" />
                {signedIn ? <Button title={t.account.orders} kind="soft" onPress={() => router.replace("/account/orders")} full size="lg" /> : null}
                <Button title={t.cart.continueShopping} kind="outline" onPress={() => router.replace("/shop")} full size="lg" />
              </>
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center", paddingHorizontal: 24, gap: 22, flexGrow: 1 },
  badge: { width: 96, height: 96, borderRadius: 48, alignItems: "center", justifyContent: "center" },
  pill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  number: { borderWidth: 1.5, borderRadius: radius.lg, paddingHorizontal: 28, paddingVertical: 14, gap: 2 },
  club: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.xl, width: "100%" },
  actions: { width: "100%", gap: 10, marginTop: 6 },
});
