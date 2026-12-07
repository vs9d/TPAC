import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";
import { CheckCircle2, AlertCircle, Info } from "lucide-react-native";
import { useTheme } from "@/lib/theme";
import { Pressy } from "./pressy";
import { T } from "./text";

type Kind = "success" | "error" | "info";
interface ToastItem { id: number; kind: Kind; text: string; action?: { label: string; onPress: () => void } }
const useToasts = create<{ items: ToastItem[] }>(() => ({ items: [] }));
let seq = 0;

function push(kind: Kind, text: string, action?: ToastItem["action"]) {
  const id = ++seq;
  useToasts.setState((s) => ({ items: [...s.items.slice(-2), { id, kind, text, action }] }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), action ? 4200 : 2800);
}
export const toast = {
  success: (t: string, action?: ToastItem["action"]) => push("success", t, action),
  error: (t: string) => push("error", t),
  info: (t: string) => push("info", t),
};

export function ToastHost() {
  const items = useToasts((s) => s.items);
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  useEffect(() => undefined, []);
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 8, alignItems: "center" }]}>
      {items.map((t) => {
        const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? AlertCircle : Info;
        const tint = t.kind === "success" ? "#7FD3A6" : t.kind === "error" ? "#FF8A7A" : "#F2C27F";
        return (
          <Animated.View key={t.id} entering={FadeInUp.springify().damping(18)} exiting={FadeOutUp.duration(180)} style={[s.toast, { backgroundColor: c.bar }]} accessibilityLiveRegion="polite">
            <Icon size={20} color={tint} />
            <T v="label" style={{ color: "#FFFFFF", flex: 1 }} numberOfLines={2}>{t.text}</T>
            {t.action ? (
              <Pressy onPress={() => { t.action?.onPress(); useToasts.setState((s) => ({ items: s.items.filter((x) => x.id !== t.id) })); }} style={[s.action, { backgroundColor: c.amber }]}>
                <T v="caption" style={{ color: "#1A1206", fontSize: 12 }}>{t.action.label}</T>
              </Pressy>
            ) : null}
          </Animated.View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  toast: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, maxWidth: 520, width: "92%", borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, marginBottom: 8, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  action: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
});
