import { useState } from "react";
import { Linking, RefreshControl, ScrollView, Share, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Check, Copy, Link2Off, Lock, LockOpen, MessageCircle, Send, Share2, Trash2, Users } from "lucide-react-native";
import { PLACEMENT_LABEL } from "@site/group-template";
import { rpc, rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { fixedUrls, groupLink, useMyGroups, type GroupManage, type GroupMember } from "@/lib/group";
import type { StudioData } from "@/lib/studio/model";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Img } from "@/components/ui/img";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { GroupPiece } from "@/components/group/piece-preview";

type Res = { ok: true; request_number?: string } | { ok: false; error: string };

/** The organiser's page (thetpac.com/group/manage/<token>): the link to share, who joined, and sending it to TPAC. */
export default function GroupManageScreen() {
  const { token, new: fresh } = useLocalSearchParams<{ token: string; new?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { t, isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const mine = useMyGroups();
  const q = useQuery({ queryKey: ["group-manage", token], queryFn: () => rpcPublic<GroupManage | null>("app.group.manage", token), refetchInterval: 20_000 });
  const studio = useQuery({ queryKey: ["designer"], enabled: !!q.data?.group.garment, staleTime: 10 * 60_000, queryFn: () => rpcPublic<StudioData>("app.designer") });
  const [peek, setPeek] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "send" | { remove: GroupMember }>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (q.isLoading) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><View style={{ padding: 16, gap: 12 }}><Skeleton h={60} w="70%" /><Skeleton h={150} r={radius.xl} /><Skeleton h={240} r={radius.xl} /></View></View>;
  if (q.isError) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><ErrorState onRetry={() => void q.refetch()} /></View>;
  const data = q.data;
  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><Empty icon={Link2Off} title={tr("ما لكينا هالطلب", "Group not found")} body={tr("يمكن الرابط ناقص.", "The link may be incomplete.")} action={tr("طلب جماعي جديد", "New group order")} onAction={() => { mine.remove(token); router.replace("/group"); }} /></View>;
  const { group: g, members, request_number, previews, memberArt } = data;
  const link = groupLink(g.code, locale);
  const msg = tr(`سجّل اسمك وقياسك لطلب «${g.title}» 👕\n${link}`, `Add your name and size for “${g.title}” 👕\n${link}`);
  const total = members.reduce((n, m) => n + m.quantity, 0);
  const bySize = members.reduce<Record<string, number>>((a, m) => ({ ...a, [m.size_code]: (a[m.size_code] ?? 0) + m.quantity }), {});
  const submitted = g.status === "submitted";
  const kind = g.template.member.kind;
  const where = PLACEMENT_LABEL[g.template.member.placement][isAr ? 0 : 1];
  const shown = members.find((m) => m.id === peek) ?? members[0] ?? null;
  const half = (Math.min(width, 520) - 32 - 32 - 10) / 2;

  const run = async (key: string, fn: () => Promise<Res>, ok?: string) => {
    setBusy(key);
    const r = await fn().catch((): Res => ({ ok: false, error: "network" }));
    setBusy(null);
    setConfirm(null);
    if (!r.ok) return toast.error(r.error === "empty" ? tr("ما أحد سجّل بعد", "Nobody has joined yet") : r.error === "already" ? tr("انرسل من قبل", "Already sent") : t.common.somethingWrong);
    if (ok) toast.success(ok);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    void q.refetch();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("صفحة المنظّم", "Organiser page")} />
      <ScrollView testID="group-manage" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + (submitted ? 40 : 120) }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}>
        <View style={{ gap: 4 }}>
          <T v="display">{g.title}</T>
          <T v="small" color="mute">
            {g.product ? (isAr ? g.product.name_ar : g.product.name_en) : null}
            {g.deadline ? `${g.product ? " · " : ""}${tr("آخر موعد", "until")} ${formatDate(g.deadline, locale)}` : ""}
            {g.status === "closed" ? ` · ${tr("التسجيل مقفول", "list closed")}` : ""}
          </T>
        </View>
        {fresh ? <Animated.View entering={FadeInDown} style={{ padding: 14, borderRadius: radius.lg, backgroundColor: c.amberSoft }}><T v="label">{tr("انسوّى الرابط ✓ الطلب محفوظ بالتطبيق — تلكاه بصفحة «طلب جماعي». دز الرابط اللي جوة بالكروب.", "Your link is ready ✓ It's saved in the app under “Group order”. Send the link below to the group.")}</T></Animated.View> : null}

        {submitted ? (
          <View style={{ flexDirection: "row", gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: c.pineSoft }}>
            <Check size={20} color={c.pine} />
            <T v="label" testID="group-sent" style={{ flex: 1, color: c.pine }}>{tr(`انرسل الطلب لـ TPAC${request_number ? ` (رقم ${request_number})` : ""}. نتواصل وياك بالسعر والتفاصيل.`, `Sent to TPAC${request_number ? ` (no. ${request_number})` : ""}. We'll contact you with the price and details.`)}</T>
          </View>
        ) : (
          <View style={{ gap: 12, padding: 16, borderRadius: radius.xl, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
            <T v="h3">{tr("دز هذا الرابط بالكروب", "Send this link to the group")}</T>
            <Pressy testID="group-link" onPress={() => { void Clipboard.setStringAsync(link); setCopied(true); }} style={{ padding: 12, borderRadius: radius.md, backgroundColor: c.bg, borderWidth: 1, borderColor: c.line }}>
              <T v="small" style={{ writingDirection: "ltr", textAlign: "left" }}>{link}</T>
            </Pressy>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}><Button kind="outline" icon={copied ? Check : Copy} title={copied ? tr("انّسخ", "Copied") : tr("نسخ", "Copy")} onPress={() => { void Clipboard.setStringAsync(link); setCopied(true); }} /></View>
              <View style={{ flex: 1 }}><Button icon={MessageCircle} title={tr("واتساب", "WhatsApp")} onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`).catch(() => undefined)} /></View>
            </View>
            <Button kind="ghost" icon={Share2} title={tr("مشاركة بطريقة ثانية", "Share another way")} onPress={() => void Share.share({ message: msg }).catch(() => undefined)} />
            <T v="caption" color="mute">{tr("هالصفحة إلك بس — منها تشوف القائمة وترسلها. لا تدزها للكروب.", "This page is only for you — it's where you see and send the list. Don't share it.")}</T>
          </View>
        )}

        {g.garment && studio.data ? (
          <View style={{ gap: 10, padding: 16, borderRadius: radius.xl, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
            <T v="h3">{tr("القطعة", "The piece")}</T>
            {kind !== "none" ? <T v="small" color="mute">{tr(`كل واحد يضيف ${kind === "name" ? "اسمه" : "تصميمه"} على ${where}`, `Everyone adds their ${kind === "name" ? "name" : "design"} on the ${where.toLowerCase()}`)}</T> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              {shown && previews[shown.id] ? (
                ([["front", previews[shown.id]!.front], ["back", previews[shown.id]!.back]] as const).map(([v, src]) => (
                  <View key={v} style={{ flex: 1, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.bone }}>
                    {src ? <Img src={src} style={{ width: "100%", aspectRatio: 6 / 7 }} contentFit="contain" /> : <View style={{ aspectRatio: 6 / 7 }} />}
                    <T v="caption" style={{ textAlign: "center", paddingVertical: 5 }}>{v === "front" ? tr("الأمام", "Front") : tr("الخلف", "Back")} — {shown.name}</T>
                  </View>
                ))
              ) : (
                (["front", "back"] as const).map((v) => (
                  <GroupPiece key={v} data={studio.data!} garment={g.garment!} colorId={g.color_id} template={g.template} fixed={fixedUrls(g)} view={v} width={half}
                    name={shown?.print_name ?? ""} image={shown?.artwork_id && memberArt[shown.artwork_id] ? { uri: memberArt[shown.artwork_id]!, width: 600, height: 600 } : null}
                    label={`${v === "front" ? tr("الأمام", "Front") : tr("الخلف", "Back")}${shown ? ` — ${shown.name}` : ""}`} />
                ))
              )}
            </View>
            {members.length ? <T v="caption" color="mute">{tr("اضغط على أي اسم بالقائمة حتى تشوف قطعته.", "Tap a name in the list to see their piece.")}</T> : null}
          </View>
        ) : null}

        <View style={{ gap: 12, padding: 16, borderRadius: radius.xl, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Users size={20} color={c.pine} />
            <View style={{ flex: 1 }}>
              <T v="h3">{tr("اللي سجّلوا", "Who joined")}</T>
              <T v="small" color="mute" testID="group-total">{tr(`${members.length} شخص · ${total} قطعة`, `${members.length} people · ${total} pieces`)}</T>
            </View>
          </View>
          {Object.keys(bySize).length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {Object.entries(bySize).map(([s, n]) => <View key={s} style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: c.bone, justifyContent: "center" }}><T v="caption">{s} × {n}</T></View>)}
            </View>
          ) : null}
          {members.length === 0 ? (
            <View style={{ padding: 18, borderRadius: radius.lg, backgroundColor: c.bone, alignItems: "center" }}><T v="small" color="mute">{tr("ما أحد سجّل بعد — دز الرابط بالكروب.", "Nobody yet — send the link to the group.")}</T></View>
          ) : (
            members.map((m, i) => {
              const on = shown?.id === m.id;
              return (
                <Pressy key={m.id} onPress={() => setPeek(m.id)} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
                  <T v="caption" color="mute" style={{ width: 22 }}>{i + 1}</T>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="label" style={{ color: on ? c.pine : c.ink }}>{m.name}</T>
                    {kind === "name" && m.print_name ? <T v="caption" color="mute">{tr(`ينطبع: «${m.print_name}»`, `Prints: “${m.print_name}”`)}</T> : null}
                    {m.note ? <T v="caption" color="mute">{m.note}</T> : null}
                  </View>
                  {kind === "design" && m.artwork_id && memberArt[m.artwork_id] ? <Img src={memberArt[m.artwork_id]} style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: c.bone }} contentFit="contain" /> : null}
                  <View style={{ paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: c.bone, justifyContent: "center" }}><T v="label">{m.size_code}{m.quantity > 1 ? ` × ${m.quantity}` : ""}</T></View>
                  {!submitted ? (
                    <Pressy accessibilityLabel={tr(`حذف ${m.name}`, `Remove ${m.name}`)} onPress={() => setConfirm({ remove: m })} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><Trash2 size={17} color={c.mute} /></Pressy>
                  ) : null}
                </Pressy>
              );
            })
          )}
        </View>
      </ScrollView>

      {!submitted ? (
        <View style={{ position: "absolute", start: 12, end: 12, bottom: Math.max(insets.bottom, 12), flexDirection: "row", gap: 10, padding: 10, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}>
          <Button kind="outline" icon={g.status === "open" ? Lock : LockOpen} title={g.status === "open" ? tr("اقفل", "Close") : tr("افتح", "Reopen")} loading={busy === "lock"}
            onPress={() => void run("lock", () => rpc<Res>("group.setGroupOpen", token, g.status !== "open"), g.status === "open" ? tr("انقفل التسجيل", "Closed") : tr("انفتح التسجيل", "Reopened"))} />
          <View style={{ flex: 1 }}><Button testID="group-send" icon={Send} title={tr("إرسال الطلب لـ TPAC", "Send to TPAC")} disabled={!members.length} onPress={() => setConfirm("send")} /></View>
        </View>
      ) : null}

      <Sheet open={!!confirm} onClose={() => setConfirm(null)} title={confirm === "send" ? tr("ترسل الطلب؟", "Send the order?") : tr("تحذف الاسم؟", "Remove this person?")}
        footer={confirm === "send"
          ? <Button testID="group-send-confirm" icon={Send} title={tr(`أرسل (${total} قطعة)`, `Send (${total} pieces)`)} loading={busy === "send"} onPress={() => void run("send", () => rpc<Res>("group.submitGroupOrder", token), tr("انرسل الطلب ✓", "Sent ✓"))} />
          : confirm ? <Button kind="danger" icon={Trash2} title={tr(`حذف ${confirm.remove.name}`, `Remove ${confirm.remove.name}`)} loading={busy === "del"} onPress={() => void run("del", () => rpc<Res>("group.removeGroupMember", token, confirm.remove.id))} /> : null}>
        <T v="body" color="mute">{confirm === "send" ? tr("بعد الإرسال ما ينضاف أحد، ونرجع لك بالسعر والتفاصيل.", "After sending nobody can join; we'll come back with the price and details.") : tr("ينشال من القائمة، ويكدر يسجّل من جديد بالرابط.", "They're removed from the list and can join again with the link.")}</T>
      </Sheet>
    </View>
  );
}
