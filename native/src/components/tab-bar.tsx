import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import type { BottomTabBarProps } from "expo-router/tabs";
import { House, LayoutGrid, Heart, User, Brush } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useWishlist } from "@/lib/wishlist";
import { T } from "./ui/text";
import { Pressy } from "./ui/pressy";

const ICONS = { index: House, shop: LayoutGrid, design: Brush, wishlist: Heart, profile: User } as const;
type Key = keyof typeof ICONS;
export const TAB_BAR_SPACE = 104;

/** Floating dark pill: Home · Shop · (Design) · Wishlist · Profile. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t } = useI18n();
  const favs = useWishlist((s) => s.ids.length);
  const labels: Record<Key, string> = { index: t.app.tabs.home, shop: t.app.tabs.shop, design: t.app.tabs.design, wishlist: t.app.tabs.wishlist, profile: t.app.tabs.profile };

  return (
    <View pointerEvents="box-none" style={[s.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
      <View style={[s.pill, { backgroundColor: c.bar }]} accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const key = route.name as Key;
          const Icon = ICONS[key];
          if (!Icon) return null;
          const focused = state.index === i;
          const go = () => {
            const e = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) {
              void Haptics.selectionAsync().catch(() => undefined);
              navigateToTab(route.key);
            }
          };
          if (key === "design") {
            return (
              <Pressy key={route.key} testID="tab-design" accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={labels.design} onPress={go} scale={0.9} style={s.centerSlot}>
                <View style={[s.center, { backgroundColor: c.amber, borderColor: c.bg }]}>
                  <Brush size={24} color="#1A1206" strokeWidth={2.2} />
                </View>
              </Pressy>
            );
          }
          return <Tab key={route.key} testID={`tab-${key}`} label={labels[key]} focused={focused} onPress={go} Icon={Icon} badge={key === "wishlist" ? favs : 0} />;
        })}
      </View>
    </View>
  );
}

function Tab({ label, focused, onPress, Icon, badge, testID }: { label: string; focused: boolean; onPress: () => void; Icon: typeof House; badge: number; testID: string }) {
  const { c } = useTheme();
  const on = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    on.value = withSpring(focused ? 1 : 0, { damping: 16, stiffness: 220 });
  }, [focused, on]);
  const dot = useAnimatedStyle(() => ({ opacity: on.value, transform: [{ scale: on.value }] }));
  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * on.value }] }));
  return (
    <Pressy testID={testID} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} onPress={onPress} style={s.tab}>
      <Animated.View style={[{ alignItems: "center" }, lift]}>
        <Icon size={22} color={focused ? c.barActive : c.barIcon} strokeWidth={focused ? 2.4 : 2} fill={focused && Icon === Heart ? c.barActive : "transparent"} />
        {badge > 0 && !focused ? <View style={[s.mini, { backgroundColor: c.amber }]} /> : null}
        <T v="caption" numberOfLines={1} style={{ color: focused ? c.barActive : c.barIcon, fontSize: 10, marginTop: 3 }}>{label}</T>
      </Animated.View>
      <Animated.View style={[s.dot, { backgroundColor: c.amber }, dot]} />
    </Pressy>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", start: 0, end: 0, alignItems: "center", paddingHorizontal: 14 },
  pill: { flexDirection: "row", alignItems: "center", height: 70, borderRadius: 35, paddingHorizontal: 8, width: "100%", maxWidth: 520, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 14 },
  tab: { flex: 1, height: 70, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", bottom: 7, width: 5, height: 5, borderRadius: 3 },
  mini: { position: "absolute", top: -2, end: -4, width: 8, height: 8, borderRadius: 4 },
  centerSlot: { flex: 1.1, alignItems: "center", justifyContent: "center", height: 70 },
  center: { width: 62, height: 62, borderRadius: 31, marginTop: -30, alignItems: "center", justifyContent: "center", borderWidth: 5, shadowColor: "#E3963C", shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
});
