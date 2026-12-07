import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { Camera, PartyPopper, Sparkles } from "lucide-react-native";
import { rpc } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { useTheme, radius } from "@/lib/theme";
import { CREATOR_SOCIALS, USERNAME_RE, cErr, pickImage, uploadCreatorImage, type Picked } from "@/lib/creators";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Img } from "@/components/ui/img";
import { Empty } from "@/components/ui/empty";
import { Alert } from "@/components/account/auth-shell";
import { toast } from "@/components/ui/toast";

type Join = { ok: boolean; needsEmail?: boolean; error?: string; fields?: Record<string, string> };

/** Join TPAC Creators (thetpac.com/creators/join): with the signed-in account, or a new one made here. */
export default function JoinCreators() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const me = useSession((s) => s.me);
  const signIn = useSession((s) => s.signIn);
  const refresh = useSession((s) => s.refresh);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [f, setF] = useState({
    display_name: me?.profile?.full_name ?? "", username: "", phone: me?.profile?.phone ?? "", email: me?.email ?? "", password: "", bio: "",
    instagram: "", tiktok: "", facebook: "", behance: "", website: "",
  });
  const [avatar, setAvatar] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ needsEmail: boolean } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: k === "username" ? v.toLowerCase().replace(/\s/g, "") : v }));
  const fe = (k: string) => {
    const code = fields[k];
    if (!code) return null;
    if (k === "username") return cErr(code === "taken" ? "taken" : "username", isAr);
    if (k === "email") return cErr("email", isAr);
    if (k === "phone") return cErr("phone", isAr);
    if (k === "password") return cErr("weak_password", isAr);
    if (CREATOR_SOCIALS.some(([s]) => s === k)) {
      const label = CREATOR_SOCIALS.find(([s]) => s === k)![1];
      return tr(`رابط ${label} مو صحيح — اكتب اسم حسابك مثل ‎@yourname أو انسخ الرابط كامل`, `That ${label} link isn't valid — type your handle like @yourname or paste the full link`);
    }
    return tr("تأكد من هذي الخانة", "Check this field");
  };

  if (me?.creator) {
    const st = me.creator.status;
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr("انضم كمبدع", "Join as a creator")} />
        <Empty icon={Sparkles} title={st === "approved" ? tr("حسابك مفعّل ✓", "Your account is active ✓") : st === "pending" ? tr("وصل طلبك 🎉 — قيد المراجعة، نفعّله بأقرب وقت ويوصلك إشعار", "Application received 🎉 — under review, we'll notify you soon") : st === "suspended" ? tr("حسابك موقوف — تواصل ويانا", "Your account is suspended — contact us") : tr("ما انقبل طلبك", "Your application was not accepted")}
          action={tr("لوحة المبدع", "Creator dashboard")} onAction={() => router.replace("/creator-studio")} />
      </View>
    );
  }

  const submit = async () => {
    setError(null);
    setFields({});
    const local: Record<string, string> = {};
    if (f.display_name.trim().length < 2) local.display_name = "min";
    if (!USERNAME_RE.test(f.username)) local.username = "username";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) local.email = "email";
    if (!me && f.password.length < 8) local.password = "min";
    if (Object.keys(local).length) return setFields(local);
    setBusy(true);
    const socials = Object.fromEntries(CREATOR_SOCIALS.map(([k]) => [k, f[k].trim() || undefined]));
    const r = await rpc<Join>("creators.joinCreators", {
      username: f.username, display_name: f.display_name.trim(), phone: f.phone.trim(), bio: f.bio.trim() || undefined, socials, email: f.email.trim(),
      ...(me ? {} : { password: f.password }),
    }).catch(() => ({ ok: false, error: "generic" }) as Join);
    if (!r.ok) {
      setBusy(false);
      if (r.fields) setFields(r.fields);
      setError(r.error === "validation" ? tr("تأكد من الخانات", "Check the fields") : cErr(r.error, isAr));
      return;
    }
    // a new account (ready straight away) signs in here, like on the website
    if (!me && !r.needsEmail) await signIn(f.email.trim(), f.password).catch(() => undefined);
    if (avatar && !r.needsEmail) {
      try {
        const up = await uploadCreatorImage("avatar", avatar);
        await rpc("creators.updateCreatorProfile", { display_name: f.display_name.trim(), phone: f.phone.trim(), email: f.email.trim(), bio: f.bio.trim(), socials, avatar_url: up.url });
      } catch {
        toast.error(tr("الصورة ما انرفعت — تكدر تضيفها بعدين من ملفك", "The photo didn't upload — add it later from your profile"));
      }
    }
    await refresh().catch(() => undefined);
    setBusy(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setDone({ needsEmail: !!r.needsEmail });
  };

  if (done) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr("انضم كمبدع", "Join as a creator")} />
        <Empty icon={PartyPopper} title={tr("وصل طلبك 🎉", "Application received 🎉")}
          body={done.needsEmail ? tr("أكّد إيميلك من الرسالة اللي وصلتك، وبعد ما نراجع حسابك ونفعّله تفتح لوحة المبدع.", "Confirm your email from the message we sent; once we review and approve your account, your creator dashboard opens.") : tr("نراجع حسابك ونفعّله بأقرب وقت، ويوصلك إشعار. خلال هالفترة تكدر تجهّز ملفات تصاميمك (PNG بخلفية شفافة).", "We'll review and approve your account soon. Meanwhile, get your designs ready (transparent PNG).")}
          action={done.needsEmail ? undefined : tr("لوحة المبدع", "Creator dashboard")} onAction={() => router.replace("/creator-studio")} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("انضم كمبدع", "Join as a creator")} cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView testID="creator-join" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
          <T v="caption" color="pine">TPAC Creators</T>
          <T color="mute">{tr("صمّم مرة، واربح كل ما تنباع قطعة. نراجع حسابك ونفعّله، وبعدها تفتح لوحتك وتبدي ترفع تصاميمك.", "Design once, earn every time a piece sells. We review and approve your account, then your dashboard opens.")}</T>
          {!me ? (
            <Pressy onPress={() => router.push({ pathname: "/account/login", params: { next: "/creators/join" } })}>
              <T v="small">{tr("عندك حساب TPAC؟ ", "Have a TPAC account? ")}<T v="small" color="pine" style={{ textDecorationLine: "underline" }}>{tr("سجّل دخول أولاً", "Sign in first")}</T></T>
            </Pressy>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}

          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressy accessibilityLabel={tr("صورتك الشخصية", "Profile photo")} onPress={async () => { const p = await pickImage({ aspect: [1, 1] }); if (p) setAvatar(p); }} style={{ width: 76, height: 76, borderRadius: 38, overflow: "hidden", backgroundColor: c.bone, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.line }}>
              {avatar ? <Img src={avatar.uri} style={{ width: 76, height: 76 }} /> : <Camera size={26} color={c.mute} />}
            </Pressy>
            <T v="small" color="mute" style={{ flex: 1 }}>{tr("صورتك الشخصية (اختياري) — تطلع بصفحتك.", "Your photo (optional) — shown on your page.")}</T>
          </View>

          <Input testID="cj-name" label={tr("الاسم الكامل / اسم العرض", "Full / display name")} value={f.display_name} onChangeText={set("display_name")} error={fe("display_name") ? tr("الاسم (حرفين أو أكثر)", "Name (2+ characters)") : null} />
          <Input testID="cj-username" label={tr("اسم المستخدم", "Username")} ltr autoCapitalize="none" autoCorrect={false} value={f.username} onChangeText={set("username")} placeholder="yourname" hint={`thetpac.com/creator/${f.username || "yourname"}`} error={fe("username")} />
          <Input testID="cj-phone" label={tr("رقم الهاتف", "Phone")} ltr keyboardType="phone-pad" value={f.phone} onChangeText={set("phone")} placeholder="07xx xxx xxxx" error={fe("phone")} />
          <Input testID="cj-email" label={tr("البريد الإلكتروني", "Email")} ltr autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={set("email")} hint={tr("عليه توصلك إشعارات المبيعات والأرباح والسحب.", "Sales, earnings and payout notices go here.")} error={fe("email")} />
          {!me ? <Input testID="cj-password" label={tr("كلمة المرور (٨ أحرف أو أكثر)", "Password (8+ characters)")} ltr secureTextEntry autoCapitalize="none" textContentType="newPassword" value={f.password} onChangeText={set("password")} error={fe("password")} /> : null}
          <Input testID="cj-bio" label={tr("نبذة عنك", "About you")} multiline value={f.bio} onChangeText={set("bio")} placeholder={tr("شنو تصمم؟ شنو أسلوبك؟ من وين تستلهم؟", "What do you design? Your style? Your inspiration?")} style={{ minHeight: 96, textAlignVertical: "top" }} maxLength={600} />
          <T v="label">{tr("حساباتك (اختياري)", "Your accounts (optional)")}</T>
          {CREATOR_SOCIALS.map(([k, label]) => (
            <Input key={k} label={label} ltr autoCapitalize="none" autoCorrect={false} value={f[k]} onChangeText={set(k)} placeholder={k === "website" ? "https://" : "@yourname"} error={fe(k)} />
          ))}
          <Button testID="cj-submit" size="lg" icon={Sparkles} loading={busy} title={tr("قدّم طلب الانضمام", "Apply to join")} onPress={() => void submit()} />
          <View style={{ backgroundColor: c.bone, borderRadius: radius.md, padding: 12 }}>
            <T v="caption" color="mute">{tr("بالتقديم توافق إن التصاميم لازم تكون من شغلك أنت — بدون شعارات ماركات أو صور أشخاص بدون إذنهم. حسابك يتفعل بعد مراجعة الإدارة.", "By applying you confirm designs are your own work — no brand logos or people's photos without consent. Your account opens after staff review.")}</T>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
