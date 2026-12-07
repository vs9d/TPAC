import { useEffect, useMemo, useState } from "react";
import { Alert as RNAlert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { AlignCenter, ExternalLink, Minus, Plus, RefreshCw, Save, Send, Trash2, UserPlus, X } from "lucide-react-native";
import { fitArtwork, mockupFor, resizeDesign } from "@site/print-config";
import type { GarmentType } from "@site/garments";
import { rpc } from "@/lib/api";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatIQD } from "@/lib/format";
import { CATEGORIES, cErr, earningPerPiece, pickImage, uploadCreatorImage } from "@/lib/creators";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Pressy } from "@/components/ui/pressy";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { Empty } from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";
import { StatusPill, card } from "@/components/creators/bits";
import { Placement, type Area, type Draft, type View0 } from "@/components/creators/placement";

interface Editor {
  listing: { id: string; product_id: string; title: string; description: string | null; category: string | null; tags: string[]; markup: number; status: string; review_note: string | null; slug: string | null; cover_color: string | null };
  garment_shape: GarmentType | null;
  views: View0[];
  colors: { id: string; hex: string; name_ar: string; name_en: string }[];
  sizes: string[]; chosenColors: string[]; chosenSizes: string[];
  designs: Omit<Draft, "key">[];
  base: number; maxMarkup: number | null; rule: { mode: "percent" | "fixed"; value: number }; reviewRequired: boolean;
  collabs: { id: string; share_percent: number; status: string; username: string; display_name: string }[];
}
const CEILING = 10_000_000;
const ask = (msg: string) => new Promise<boolean>((resolve) => {
  if (Platform.OS === "web") return resolve(!!globalThis.confirm?.(msg));
  RNAlert.alert(msg, undefined, [{ text: "✕", style: "cancel", onPress: () => resolve(false) }, { text: "✓", onPress: () => resolve(true) }]);
});
let seq = 0;
const key = () => `d${Date.now()}-${seq++}`;

/** A creator's design (thetpac.com/creator-studio/designs/[id]): artwork on TPAC's print areas, colours, sizes, price, earning, review. */
export default function DesignEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["studio-design", id, me?.id], enabled: !!me && !!id, queryFn: () => rpc<Editor | null>("app.studio.design", String(id)) });
  const e = q.data;
  const tr = (a: string, en: string) => (isAr ? a : en);
  const money = (n: number) => formatIQD(n, locale);

  const [ready, setReady] = useState(false);
  const [designs, setDesigns] = useState<Draft[]>([]);
  const [viewId, setViewId] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState("");
  const [colorIds, setColorIds] = useState<string[]>([]);
  const [cover, setCover] = useState<string | null>(null);
  const [sizes, setSizes] = useState<string[]>([]);
  const [markup, setMarkup] = useState(0);
  const [busy, setBusy] = useState<"save" | "submit" | "upload" | null>(null);
  const [invite, setInvite] = useState({ username: "", share: "" });

  useEffect(() => {
    if (!e || ready) return;
    setDesigns(e.designs.map((d) => ({ ...d, key: key() })));
    setViewId((e.views.find((v) => e.designs.some((d) => v.areas.some((a) => a.id === d.area_id))) ?? e.views[0])?.id ?? null);
    setTitle(e.listing.title);
    setDescription(e.listing.description ?? "");
    setCategory(e.listing.category ?? "");
    setTags(e.listing.tags.join("، "));
    const cols = e.chosenColors.length ? e.chosenColors : e.colors.slice(0, 2).map((x) => x.id);
    setColorIds(cols);
    setCover(e.listing.cover_color && cols.includes(e.listing.cover_color) ? e.listing.cover_color : cols[0] ?? null);
    setSizes(e.chosenSizes.length ? e.chosenSizes : e.sizes);
    setMarkup(e.listing.markup || Math.min(5000, e.maxMarkup ?? CEILING));
    setReady(true);
  }, [e, ready]);

  const view = e?.views.find((v) => v.id === viewId) ?? e?.views[0] ?? null;
  const previewColor = useMemo(() => e?.colors.find((x) => x.id === cover) ?? e?.colors.find((x) => colorIds.includes(x.id)) ?? null, [e, cover, colorIds]);
  const mockup = view && e ? mockupFor(view, e.garment_shape, previewColor) : null;
  const selected = designs.find((d) => d.key === sel) ?? null;
  const cap = e?.maxMarkup ?? CEILING;
  const earning = e ? earningPerPiece(markup, e.rule) : 0;
  const boxW = Math.min(width - 32, 520);
  const areaOf = (d: Draft) => e?.views.flatMap((v) => v.areas.map((a) => ({ a, v }))).find((x) => x.a.id === d.area_id) ?? null;

  const upload = async (area: Area, replace?: Draft) => {
    if (!e || !view) return;
    const img = await pickImage();
    if (!img) return;
    setBusy("upload");
    try {
      const up = await uploadCreatorImage("art", img, e.listing.product_id);
      const r = replace ? resizeDesign(replace, area, view, img.width, img.height, replace.width) : fitArtwork(area, view, img.width, img.height);
      const d: Draft = { key: replace?.key ?? key(), id: replace?.id, area_id: area.id, artwork_url: up.url, artwork_path: up.path, artwork_width: img.width, artwork_height: img.height, ...r };
      setDesigns((l) => (replace ? l.map((x) => (x.key === replace.key ? d : x)) : [...l, d]));
      setSel(d.key);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch (err) {
      toast.error((err as Error).message === "too_big" ? tr("الصورة أكبر من ١٢ ميغا", "Image is over 12 MB") : tr("ما قدرنا نرفع الصورة — PNG أو JPG لغاية ١٢ ميغا", "Couldn't upload — PNG or JPG up to 12 MB"));
    }
    setBusy(null);
  };
  const scale = (k: number) => {
    if (!selected) return;
    const av = areaOf(selected);
    if (!av) return;
    const r = resizeDesign(selected, av.a, av.v, selected.artwork_width, selected.artwork_height, Math.max(0.05, Math.min(1, selected.width * k)));
    setDesigns((l) => l.map((x) => (x.key === selected.key ? { ...x, ...r } : x)));
  };
  const center = () => selected && setDesigns((l) => l.map((x) => (x.key === selected.key ? { ...x, x: (1 - x.width) / 2, y: (1 - x.height) / 2 } : x)));
  const remove = () => { if (selected) { setDesigns((l) => l.filter((x) => x.key !== selected.key)); setSel(null); } };
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async (submit: boolean) => {
    if (!e) return;
    if (!designs.length) return toast.error(tr("ارفع تصميمك على القطعة أولاً", "Upload your design onto the garment first"));
    if (title.trim().length < 2) return toast.error(tr("اكتب اسم التصميم", "Give your design a name"));
    if (!colorIds.length || !sizes.length) return toast.error(tr("اختار لون ومقاس واحد على الأقل", "Pick at least one colour and size"));
    setBusy(submit ? "submit" : "save");
    type R = { ok: boolean; status?: string; error?: string; fields?: Record<string, string> };
    const r = await rpc<R>("app.studio.save", {
      id: e.listing.id, title: title.trim(), description: description.trim() || undefined, category: category || undefined,
      tags: tags.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 15), color_ids: colorIds, sizes, cover_color: cover && colorIds.includes(cover) ? cover : colorIds[0] ?? null,
      markup, submit,
      designs: designs.map(({ key: _k, ...d }) => d),
    }).catch((): R => ({ ok: false, error: "generic" }));
    setBusy(null);
    if (!r.ok) {
      return toast.error(r.fields?.markup ? tr(`أعلى إضافة مسموحة ${money(cap)}`, `Max markup is ${money(cap)}`) : r.error === "validation" ? tr("ما انحفظ — تأكد من الخانات", "Not saved — check the fields") : cErr(r.error, isAr));
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    toast.success(r.status === "approved" ? tr("انشر ✓ صار بمتجرك", "Published ✓") : r.status === "pending" ? tr("انرسل للمراجعة ✓ نبلغك أول ما ينقبل", "Sent for review ✓") : tr("انحفظ ✓", "Saved ✓"));
    void qc.invalidateQueries({ queryKey: ["studio-designs"] });
    void qc.invalidateQueries({ queryKey: ["studio"] });
    // reload the saved design from the server only once the fresh copy has arrived
    await q.refetch();
    setReady(false);
  };

  const inviteCollab = async () => {
    if (!e) return;
    const share = Math.round(Number(invite.share) || 0);
    const r = await rpc<{ ok: boolean; error?: string }>("creators.inviteCollaborator", { creator_product_id: e.listing.id, username: invite.username.trim().toLowerCase().replace(/^@/, ""), share_percent: share }).catch(() => ({ ok: false, error: "generic" }));
    if (!r.ok) {
      const m: Record<string, [string, string]> = { no_creator: ["ماكو مبدع مفعّل بهالاسم", "No active creator with that username"], self: ["ما تكدر تدعو نفسك", "You can't invite yourself"], too_much: ["مجموع حصص الشركاء ما يتعدى ٩٠٪ — حصتك لازم تبقى ١٠٪ على الأقل", "Partners' shares can't pass 90% — you keep at least 10%"] };
      return toast.error((m[r.error ?? ""] ?? ["تأكد من الاسم والحصة (١–٩٠٪)", "Check the username and share (1–90%)"])[isAr ? 0 : 1]);
    }
    toast.success(tr("انرسلت الدعوة ✓", "Invitation sent ✓"));
    setInvite({ username: "", share: "" });
    void q.refetch();
  };
  const endCollab = async (cid: string) => {
    if (!(await ask(tr("تنهي هالشراكة؟ (للمبيعات الجاية بس)", "End this partnership? (future sales only)")))) return;
    await rpc("creators.removeCollaborator", cid).catch(() => undefined);
    void q.refetch();
  };

  const shell = (body: React.ReactNode) => <View style={{ flex: 1, backgroundColor: c.bg }}><Header title={tr("التصميم", "Design")} cart={false} />{body}</View>;
  if (!me || q.isLoading || (e && !ready)) return shell(<View style={{ padding: 16, gap: 12 }}><Skeleton h={boxW * 1.15} r={radius.xl} /><Skeleton h={160} r={radius.xl} /></View>);
  if (q.isError) return shell(<ErrorState onRetry={() => void q.refetch()} />);
  if (!e || !view) return shell(<Empty icon={X} title={tr("ما لكينا هذا التصميم", "Design not found")} action={tr("تصاميمي", "My designs")} onAction={() => router.replace("/creator-studio/designs")} />);
  const viewDesigns = designs.filter((d) => view.areas.some((a) => a.id === d.area_id));
  const used = e.collabs.filter((x) => x.status !== "declined").reduce((n, x) => n + x.share_percent, 0);

  return shell(
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView testID="design-editor" keyboardShouldPersistTaps="handled" scrollEnabled contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 120 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <StatusPill status={e.listing.status} />
          {e.listing.status === "approved" && e.listing.slug ? (
            <Pressy onPress={() => router.push(`/product/${e.listing.slug}`)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><T v="small" color="pine" style={{ textDecorationLine: "underline" }}>{tr("شوفه بالمتجر", "View in store")}</T><ExternalLink size={14} color={c.pine} /></Pressy>
          ) : null}
        </View>
        {e.listing.review_note ? <View style={{ backgroundColor: c.amberSoft, borderRadius: radius.md, padding: 12 }}><T v="small"><T v="label">{tr("ملاحظة الإدارة: ", "Note from TPAC: ")}</T>{e.listing.review_note}</T></View> : null}

        <T v="small" color="mute">{tr("ارفع تصميمك (PNG بخلفية شفافة)، حرّكه بإصبع وكبّره بإصبعين ضمن مناطق الطباعة، وغيّر اللون حتى تشوف المعاينة. تقدر تحط تصميم على الأمام والخلف.", "Upload your design (transparent PNG), drag it with one finger and pinch to resize inside the print areas, and switch colours to preview. You can use the front and the back.")}</T>
        {e.views.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {e.views.map((v) => {
              const n = designs.filter((d) => v.areas.some((a) => a.id === d.area_id)).length;
              return <Chip key={v.id} testID={`view-${v.code}`} label={`${isAr ? v.name_ar : v.name_en}${n ? ` · ${n}` : ""}`} active={v.id === view.id} onPress={() => { setViewId(v.id); setSel(null); }} />;
            })}
          </ScrollView>
        ) : null}
        <View style={{ alignItems: "center" }}>
          <Placement view={view} mockup={mockup} width={boxW} designs={viewDesigns} selected={sel} onSelect={setSel}
            onChange={(k, r) => setDesigns((l) => l.map((x) => (x.key === k ? { ...x, ...r } : x)))} onAdd={(a) => void upload(a)} />
        </View>
        {busy === "upload" ? <T v="small" color="mute" center>{tr("نرفع التصميم…", "Uploading…")}</T> : null}
        {selected ? (
          <View style={[s.tools, { backgroundColor: c.surface, borderColor: c.line }]}>
            <IconButton icon={Minus} label={tr("صغّر", "Smaller")} size={42} onPress={() => scale(0.9)} />
            <IconButton icon={Plus} label={tr("كبّر", "Bigger")} size={42} onPress={() => scale(1.1)} />
            <IconButton icon={AlignCenter} label={tr("بالنص", "Centre")} size={42} onPress={center} />
            <IconButton icon={RefreshCw} label={tr("بدّل الصورة", "Replace image")} size={42} onPress={() => { const av = areaOf(selected); if (av) void upload(av.a, selected); }} />
            <IconButton icon={Trash2} label={tr("شيل التصميم", "Remove")} size={42} color={c.danger} onPress={remove} />
            {(() => { const av = areaOf(selected); return av ? <T v="caption" color="mute" style={{ flex: 1, textAlign: "center" }}>{Math.round(selected.width * av.a.max_width_cm)}×{Math.round(selected.height * av.a.max_height_cm)} {tr("سم", "cm")}</T> : null; })()}
          </View>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {view.areas.filter((a) => !designs.some((d) => d.area_id === a.id)).map((a) => (
              <Button key={a.id} size="sm" kind="soft" title={tr(`ارفع على ${a.name_ar}`, `Upload on ${a.name_en}`)} onPress={() => void upload(a)} disabled={busy === "upload"} />
            ))}
          </View>
        )}

        <View style={card(c)}>
          <Input testID="de-title" label={tr("اسم التصميم", "Design name")} maxLength={80} value={title} onChangeText={setTitle} />
          <Input label={tr("الوصف", "Description")} multiline maxLength={2000} value={description} onChangeText={setDescription} style={{ minHeight: 84, textAlignVertical: "top" }} />
          <T v="label">{tr("التصنيف", "Category")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {CATEGORIES.map(([k, ar, en]) => <Chip key={k} label={isAr ? ar : en} active={category === k} onPress={() => setCategory(category === k ? "" : k)} />)}
          </View>
          <Input label={tr("كلمات مفتاحية", "Tags")} value={tags} onChangeText={setTags} placeholder={tr("بغداد، خط، فن", "baghdad, art")} />
        </View>

        <View style={card(c)}>
          <T v="label">{tr("الألوان المتاحة للزبون", "Colours offered")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {e.colors.map((x) => <Chip key={x.id} testID={`color-${x.id}`} swatch={x.hex} label={isAr ? x.name_ar : x.name_en} active={colorIds.includes(x.id)} onPress={() => setColorIds((l) => toggle(l, x.id))} />)}
          </View>
          {colorIds.length > 1 ? (
            <>
              <T v="caption" color="mute">{tr("لون الصورة الرئيسية (والمعاينة):", "Main photo (and preview) colour:")}</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {e.colors.filter((x) => colorIds.includes(x.id)).map((x) => (
                  <Pressy key={x.id} accessibilityLabel={isAr ? x.name_ar : x.name_en} accessibilityState={{ selected: cover === x.id }} onPress={() => setCover(x.id)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: x.hex, borderWidth: cover === x.id ? 3 : 1, borderColor: cover === x.id ? c.pine : c.line }} />
                ))}
              </View>
            </>
          ) : null}
          <T v="label">{tr("المقاسات", "Sizes")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {e.sizes.map((x) => <Chip key={x} label={x} active={sizes.includes(x)} onPress={() => setSizes((l) => toggle(l, x))} />)}
          </View>
        </View>

        <View style={[card(c), { borderColor: c.pine, borderWidth: 1.5 }]}>
          <T v="h3">{tr("السعر وربحك", "Price and your earning")}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <IconButton icon={Minus} label={tr("نقّص", "Less")} size={42} onPress={() => setMarkup((m) => Math.max(0, m - 1000))} />
            <View style={{ flex: 1 }}>
              <Input testID="de-markup" label={tr("اللي تضيفه على السعر", "Your markup")} ltr keyboardType="number-pad" value={String(markup)} onChangeText={(v) => setMarkup(Math.max(0, Math.min(cap, Math.round(Number(v.replace(/[^\d]/g, "")) || 0))))} />
            </View>
            <IconButton icon={Plus} label={tr("زيد", "More")} size={42} onPress={() => setMarkup((m) => Math.min(cap, m + 1000))} />
          </View>
          <T v="caption" color="mute">{e.maxMarkup === null ? tr("تكدر تضيف اللي يعجبك — اكتب المبلغ.", "Add any amount — type it in.") : tr(`لحد ${money(e.maxMarkup)}`, `Up to ${money(e.maxMarkup)}`)}</T>
          <View style={s.line}><T v="small" color="mute">{tr("سعر القطعة الأساسي (من TPAC)", "Garment base price (set by TPAC)")}</T><T v="small">{money(e.base)}</T></View>
          <View style={s.line}><T v="small" color="mute">{tr("إضافتك", "Your markup")}</T><T v="small">+ {money(markup)}</T></View>
          <View style={[s.line, { borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6 }]}><T v="label">{tr("سعر البيع للزبون", "Customer price")}</T><T v="label">{money(e.base + markup)}</T></View>
          <View style={[s.line, { backgroundColor: c.pineSoft, borderRadius: radius.md, padding: 10 }]}><T v="label" color="pine">{tr("صافي ربحك لكل قطعة", "Your net per piece")}</T><T v="label" color="pine" testID="de-earning">{money(earning)}</T></View>
          <T v="caption" color="mute">{e.rule.mode === "percent" ? tr(`ربحك ${e.rule.value}% من إضافتك.`, `You earn ${e.rule.value}% of your markup.`) : tr(`ربحك ${money(e.rule.value)} ثابت لكل قطعة.`, `You earn a fixed ${money(e.rule.value)} per piece.`)} {tr("ينحسب من السيرفر وقت كل بيعة، ويصير قابل للسحب بعد ما يتسلم الزبون.", "It's worked out by the server at every sale, and becomes withdrawable after delivery.")}</T>
        </View>

        <View style={card(c)}>
          <T v="h3">{tr("شركاء التصميم", "Design partners")}</T>
          <T v="caption" color="mute">{tr(`تصميم مشترك؟ ادعو مبدع ثاني بحصة من أرباح هالتصميم. الحصة تبدي من أول بيعة بعد ما يقبل. حصتك هسه ${100 - used}٪.`, `Made it together? Invite another creator with a share of this design's earnings, from the first sale after they accept. Your share now: ${100 - used}%.`)}</T>
          {e.collabs.filter((x) => x.status !== "declined").map((x) => (
            <View key={x.id} style={[s.line, { alignItems: "center" }]}>
              <T v="small" style={{ flex: 1 }}><T v="small" style={{ writingDirection: "ltr" }}>@{x.username}</T> · {x.share_percent}٪ · <T v="small" color={x.status === "accepted" ? "pine" : "mute"}>{x.status === "accepted" ? tr("شريك ✓", "Partner ✓") : tr("ينتظر الموافقة", "Waiting")}</T></T>
              <IconButton icon={X} size={36} label={tr("إنهاء الشراكة", "End partnership")} onPress={() => void endCollab(x.id)} />
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
            <View style={{ flex: 2 }}><Input label={tr("اسم مستخدم المبدع", "Creator username")} ltr autoCapitalize="none" value={invite.username} onChangeText={(v) => setInvite((x) => ({ ...x, username: v }))} /></View>
            <View style={{ flex: 1 }}><Input label={tr("حصته ٪", "Share %")} ltr keyboardType="number-pad" value={invite.share} onChangeText={(v) => setInvite((x) => ({ ...x, share: v }))} /></View>
          </View>
          <Button size="sm" kind="soft" icon={UserPlus} title={tr("ادعو", "Invite")} disabled={!invite.username || !invite.share} onPress={() => void inviteCollab()} style={{ alignSelf: "flex-start" }} />
        </View>
      </ScrollView>
      <View style={[s.bar, { paddingBottom: insets.bottom + 10, backgroundColor: c.bg, borderTopColor: c.line }]}>
        {busy === "save" || busy === "submit" ? <T v="caption" color="mute" center style={{ width: "100%" }}>{tr("نجهّز صور المعاينة ونحفظ…", "Making the mockups and saving…")}</T> : null}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button testID="de-save" kind="outline" icon={Save} title={tr("حفظ", "Save")} loading={busy === "save"} disabled={!!busy} onPress={() => void save(false)} style={{ flex: 1 }} />
          <Button testID="de-submit" icon={Send} title={e.reviewRequired ? tr("إرسال للمراجعة", "Send for review") : tr("نشر", "Publish")} loading={busy === "submit"} disabled={!!busy} onPress={() => void save(true)} style={{ flex: 1.4 }} />
        </View>
      </View>
    </KeyboardAvoidingView>,
  );
}

const s = StyleSheet.create({
  tools: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: radius.lg, padding: 6 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, gap: 6 },
});
