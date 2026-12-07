import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { radius, useTheme } from "@/lib/theme";
import { Pressy } from "./pressy";
import { T } from "./text";

type Kind = "primary" | "dark" | "amber" | "outline" | "ghost" | "danger" | "soft";

export interface ButtonProps {
  title: string;
  onPress?: () => void;
  kind?: Kind;
  size?: "md" | "lg" | "sm";
  icon?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  haptic?: boolean;
}

export function Button({ title, onPress, kind = "primary", size = "md", icon: Icon, loading, disabled, full, style, testID, haptic }: ButtonProps) {
  const { c } = useTheme();
  const bg = { primary: c.pine, dark: c.ink, amber: c.amber, outline: "transparent", ghost: "transparent", danger: c.danger, soft: c.pineSoft }[kind];
  const fg = { primary: c.onPine, dark: c.bg, amber: "#1A1206", outline: c.ink, ghost: c.ink, danger: "#FFFFFF", soft: c.pineDeep }[kind];
  const h = { sm: 38, md: 50, lg: 58 }[size];
  const off = disabled || loading;
  return (
    <Pressy
      testID={testID}
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      haptic={haptic}
      style={[
        s.base,
        { height: h, backgroundColor: bg, paddingHorizontal: size === "sm" ? 14 : 22, opacity: disabled ? 0.45 : 1 },
        kind === "outline" && { borderWidth: 1.5, borderColor: c.ink },
        full && { alignSelf: "stretch" },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={s.row}>
          {Icon ? <Icon size={size === "sm" ? 16 : 19} color={fg} strokeWidth={2.2} /> : null}
          <T v={size === "sm" ? "small" : "label"} style={{ color: fg, fontFamily: "ReadexPro_600SemiBold" }} numberOfLines={1}>
            {title}
          </T>
        </View>
      )}
    </Pressy>
  );
}

const s = StyleSheet.create({
  base: { borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
});
