import { View } from "react-native";
import { useI18n, fmt } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import type { CartQuote } from "@/types/api";
import { T } from "../ui/text";

export function OrderSummary({ quote, showDelivery, loading }: { quote: CartQuote | null; showDelivery: boolean; loading?: boolean }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const row = (label: string, value: string, opts: { strong?: boolean; tone?: "pine" | "mute" } = {}) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <T v={opts.strong ? "h3" : "body"}>{label}</T>
      <T v={opts.strong ? "h3" : "body"} color={opts.tone ?? "ink"}>{value}</T>
    </View>
  );
  return (
    <View testID="order-summary" style={{ gap: 10, opacity: loading ? 0.6 : 1 }}>
      {row(t.cart.subtotal, quote ? formatIQD(quote.subtotal, locale) : "—")}
      {quote && quote.discount_total > 0 ? row(`${t.cart.discount}${quote.discount?.code ? ` (${quote.discount.code})` : ""}`, `− ${formatIQD(quote.discount_total, locale)}`, { tone: "pine" }) : null}
      {row(t.cart.delivery, showDelivery && quote?.delivery?.available ? (quote.delivery_fee === 0 ? t.common.free : formatIQD(quote.delivery_fee, locale)) : t.cart.deliveryCalculated, { tone: showDelivery && quote?.delivery?.available ? "ink" : "mute" } as never)}
      <View style={{ height: 1, backgroundColor: c.line, marginVertical: 2 }} />
      {row(t.cart.total, quote ? formatIQD(showDelivery ? quote.total : quote.subtotal - quote.discount_total, locale) : "—", { strong: true })}
      {quote?.errors.some((e) => e.code === "min_order_total") ? <T v="small" color="danger">{fmt(t.cart.minOrder, { n: formatIQD(quote.min_order_total, locale) })}</T> : null}
    </View>
  );
}
