import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T } from "./ui/text";
import { IconButton } from "./ui/icon-button";
import { CartButton } from "./cart-button";

/** Top bar for inner screens: back, title, and the bag (or other actions). */
export function Header({ title, right, cart = true, back = true, transparent }: { title?: string; right?: ReactNode; cart?: boolean; back?: boolean; transparent?: boolean }) {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  return (
    <View style={[s.bar, { paddingTop: insets.top + 6, backgroundColor: transparent ? "transparent" : c.bg }]}>
      {back ? (
        <IconButton testID="back" icon={ChevronLeft} flip={isAr} label={t.common.back} tone={transparent ? "glass" : "surface"} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      ) : null}
      <T v="h3" numberOfLines={1} style={{ flex: 1, marginHorizontal: 4 }} center={!!back}>{title ?? ""}</T>
      <View style={s.right}>
        {right}
        {cart ? <CartButton tone={transparent ? "glass" : "surface"} /> : !right && back ? <View style={{ width: 44 }} /> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  right: { flexDirection: "row", alignItems: "center", gap: 8 },
});
