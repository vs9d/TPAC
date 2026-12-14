import { useEffect, useState } from "react";
import { FlatList, Linking, Share, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { AlertTriangle, Globe, Share2, Sparkles, UserCheck, UserPlus, UserX } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { radius, useTheme } from "@/lib/theme";
import { formatNumber } from "@/lib/format";
import { CREATOR_SOCIALS } from "@/lib/creators";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { IconButton } from "@/components/ui/icon-button";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { Avatar, DesignTile, VerifiedBadge, VERIFIED_BLUE } from "@/components/creators/bits";
import { ReportMenu } from "@/components/report-menu";
import { authorKey, useVisible } from "@/lib/moderation";

interface Page {
  creator: { user_id: string; username: string; display_name: string; bio: string | null; avatar_url: string | null; cover_url: string | null; socials: Record<string, string>; notice?: string | null; verified?: boolean };
  followers: number; following: boolean;
  items: { id: string; slug: string; title: string; price: number; image: string | null }[];
}

/** A creator's public page (thetpac.com/creator/[username]): designs, follow, share, their accounts. */
export default function CreatorPage() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useSession((s) => s.me);
  const qc = useQueryClient();
  const key = ["creator-page", username, me?.id ?? null];
  const q = useQuery({ queryKey: key, queryFn: () => rpc<Page | null>("app.creators.page", String(username ?? "")) });
  const d = q.data;
  const [busy, setBusy] = useState(false);
  const visible = useVisible();
  const col = (width - 16 * 2 - 12) / 2;

  // a visit to the page, counted once (the creator sees it in their stats)
  useEffect(() => {
    if (d?.creator.user_id) void rpc("creators.trackCreatorView", d.creator.user_id).catch(() => undefined);
  }, [d?.creator.user_id]);

  const follow = async () => {
    if (!d) return;
    if (!me) return router.push({ pathname: "/account/login", params: { next: `/creator/${d.creator.username}` } });
    setBusy(true);
    const r = await rpc<{ ok: boolean; following?: boolean }>("creators.toggleFollow", d.creator.user_id).catch(() => ({ ok: false as const }));
    setBusy(false);
    if (!r.ok) return toast.error(isAr ? "ما صار — جرّب مرة ثانية" : "Didn't work — try again");
    void Haptics.selectionAsync().catch(() => undefined);
    qc.setQueryData<Page | null>(key, (p) => (p ? { ...p, following: !!r.following, followers: p.followers + (r.following ? 1 : -1) } : p));
  };
  const url = `${SITE_URL}/${locale}/creator/${username}`;
  const share = () => void Share.share({ message: `${d?.creator.display_name ?? ""} — ${url}`, url }).catch(() => undefined);

  if (q.isLoading) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><View style={{ padding: 16, gap: 14 }}><Skeleton h={160} r={radius.xl} /><Skeleton h={260} r={radius.xl} /></View></View>;
  if (q.isError) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><ErrorState onRetry={() => void q.refetch()} /></View>;
  if (!d) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><Empty icon={UserX} title={isAr ? "ما لكينا هذا المبدع" : "Creator not found"} action={isAr ? "كل المبدعين" : "All creators"} onAction={() => router.replace("/creators")} /></View>;
  const cr = d.creator;
  const ak = authorKey("creator", cr.username);
  if (!visible("creator", cr.user_id, ak)) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><Empty icon={UserX} title={isAr ? "حظرت هذا المبدع أو بلّغت عليه" : "You blocked or reported this creator"} body={isAr ? "تكدر تلغي الحظر من حسابك ← المحتوى المحظور." : "You can undo this from Account → Blocked content."} action={isAr ? "كل المبدعين" : "All creators"} onAction={() => router.replace("/creators")} /></View>;
  const socials = CREATOR_SOCIALS.filter(([k]) => cr.socials?.[k]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={cr.display_name} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><ReportMenu kind="creator" id={cr.user_id} author={ak} authorName={cr.display_name} testID="report-creator" /><IconButton icon={Share2} label={isAr ? "شارك" : "Share"} onPress={share} /></View>} />
      <FlatList
        testID="creator-page"
        data={d.items}
        keyExtractor={(x) => x.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 32 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <View style={{ marginHorizontal: 16, height: 130, borderRadius: radius.xl, overflow: "hidden", backgroundColor: c.bar }}>
              {cr.cover_url ? <Img src={cr.cover_url} style={StyleSheet.absoluteFill} /> : null}
            </View>
            <View style={{ alignItems: "center", marginTop: -52, gap: 6, paddingHorizontal: 16 }}>
              <Avatar src={cr.avatar_url} name={cr.display_name} size={96} ring />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                <T v="title" center style={{ flexShrink: 1 }}>{cr.display_name}</T>
                {cr.verified ? <VerifiedBadge size={22} /> : null}
              </View>
              <T v="small" color="mute" style={{ writingDirection: "ltr" }}>@{cr.username}</T>
              {cr.verified ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: "rgba(29,155,240,0.12)" }}>
                  <VerifiedBadge size={15} />
                  <T v="caption" style={{ color: VERIFIED_BLUE, fontWeight: "700" }}>{isAr ? "مبدع موثّق من TPAC" : "Verified by TPAC"}</T>
                </View>
              ) : null}
              <T v="small" color="mute">{formatNumber(d.followers, locale)} {isAr ? "متابع" : d.followers === 1 ? "follower" : "followers"} · {formatNumber(d.items.length, locale)} {isAr ? "تصميم" : "designs"}</T>
              {cr.notice ? (
                <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, alignSelf: "stretch", marginTop: 8, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: c.danger, backgroundColor: c.dangerSoft }}>
                  <AlertTriangle size={18} color={c.danger} style={{ marginTop: 2 }} />
                  <T v="label" style={{ flex: 1, color: c.danger, lineHeight: 22 }}>{cr.notice}</T>
                </View>
              ) : null}
              {cr.bio ? <T v="small" center style={{ marginTop: 4 }}>{cr.bio}</T> : null}
              <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
                <Button testID="follow" kind={d.following ? "outline" : "primary"} icon={d.following ? UserCheck : UserPlus} loading={busy} title={d.following ? (isAr ? "تتابعه" : "Following") : (isAr ? "تابع" : "Follow")} onPress={() => void follow()} />
                <Button kind="soft" icon={Share2} title={isAr ? "شارك الصفحة" : "Share page"} onPress={share} />
              </View>
              {socials.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 6 }}>
                  {socials.map(([k, label]) => (
                    <Pressy key={k} accessibilityRole="link" onPress={() => void Linking.openURL(cr.socials[k]!).catch(() => undefined)} style={[s.social, { borderColor: c.line, backgroundColor: c.surface }]}>
                      <Globe size={14} color={c.ink} />
                      <T v="caption">{label}</T>
                    </Pressy>
                  ))}
                </View>
              ) : null}
            </View>
            <T v="h3" style={{ paddingHorizontal: 16, marginTop: 8 }}>{isAr ? "التصاميم" : "Designs"}</T>
          </View>
        }
        ListEmptyComponent={<Empty icon={Sparkles} title={isAr ? "تصاميمه جاية قريباً" : "Designs coming soon"} body={isAr ? "تابعه حتى توصلك أول ما ينشر." : "Follow to hear when they publish."} />}
        renderItem={({ item }) => <DesignTile d={item} width={col} creator={{ username: cr.username, display_name: cr.display_name }} />}
      />
    </View>
  );
}

const s = StyleSheet.create({
  social: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, height: 36 },
});
