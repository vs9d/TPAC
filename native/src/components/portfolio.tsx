import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Camera, ChevronLeft, ChevronRight, Images, Star } from "lucide-react-native";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABEL, clientName, type Client, type Project } from "@/lib/portfolio";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";

/** A wall of client logos (on a dark band they're shown white, like the website). */
export function LogoWall({ clients, cols = 3, dark }: { clients: Client[]; cols?: number; dark?: boolean }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {clients.map((cl) => (
        <View key={cl.id} accessibilityLabel={clientName(cl, isAr)} style={{ width: `${(100 - (cols - 1) * 3) / cols}%`, aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: dark ? "rgba(255,255,255,0.07)" : c.surface, borderWidth: dark ? 0 : 1, borderColor: c.line, alignItems: "center", justifyContent: "center", padding: 10 }}>
          {cl.logo_url ? (
            <Img src={cl.logo_url} contentFit="contain" style={{ width: "100%", height: "100%", backgroundColor: "transparent", ...(dark ? { tintColor: "#FFFFFF" } : null) }} />
          ) : <T v="caption" center style={dark ? { color: "#FFF" } : undefined}>{clientName(cl, isAr)}</T>}
        </View>
      ))}
    </View>
  );
}

export function ProjectCard({ p, width }: { p: Project; width?: number }) {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const title = isAr ? p.title_ar : p.title_en ?? p.title_ar;
  const Arrow = isAr ? ChevronLeft : ChevronRight;
  const meta = [p.client ? clientName(p.client, isAr) : null, isAr ? CATEGORY_LABEL[p.category]?.ar : CATEGORY_LABEL[p.category]?.en, p.completed_on ? formatDate(p.completed_on, locale) : null].filter(Boolean).join(" · ");
  return (
    <Pressy testID={`project-${p.id}`} onPress={() => router.push(`/portfolio/${p.id}`)} accessibilityRole="link" accessibilityLabel={title} style={[{ width, borderRadius: radius.xl, overflow: "hidden", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface }]}>
      <View style={{ aspectRatio: 4 / 3, backgroundColor: c.bone }}>
        {p.photos[0] ? <Img src={p.photos[0].url} style={StyleSheet.absoluteFill} />
          : p.instagram_url ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: "#C13584", alignItems: "center", justifyContent: "center", gap: 6 }]}>
              <Camera size={32} color="#FFF" />
              <T v="label" style={{ color: "#FFF" }}>{isAr ? "شوف الصور على إنستغرام" : "See the photos on Instagram"}</T>
            </View>
          ) : <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}><Images size={34} color={c.mute} /></View>}
        {p.is_featured ? (
          <View style={[s.badge, { top: 10, start: 10, backgroundColor: c.amber }]}><Star size={12} color="#0C1210" /><T v="caption" style={{ color: "#0C1210" }}>{isAr ? "مميّز" : "Featured"}</T></View>
        ) : null}
        {p.photos.length > 1 ? (
          <View style={[s.badge, { bottom: 10, end: 10, backgroundColor: "rgba(255,255,255,0.88)" }]}><Images size={12} color="#0C1210" /><T v="caption" style={{ color: "#0C1210" }}>{p.photos.length}</T></View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14 }}>
        {p.client?.logo_url ? <Img src={p.client.logo_url} contentFit="contain" style={{ width: 46, height: 34, backgroundColor: "transparent" }} /> : null}
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1}>{title}</T>
          {meta ? <T v="caption" color="mute" numberOfLines={1}>{meta}</T> : null}
        </View>
        <Arrow size={18} color={c.mute} />
      </View>
    </Pressy>
  );
}

const s = StyleSheet.create({
  badge: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
});
