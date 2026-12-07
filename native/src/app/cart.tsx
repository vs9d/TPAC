import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ShoppingBag, Truck, ShieldCheck } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { lineKey } from "@/lib/cart";
import { useQuote } from "@/lib/use-quote";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { CartLineRow } from "@/components/cart/line";
import { OrderSummary } from "@/components/cart/summary";
import { DiscountInput } from "@/components/cart/discount";
import { OfflineBar } from "@/components/state";

/** The bag: lines, coupon and totals worked out by the server. */
export default function Cart() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t } = useI18n();
  const { quote, loading, lines, hydrated, error } = useQuote();
  const qmap = new Map((quote?.lines ?? []).map((l) => [lineKey(l), l]));
  const blocking = quote?.lines.some((l) => l.error) || quote?.errors.some((e) => e.code === "min_order_total");

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.cart.title} cart={false} />
      <OfflineBar />
      {!hydrated ? (
        <View style={{ padding: 16, gap: 12 }}>{[0, 1].map((i) => <Skeleton key={i} h={130} r={22} />)}</View>
      ) : !lines.length ? (
        <Empty icon={ShoppingBag} title={t.cart.empty} body={t.cart.emptyBody} action={t.common.shopNow} onAction={() => router.replace("/shop")} />
      ) : (
        <>
          <ScrollView testID="cart" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 200 + insets.bottom }}>
            {blocking ? <View style={[s.alert, { backgroundColor: c.dangerSoft }]}><T v="small" color="danger">{t.cart.issues}</T></View> : null}
            {lines.map((l) => <CartLineRow key={lineKey(l)} line={l} quoted={qmap.get(lineKey(l))} />)}
            <View style={[s.box, { backgroundColor: c.bone }]}>
              <DiscountInput quote={quote} />
              <OrderSummary quote={quote} showDelivery={false} loading={loading} />
              {error && !quote ? <T v="small" color="danger">{t.app.errorBody}</T> : null}
            </View>
            <View style={{ gap: 8, paddingHorizontal: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Truck size={16} color={c.mute} /><T v="small" color="mute">{t.footer.cod}</T></View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ShieldCheck size={16} color={c.mute} /><T v="small" color="mute">{t.footer.returns}</T></View>
            </View>
          </ScrollView>
          <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: c.bg, borderColor: c.line }]}>
            <Button testID="go-checkout" title={t.cart.checkout} size="lg" disabled={!!blocking || !quote} onPress={() => router.push("/checkout")} full haptic />
            <Button kind="ghost" size="sm" title={t.cart.continueShopping} onPress={() => router.replace("/shop")} />
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  alert: { borderRadius: radius.md, padding: 12 },
  box: { borderRadius: radius.xl, padding: 18, gap: 18, marginTop: 8 },
  bar: { position: "absolute", start: 0, end: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, gap: 4, borderTopWidth: StyleSheet.hairlineWidth },
});
