import { useState } from "react";
import { Alert as RNAlert, Platform, RefreshControl, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Copy, Link2, Share2, Trash2 } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatNumber } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { card } from "@/components/creators/bits";

interface L { designs: { id: string; title: string }[]; links: { id: string; url: string; label: string; design: string | null; clicks: number; orders: number; pieces: number }[] }

const ask = (msg: string) => new Promise<boolean>((resolve) => {
  if (Platform.OS === "web") return resolve(!!globalThis.confirm?.(msg));
  RNAlert.alert(msg, undefined, [{ text: "✕", style: "cancel", onPress: () => resolve(false) }, { text: "✓", style: "destructive", onPress: () => resolve(true) }]);
});

/** My links (thetpac.com/creator-studio/links): a tracking link per post or story, with its visits, orders and pieces. */
export default function Links() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["studio-links", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<L | null>("app.studio.links") });
  const [label, setLabel] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const num = (n: number) => formatNumber(n, locale);
  const d = q.data;
  const make = async () => {
    if (label.trim().length < 2) return toast.error(tr("اكتب اسم للرابط", "Name the link"));
    setBusy(true);
    const r = await rpc<{ ok: boolean }>("creators.createCreatorLink", { creator_product_id: target, label: label.trim() }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!r.ok) return toast.error(tr("ما صار — جرّب مرة ثانية", "Didn't work — try again"));
    toast.success(tr("انسوّى الرابط ✓", "Link created ✓"));
    setLabel("");
    void q.refetch();
  };
  const remove = async (id: string) => {
    if (!(await ask(tr("تمسح هالرابط؟ أرقامه تنمسح وياه.", "Delete this link? Its numbers go with it.")))) return;
    await rpc("creators.deleteCreatorLink", id).catch(() => undefined);
    void q.refetch();
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("روابطي", "My links")} cart={false} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={180} r={radius.xl} /><Skeleton h={100} r={radius.lg} /></View>
      ) : q.isError || !d ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView testID="studio-links" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>
          <View style={card(c)}>
            <T v="h3">{tr("رابط جديد", "New link")}</T>
            <Input testID="link-label" label={tr("اسم الرابط", "Link name")} value={label} onChangeText={setLabel} placeholder={tr("اسم الرابط (مثلاً: ستوري إنستغرام)", "Link name (e.g. Instagram story)")} maxLength={60} />
            <T v="label">{tr("يفتح على", "Opens")}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Chip label={tr("صفحتي", "My page")} active={target === null} onPress={() => setTarget(null)} />
              {d.designs.map((x) => <Chip key={x.id} label={x.title} active={target === x.id} onPress={() => setTarget(x.id)} />)}
            </View>
            <Button testID="link-make" icon={Link2} loading={busy} title={tr("رابط جديد", "New link")} onPress={() => void make()} />
          </View>
          {d.links.map((l) => (
            <View key={l.id} style={card(c)}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <T v="label">{l.label}</T>
                  <T v="caption" color="mute">{l.design ? tr(`يفتح: ${l.design}`, `Opens: ${l.design}`) : tr("يفتح صفحتك", "Opens your page")}</T>
                </View>
                <IconButton icon={Trash2} size={38} label={tr("مسح الرابط", "Delete link")} onPress={() => void remove(l.id)} />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.bone, borderRadius: radius.md, paddingStart: 12 }}>
                <T v="small" style={{ flex: 1, writingDirection: "ltr" }} numberOfLines={1}>{l.url}</T>
                <IconButton icon={Copy} size={38} label={tr(`انسخ ${l.url}`, `Copy ${l.url}`)} onPress={() => { void Clipboard.setStringAsync(`https://${l.url}`); toast.success(tr("انسخ ✓", "Copied ✓")); }} />
                <IconButton icon={Share2} size={38} label={tr("شارك", "Share")} onPress={() => void Share.share({ message: `https://${l.url}`, url: `https://${l.url}` }).catch(() => undefined)} />
              </View>
              <View style={{ flexDirection: "row", gap: 16 }}>
                <T v="small"><T v="label">{num(l.clicks)}</T> {tr("زيارات", "visits")}</T>
                <T v="small"><T v="label">{num(l.orders)}</T> {tr("طلبات", "orders")}</T>
                <T v="small"><T v="label">{num(l.pieces)}</T> {tr("قطع", "pieces")}</T>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
