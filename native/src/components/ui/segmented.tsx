import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useTheme } from "@/lib/theme";
import { T } from "./text";
import { Pressy } from "./pressy";

/** Pill tabs inside a soft track (orders: active / completed / cancelled, and similar). */
export function Segmented<K extends string>({ items, value, onChange, testID }: { items: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <View style={[s.track, { backgroundColor: c.bone }]} accessibilityRole="tablist" testID={testID}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressy
            key={it.key}
            testID={testID ? `${testID}-${it.key}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              void Haptics.selectionAsync().catch(() => undefined);
              onChange(it.key);
            }}
            scale={0.97}
            style={[s.tab, on && { backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 }]}
          >
            <T v="small" numberOfLines={1} style={{ fontFamily: on ? "ReadexPro_600SemiBold" : "ReadexPro_500Medium", color: on ? c.ink : c.mute }}>
              {it.label}{it.count != null ? ` · ${it.count}` : ""}
            </T>
          </Pressy>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: "row", padding: 4, borderRadius: 999, gap: 4 },
  tab: { flex: 1, height: 40, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
});
