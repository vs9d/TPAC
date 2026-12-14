import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { BadgeCheck } from "lucide-react-native";
import { router } from "expo-router";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { STATUS_LABEL } from "@/lib/creators";
import { formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Pressy } from "@/components/ui/pressy";
import { ReportMenu } from "@/components/report-menu";
import { authorKey, useVisible } from "@/lib/moderation";

export interface CreatorCardData { user_id: string; username: string; display_name: string; avatar_url: string | null; cover_url: string | null; bio: string | null; verified?: boolean; designs: number }

export const VERIFIED_BLUE = "#1d9bf0";

/** The blue ✓ next to a verified creator's name. */
export function VerifiedBadge({ size = 18 }: { size?: number }) {
  const { isAr } = useI18n();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={isAr ? "مبدع موثّق" : "Verified creator"}>
      <BadgeCheck size={size} color="#ffffff" fill={VERIFIED_BLUE} />
    </View>
  );
}

/** Round photo, or the first letter on the brand colour. */
export function Avatar({ src, name, size = 56, ring }: { src: string | null | undefined; name: string; size?: number; ring?: boolean }) {
  const { c } = useTheme();
  const st = { width: size, height: size, borderRadius: size / 2, borderWidth: ring ? 3 : 0, borderColor: c.bg };
  return src ? (
    <Img src={src} style={st} accessibilityIgnoresInvertColors />
  ) : (
    <View style={[st, { backgroundColor: c.pine, alignItems: "center", justifyContent: "center" }]}>
      <T v={size > 60 ? "display" : "h3"} style={{ color: c.onPine }}>{(name || "?").trim().charAt(0).toUpperCase()}</T>
    </View>
  );
}

/** Public creator card (no sales numbers: those stay private to the creator and staff). */
export function CreatorCard({ c: cr, width }: { c: CreatorCardData; width: number }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const visible = useVisible();
  if (!visible("creator", cr.user_id, authorKey("creator", cr.username))) return null;
  return (
    <Pressy testID={`creator-${cr.username}`} accessibilityLabel={cr.display_name} onPress={() => router.push(`/creator/${cr.username}`)} style={[s.card, { width, backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={{ height: 64, backgroundColor: c.ink }}>{cr.cover_url ? <Img src={cr.cover_url} style={StyleSheet.absoluteFill} /> : null}</View>
      <View style={{ alignItems: "center", marginTop: -30, paddingHorizontal: 10, paddingBottom: 14, gap: 4 }}>
        <Avatar src={cr.avatar_url} name={cr.display_name} size={60} ring />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" }}>
          <T v="label" center numberOfLines={1} style={{ flexShrink: 1 }}>{cr.display_name}</T>
          {cr.verified ? <VerifiedBadge size={15} /> : null}
        </View>
        <T v="caption" color="mute" center numberOfLines={1} style={{ writingDirection: "ltr" }}>@{cr.username}</T>
        <T v="caption" color="pine" center>{isAr ? `${cr.designs} تصميم` : `${cr.designs} designs`}</T>
      </View>
    </Pressy>
  );
}

export interface DesignTileData { id: string; slug: string; title: string; price: number; image: string | null; creator?: { username: string; display_name: string } }

/** A creator design in a grid: photo, title, price (and the creator, where it helps). "⋯" reports it or blocks its creator. */
export function DesignTile({ d, width, creator }: { d: DesignTileData; width: number; creator?: { username: string; display_name: string } }) {
  const { locale } = useI18n();
  const visible = useVisible();
  const by = d.creator ?? creator;
  const author = by ? authorKey("creator", by.username) : undefined;
  if (!visible("creator_design", d.id, author)) return null;
  return (
    <Pressy testID={`design-${d.slug}`} accessibilityLabel={d.title} scale={0.97} onPress={() => router.push(`/product/${d.slug}`)} style={{ width, gap: 4 }}>
      <Img src={d.image} style={{ width, height: width * 1.25, borderRadius: radius.md }} recyclingKey={d.id} />
      <View style={{ position: "absolute", top: 8, end: 8 }}><ReportMenu kind="creator_design" id={d.id} author={author} authorName={by?.display_name} tone="glass" /></View>
      <T v="label" numberOfLines={1}>{d.title}</T>
      <T v="small" color="mute" numberOfLines={1}>{d.creator ? `@${d.creator.username} · ` : ""}{formatIQD(d.price, locale)}</T>
    </Pressy>
  );
}

export function StatusPill({ status }: { status: string }) {
  const { c } = useTheme();
  const { isAr } = useI18n();
  const [ar, en, tone] = STATUS_LABEL[status] ?? [status, status, "bone"];
  const bg = { bone: c.bone, amber: c.amberSoft, pine: c.pineSoft, danger: c.dangerSoft }[tone];
  const fg = { bone: c.mute, amber: c.amberDeep, pine: c.pine, danger: c.danger }[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><T v="caption" style={{ color: fg }}>{isAr ? ar : en}</T></View>;
}

/** A small number tile used across the studio. */
export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note?: string; tone?: "pine" | "amber" }) {
  const { c } = useTheme();
  return (
    <View style={[s.stat, { backgroundColor: tone === "pine" ? c.pineSoft : tone === "amber" ? c.amberSoft : c.surface, borderColor: tone ? "transparent" : c.line }]}>
      <T v="caption" color="mute">{label}</T>
      {typeof value === "string" || typeof value === "number" ? <T v="title" numberOfLines={1} adjustsFontSizeToFit>{value}</T> : value}
      {note ? <T v="caption" color="mute">{note}</T> : null}
    </View>
  );
}

export const card = (c: ReturnType<typeof useTheme>["c"]) => ({ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 10 }) as const;

const s = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, overflow: "hidden" },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" },
  stat: { flexGrow: 1, flexBasis: "46%", borderRadius: radius.lg, borderWidth: 1, padding: 14, gap: 2 },
});
