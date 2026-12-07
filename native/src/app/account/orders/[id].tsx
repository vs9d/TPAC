import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw, Truck } from "lucide-react-native";
import { governorateName } from "@site/iraq";
import { formatIraqiPhone } from "@site/phone";
import { isOrderStatus } from "@site/order-status";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useCart } from "@/lib/cart";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { Linking, Share } from "react-native";
import { MessageCircle, Share2 as ShareIcon } from "lucide-react-native";
import { useMeta } from "@/lib/queries";
import { toast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/order/badge";
import { StatusTimeline } from "@/components/order/timeline";
import type { ResolvedOption } from "@/types/api";

interface Item { id: string; variant_id: string | null; custom_design_id: string | null; name_ar: string; name_en: string; size_code: string | null; color_name_ar: string | null; color_name_en: string | null; color_hex: string | null; quantity: number; line_total: number; options: ResolvedOption[] | null; image: string | null }
interface Detail {
  order: { id: string; order_number: string; status: string; created_at: string; customer_name: string; phone: string; governorate: string; city: string; address_line: string; delivery_method: "standard" | "express" | "pickup"; payment_method: "cod" | "online"; subtotal: number; discount_total: number; discount_code: string | null; delivery_fee: number; total: number };
  items: Item[];
  history: { status: string; at: string }[];
}
// a couple set's answers go back in the bag as they were (size_1 is the line's own size)
const answers = (o?: ResolvedOption[] | null) => (o?.length ? Object.fromEntries(o.filter((x) => x.key !== "size_1").map((x) => [x.key, x.value])) : undefined);

/** One order: items, totals, delivery details, timeline, reorder — like thetpac.com/account/orders/[id]. */
export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const me = useRequireUser();
  const add = useCart((s) => s.add);
  const q = useQuery({ queryKey: ["order", id], enabled: !!me && !!id, refetchOnMount: "always", queryFn: () => rpc<Detail | null>("app.order", id) });
  const d = q.data;
  const meta = useMeta();
  const wa = (meta.data?.contact.whatsapp ?? "").replace(/\D/g, "");
  const reorderable = d?.items.filter((i) => i.variant_id) ?? [];
  const reorder = () => {
    for (const it of reorderable) add({ variant_id: it.variant_id!, quantity: it.quantity, options: answers(it.options), snapshot: { name_ar: it.name_ar, name_en: it.name_en, image: it.image, size: it.size_code ?? undefined, color_hex: it.color_hex ?? undefined, options: it.options ?? undefined } });
    toast.success(t.account.reorderDone, { label: t.app.viewCart, onPress: () => router.push("/cart") });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.account.orderDetails} />
      {q.isLoading || (!d && !q.isError && !!me) ? (
        <View style={{ padding: 16, gap: 14 }}><Skeleton h={90} r={radius.lg} /><Skeleton h={200} r={radius.lg} /><Skeleton h={160} r={radius.lg} /></View>
      ) : !d ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView testID="order-detail" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
          <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line, gap: 8 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <T v="display" style={{ writingDirection: "ltr" }} selectable>{d.order.order_number}</T>
              <StatusBadge status={d.order.status} />
            </View>
            <T v="small" color="mute">{t.account.placedOn}: {formatDate(d.order.created_at, locale, true)}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              {reorderable.length ? <Button title={t.account.reorder} icon={RotateCcw} kind="outline" size="sm" onPress={reorder} /> : null}
              <Button testID="order-share" title={isAr ? "مشاركة الوصل" : "Share receipt"} icon={ShareIcon} kind="soft" size="sm" onPress={() => void Share.share({ message: receipt(d, locale) }).catch(() => undefined)} />
              {wa ? <Button testID="order-support" title={isAr ? "الدعم" : "Support"} icon={MessageCircle} kind="soft" size="sm" onPress={() => void Linking.openURL(`https://wa.me/${wa}?text=${encodeURIComponent(`${isAr ? "مرحباً، استفسار عن طلبي" : "Hi, a question about my order"} ${d.order.order_number}`)}`).catch(() => undefined)} /> : null}
            </View>
          </View>

          <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
            <T v="h3" style={{ marginBottom: 8 }}>{t.account.items}</T>
            {d.items.map((it) => (
              <View key={it.id} style={[s.item, { borderColor: c.line }]}>
                <Img src={it.image} style={[s.thumb, { backgroundColor: c.bone }]} contentFit="cover" />
                <View style={{ flex: 1, gap: 3 }}>
                  <T v="label">{loc(it as never, "name", locale)}</T>
                  <T v="caption" color="mute">{[it.size_code, isAr ? it.color_name_ar : it.color_name_en].filter(Boolean).join(" · ")} × {it.quantity}</T>
                  {it.options?.filter((o) => o.key !== "size_1").map((o) => <T key={o.key} v="caption" color="mute">{isAr ? o.label_ar : o.label_en}: {o.value}</T>)}
                </View>
                <T v="small">{formatIQD(it.line_total, locale)}</T>
              </View>
            ))}
            <View style={{ gap: 6, marginTop: 12 }}>
              <Line k={t.cart.subtotal} v={formatIQD(d.order.subtotal, locale)} />
              {d.order.discount_total > 0 ? <Line k={`${t.cart.discount}${d.order.discount_code ? ` (${d.order.discount_code})` : ""}`} v={`− ${formatIQD(d.order.discount_total, locale)}`} pine /> : null}
              <Line k={t.cart.delivery} v={d.order.delivery_fee ? formatIQD(d.order.delivery_fee, locale) : t.common.free} />
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 4 }} />
              <Line k={t.cart.total} v={formatIQD(d.order.total, locale)} bold />
            </View>
          </View>

          <View style={[s.card, { backgroundColor: c.bone, gap: 4 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}><Truck size={18} color={c.pine} /><T v="label">{d.order.customer_name}</T></View>
            <T v="small" style={{ writingDirection: "ltr", textAlign: isAr ? "right" : "left" }}>{formatIraqiPhone(d.order.phone)}</T>
            <T v="small">{governorateName(d.order.governorate, locale)} — {d.order.city}</T>
            <T v="small">{d.order.address_line}</T>
            <T v="caption" color="mute" style={{ marginTop: 6 }}>{t.checkout[d.order.delivery_method]} · {d.order.payment_method === "online" ? t.checkout.online : t.checkout.cod}</T>
          </View>

          <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
            <T v="h3" style={{ marginBottom: 14 }}>{t.track.timeline}</T>
            {isOrderStatus(d.order.status) ? <StatusTimeline status={d.order.status} history={d.history} /> : null}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

/** The order as plain text: a receipt to keep or send (no personal data beyond what the customer entered). */
function receipt(d: Detail, locale: "ar" | "en") {
  const ar = locale === "ar";
  const lines = d.items.map((it) => `• ${ar ? it.name_ar : it.name_en}${it.size_code ? ` (${it.size_code})` : ""} × ${it.quantity} — ${formatIQD(it.line_total, locale)}`);
  return [
    `TPAC STORE — ${ar ? "وصل الطلب" : "Order receipt"}`,
    `${ar ? "رقم الطلب" : "Order"}: ${d.order.order_number}`,
    `${ar ? "التاريخ" : "Date"}: ${formatDate(d.order.created_at, locale, true)}`,
    "",
    ...lines,
    "",
    `${ar ? "المجموع الفرعي" : "Subtotal"}: ${formatIQD(d.order.subtotal, locale)}`,
    d.order.discount_total > 0 ? `${ar ? "الخصم" : "Discount"}: − ${formatIQD(d.order.discount_total, locale)}` : "",
    `${ar ? "التوصيل" : "Delivery"}: ${formatIQD(d.order.delivery_fee, locale)}`,
    `${ar ? "الإجمالي" : "Total"}: ${formatIQD(d.order.total, locale)}`,
    `${ar ? "الدفع" : "Payment"}: ${d.order.payment_method === "online" ? (ar ? "إلكتروني" : "Online") : ar ? "عند الاستلام" : "Cash on delivery"}`,
    "",
    "thetpac.com",
  ].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n");
}

function Line({ k, v, bold, pine }: { k: string; v: string; bold?: boolean; pine?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <T v={bold ? "label" : "small"} color={pine ? "pine" : "ink"}>{k}</T>
      <T v={bold ? "label" : "small"} color={pine ? "pine" : "ink"}>{v}</T>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  item: { flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 60, height: 72, borderRadius: 12 },
});
