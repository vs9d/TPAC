import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Minus, Plus, Trash2 } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import Animated, { FadeOutLeft, LinearTransition } from "react-native-reanimated";
import { useI18n, fmt } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { useCart, lineKey, type CartLine } from "@/lib/cart";
import { formatIQD } from "@/lib/format";
import type { QuoteLine } from "@/types/api";
import { Img } from "../ui/img";
import { T } from "../ui/text";
import { Pressy } from "../ui/pressy";
import { IconButton } from "../ui/icon-button";
import { toast } from "../ui/toast";

export function CartLineRow({ line, quoted, compact }: { line: CartLine; quoted?: QuoteLine; compact?: boolean }) {
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const setQ = useCart((s) => s.setQuantity);
  const remove = useCart((s) => s.remove);
  const key = lineKey(line);
  const snap = line.snapshot;
  const name = (locale === "ar" ? quoted?.name_ar ?? snap?.name_ar : quoted?.name_en ?? snap?.name_en) ?? "";
  const img = quoted?.image_url ?? snap?.image;
  const size = quoted?.size_code ?? snap?.size;
  const colorName = locale === "ar" ? quoted?.color_name_ar ?? snap?.color_name_ar : quoted?.color_name_en ?? snap?.color_name_en;
  const hex = quoted?.color_hex ?? snap?.color_hex;
  const unit = quoted?.unit_price ?? snap?.unit_price;
  const options = (quoted?.options ?? snap?.options) || [];
  const err = quoted?.error;
  const slug = quoted?.slug ?? snap?.slug;
  return (
    <Animated.View layout={LinearTransition} exiting={FadeOutLeft} style={[s.row, { borderColor: err ? c.danger : c.line, backgroundColor: c.surface }]} testID={`cart-line-${key}`}>
      <Pressy onPress={() => slug && router.push(`/product/${slug}`)} disabled={!slug}>
        <Img src={img} style={{ width: compact ? 70 : 92, height: compact ? 86 : 112, borderRadius: radius.md }} />
      </Pressy>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <T v="label" numberOfLines={2} style={{ flex: 1 }}>{name}</T>
          {!compact ? <IconButton icon={Trash2} label={t.cart.remove} tone="clear" size={32} onPress={() => { remove(key); void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); toast.info(t.common.itemRemoved); }} /> : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {hex ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: hex, borderWidth: 1, borderColor: c.stone }} /> : null}
          <T v="small" color="mute">{[colorName, size].filter(Boolean).join(" · ") || (line.custom_design_id ? t.cart.customDesign : "")}</T>
        </View>
        {options.map((o) => <T key={o.key} v="caption" color="mute">{(locale === "ar" ? o.label_ar : o.label_en) + ": " + o.value}</T>)}
        {quoted?.print_locations?.length ? <T v="caption" color="mute">{t.cart.printLocations}: {quoted.print_locations.map((l: string) => (t.designer.locations as Record<string, string>)[l] ?? l).join("، ")}</T> : null}
        {err ? <T v="small" color="danger">{err === "insufficient_stock" ? fmt(t.cart.insufficientStock, { n: quoted?.available ?? 0 }) : err === "invalid_quantity" ? t.cart.invalidQuantity : err === "options_required" ? t.product.chooseOptions : t.cart.unavailable}</T> : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: "auto" }}>
          <T v="label">{unit != null ? formatIQD(unit * line.quantity, locale) : "—"}</T>
          {compact ? <T v="small" color="mute">× {line.quantity}</T> : (
            <View style={[s.stepper, { backgroundColor: c.bone }]}>
              <IconButton icon={Minus} label="-" tone="clear" size={32} onPress={() => (line.quantity > 1 ? setQ(key, line.quantity - 1) : remove(key))} />
              <T v="label" style={{ minWidth: 22 }} center>{String(line.quantity)}</T>
              <IconButton icon={Plus} label="+" tone="clear" size={32} onPress={() => setQ(key, line.quantity + 1)} />
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, padding: 10, borderRadius: radius.lg, borderWidth: 1 },
  stepper: { flexDirection: "row", alignItems: "center", borderRadius: 999 },
});
