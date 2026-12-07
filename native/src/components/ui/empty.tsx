import { View } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useTheme } from "@/lib/theme";
import { T } from "./text";
import { Button } from "./button";

/** Friendly empty / error state: icon in a soft circle, a title, a line and an action. */
export function Empty({ icon: Icon, title, body, action, onAction, tone = "pine" }: {
  icon: LucideIcon;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
  tone?: "pine" | "amber" | "danger";
}) {
  const { c } = useTheme();
  const bg = { pine: c.pineSoft, amber: c.amberSoft, danger: c.dangerSoft }[tone];
  const fg = { pine: c.pine, amber: c.amberDeep, danger: c.danger }[tone];
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: 32, gap: 12 }}>
      <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: bg, alignItems: "center", justifyContent: "center", marginBottom: 6 }}>
        <Icon size={38} color={fg} strokeWidth={1.8} />
      </View>
      <T v="title" center>{title}</T>
      {body ? <T v="small" color="mute" center>{body}</T> : null}
      {action ? <Button title={action} onPress={onAction} style={{ marginTop: 8 }} /> : null}
    </Animated.View>
  );
}
