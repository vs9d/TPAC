import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import Animated, { FadeInDown } from "react-native-reanimated";
import { governorateName } from "@site/iraq";
import { isOrderStatus } from "@site/order-status";
import { rpc, form, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusTimeline } from "@/components/order/timeline";

interface TrackResult {
  order_number: string; status: string; created_at: string; delivery_method: string; governorate: string; city: string; total: number;
  items: { name_ar: string; name_en: string; quantity: number; size_code: string | null }[];
  history: { status: string; at: string }[];
}

/** Track an order with its number + phone (guests too) — the same track_order() check as the website. */
export default function Track() {
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const params = useLocalSearchParams<{ order?: string }>();
  const [num, setNum] = useState(params.order && /^TP\d+$/i.test(params.order) ? params.order.toUpperCase() : "");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<TrackResult | null>(null);
  const phoneRef = useRef<import("react-native").TextInputInstance>(null);
  useEffect(() => {
    if (num) setTimeout(() => phoneRef.current?.focus(), 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (!num.trim() || !phone.trim()) return setError(t.track.notFound);
    setBusy(true);
    setError(null);
    try {
      const r = await rpc<{ ok: true; order: TrackResult } | { ok: false; error: string }>("forms.trackOrder", null, form({ order_number: num.trim().toUpperCase(), phone }));
      if (r.ok) setOrder(r.order);
      else {
        setOrder(null);
        setError(r.error === "rate_limited" ? t.checkout.errors.rate_limited : t.track.notFound);
      }
    } catch (e) {
      setError(e instanceof ApiError && e.code === "offline" ? t.app.offline : t.app.errorBody);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.track.title} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 60 }} testID="track-screen">
          <T color="mute">{t.track.body}</T>
          <Input testID="track-order" label={t.track.orderNumber} value={num} onChangeText={(v) => setNum(v.toUpperCase())} placeholder={t.track.orderNumberHint} autoCapitalize="characters" autoCorrect={false} ltr returnKeyType="next" onSubmitEditing={() => phoneRef.current?.focus()} />
          <Input ref={phoneRef} testID="track-phone" label={t.track.phone} value={phone} onChangeText={setPhone} placeholder="07xx xxx xxxx" keyboardType="phone-pad" autoComplete="tel" ltr returnKeyType="search" onSubmitEditing={submit} />
          <Button testID="track-submit" title={t.track.submit} onPress={submit} loading={busy} full size="lg" />
          {error ? <View style={[s.alert, { backgroundColor: c.dangerSoft }]}><T v="label" color="danger">{error}</T></View> : null}
          {order ? (
            <Animated.View entering={FadeInDown} style={{ gap: 16 }}>
              <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
                <T v="caption" color="mute">{t.track.currentStatus}</T>
                <T v="display" testID="track-status">{t.status[order.status]}</T>
                <View style={{ gap: 8, marginTop: 8 }}>
                  <Row k={t.checkout.orderNumber} v={order.order_number} ltr />
                  <Row k={t.account.placedOn} v={formatDate(order.created_at, locale)} />
                  <Row k={t.checkout.governorate} v={`${governorateName(order.governorate, locale)} — ${order.city}`} />
                  <Row k={t.common.total} v={formatIQD(order.total, locale)} bold />
                </View>
                <View style={[s.items, { borderColor: c.line }]}>
                  {order.items.map((it, i) => (
                    <View key={i} style={s.item}>
                      <T v="small" style={{ flex: 1 }}>{locale === "ar" ? it.name_ar : it.name_en}{it.size_code ? <T v="small" color="mute"> · {it.size_code}</T> : null}</T>
                      <T v="small" color="mute">×{it.quantity}</T>
                    </View>
                  ))}
                </View>
              </View>
              <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
                <T v="caption" color="mute" style={{ marginBottom: 12 }}>{t.track.timeline}</T>
                {isOrderStatus(order.status) ? <StatusTimeline status={order.status} history={order.history} /> : null}
              </View>
            </Animated.View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Row({ k, v, ltr, bold }: { k: string; v: string; ltr?: boolean; bold?: boolean }) {
  return (
    <View style={s.kv}>
      <T v="small" color="mute">{k}</T>
      <T v={bold ? "label" : "small"} style={ltr ? { writingDirection: "ltr" } : undefined}>{v}</T>
    </View>
  );
}

const s = StyleSheet.create({
  alert: { borderRadius: radius.md, padding: 14 },
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  kv: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  items: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 14, paddingTop: 12, gap: 6 },
  item: { flexDirection: "row", gap: 12 },
});
