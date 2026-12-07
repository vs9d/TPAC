import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { ZoomIn } from "react-native-reanimated";
import { CalendarClock, Check, ImagePlus, Link2Off, Lock, Minus, Plus, Users } from "lucide-react-native";
import { PLACEMENT_LABEL } from "@site/group-template";
import { rpc, rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate } from "@/lib/format";
import { pickImage } from "@/lib/creators";
import { uploadFile, uploadError } from "@/lib/uploads";
import { createTempStudio } from "@/lib/studio/store";
import { fixedUrls, GROUP_SIZES, type GroupOrder } from "@/lib/group";
import type { StudioData } from "@/lib/studio/model";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Img } from "@/components/ui/img";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty } from "@/components/ui/empty";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { StudioScreen } from "@/components/studio/studio-screen";

type Found = { group: GroupOrder; count: number } | null;

/** A member opens the group link: their own piece in the studio, or (a store product) name + size. */
export default function GroupJoin() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useQuery({ queryKey: ["group", code], queryFn: () => rpcPublic<Found>("group.byCode", code) });
  const own = !!q.data?.group.garment && !q.data.group.closed;
  const studio = useQuery({ queryKey: ["designer"], enabled: own, staleTime: 10 * 60_000, queryFn: () => rpcPublic<StudioData>("app.designer") });
  // the member's piece is designed apart from the customer's own draft (that one stays as it was)
  const [store] = useState(createTempStudio);

  if (q.isLoading || (own && studio.isLoading)) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><View style={{ padding: 16, gap: 12 }}><Skeleton h={130} r={radius.xl} /><Skeleton h={320} r={radius.xl} /></View></View>;
  if (q.isError) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><ErrorState onRetry={() => void q.refetch()} /></View>;
  const found = q.data;
  if (!found) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header /><Empty icon={Link2Off} title={tr("الرابط غير صحيح", "This link isn't valid")} body={tr("تأكد من الرابط ويا المنظّم.", "Check the link with the organiser.")} action={tr("الرئيسية", "Home")} onAction={() => router.replace("/")} /></View>;
  const g = found.group;

  if (g.closed) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr("طلب جماعي", "Group order")} />
        <View style={{ padding: 16, gap: 14 }}>
          <GroupTitle g={g} count={found.count} />
          <View style={{ padding: 18, borderRadius: radius.lg, backgroundColor: c.bone, flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Lock size={20} color={c.ink} />
            <T v="label" style={{ flex: 1 }}>{g.status === "submitted" ? tr("انرسل الطلب لـ TPAC — التسجيل انتهى.", "The order was sent to TPAC — the list is closed.") : tr("التسجيل انغلق. تواصل ويا المنظّم.", "The list is closed. Contact the organiser.")}</T>
          </View>
        </View>
      </View>
    );
  }

  if (own && studio.data) {
    const garment = studio.data.garments.find((x) => x.code === g.garment);
    const sizes = garment ? GROUP_SIZES.filter((s) => garment.sizes.includes(s)) : GROUP_SIZES;
    return (
      <StudioScreen store={store} group={{
        code: g.code, title: g.title, organizer: g.organizer_name, garment: g.garment!, colorId: g.color_id, template: g.template,
        fixedUrls: fixedUrls(g), sizes, count: found.count, deadline: g.deadline, idea: g.idea,
      }} />
    );
  }
  return <ProductJoin g={g} count={found.count} locale={locale} />;
}

function GroupTitle({ g, count }: { g: GroupOrder; count: number }) {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  return (
    <View style={{ gap: 8 }}>
      <T v="caption" style={{ color: c.pine }}>{tr(`طلب جماعي · ينظمه ${g.organizer_name}`, `Group order · organised by ${g.organizer_name}`)}</T>
      <T v="display">{g.title}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: c.bone }}><Users size={14} color={c.ink} /><T v="caption">{tr(`${count} قطعة لحد هسه`, `${count} pieces so far`)}</T></View>
        {g.deadline ? <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: c.bone }}><CalendarClock size={14} color={c.ink} /><T v="caption">{tr("آخر موعد:", "Until")} {formatDate(g.deadline, locale)}</T></View> : null}
      </View>
      {g.idea ? <T v="small" color="mute">{g.idea}</T> : null}
    </View>
  );
}

/** A store product: name, size, and the name to print or a design, nothing else to design. */
function ProductJoin({ g, count }: { g: GroupOrder; count: number; locale: string }) {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const qc = useQueryClient();
  const kind = g.template.member.kind;
  const where = PLACEMENT_LABEL[g.template.member.placement][isAr ? 0 : 1];
  const sizes = g.product?.sizes.length ? GROUP_SIZES.filter((s) => g.product!.sizes.includes(s)) : GROUP_SIZES;
  const [v, setV] = useState({ name: "", size: "", qty: 1, note: "", print: "" });
  const [art, setArt] = useState<{ id: string; uri: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const upload = async () => {
    const img = await pickImage();
    if (!img) return;
    setUploading(true);
    try { const up = await uploadFile({ uri: img.uri, type: img.type }, "design"); setArt({ id: up.id, uri: img.uri }); } catch (e) { toast.error(uploadError(e, isAr)); }
    setUploading(false);
  };
  const submit = async () => {
    setTried(true);
    if (v.name.trim().length < 2) return toast.error(tr("اكتب اسمك", "Write your name"));
    if (!v.size) return toast.error(tr("اختار قياسك", "Pick your size"));
    if (kind === "name" && !v.print.trim()) return toast.error(tr(`اكتب الاسم اللي ينطبع على ${where}`, `Write the name to print on the ${where.toLowerCase()}`));
    if (kind === "design" && !art) return toast.error(tr(`ارفع تصميمك لـ${where}`, `Upload your design for the ${where.toLowerCase()}`));
    setBusy(true);
    const r = await rpc<{ ok: true } | { ok: false; error: string; fields?: Record<string, string> }>("group.joinGroupOrder", g.code, {
      name: v.name.trim(), size_code: v.size, quantity: v.qty, print_name: kind === "name" ? v.print.trim() : undefined, artwork_id: kind === "design" ? art?.id : undefined, note: v.note.trim() || undefined,
    }).catch(() => ({ ok: false as const, error: "network" }));
    setBusy(false);
    if (!r.ok) return toast.error(r.error === "closed" ? tr("التسجيل انغلق", "This list is closed") : r.error === "full" ? tr("القائمة امتلت", "The list is full") : t.common.somethingWrong);
    setDone(v.name.trim());
    setV({ name: "", size: "", qty: 1, note: "", print: "" });
    setArt(null);
    setTried(false);
    void qc.invalidateQueries({ queryKey: ["group", g.code] });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Header title={tr("طلب جماعي", "Group order")} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <GroupTitle g={g} count={count} />
        {g.product ? (
          <Pressy onPress={() => router.push(`/product/${g.product!.slug}`)} style={{ flexDirection: "row", gap: 12, padding: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, alignItems: "center" }}>
            {g.product.image ? <Img src={g.product.image} style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: c.bone }} contentFit="cover" /> : null}
            <T v="label" style={{ flex: 1, textDecorationLine: "underline" }}>{isAr ? g.product.name_ar : g.product.name_en}</T>
          </Pressy>
        ) : null}
        {done ? (
          <Animated.View entering={ZoomIn} style={{ alignItems: "center", gap: 10, padding: 22, borderRadius: radius.xl, backgroundColor: c.pineSoft }}>
            <Check size={36} color={c.pine} />
            <T v="title" testID="group-joined">{tr(`تم تسجيلك يا ${done} 🎉`, `You're on the list, ${done} 🎉`)}</T>
            <T v="small" color="mute" style={{ textAlign: "center" }}>{tr("المنظّم يشوف اسمك وقياسك ويكمل الطلب.", "The organiser sees your name and size and completes the order.")}</T>
            <Button kind="outline" title={tr("سجّل شخص ثاني", "Add someone else")} onPress={() => setDone(null)} />
          </Animated.View>
        ) : (
          <View style={{ gap: 16, padding: 16, borderRadius: radius.xl, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
            <Input label={tr("اسمك *", "Your name *")} value={v.name} maxLength={80} autoComplete="name" onChangeText={(name) => setV({ ...v, name })} error={tried && v.name.trim().length < 2 ? tr("اكتب اسمك", "Write your name") : null} />
            <View style={{ gap: 8 }}>
              <T v="label">{tr("قياسك *", "Your size *")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {sizes.map((s) => (
                  <Pressy key={s} accessibilityState={{ selected: v.size === s }} onPress={() => setV({ ...v, size: s })}
                    style={{ minWidth: 56, height: 46, paddingHorizontal: 10, borderRadius: radius.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: v.size === s ? c.ink : c.line, backgroundColor: v.size === s ? c.ink : c.bg }}>
                    <T v="label" style={{ color: v.size === s ? c.bg : c.ink }}>{s}</T>
                  </Pressy>
                ))}
              </View>
              <Pressy onPress={() => router.push("/size-finder")}><T v="caption" style={{ textDecorationLine: "underline" }}>{tr("ما تعرف قياسك؟", "Not sure of your size?")}</T></Pressy>
            </View>
            {kind === "name" ? <Input label={tr(`الاسم اللي ينطبع على ${where} *`, `Name to print on the ${where.toLowerCase()} *`)} value={v.print} maxLength={30} onChangeText={(print) => setV({ ...v, print })} placeholder={tr("مثلاً: Ali أو علي", "e.g. Ali")} /> : null}
            {kind === "design" ? (
              <Pressy onPress={() => void upload()} disabled={uploading} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 56, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: art ? c.pine : c.stone }}>
                {art ? <Img src={art.uri} style={{ width: 40, height: 40, borderRadius: 8 }} contentFit="contain" /> : <ImagePlus size={20} color={c.mute} />}
                <T v="label" style={{ color: art ? c.pine : c.mute }}>{uploading ? t.designer.uploading : art ? tr("تم — غيّر الصورة", "Done — change image") : tr(`ارفع تصميمك لـ${where}`, `Upload your design for the ${where.toLowerCase()}`)}</T>
              </Pressy>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <T v="label">{tr("العدد", "Pieces")}</T>
              <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.line, borderRadius: 99 }}>
                <Pressy accessibilityLabel="-" onPress={() => setV({ ...v, qty: Math.max(1, v.qty - 1) })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Minus size={16} color={c.ink} /></Pressy>
                <T v="label" style={{ width: 28, textAlign: "center" }}>{v.qty}</T>
                <Pressy accessibilityLabel="+" onPress={() => setV({ ...v, qty: Math.min(20, v.qty + 1) })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Plus size={16} color={c.ink} /></Pressy>
              </View>
            </View>
            <Input label={tr("ملاحظة (اختياري)", "Note (optional)")} value={v.note} maxLength={200} onChangeText={(note) => setV({ ...v, note })} />
            <Button icon={Check} title={tr("سجّلني", "Add me")} loading={busy} disabled={uploading} onPress={() => void submit()} />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
