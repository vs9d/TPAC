import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Check, ChevronLeft, ImagePlus, Link2, Send, Trash2, Users } from "lucide-react-native";
import { GROUP_PLACEMENTS, NAME_FONTS, PLACEMENT_LABEL, type GroupPlacement, type GroupTemplate, type NameFont } from "@site/group-template";
import { rpc, rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { radius, useTheme } from "@/lib/theme";
import { pickImage } from "@/lib/creators";
import { uploadFile, uploadError } from "@/lib/uploads";
import { GARMENT_LABEL, NAME_COLORS, useMyGroups } from "@/lib/group";
import type { StudioData } from "@/lib/studio/model";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Img } from "@/components/ui/img";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { GroupPiece } from "@/components/group/piece-preview";

const GARMENTS = ["hoodie", "tshirt", "sweatshirt", "oversized"];
const TYPE_BY_CATEGORY: Record<string, string> = { hoodies: "hoodie", "t-shirts": "tshirt", "oversized-t-shirts": "oversized", sweatshirts: "sweatshirt" };
type Res = { ok: true; code: string; token: string } | { ok: false; error: string; fields?: Record<string, string> };
type Product = { slug: string; name_ar: string; name_en: string; tags: string[]; category?: { slug: string } | null };
const day = (n: number) => { const d = new Date(Date.now() + n * 86_400_000); return d.toISOString().slice(0, 10); };

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 14, paddingTop: 20, borderTopWidth: n > 1 ? 1 : 0, borderColor: c.line }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.ink, alignItems: "center", justifyContent: "center" }}><T v="caption" style={{ color: c.bg }}>{n}</T></View>
        <T v="h3">{title}</T>
      </View>
      {children}
    </View>
  );
}
function Chip({ on, label, onPress, testID, dot }: { on: boolean; label: string; onPress: () => void; testID?: string; dot?: string }) {
  const { c } = useTheme();
  return (
    <Pressy testID={testID} accessibilityState={{ selected: on }} onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : c.surface }}>
      {dot ? <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: dot, borderWidth: 1, borderColor: c.stone }} /> : null}
      <T v="label" style={{ color: on ? c.bg : c.ink }}>{label}</T>
    </Pressy>
  );
}

/** Group order by link (thetpac.com/group): the organiser sets up the piece, then shares one link. */
export default function GroupCreate() {
  const params = useLocalSearchParams<{ product?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const L = (x: readonly [string, string] | [string, string]) => (isAr ? x[0] : x[1]);
  const me = useSession((s) => s.me);
  const mine = useMyGroups();
  const studio = useQuery({ queryKey: ["designer"], staleTime: 10 * 60_000, queryFn: () => rpcPublic<StudioData>("app.designer") });
  const pq = useQuery({ queryKey: ["product", params.product], enabled: !!params.product, queryFn: () => rpcPublic<Product | null>("catalog.product", params.product) });
  const product = params.product && pq.data ? pq.data : null;
  const productType = product ? TYPE_BY_CATEGORY[product.category?.slug ?? ""] ?? (product.tags.some((x) => /hoodie|هودي/i.test(x)) ? "hoodie" : "tshirt") : null;

  const d = studio.data;
  const garments = useMemo(() => (d?.garments ?? []).filter((g) => GARMENTS.includes(g.code)), [d]);
  const [garment, setGarment] = useState("hoodie");
  const g = garments.find((x) => x.code === garment) ?? garments[0];
  const colors = useMemo(() => {
    if (!d || !g) return [];
    const own = d.colors.filter((x) => g.color_ids.includes(x.id));
    const shot = Object.keys(d.templates[g.code]?.views.front?.color_mockups ?? {});
    const withPhoto = shot.length ? own.filter((x) => shot.includes(x.id)) : own;
    return withPhoto.length ? withPhoto : own;
  }, [d, g]);
  const [colorId, setColorId] = useState<string | null>(null);
  const color = colors.find((x) => x.id === colorId) ?? colors[0];
  const [fixed, setFixed] = useState<Partial<Record<GroupPlacement, { id: string; uri: string }>>>({});
  const [uploading, setUploading] = useState<GroupPlacement | null>(null);
  const [member, setMember] = useState<GroupTemplate["member"]>({ kind: "name", placement: "back", font: "block", color: "#FFFFFF" });
  const [sample, setSample] = useState(isAr ? "علي" : "ALI");
  const [f, setF] = useState({ title: "", organizer_name: me?.profile?.full_name ?? "", organizer_phone: me?.profile?.phone ?? "", idea: "" });
  const [deadline, setDeadline] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); if (errors[k]) setErrors(({ [k]: _x, ...r }) => r); };

  const free = GROUP_PLACEMENTS.filter((p) => !fixed[p]);
  const template: GroupTemplate = { fixed: Object.fromEntries(Object.entries(fixed).map(([k, v]) => [k, v!.id])), member };
  const fixedUris = Object.fromEntries(Object.entries(fixed).map(([k, v]) => [k, v!.uri]));

  const upload = async (p: GroupPlacement) => {
    const img = await pickImage();
    if (!img) return;
    setUploading(p);
    try {
      const up = await uploadFile({ uri: img.uri, type: img.type }, "design");
      setFixed((x) => ({ ...x, [p]: { id: up.id, uri: img.uri } }));
      // a placement with the organiser's design can't also take the members' name / design
      if (member.placement === p) {
        const other = GROUP_PLACEMENTS.find((q) => q !== p && !fixed[q]);
        if (other) setMember((m) => ({ ...m, placement: other }));
      }
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (e) {
      toast.error(uploadError(e, isAr));
    }
    setUploading(null);
  };

  const submit = async () => {
    setBusy(true);
    const r = await rpc<Res>("group.createGroupOrder", {
      title: f.title.trim(), organizer_name: f.organizer_name.trim(), organizer_phone: f.organizer_phone.trim(),
      product_slug: product?.slug, product_type: productType ?? garment, idea: f.idea.trim() || undefined,
      allow_names: member.kind === "name", deadline: deadline ? day(deadline) : undefined,
      ...(product ? { template: { fixed: {}, member } } : { garment: g?.code, color_id: color?.id, template }),
    }).catch((): Res => ({ ok: false, error: "network" }));
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fields ?? {});
      return toast.error(r.error === "rate_limited" ? tr("محاولات كثيرة — جرّب بعد شوي", "Too many tries — try again shortly") : r.error === "artwork" ? tr("ارفع صورة التصميم مرة ثانية", "Upload the design again")
        : r.fields?.organizer_phone ? tr("رقم الهاتف غير صحيح", "Phone number is not valid") : r.fields?.title || r.fields?.organizer_name ? tr("كمّل الحقول المطلوبة", "Fill in the required fields") : t.common.somethingWrong);
    }
    mine.add({ token: r.token, code: r.code, title: f.title.trim() });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    router.replace(`/group/manage/${r.token}?new=1`);
  };

  const steps = [[Link2, tr("سوّي الرابط", "Make the link"), tr("اسم المجموعة والقطعة والفكرة.", "Group name, garment and idea.")], [Users, tr("دزه بالكروب", "Share it"), tr("كل واحد يسجل اسمه وقياسه.", "Everyone adds their name and size.")], [Send, tr("أرسل القائمة", "Send the list"), tr("تشوف المجموع وترسله، ونرجع لك بالسعر.", "See the totals and send it; we come back with the price.")]] as const;
  const previewW = (Math.min(width, 520) - 32 - 10) / 2;
  const err = (k: string) => (errors[k] ? (k === "organizer_phone" ? tr("رقم الهاتف غير صحيح", "Invalid phone") : t.validation.required) : null);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView testID="group-create" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: c.ink, paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 26 }}>
          <Pressy accessibilityLabel={t.common.back} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", transform: [{ scaleX: isAr ? -1 : 1 }] }}>
            <ChevronLeft size={22} color={c.bg} />
          </Pressy>
          <T v="caption" style={{ color: c.amber, marginTop: 14 }}>{tr("طلب جماعي", "Group order")}</T>
          <T v="display" style={{ color: c.bg, marginTop: 6 }}>{tr("رابط واحد، والكل يسجل قياسه", "One link, everyone adds their size")}</T>
          <T v="body" style={{ color: "rgba(255,255,255,0.7)", marginTop: 8 }}>{tr("للدفعات والفرق والشركات والمناسبات: بدل ما تجمع الأسماء والقياسات بالواتساب، دز الرابط وكل واحد يسجل بنفسه.", "For classes, teams, companies and events: instead of collecting names and sizes in chats, everyone adds their own.")}</T>
          <View style={{ gap: 12, marginTop: 20 }}>
            {steps.map(([I, h, b]) => (
              <View key={h} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(227,150,60,0.16)", alignItems: "center", justifyContent: "center" }}><I size={19} color={c.amber} /></View>
                <View style={{ flex: 1 }}><T v="label" style={{ color: c.bg }}>{h}</T><T v="caption" style={{ color: "rgba(255,255,255,0.65)" }}>{b}</T></View>
              </View>
            ))}
          </View>
        </View>

        {mine.list.length ? (
          <View style={{ padding: 16, gap: 8 }}>
            <T v="label">{tr("طلباتك الجماعية", "Your group orders")}</T>
            {mine.list.map((x) => (
              <Pressy key={x.token} onPress={() => router.push(`/group/manage/${x.token}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
                <Users size={18} color={c.pine} />
                <T v="label" style={{ flex: 1 }} numberOfLines={1}>{x.title}</T>
                <ChevronLeft size={18} color={c.mute} style={{ transform: [{ scaleX: isAr ? 1 : -1 }] }} />
              </Pressy>
            ))}
          </View>
        ) : null}

        <View style={{ padding: 16, gap: 6 }}>
          <Step n={1} title={tr("المجموعة", "The group")}>
            {product ? <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: c.pineSoft }}><T v="label" style={{ color: c.pine }}>{tr("المنتج:", "Product:")} {isAr ? product.name_ar : product.name_en}</T></View> : null}
            <Input testID="g-title" label={tr("اسم المجموعة *", "Group name *")} value={f.title} maxLength={120} onChangeText={set("title")} placeholder={tr("مثلاً: دفعة هندسة مدني ٢٠٢٦", "e.g. Civil Engineering class of 2026")} error={err("title")} />
            <Input testID="g-name" label={tr("اسمك *", "Your name *")} value={f.organizer_name} maxLength={80} autoComplete="name" onChangeText={set("organizer_name")} error={err("organizer_name")} />
            <Input testID="g-phone" label={tr("رقم هاتفك *", "Your phone *")} value={f.organizer_phone} ltr keyboardType="phone-pad" autoComplete="tel" placeholder="07XX XXX XXXX" onChangeText={set("organizer_phone")} error={err("organizer_phone")} />
          </Step>

          {!product ? (
            studio.isLoading ? <Skeleton h={220} r={radius.lg} /> : g ? (
              <Step n={2} title={tr("شكل القطعة", "The piece")}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {garments.map((x) => <Chip key={x.code} testID={`g-garment-${x.code}`} on={x.code === g.code} label={L(GARMENT_LABEL[x.code] ?? [x.name_ar, x.name_en])} onPress={() => { setGarment(x.code); setColorId(null); }} />)}
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {colors.map((x) => <Chip key={x.id} on={x.id === color?.id} dot={x.hex} label={isAr ? x.name_ar : x.name_en} onPress={() => setColorId(x.id)} />)}
                </View>
                <T v="label">{tr("تصميمك الثابت للكل (اختياري)", "Your design for everyone (optional)")}</T>
                <View style={{ gap: 8 }}>
                  {GROUP_PLACEMENTS.map((p) => (
                    <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 8, minHeight: 60, borderRadius: radius.lg, borderWidth: 1, borderStyle: fixed[p] ? "solid" : "dashed", borderColor: fixed[p] ? c.pine : c.stone, backgroundColor: fixed[p] ? c.pineSoft : c.surface }}>
                      {fixed[p] ? (
                        <>
                          <Img src={fixed[p]!.uri} style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: c.bone }} contentFit="contain" />
                          <T v="label" style={{ flex: 1 }}>{L(PLACEMENT_LABEL[p])} ✓</T>
                          <Pressy accessibilityLabel={tr(`حذف تصميم ${PLACEMENT_LABEL[p][0]}`, `Remove ${PLACEMENT_LABEL[p][1]} design`)} onPress={() => setFixed((x) => { const n = { ...x }; delete n[p]; return n; })} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Trash2 size={18} color={c.ink} /></Pressy>
                        </>
                      ) : (
                        <Pressy testID={`g-fixed-${p}`} onPress={() => void upload(p)} disabled={!!uploading} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 44 }}>
                          <ImagePlus size={18} color={c.mute} />
                          <T v="label" color="mute">{uploading === p ? t.designer.uploading : tr(`ارفع تصميم ${PLACEMENT_LABEL[p][0]}`, `Upload ${PLACEMENT_LABEL[p][1].toLowerCase()} design`)}</T>
                        </Pressy>
                      )}
                    </View>
                  ))}
                </View>
              </Step>
            ) : null
          ) : null}

          <Step n={product ? 2 : 3} title={tr("شنو يضيف كل واحد؟", "What does each person add?")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {([["name", tr("اسمه", "Their name")], ...(product ? [] : [["design", tr("تصميمه الخاص", "Their own design")]]), ["none", tr("بس القياس", "Only their size")]] as [GroupTemplate["member"]["kind"], string][]).map(([k, label]) => (
                <Chip key={k} testID={`g-kind-${k}`} on={member.kind === k} label={label} onPress={() => setMember((m) => ({ ...m, kind: k }))} />
              ))}
            </View>
            {member.kind !== "none" ? (
              <>
                <T v="label">{tr("وين ينطبع؟ (الكل نفس المكان)", "Where is it printed? (same for everyone)")}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {(product ? GROUP_PLACEMENTS : free).map((p) => <Chip key={p} on={member.placement === p} label={L(PLACEMENT_LABEL[p])} onPress={() => setMember((m) => ({ ...m, placement: p }))} />)}
                </View>
              </>
            ) : null}
            {member.kind === "name" ? (
              <>
                <T v="label">{tr("الخط", "Font")}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {NAME_FONTS.map((x) => <Chip key={x.id} on={member.font === x.id} label={L(x.label as unknown as [string, string])} onPress={() => setMember((m) => ({ ...m, font: x.id as NameFont }))} />)}
                </View>
                <T v="label">{tr("لون الاسم", "Name colour")}</T>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {NAME_COLORS.map((x) => (
                    <Pressy key={x} accessibilityLabel={x} accessibilityState={{ selected: member.color === x }} onPress={() => setMember((m) => ({ ...m, color: x }))}
                      style={{ width: 44, height: 44, borderRadius: 22, padding: 3, borderWidth: 2, borderColor: member.color === x ? c.amber : "transparent" }}>
                      <View style={{ flex: 1, borderRadius: 18, backgroundColor: x, borderWidth: 1, borderColor: c.stone }} />
                    </Pressy>
                  ))}
                </View>
              </>
            ) : null}
            {!product && d && g ? (
              <Animated.View entering={FadeInDown} style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <T v="label">{tr("هيچ يشوفها كل واحد", "How everyone will see it")}</T>
                  {member.kind === "name" ? <View style={{ width: 130 }}><Input value={sample} maxLength={30} onChangeText={setSample} accessibilityLabel={tr("اسم للتجربة", "Sample name")} /></View> : null}
                </View>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {(["front", "back"] as const).map((v) => (
                    <GroupPiece key={v} data={d} garment={g.code} colorId={color?.id ?? null} template={template} fixed={fixedUris} view={v} name={sample} label={v === "front" ? tr("الأمام", "Front") : tr("الخلف", "Back")} width={previewW} />
                  ))}
                </View>
              </Animated.View>
            ) : null}
          </Step>

          <Step n={product ? 3 : 4} title={tr("تفاصيل أخيرة", "Last details")}>
            <Input label={tr("ملاحظات أو فكرة (اختياري)", "Notes or idea (optional)")} value={f.idea} maxLength={1000} multiline onChangeText={set("idea")} placeholder={tr("مثلاً: الشعار أبيض، والأسماء بالإنكليزي", "e.g. White logo, names in English")} style={{ minHeight: 80, textAlignVertical: "top" }} />
            <T v="label">{tr("آخر موعد للتسجيل (اختياري)", "Last day to join (optional)")}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {([[null, tr("بدون موعد", "No deadline")], [3, tr("بعد ٣ أيام", "In 3 days")], [7, tr("أسبوع", "A week")], [14, tr("أسبوعين", "Two weeks")], [30, tr("شهر", "A month")]] as [number | null, string][]).map(([n, label]) => (
                <Chip key={label} on={deadline === n} label={label} onPress={() => setDeadline(n)} />
              ))}
            </View>
          </Step>

          <View style={{ marginTop: 20, gap: 10 }}>
            <Button testID="g-create" icon={Check} title={tr("سوّي الرابط", "Create the link")} loading={busy} disabled={!!uploading} onPress={() => void submit()} />
            <T v="caption" color="mute">{tr("بعدها تاخذ رابط تدزه بالكروب. كل واحد يشوف القطعة بتصميمك ويضيف اسمه أو تصميمه بالمكان اللي حددته، ويختار قياسه.", "You'll get a link for the group chat. Everyone sees the piece with your design, adds their name or design where you chose, and picks their size.")}</T>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
