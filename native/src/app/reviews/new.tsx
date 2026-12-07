import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { BadgeCheck, Camera, Heart, ImagePlus, Send, X } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { radius, useTheme } from "@/lib/theme";
import { pickImage } from "@/lib/creators";
import { uploadError, uploadPicked, type Uploaded } from "@/lib/uploads";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Select } from "@/components/ui/choice";
import { Empty } from "@/components/ui/empty";
import { Alert } from "@/components/account/auth-shell";
import { toast } from "@/components/ui/toast";
import { StarPicker } from "@/components/reviews/stars";

/** Write a review (thetpac.com/reviews#write): guests too; shown after staff approve it; order + phone = verified buyer. */
export default function NewReview() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, locale, isAr } = useI18n();
  const tr = t.reviews;
  const me = useSession((s) => s.me);
  const products = useQuery({
    queryKey: ["review-products"],
    staleTime: 3600_000,
    queryFn: async () => {
      const sb = await getSupabase();
      if (!sb) return [];
      const { data } = await sb.from("products").select("id, name_ar, name_en").eq("is_published", true).order("name_ar").limit(500);
      return (data ?? []) as { id: string; name_ar: string; name_en: string }[];
    },
  });
  const [f, setF] = useState({ author_name: me?.profile?.full_name ?? "", author_city: "", rating: 5, body: "", product_id: "", order_number: "", phone: me?.profile?.phone ?? "" });
  const [photos, setPhotos] = useState<Uploaded[]>([]);
  const [avatar, setAvatar] = useState<Uploaded | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ verified: boolean } | null>(null);
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const add = async (kind: "photo" | "avatar") => {
    const p = await pickImage(kind === "avatar" ? { aspect: [1, 1] } : {});
    if (!p) return;
    setUploading(true);
    try {
      const u = await uploadPicked(p, "review");
      if (kind === "avatar") setAvatar(u); else setPhotos((l) => [...l, u].slice(0, 4));
    } catch (e) {
      toast.error(uploadError(e, isAr));
    }
    setUploading(false);
  };
  const submit = async () => {
    setError(null);
    setFields({});
    const local: Record<string, string> = {};
    if (f.author_name.trim().length < 2) local.author_name = "min";
    if (f.body.trim().length < 10) local.body = "min";
    if (Object.keys(local).length) return setFields(local);
    setBusy(true);
    type R = { ok: boolean; verified?: boolean; error?: string; fields?: Record<string, string> };
    const r = await rpc<R>("reviews.submitStoreReview", {
      author_name: f.author_name.trim(), author_city: f.author_city.trim() || undefined, rating: f.rating, body: f.body.trim(), product_id: f.product_id || "",
      photo_ids: photos.map((p) => p.id), avatar_id: avatar?.id, order_number: f.order_number.trim() || undefined, phone: f.phone.trim() || undefined,
    }).catch((): R => ({ ok: false, error: "generic" }));
    setBusy(false);
    if (!r.ok) {
      if (r.fields) setFields(r.fields);
      return setError(r.error === "duplicate" ? (isAr ? "سبق وكتبت رأي على هذا المنتج — شكراً إلك!" : "You've already reviewed this product — thank you!") : r.error === "rate_limited" ? (isAr ? "محاولات كثيرة — جرّب بعد شوي" : "Too many tries — try again shortly") : r.error === "validation" ? (isAr ? "تأكد من الخانات" : "Check the fields") : (isAr ? "ما وصل — جرّب مرة ثانية" : "Didn't send — try again"));
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setDone({ verified: !!r.verified });
  };

  if (done) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr.write} cart={false} />
        <Empty icon={done.verified ? BadgeCheck : Heart} title={tr.thanks} body={done.verified ? tr.verified : undefined} action={tr.title} onAction={() => router.replace("/reviews")} />
      </View>
    );
  }
  const err = (k: string) => (fields[k] ? (k === "body" ? (isAr ? "اكتب ١٠ أحرف على الأقل" : "At least 10 characters") : k === "author_name" ? (isAr ? "اكتب اسمك (حرفين أو أكثر)" : "Your name (2+ characters)") : isAr ? "تأكد من هذي الخانة" : "Check this field") : null);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr.write} cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView testID="review-form" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
          <T v="title">{tr.formTitle}</T>
          <T v="small" color="mute">{tr.formBody}</T>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <T v="label">{tr.rating}</T>
          <StarPicker value={f.rating} onChange={set("rating")} label={tr.rating} />
          <Input testID="rv-body" label={tr.body} hint={tr.bodyHint} multiline maxLength={1500} value={f.body} onChangeText={set("body")} style={{ minHeight: 110, textAlignVertical: "top" }} error={err("body")} />
          <Input testID="rv-name" label={tr.name} value={f.author_name} onChangeText={set("author_name")} error={err("author_name")} />
          <Input label={tr.city} value={f.author_city} onChangeText={set("author_city")} />
          <Select label={tr.product} value={f.product_id} placeholder={tr.generalStore} onChange={(v) => set("product_id")(v === "__" ? "" : v)}
            options={[{ value: "__", label: tr.generalStore }, ...(products.data ?? []).map((p) => ({ value: p.id, label: locale === "ar" ? p.name_ar : p.name_en }))]} />

          <T v="label">{tr.photos}</T>
          <T v="caption" color="mute">{tr.photosHint}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {photos.map((p) => (
              <View key={p.id}>
                <Img src={p.uri} style={{ width: 76, height: 76, borderRadius: radius.md }} />
                <Pressy accessibilityLabel="✕" onPress={() => setPhotos((l) => l.filter((x) => x.id !== p.id))} style={{ position: "absolute", top: -6, end: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.ink, alignItems: "center", justifyContent: "center" }}><X size={13} color={c.bg} /></Pressy>
              </View>
            ))}
            {photos.length < 4 ? (
              <Pressy testID="rv-photo" disabled={uploading} onPress={() => void add("photo")} style={{ width: 76, height: 76, borderRadius: radius.md, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.stone, alignItems: "center", justifyContent: "center", opacity: uploading ? 0.5 : 1 }}>
                <ImagePlus size={22} color={c.mute} />
              </Pressy>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressy disabled={uploading} onPress={() => void add("avatar")} accessibilityLabel={tr.avatar} style={{ width: 56, height: 56, borderRadius: 28, overflow: "hidden", backgroundColor: c.bone, alignItems: "center", justifyContent: "center" }}>
              {avatar ? <Img src={avatar.uri} style={{ width: 56, height: 56 }} /> : <Camera size={20} color={c.mute} />}
            </Pressy>
            <T v="small" color="mute" style={{ flex: 1 }}>{tr.avatar}</T>
          </View>
          {uploading ? <T v="caption" color="mute">{isAr ? "نرفع الصورة…" : "Uploading…"}</T> : null}

          <View style={{ backgroundColor: c.pineSoft, borderRadius: radius.lg, padding: 14, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><BadgeCheck size={16} color={c.pine} /><T v="label" color="pine">{tr.verifyTitle}</T></View>
            <T v="caption" color="mute">{tr.verifyHint}</T>
            <Input label={t.track.orderNumber} ltr autoCapitalize="characters" placeholder="TP100123" value={f.order_number} onChangeText={set("order_number")} />
            <Input label={t.track.phone} ltr keyboardType="phone-pad" placeholder="07xx xxx xxxx" value={f.phone} onChangeText={set("phone")} />
          </View>
          <Button testID="rv-submit" size="lg" icon={Send} loading={busy} disabled={uploading} title={tr.submit} onPress={() => void submit()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
