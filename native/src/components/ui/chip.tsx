import { View } from "react-native";
import { radius, useTheme } from "@/lib/theme";
import { Pressy } from "./pressy";
import { T } from "./text";

export function Chip({ label, active, onPress, swatch, testID, disabled }: { label: string; active?: boolean; onPress?: () => void; swatch?: string; testID?: string; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressy
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: active ? c.ink : c.surface, borderWidth: 1, borderColor: active ? c.ink : c.line, opacity: disabled ? 0.4 : 1 }}
    >
      {swatch ? <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: swatch, borderWidth: 1, borderColor: c.stone }} /> : null}
      <T v="label" style={{ color: active ? c.bg : c.ink, textDecorationLine: disabled ? "line-through" : "none" }}>{label}</T>
    </Pressy>
  );
}
