import { useEffect } from "react";
import { View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming, Easing } from "react-native-reanimated";
import { useTheme } from "@/lib/theme";

/** Soft pulsing placeholder while content loads. */
export function Skeleton({ w = "100%", h = 16, r = 10, style }: { w?: DimensionValue; h?: DimensionValue; r?: number; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 850, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: c.skeleton }, a, style]} />;
}

export function ProductGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: "47.5%", gap: 8 }}>
          <Skeleton h={210} r={22} />
          <Skeleton w="80%" h={14} />
          <Skeleton w="40%" h={14} />
        </View>
      ))}
    </View>
  );
}
