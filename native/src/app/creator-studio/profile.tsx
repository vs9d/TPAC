import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Camera, ImagePlus, Share2 } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useRequireUser } from "@/lib/require-user";
import { useSession } from "@/lib/session";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { CREATOR_SOCIALS, pickImage, uploadCreatorImage } from "@/lib/creators";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state";
import { toast } from "@/components/ui/toast";
import { Avatar } from "@/components/creators/bits";

interface P { username: string; display_name: string; bio: string | null; avatar_url: string | null; cover_url: string | null; phone: string | null; email: string | null; email_notifications: boolean; socials: Record<string, string> }

/** My creator page (thetpac.com/creator-studio/profile): photos, name, bio, private contact, links. */
export default function CreatorProfile() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { locale, isAr } = useI18n();
  const me = useRequireUser();
  const refresh = useSession((s) => s.refresh);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["studio-profile", me?.id], enabled: !!me, queryFn: () => rpc<P | null>("app.studio.profile") });
  const [f, setF] = useState<P | null>(null);
  const [busy, setBusy] = useState<"save" | "avatar" | "cover" | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const tr = (a: string, e: string) => (isAr ? a : e);
  useEffect(() => { if (q.data && !f) setF({ ...q.data, socials: { ...(q.data.socials ?? {}) } }); }, [q.data, f]);

  const photo = async (kind: "avatar" | "cover") => {
    const img = await pickImage({ aspect: kind === "avatar" ? [1, 1] : [3, 1] });
    if (!img) return;
    setBusy(kind);
    try {
      const up = await uploadCreatorImage(kind, img);
      setF((x) => (x ? { ...x, [kind === "avatar" ? "avatar_url" : "cover_url"]: up.url } : x));
    } catch {
      toast.error(tr("ما قدرنا نرفع الصورة — JPG أو PNG لغاية ١٢ ميغا", "Couldn't upload — JPG or PNG up to 12 MB"));
    }
    setBusy(null);
  };
  const save = async () => {
    if (!f) return;
    setBusy("save");
    setFields({});
    const socials = Object.fromEntries(CREATOR_SOCIALS.map(([k]) => [k, f.socials?.[k]?.trim() || undefined]));
    const r = await rpc<{ ok: boolean; error?: string; fields?: Record<string, string> }>("creators.updateCreatorProfile", {
      display_name: f.display_name.trim(), bio: f.bio?.trim() ?? "", phone: f.phone ?? "", email: f.email ?? "", email_notifications: f.email_notifications, socials, avatar_url: f.avatar_url, cover_url: f.cover_url,
    }).catch(() => ({ ok: false, error: "generic" }) as { ok: boolean; error?: string; fields?: Record<string, string> });
    setBusy(null);
    if (!r.ok) {
      setFields(r.fields ?? {});
      return toast.error(r.fields?.email ? tr("الإيميل مطلوب — اكتب إيميل صحيح", "Email required — enter a valid one") : r.fields?.phone ? tr("رقم الهاتف غير صحيح", "Invalid phone number") : tr("ما انحفظ — جرّب مرة ثانية", "Not saved — try again"));
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    toast.success(tr("انحفظت صفحتك ✓", "Your page is saved ✓"));
    void qc.invalidateQueries({ queryKey: ["studio"] });
    void qc.invalidateQueries({ queryKey: ["creator-page"] });
    void refresh().catch(() => undefined);
  };

  if (q.isLoading || !me || (!f && q.data)) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title={tr("ملفي", "My profile")} cart={false} /><View style={{ padding: 16, gap: 12 }}><Skeleton h={160} r={radius.xl} /><Skeleton h={300} r={radius.xl} /></View></View>;
  if (q.isError || !f) return <View style={{ flex: 1, backgroundColor: c.bg }}><Header title={tr("ملفي", "My profile")} cart={false} /><ErrorState onRetry={() => void q.refetch()} /></View>;
  const url = `${SITE_URL}/${locale}/creator/${f.username}`;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("ملفي", "My profile")} cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView testID="studio-profile" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
          <Pressy accessibilityLabel={tr("تغيير صورة الغلاف", "Change cover")} onPress={() => void photo("cover")} style={{ height: 120, borderRadius: radius.xl, overflow: "hidden", backgroundColor: c.bar, alignItems: "center", justifyContent: "center" }}>
            {f.cover_url ? <Img src={f.cover_url} style={StyleSheet.absoluteFill} /> : null}
            <View style={s.badge}><ImagePlus size={16} color="#FFF" /><T v="caption" style={{ color: "#FFF" }}>{busy === "cover" ? "…" : tr("الغلاف", "Cover")}</T></View>
          </Pressy>
          <View style={{ alignItems: "center", marginTop: -54 }}>
            <Pressy accessibilityLabel={tr("تغيير الصورة الشخصية", "Change photo")} onPress={() => void photo("avatar")}>
              <Avatar src={f.avatar_url} name={f.display_name} size={92} ring />
              <View style={[s.cam, { backgroundColor: c.pine, borderColor: c.bg }]}><Camera size={14} color="#FFF" /></View>
            </Pressy>
            <T v="small" color="mute" style={{ writingDirection: "ltr", marginTop: 6 }}>@{f.username}</T>
          </View>
          <Input label={tr("الاسم", "Name")} value={f.display_name} onChangeText={(v) => setF({ ...f, display_name: v })} error={fields.display_name ? tr("الاسم (حرفين أو أكثر)", "Name (2+ characters)") : null} />
          <Input label={tr("النبذة", "Bio")} multiline maxLength={600} value={f.bio ?? ""} onChangeText={(v) => setF({ ...f, bio: v })} style={{ minHeight: 96, textAlignVertical: "top" }} />
          <Input label={tr("الهاتف (مخفي)", "Phone (private)")} ltr keyboardType="phone-pad" value={f.phone ?? ""} onChangeText={(v) => setF({ ...f, phone: v })} error={fields.phone ? tr("رقم الهاتف غير صحيح", "Invalid phone number") : null} />
          <Input label={tr("الإيميل (مخفي)", "Email (private)")} ltr autoCapitalize="none" keyboardType="email-address" value={f.email ?? ""} onChangeText={(v) => setF({ ...f, email: v })} error={fields.email ? tr("الإيميل مطلوب — اكتب إيميل صحيح", "Email required — enter a valid one") : null} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T v="label">{tr("وصّلني إشعارات بالإيميل", "Email me notifications")}</T>
              <T v="caption" color="mute">{tr("المبيعات، اكتمال الطلبات، مراجعة التصاميم. إيميلات الحساب والسحب توصلك دائماً.", "Sales, completed orders, design reviews. Account and payout emails always arrive.")}</T>
            </View>
            <Switch value={f.email_notifications} onValueChange={(v) => setF({ ...f, email_notifications: v })} trackColor={{ true: c.pine, false: c.stone }} />
          </View>
          <T v="label">{tr("الروابط", "Links")}</T>
          {CREATOR_SOCIALS.map(([k, label]) => (
            <Input key={k} label={label} ltr autoCapitalize="none" autoCorrect={false} value={f.socials?.[k] ?? ""} onChangeText={(v) => setF({ ...f, socials: { ...f.socials, [k]: v } })} placeholder={k === "website" ? "https://" : "@yourname"} error={fields[k] ? tr(`رابط ${label} مو صحيح`, `That ${label} link isn't valid`) : null} />
          ))}
          <Button testID="cp-save" size="lg" loading={busy === "save"} disabled={busy === "avatar" || busy === "cover"} title={tr("حفظ", "Save")} onPress={() => void save()} />
          <Button kind="outline" icon={Share2} title={tr("شارك صفحتك", "Share your page")} onPress={() => void Share.share({ message: `${f.display_name} — ${url}`, url }).catch(() => undefined)} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  badge: { position: "absolute", bottom: 10, end: 10, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  cam: { position: "absolute", bottom: 2, end: 2, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 2 },
});
