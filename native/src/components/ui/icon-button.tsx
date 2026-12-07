import { StyleSheet, View } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "@/lib/theme";
import { Pressy } from "./pressy";
import { T } from "./text";

/** Round icon button (44pt), with an optional count badge. */
export function IconButton({ icon: Icon, onPress, label, badge, tone = "surface", size = 44, flip, testID, color }: {
  icon: LucideIcon;
  onPress?: () => void;
  label: string;
  badge?: number;
  tone?: "surface" | "clear" | "dark" | "glass";
  size?: number;
  flip?: boolean;
  testID?: string;
  color?: string;
}) {
  const { c } = useTheme();
  const bg = { surface: c.surface, clear: "transparent", dark: c.bar, glass: "rgba(255,255,255,0.88)" }[tone];
  const fg = color ?? (tone === "dark" ? "#FFFFFF" : tone === "glass" ? "#0C1210" : c.ink);
  return (
    <Pressy testID={testID} accessibilityLabel={label} onPress={onPress} hitSlop={6} style={[s.btn, { width: size, height: size, backgroundColor: bg }, tone === "surface" && { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
      <View style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Icon size={20} color={fg} strokeWidth={2} />
      </View>
      {badge ? (
        <View style={[s.badge, { backgroundColor: c.amber, borderColor: c.bg }]}>
          <T v="caption" style={{ color: "#1A1206", fontSize: 10, lineHeight: 13 }}>{badge > 99 ? "99+" : String(badge)}</T>
        </View>
      ) : null}
    </Pressy>
  );
}

const s = StyleSheet.create({
  btn: { borderRadius: 999, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -3, end: -3, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 2 },
});
