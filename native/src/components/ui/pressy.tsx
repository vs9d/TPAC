import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

const AP = Animated.createAnimatedComponent(Pressable);

export interface PressyProps extends Omit<PressableProps, "style"> {
  style?: StyleProp<ViewStyle>;
  scale?: number;
  haptic?: boolean;
}

/** A pressable that gently shrinks under the finger (and can tap the phone lightly). */
export function Pressy({ style, scale = 0.96, haptic, onPressIn, onPressOut, onPress, ...rest }: PressyProps) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AP
      accessibilityRole="button"
      {...rest}
      onPressIn={(e) => {
        s.value = withSpring(scale, { damping: 20, stiffness: 400 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, { damping: 14, stiffness: 260 });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress?.(e);
      }}
      style={[style, a]}
    />
  );
}
