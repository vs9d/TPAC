import { View } from "react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T } from "@/components/ui/text";

/** Order status pill, same colours as the website's StatusBadge. */
export function StatusBadge({ status }: { status: string }) {
  const { c } = useTheme();
  const { t } = useI18n();
  const [bg, fg] = status === "delivered" ? [c.pine, c.onPine] : status === "cancelled" ? [c.dangerSoft, c.danger] : status === "shipped" ? [c.amber, "#1A1206"] : [c.bone, c.ink];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" }}>
      <T v="caption" style={{ color: fg }}>{t.status[status] ?? status}</T>
    </View>
  );
}
