import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { Check } from "lucide-react-native";
import { useTheme } from "@/lib/theme";
import { T } from "./text";
import { Pressy } from "./pressy";

/**
 * Numbered progress for multi-step flows (checkout, design studio).
 * Done steps can be tapped to go back; later steps can't be skipped to.
 */
export function Steps({ labels, current, onPick, testID }: { labels: string[]; current: number; onPick?: (i: number) => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <View style={s.row} testID={testID} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: labels.length, now: current + 1 }}>
      {labels.map((label, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <View key={label} style={s.item}>
            {/* the line to the next step, from this dot's centre to the next one's */}
            {i < labels.length - 1 ? <Bar filled={i < current} /> : null}
            <Pressy disabled={!done || !onPick} onPress={() => onPick?.(i)} scale={0.92} accessibilityLabel={label} accessibilityState={{ selected: on, disabled: !done }} style={s.step}>
              <View style={[s.dot, { backgroundColor: done ? c.pine : on ? c.ink : c.bone, borderColor: on ? c.ink : done ? c.pine : c.line }]}>
                {done ? <Check size={14} color={c.onPine} strokeWidth={3} /> : <T v="caption" style={{ color: on ? c.bg : c.mute, fontSize: 12 }}>{String(i + 1)}</T>}
              </View>
              <T v="caption" center numberOfLines={1} style={{ color: on ? c.ink : c.mute, fontSize: 11.5 }}>{label}</T>
            </Pressy>
          </View>
        );
      })}
    </View>
  );
}

function Bar({ filled }: { filled: boolean }) {
  const { c } = useTheme();
  const a = useAnimatedStyle(() => ({ width: withTiming(filled ? "100%" : "0%", { duration: 320 }) }));
  return (
    <View style={[s.bar, { backgroundColor: c.line }]}>
      <Animated.View style={[{ height: "100%", backgroundColor: c.pine }, a]} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", paddingHorizontal: 8, paddingVertical: 10 },
  item: { flex: 1, alignItems: "center" },
  step: { alignItems: "center", gap: 4, paddingHorizontal: 4, maxWidth: "100%" },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
  bar: { position: "absolute", top: 12.5, start: "50%", end: "-50%", height: 3, overflow: "hidden", marginHorizontal: 18 },
});
