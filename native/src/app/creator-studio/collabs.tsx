import { useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Handshake } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Empty } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";

interface R { id: string; share_percent: number; status: string; owner: { username: string; display_name: string } | null; title: string; slug: string | null }

/** Partnerships (thetpac.com/creator-studio/collabs): invitations from other creators, and designs I share in. */
export default function Collabs() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const me = useRequireUser();
  const q = useQuery({ queryKey: ["studio-collabs", me?.id], enabled: !!me, refetchOnMount: "always", queryFn: () => rpc<R[] | null>("app.studio.collabs") });
  const [busy, setBusy] = useState<string | null>(null);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const respond = async (id: string, accept: boolean) => {
    setBusy(id);
    const r = await rpc<{ ok: boolean }>("creators.respondCollaboration", { id, accept }).catch(() => ({ ok: false }));
    setBusy(null);
    if (!r.ok) return toast.error(tr("ما صار — يمكن انلغت الدعوة", "Couldn't — the invitation may be gone"));
    toast.success(accept ? tr("صرت شريك ✓", "You're a partner ✓") : tr("انرفضت الدعوة", "Declined"));
    void q.refetch();
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("الشراكات", "Collaborations")} cart={false} />
      {q.isLoading || !me ? (
        <View style={{ padding: 16, gap: 12 }}><Skeleton h={100} r={radius.lg} /></View>
      ) : q.isError || !q.data ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(x) => x.id}
          onRefresh={() => void q.refetch()}
          refreshing={q.isRefetching}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 32 }}
          ListHeaderComponent={<T v="small" color="mute">{tr("🤝 مبدع ثاني يكدر يدعوك تشاركه بتصميم بحصة من أرباحه. الحصة تبدي من أول بيعة بعد ما تقبل.", "🤝 Another creator can invite you into a design with a share of its earnings, from the first sale after you accept.")}</T>}
          ListEmptyComponent={<Empty icon={Handshake} title={tr("ماكو شراكات بعد", "No collaborations yet")} />}
          renderItem={({ item: r }) => (
            <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 6 }}>
              <T v="label">{r.title}</T>
              <T v="small" color="mute">{tr("من ", "From ")}<T v="small" color="pine" onPress={() => r.owner && router.push(`/creator/${r.owner.username}`)}>@{r.owner?.username}</T> · {tr(`حصتك ${r.share_percent}٪`, `your share ${r.share_percent}%`)}</T>
              {r.status === "pending" ? (
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Button size="sm" title={tr("اقبل", "Accept")} loading={busy === r.id} onPress={() => void respond(r.id, true)} />
                  <Button size="sm" kind="outline" title={tr("ارفض", "Decline")} disabled={busy === r.id} onPress={() => void respond(r.id, false)} />
                </View>
              ) : (
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <T v="caption" color="pine">{tr("شريك ✓", "Partner ✓")}</T>
                  {r.slug ? <Pressy onPress={() => router.push(`/product/${r.slug}`)}><T v="caption" color="pine" style={{ textDecorationLine: "underline" }}>{tr("شوف التصميم", "View design")}</T></Pressy> : null}
                </View>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}
