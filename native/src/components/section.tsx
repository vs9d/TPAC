import type { ReactNode } from "react";
import { View } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { T } from "./ui/text";
import { Pressy } from "./ui/pressy";

export function Section({ title, subtitle, onMore, children, testID }: { title: string; subtitle?: string | null; onMore?: () => void; children: ReactNode; testID?: string }) {
  const { t, isAr } = useI18n();
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ marginTop: 28 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 16, marginBottom: 14, gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T v="title">{title}</T>
          {subtitle ? <T v="small" color="mute" numberOfLines={2}>{subtitle}</T> : null}
        </View>
        {onMore ? (
          <Pressy onPress={onMore} style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.bone }}>
            <T v="small" style={{ fontFamily: "ReadexPro_500Medium" }}>{t.app.seeAll}</T>
            <View style={{ transform: [{ scaleX: isAr ? 1 : -1 }] }}><ChevronLeft size={16} color={c.ink} /></View>
          </Pressy>
        ) : null}
      </View>
      {children}
    </View>
  );
}
