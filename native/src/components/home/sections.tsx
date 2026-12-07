import { useState } from "react";
import { FlatList, Linking, StyleSheet, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ArrowLeft, Brush, Building2, Camera, Mail, Star, BadgeCheck } from "lucide-react-native";
import { useI18n, loc } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { rpc, form } from "@/lib/api";
import { formatIQD } from "@/lib/format";
import type { Category, Collection, HomeSection, ProductCard as Card, PublicReview, ReviewStats, ShowcaseItem } from "@/types/api";
import { Img } from "../ui/img";
import { T } from "../ui/text";
import { Pressy } from "../ui/pressy";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toast } from "../ui/toast";
import { Section } from "../section";
import { ProductCard } from "../product-card";

const pick = (s: HomeSection | undefined, f: string, l: "ar" | "en") => (s ? loc(s as never, f, l) || null : null);
const Arrow = ({ color }: { color: string }) => {
  const { isAr } = useI18n();
  return <View style={{ transform: [{ scaleX: isAr ? 1 : -1 }] }}><ArrowLeft size={16} color={color} /></View>;
};

export function Categories({ items, section }: { items: Category[]; section?: HomeSection }) {
  const { t, locale } = useI18n();
  if (!items.length) return null;
  return (
    <Section testID="home-categories" title={pick(section, "title", locale) ?? t.home.shopByCategory} onMore={() => router.push("/shop")}>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(c) => c.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        renderItem={({ item }) => (
          <Pressy onPress={() => router.push({ pathname: "/shop", params: { category: item.slug } })} style={[s.cat, { backgroundColor: "#EBE7DE" }]} accessibilityLabel={loc(item as never, "name", locale)}>
            <Img src={item.image_url} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={["transparent", "rgba(11,17,15,0.8)"]} style={StyleSheet.absoluteFill} />
            <T v="h3" style={s.catName} numberOfLines={2}>{loc(item as never, "name", locale)}</T>
          </Pressy>
        )}
      />
    </Section>
  );
}

export function Collections({ items }: { items: Collection[] }) {
  const { t, locale } = useI18n();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  if (!items.length) return null;
  const w = Math.min(width * 0.78, 360);
  return (
    <Section testID="home-collections" title={t.home.collectionsTitle} onMore={() => router.push("/collections")}>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(x) => x.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={w + 12}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        renderItem={({ item }) => (
          <Pressy scale={0.98} onPress={() => router.push(`/collections/${item.slug}`)} style={[s.coll, { width: w, backgroundColor: c.bar }]}>
            <Img src={item.image_url} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={["transparent", "rgba(11,17,15,0.35)", "rgba(11,17,15,0.95)"]} style={StyleSheet.absoluteFill} />
            <View style={{ padding: 18, gap: 4 }}>
              <T v="display" style={{ color: "#FFFFFF", fontSize: 24 }} numberOfLines={2}>{loc(item as never, "name", locale)}</T>
              <T v="small" style={{ color: "rgba(255,255,255,0.72)" }} numberOfLines={2}>{loc(item as never, "description", locale)}</T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
                <T v="label" style={{ color: c.amber }}>{t.home.shopCollection}</T>
                <Arrow color={c.amber} />
              </View>
            </View>
          </Pressy>
        )}
      />
    </Section>
  );
}

export function ProductRail({ title, subtitle, items, onMore, testID }: { title: string; subtitle?: string | null; items: Card[]; onMore?: () => void; testID?: string }) {
  if (!items.length) return null;
  return (
    <Section testID={testID} title={title} subtitle={subtitle} onMore={onMore}>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        renderItem={({ item }) => <ProductCard p={item} width={168} />}
      />
    </Section>
  );
}

export function Featured({ collection, items, section }: { collection: Collection | null; items: Card[]; section?: HomeSection }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  if (!collection) return null;
  const title = pick(section, "title", locale) ?? loc(collection as never, "name", locale);
  const body = pick(section, "body", locale) ?? loc(collection as never, "description", locale);
  const cw = (Math.min(width, 640) - 16 * 2 - 12) / 2;
  return (
    <View testID="home-featured" style={{ marginTop: 28, paddingHorizontal: 16, gap: 14 }}>
      <Pressy scale={0.98} onPress={() => router.push(`/collections/${collection.slug}`)} style={[s.feature, { backgroundColor: c.pineSoft }]}>
        <Img src={section?.image_url || collection.image_url} style={{ height: 220, borderRadius: radius.lg }} />
        <View style={{ padding: 16, gap: 6 }}>
          <T v="caption" color="pine" style={{ letterSpacing: 1 }}>{t.home.featuredCollection}</T>
          <T v="display">{title}</T>
          {body ? <T v="small" color="mute" numberOfLines={3}>{body}</T> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
            <T v="label" color="pine">{t.common.shopNow}</T>
            <Arrow color={c.pine} />
          </View>
        </View>
      </Pressy>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {items.slice(0, 4).map((p) => <ProductCard key={p.id} p={p} width={cw} />)}
      </View>
    </View>
  );
}

export function Creators({ items, faces }: { items: ShowcaseItem[]; faces: { username: string; display_name: string; avatar_url: string | null }[] }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  if (!items.length && !faces.length) return null;
  return (
    <Section testID="home-creators" title={t.app.creators} subtitle={locale === "ar" ? "تصاميم أصلية من مبدعين عراقيين، وكل قطعة تنطبع عدنا." : "Original designs by Iraqi creators, printed by TPAC."} onMore={() => router.push("/creators")}>
      {faces.length ? (
        <FlatList horizontal data={faces} keyExtractor={(f) => f.username} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 14, paddingBottom: 14 }}
          renderItem={({ item }) => (
            <Pressy onPress={() => router.push(`/creator/${item.username}`)} style={{ alignItems: "center", width: 68, gap: 6 }}>
              <View style={{ padding: 2, borderRadius: 34, borderWidth: 2, borderColor: c.amber }}>
                <Img src={item.avatar_url} style={{ width: 58, height: 58, borderRadius: 29 }} />
              </View>
              <T v="caption" numberOfLines={1} center>{item.display_name}</T>
            </Pressy>
          )}
        />
      ) : null}
      <FlatList horizontal data={items} keyExtractor={(x) => x.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        renderItem={({ item }) => (
          <Pressy onPress={() => router.push(`/product/${item.slug}`)} style={{ width: 160 }}>
            <Img src={item.image} style={{ width: 160, height: 196, borderRadius: radius.lg }} />
            <T v="medium" numberOfLines={1} style={{ marginTop: 8 }}>{item.title}</T>
            <T v="small" color="mute" numberOfLines={1}>@{item.creator.username} · {formatIQD(item.price, locale)}</T>
          </Pressy>
        )}
      />
    </Section>
  );
}

export function CustomDesign({ section }: { section?: HomeSection }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  return (
    <View testID="home-custom" style={[s.block, { backgroundColor: c.bar }]}>
      <View style={[s.badgeIcon, { backgroundColor: c.amber }]}><Brush size={22} color="#1A1206" /></View>
      <T v="caption" style={{ color: c.amber, letterSpacing: 1 }}>{t.nav.customDesign}</T>
      <T v="display" style={{ color: "#FFFFFF" }}>{pick(section, "title", locale) ?? t.home.customTitle}</T>
      <T v="small" style={{ color: "rgba(255,255,255,0.72)" }}>{pick(section, "body", locale) ?? t.home.customBody}</T>
      <View style={{ gap: 10, marginVertical: 8 }}>
        {t.home.customSteps.map((step, i) => (
          <View key={step} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={[s.step, { borderColor: "rgba(255,255,255,0.25)" }]}><T v="label" style={{ color: c.amber }}>{String(i + 1)}</T></View>
            <T v="medium" style={{ color: "#FFFFFF", flex: 1 }}>{step}</T>
          </View>
        ))}
      </View>
      <Button kind="amber" title={pick(section, "cta_label", locale) ?? t.home.customCta} onPress={() => router.push("/design")} />
    </View>
  );
}

export function Reviews({ stats, items }: { stats: ReviewStats; items: PublicReview[] }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  if (!stats.count && !items.length) return null;
  return (
    <Section testID="home-reviews" title={t.home.reviewsTeaserTitle} subtitle={t.home.reviewsTeaserBody} onMore={() => router.push("/reviews")}>
      <FlatList horizontal data={items} keyExtractor={(r) => r.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        ListHeaderComponent={
          !stats.count ? undefined : (
            <View style={[s.review, { backgroundColor: c.pine, justifyContent: "center", alignItems: "center", width: 170 }]}>
              <T v="hero" style={{ color: "#FFFFFF" }}>{stats.average.toFixed(1)}</T>
              <View style={{ flexDirection: "row", gap: 2 }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} color={c.amber} fill={n <= Math.round(stats.average) ? c.amber : "transparent"} />)}</View>
              <T v="small" style={{ color: "rgba(255,255,255,0.8)", marginTop: 6 }} center>{t.reviews.basedOn.replace("{n}", new Intl.NumberFormat(locale === "ar" ? "ar-IQ" : "en-US").format(stats.count))}</T>
            </View>
          )
        }
        renderItem={({ item }) => (
          <View style={[s.review, { backgroundColor: c.surface, borderColor: c.line }]}>
            {item.photos?.[0] ? <Img src={item.photos[0]} style={{ height: 120, borderRadius: radius.md, marginBottom: 10 }} /> : null}
            <View style={{ flexDirection: "row", gap: 2, marginBottom: 6 }}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={13} color={c.amber} fill={n <= item.rating ? c.amber : "transparent"} />)}</View>
            <T v="small" numberOfLines={item.photos?.[0] ? 3 : 6}>{item.body ?? ""}</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 10 }}>
              <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>{item.author_name ?? "TPAC"}</T>
              {item.is_verified ? <BadgeCheck size={15} color={c.pine} /> : null}
            </View>
          </View>
        )}
      />
    </Section>
  );
}

export function Bulk({ section, clients }: { section?: HomeSection; clients: { id: string; name_ar: string; logo_url: string | null }[] }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  return (
    <View testID="home-bulk" style={[s.block, { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }]}>
      <View style={[s.badgeIcon, { backgroundColor: c.pineSoft }]}><Building2 size={22} color={c.pine} /></View>
      <T v="caption" color="pine" style={{ letterSpacing: 1 }}>{t.nav.bulk}</T>
      <T v="display">{pick(section, "title", locale) ?? t.home.bulkTitle}</T>
      <T v="small" color="mute">{pick(section, "body", locale) ?? t.home.bulkBody}</T>
      <View style={{ flexDirection: "row", gap: 8, marginVertical: 8 }}>
        {t.home.bulkStats.map((x) => (
          <View key={x.label} style={[s.stat, { backgroundColor: c.bone }]}>
            <T v="h3" center>{x.value}</T>
            <T v="caption" color="mute" center>{x.label}</T>
          </View>
        ))}
      </View>
      {clients.length ? (
        <FlatList horizontal data={clients} keyExtractor={(x) => x.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
          renderItem={({ item }) => <Img src={item.logo_url} contentFit="contain" style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: "#FFFFFF" }} accessibilityLabel={item.name_ar} />}
        />
      ) : null}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button title={pick(section, "cta_label", locale) ?? t.home.bulkCta} onPress={() => router.push("/bulk")} style={{ flex: 1 }} />
        <Button kind="outline" title={locale === "ar" ? "أعمالنا" : "Our work"} onPress={() => router.push("/portfolio")} />
      </View>
    </View>
  );
}

export function Story({ section }: { section?: HomeSection }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  return (
    <Pressy testID="home-story" scale={0.98} onPress={() => router.push("/pages/about")} style={[s.block, { backgroundColor: c.pine }]}>
      <T v="caption" style={{ color: "rgba(255,255,255,0.8)", letterSpacing: 1 }}>{t.home.storyEyebrow}</T>
      <T v="display" style={{ color: "#FFFFFF" }}>{pick(section, "title", locale) ?? t.home.storyTitle}</T>
      <T v="body" style={{ color: "rgba(255,255,255,0.88)" }}>{pick(section, "body", locale) ?? t.home.storyBody}</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <T v="label" style={{ color: "#FFFFFF" }}>{t.common.learnMore}</T>
        <Arrow color="#FFFFFF" />
      </View>
    </Pressy>
  );
}

export function Social({ section, instagram }: { section?: HomeSection; instagram?: string }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const handle = (section?.data?.handle as string) || "thetpac";
  const url = instagram || `https://instagram.com/${handle}`;
  return (
    <Pressy testID="home-social" onPress={() => void Linking.openURL(url)} style={[s.row, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={[s.badgeIcon, { backgroundColor: c.amberSoft, marginBottom: 0 }]}><Camera size={22} color={c.amberDeep} /></View>
      <View style={{ flex: 1 }}>
        <T v="h3">{pick(section, "title", locale) ?? t.home.socialTitle}</T>
        <T v="small" color="mute">@{handle}</T>
      </View>
      <Arrow color={c.ink} />
    </Pressy>
  );
}

export function Newsletter({ section }: { section?: HomeSection }) {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await rpc<{ ok: boolean; exists?: boolean; error?: string } | null>("forms.subscribeNewsletter", null, form({ email: email.trim(), locale }));
      if (r?.ok) {
        toast.success(r.exists ? t.home.newsletterExists : t.home.newsletterSuccess);
        setEmail("");
      } else setErr(r?.error === "email" ? t.validation.email : t.common.somethingWrong);
    } catch {
      setErr(t.common.somethingWrong);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID="home-newsletter" style={[s.block, { backgroundColor: c.amberSoft }]}>
      <View style={[s.badgeIcon, { backgroundColor: c.amber }]}><Mail size={22} color="#1A1206" /></View>
      <T v="display">{pick(section, "title", locale) ?? t.home.newsletterTitle}</T>
      <T v="small" color="mute">{pick(section, "body", locale) ?? t.home.newsletterBody}</T>
      <Input value={email} onChangeText={setEmail} placeholder={t.home.newsletterPlaceholder} keyboardType="email-address" autoCapitalize="none" autoComplete="email" ltr error={err} />
      <Button kind="dark" title={t.home.newsletterCta} loading={busy} disabled={!email.includes("@")} onPress={submit} />
    </View>
  );
}

const s = StyleSheet.create({
  cat: { width: 128, height: 168, borderRadius: radius.lg, overflow: "hidden", justifyContent: "flex-end" },
  catName: { color: "#FFFFFF", padding: 12, fontSize: 15, lineHeight: 22 },
  coll: { height: 380, borderRadius: radius.xl, overflow: "hidden", justifyContent: "flex-end" },
  feature: { borderRadius: radius.xl, padding: 8, overflow: "hidden" },
  block: { marginTop: 28, marginHorizontal: 16, borderRadius: radius.xl, padding: 22, gap: 8 },
  badgeIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  step: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  review: { width: 240, minHeight: 200, borderRadius: radius.lg, padding: 16, borderWidth: 1, borderColor: "transparent" },
  stat: { flex: 1, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 6, gap: 2 },
  row: { marginTop: 28, marginHorizontal: 16, borderRadius: radius.xl, padding: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 14 },
});
