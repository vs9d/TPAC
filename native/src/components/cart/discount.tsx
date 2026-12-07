import { useState } from "react";
import { View } from "react-native";
import { TicketPercent } from "lucide-react-native";
import { useI18n, fmt } from "@/lib/i18n";
import { useCart } from "@/lib/cart";
import { formatIQD } from "@/lib/format";
import type { CartQuote } from "@/types/api";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { T } from "../ui/text";
import { useTheme } from "@/lib/theme";

/** Coupon code: checked by the server on every quote (same messages as the website). */
export function DiscountInput({ quote }: { quote: CartQuote | null }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const code = useCart((s) => s.discountCode);
  const setCode = useCart((s) => s.setDiscountCode);
  const [text, setText] = useState(code);
  const d = quote?.discount;
  const err = d && !d.valid ? fmt(t.cart.discountErrors[d.error ?? "invalid_code"] ?? t.cart.discountErrors.invalid_code, { n: formatIQD(d.min_order_total ?? 0, locale) }) : null;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Input testID="discount-code" value={text} onChangeText={(v) => setText(v.toUpperCase())} placeholder={t.cart.discountCode} autoCapitalize="characters" ltr error={code ? err : null} />
        </View>
        {code && code === text.trim() ? (
          <Button kind="outline" title={t.common.delete} onPress={() => { setCode(""); setText(""); }} style={{ height: 52 }} />
        ) : (
          <Button testID="apply-discount" kind="dark" title={t.cart.apply} disabled={!text.trim()} onPress={() => setCode(text.trim())} style={{ height: 52 }} />
        )}
      </View>
      {code && d?.valid ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <TicketPercent size={16} color={c.pine} />
          <T v="small" color="pine">{t.cart.discountApplied}</T>
        </View>
      ) : null}
    </View>
  );
}
