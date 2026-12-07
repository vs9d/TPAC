import { View } from "react-native";
import * as Haptics from "expo-haptics";
import { Star } from "lucide-react-native";
import { useTheme } from "@/lib/theme";
import { Pressy } from "@/components/ui/pressy";

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const { c } = useTheme();
  return <View style={{ flexDirection: "row", gap: 2 }} accessibilityLabel={`${value}/5`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} color={c.amber} fill={n <= Math.round(value) ? c.amber : "transparent"} />)}</View>;
}

/** Tap a star to rate (with a small tick on the phone). */
export function StarPicker({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6 }} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 1, max: 5, now: value }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressy key={n} testID={`star-${n}`} hitSlop={4} accessibilityLabel={`${n}`} onPress={() => { onChange(n); void Haptics.selectionAsync().catch(() => undefined); }}>
          <Star size={36} color={c.amber} fill={n <= value ? c.amber : "transparent"} strokeWidth={1.6} />
        </Pressy>
      ))}
    </View>
  );
}
