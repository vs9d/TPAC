import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Heart } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { useWishlist } from "@/lib/wishlist";
import type { ProductCard as Card } from "@/types/api";
import { Img } from "./ui/img";
import { T } from "./ui/text";
import { Price } from "./ui/price";
import { Pressy } from "./ui/pressy";
import { toast } from "./ui/toast";

/** Product tile: big rounded photo, wishlist heart, badges, name and price. */
export function ProductCard({ p, width, testID }: { p: Card; width: number; testID?: string }) {
  const { c } = useTheme();
  const { t, locale } = useI18n();
  const fav = useWishlist((s) => s.ids.includes(p.id));
  const toggle = useWishlist((s) => s.toggle);
  const name = loc(p as unknown as Record<string, unknown>, "name", locale);
  const img = p.images?.[0];
  // the heart pops when it's tapped
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const badge = !p.in_stock ? t.shop.soldOut : p.is_limited ? t.shop.limited : p.is_new_arrival ? t.shop.new : p.compare_at_price && p.compare_at_price > p.price ? t.shop.sale : null;
  return (
    <Pressy testID={testID ?? `product-${p.slug}`} accessibilityLabel={name} scale={0.97} onPress={() => router.push(`/product/${p.slug}`)} style={{ width }}>
      <View style={[s.media, { height: width * 1.22, backgroundColor: c.bone }]}>
        <Img src={img?.url} style={StyleSheet.absoluteFill} accessibilityLabel={loc(img as unknown as Record<string, unknown>, "alt", locale) || name} recyclingKey={p.id} />
        {badge ? (
          <View style={[s.badge, { backgroundColor: !p.in_stock ? c.ink : p.is_limited ? c.amber : c.pine }]}>
            <T v="caption" style={{ color: p.is_limited && p.in_stock ? "#1A1206" : "#FFFFFF" }}>{badge}</T>
          </View>
        ) : null}
        <Pressy
          accessibilityLabel={fav ? t.product.unfavorite : t.product.favorite}
          accessibilityState={{ selected: fav }}
          hitSlop={8}
          onPress={async () => {
            void Haptics.selectionAsync().catch(() => undefined);
            pop.value = withSequence(withSpring(1.35, { damping: 6, stiffness: 420 }), withSpring(1, { damping: 10, stiffness: 260 }));
            const on = await toggle(p.id);
            toast.success(on ? t.common.favAdded : t.common.favRemoved);
          }}
          style={s.heart}
        >
          <Animated.View style={popStyle}>
            <Heart size={18} color={fav ? "#E0533D" : "#0C1210"} fill={fav ? "#E0533D" : "transparent"} strokeWidth={2} />
          </Animated.View>
        </Pressy>
        {p.colors?.length > 1 ? (
          <View style={s.dots}>
            {p.colors.slice(0, 4).map((hex, i) => (
              <View key={`${hex}${i}`} style={[s.dot, { backgroundColor: hex }]} />
            ))}
          </View>
        ) : null}
      </View>
      <View style={{ paddingTop: 10, paddingHorizontal: 4, gap: 2 }}>
        <T v="medium" numberOfLines={1}>{name}</T>
        <Price value={p.price} compare={p.compare_at_price} />
      </View>
    </Pressy>
  );
}

const s = StyleSheet.create({
  media: { borderRadius: radius.lg, overflow: "hidden" },
  badge: { position: "absolute", top: 10, start: 10, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  heart: { position: "absolute", top: 8, end: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 10, start: 10, flexDirection: "row", gap: 4, backgroundColor: "rgba(255,255,255,0.85)", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 5 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(0,0,0,0.2)" },
});
