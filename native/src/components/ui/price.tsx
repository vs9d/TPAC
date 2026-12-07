import { View } from "react-native";
import { useI18n } from "@/lib/i18n";
import { formatIQD } from "@/lib/format";
import { T } from "./text";

export function Price({ value, compare, big }: { value: number; compare?: number | null; big?: boolean }) {
  const { locale } = useI18n();
  const sale = compare != null && compare > value;
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
      <T v={big ? "display" : "label"} color={sale ? "danger" : "ink"} style={big ? { fontSize: 24, lineHeight: 34 } : undefined}>{formatIQD(value, locale)}</T>
      {sale ? <T v="small" color="mute" style={{ textDecorationLine: "line-through" }}>{formatIQD(compare!, locale)}</T> : null}
    </View>
  );
}
