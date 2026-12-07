import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { ZoomIn } from "react-native-reanimated";
import { CheckCircle2, FileText, FileUp, ImagePlus, Images, Send, Share2, Users, X } from "lucide-react-native";
import { normalizeIraqiPhone } from "@site/phone";
import { rpc, rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { radius, useTheme } from "@/lib/theme";
import { pickImage } from "@/lib/creators";
import { pickDocument, uploadFile, uploadError, type Uploaded } from "@/lib/uploads";
import type { Client } from "@/lib/portfolio";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Img } from "@/components/ui/img";
import { Alert } from "@/components/account/auth-shell";
import { LogoWall } from "@/components/portfolio";

const TYPES = ["hoodie", "tshirt", "sweatshirt"] as const; // QUOTE_PRODUCT_TYPES on the website
const MAX_FILES = 5;
type Res = { ok: true; request_number: string } | { ok: false; error: string; fields?: Record<string, string> };

/** Universities & companies (thetpac.com/bulk): a quotation request with logo/artwork files. */
export default function Bulk() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const me = useSession((s) => s.me);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const pf = useQuery({ queryKey: ["portfolio"], staleTime: 10 * 60_000, queryFn: () => rpcPublic<{ clients: Client[] }>("portfolio.list") });
  const [f, setF] = useState({ contact_name: me?.profile?.full_name ?? "", phone: me?.profile?.phone ?? "", email: me?.email ?? "", organization_name: "", quantity_min: "", quantity_max: "", preferred_color: "", notes: "" });
  const [type, setType] = useState<(typeof TYPES)[number]>("hoodie");
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => {
    setF((x) => ({ ...x, [k]: k.startsWith("quantity") ? v.replace(/[^\d٠-٩]/g, "") : v }));
    if (errors[k]) setErrors(({ [k]: _drop, ...rest }) => rest);
  };
  const num = (s: string) => Number(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const err = (k: string) => {
    const e = errors[k];
    if (!e) return null;
    if (k === "phone") return t.validation.phone ?? tr("رقم الهاتف غير صحيح", "Invalid phone");
    if (e === "quantity_range") return tr("لازم تكون أكبر من أو تساوي الكمية الأولى", "Must be at least the first quantity");
    return (t.validation as Record<string, string>)[e] ?? t.validation.required;
  };

  const add = async (kind: "image" | "file") => {
    if (files.length >= MAX_FILES) return;
    const p = kind === "image" ? await pickImage({}) : await pickDocument();
    if (!p) return;
    setUploading(true);
    setFormError(null);
    try {
      const up = await uploadFile({ uri: p.uri, type: p.type, name: "name" in p ? p.name : `${tr("صورة", "Image")} ${files.length + 1}` }, "bulk");
      setFiles((x) => [...x, up]);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (e) {
      setFormError(uploadError(e, isAr));
    }
    setUploading(false);
  };

  const submit = async () => {
    const e: Record<string, string> = {};
    for (const k of ["organization_name", "contact_name", "quantity_min", "quantity_max", "preferred_color"] as const) if (!f[k].trim()) e[k] = "required";
    if (!normalizeIraqiPhone(f.phone)) e.phone = "phone";
    if (!e.quantity_min && !e.quantity_max && num(f.quantity_max) < num(f.quantity_min)) e.quantity_max = "quantity_range";
    setErrors(e);
    if (Object.keys(e).length) return void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    setFormError(null);
    setBusy(true);
    const r = await rpc<Res>("bulk.submitBulkRequest", {
      organization_name: f.organization_name.trim(), contact_name: f.contact_name.trim(), phone: f.phone.trim(), email: f.email.trim() || undefined,
      product_type: type, quantity_min: num(f.quantity_min), quantity_max: num(f.quantity_max), preferred_color: f.preferred_color.trim(),
      notes: f.notes.trim() || undefined, artwork_ids: files.map((x) => x.id),
    }).catch((): Res => ({ ok: false, error: "generic" }));
    setBusy(false);
    if (r.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      return setDone(r.request_number);
    }
    if (r.fields) setErrors(r.fields);
    setFormError(r.error === "rate_limited" ? tr("طلبات كثيرة — جرّب بعد شوي", "Too many requests — try again later") : r.error === "validation" ? tr("تأكد من الخانات", "Check the fields") : t.common.somethingWrong);
  };

  if (done) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={t.bulk.formTitle} cart={false} />
        <View style={{ flex: 1, padding: 24, alignItems: "center", justifyContent: "center", gap: 14 }}>
          <Animated.View entering={ZoomIn.springify()}><CheckCircle2 size={64} color={c.pine} strokeWidth={1.4} /></Animated.View>
          <T v="h3" center>{t.bulk.success.replace("{n}", done)}</T>
          <T v="hero" testID="quote-ref" style={{ writingDirection: "ltr" }}>{done}</T>
          <Button kind="outline" icon={Share2} title={tr("احفظ رقم الطلب", "Save the request number")} onPress={() => void Share.share({ message: `TPAC — ${done}` }).catch(() => undefined)} />
          <Button kind="ghost" title={tr("الرئيسية", "Home")} onPress={() => router.replace("/")} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.nav.bulk} cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView testID="bulk" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40, gap: 18 }}>
          <View style={{ backgroundColor: c.bar, marginHorizontal: 16, borderRadius: radius.xl, padding: 20, gap: 12 }}>
            <T v="caption" style={{ color: c.amber }}>{t.nav.bulk}</T>
            <T v="display" style={{ color: "#FFF" }}>{t.bulk.title}</T>
            <T v="small" style={{ color: "rgba(255,255,255,0.7)" }}>{t.bulk.subtitle}</T>
            <View style={{ gap: 10, marginTop: 4 }}>
              {t.bulk.steps.map((s, i) => (
                <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.15)", paddingTop: 10 }}>
                  <T v="title" style={{ color: c.amber }}>0{i + 1}</T>
                  <T v="label" style={{ color: "#FFF", flex: 1 }}>{s}</T>
                </View>
              ))}
            </View>
            <Button kind="soft" icon={Users} title={tr("أو سوّي رابط جماعي وكل واحد يسجل قياسه", "Or make a group link where everyone adds their size")} onPress={() => router.push("/group")} />
          </View>

          {pf.data?.clients.length ? (
            <View style={{ paddingHorizontal: 16, gap: 10 }}>
              <T v="title">{tr("اشتغلنا ويا", "We've worked with")}</T>
              <T v="small" color="mute">{t.bulk.noPriceNote}</T>
              <LogoWall clients={pf.data.clients.slice(0, 9)} />
              <Button kind="outline" icon={Images} title={tr("شوف أعمالنا السابقة", "See our previous work")} onPress={() => router.push("/portfolio")} />
            </View>
          ) : null}

          <View style={{ paddingHorizontal: 16, gap: 14 }}>
            <T v="title">{t.bulk.formTitle}</T>
            {formError ? <Alert tone="danger">{formError}</Alert> : null}
            <Input testID="b-contact" label={t.bulk.contactName} value={f.contact_name} onChangeText={set("contact_name")} autoComplete="name" error={err("contact_name")} />
            <Input testID="b-phone" label={t.bulk.phone} ltr keyboardType="phone-pad" placeholder="07xx xxx xxxx" value={f.phone} onChangeText={set("phone")} error={err("phone")} />
            <Input label={`${t.bulk.email} (${t.common.optional})`} ltr autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={set("email")} error={err("email")} />
            <Input testID="b-org" label={t.bulk.organization} value={f.organization_name} onChangeText={set("organization_name")} maxLength={200} error={err("organization_name")} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}><Input testID="b-qmin" label={t.bulk.quantityFrom} ltr keyboardType="number-pad" value={f.quantity_min} onChangeText={set("quantity_min")} placeholder="20" error={err("quantity_min")} /></View>
              <View style={{ flex: 1 }}><Input testID="b-qmax" label={t.bulk.quantityTo} ltr keyboardType="number-pad" value={f.quantity_max} onChangeText={set("quantity_max")} placeholder="100" error={err("quantity_max")} /></View>
            </View>
            <T v="caption" color="mute">{t.bulk.minQty}</T>

            <T v="label">{t.bulk.productType}</T>
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8, backgroundColor: c.bone, padding: 4, borderRadius: radius.md }}>
              {TYPES.map((k) => (
                <Pressy key={k} testID={`b-type-${k}`} accessibilityRole="radio" accessibilityState={{ checked: type === k }} onPress={() => { setType(k); void Haptics.selectionAsync().catch(() => undefined); }} style={{ flex: 1, height: 44, borderRadius: radius.md - 3, alignItems: "center", justifyContent: "center", backgroundColor: type === k ? c.ink : "transparent" }}>
                  <T v="label" style={{ color: type === k ? c.bg : c.ink }}>{t.bulk.productTypes[k]}</T>
                </Pressy>
              ))}
            </View>

            <Input testID="b-color" label={t.bulk.preferredColor} placeholder={t.bulk.preferredColorHint} value={f.preferred_color} onChangeText={set("preferred_color")} maxLength={120} error={err("preferred_color")} />

            <T v="label">{t.bulk.logo}</T>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressy disabled={uploading || files.length >= MAX_FILES} onPress={() => void add("image")} style={{ flex: 1, height: 86, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.stone, alignItems: "center", justifyContent: "center", gap: 6, opacity: uploading || files.length >= MAX_FILES ? 0.5 : 1 }}>
                <ImagePlus size={22} color={c.ink} />
                <T v="small">{tr("من الصور", "From photos")}</T>
              </Pressy>
              <Pressy disabled={uploading || files.length >= MAX_FILES} onPress={() => void add("file")} style={{ flex: 1, height: 86, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.stone, alignItems: "center", justifyContent: "center", gap: 6, opacity: uploading || files.length >= MAX_FILES ? 0.5 : 1 }}>
                <FileUp size={22} color={c.ink} />
                <T v="small">{tr("ملف (PDF…)", "File (PDF…)")}</T>
              </Pressy>
            </View>
            <T v="caption" color="mute">{uploading ? tr("جاري الرفع…", "Uploading…") : t.bulk.artworkHint}</T>
            {files.map((x) => (
              <View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.bone, borderRadius: radius.md, padding: 8 }}>
                {x.type.startsWith("image/") && x.type !== "image/svg+xml" ? <Img src={x.uri} style={{ width: 40, height: 40, borderRadius: 8 }} /> : <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" }}><FileText size={18} color={c.mute} /></View>}
                <T v="small" numberOfLines={1} style={{ flex: 1 }}>{x.name}</T>
                <Pressy accessibilityLabel={t.common.delete} hitSlop={10} onPress={() => setFiles((l) => l.filter((y) => y.id !== x.id))} style={{ padding: 6 }}><X size={18} color={c.mute} /></Pressy>
              </View>
            ))}

            <Input label={`${t.bulk.notes} (${t.common.optional})`} multiline value={f.notes} onChangeText={set("notes")} maxLength={4000} style={{ minHeight: 90, textAlignVertical: "top" }} />
            <Button testID="b-submit" size="lg" icon={Send} loading={busy} disabled={uploading} title={t.bulk.submit} onPress={() => void submit()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
