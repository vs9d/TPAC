import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { act, rpc, form, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useSettings } from "@/lib/settings";
import { useRequireUser } from "@/lib/require-user";
import { useI18n } from "@/lib/i18n";
import { useTheme, radius } from "@/lib/theme";
import { fieldError } from "@/lib/auth-errors";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CheckRow, RadioCard } from "@/components/ui/choice";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";

/** Personal details (thetpac.com/account/profile) + "Delete my account" (App Store / Play requirement). */
export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const me = useRequireUser();
  const refresh = useSession((s) => s.refresh);
  const [f, setF] = useState({ full_name: "", phone: "", preferred_locale: "ar" as "ar" | "en", marketing_opt_in: false });
  const [fields, setFields] = useState<Record<string, string>>();
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  useEffect(() => {
    if (me?.profile) setF({ full_name: me.profile.full_name ?? "", phone: formatIraqiPhone(me.profile.phone ?? ""), preferred_locale: me.profile.preferred_locale ?? "ar", marketing_opt_in: !!me.profile.marketing_opt_in });
  }, [me?.profile]);

  const save = async () => {
    setBusy(true);
    setFields(undefined);
    try {
      const r = await rpc<{ ok: boolean; error?: string; fields?: Record<string, string> }>("account.updateProfile", null, form({ ...f, marketing_opt_in: f.marketing_opt_in ? "on" : undefined }));
      if (r.ok) {
        toast.success(t.common.saved);
        await refresh();
      } else {
        setFields(r.fields);
        if (!r.fields) toast.error(t.common.somethingWrong);
      }
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === "offline" ? t.app.offline : t.common.somethingWrong);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.account.profile} cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
          <Input label={t.auth.email} value={me?.email ?? ""} editable={false} ltr style={{ backgroundColor: c.bone }} />
          <Input testID="p-name" label={t.auth.fullName} value={f.full_name} onChangeText={(v) => setF((s) => ({ ...s, full_name: v }))} autoComplete="name" error={fieldError(t, fields, "full_name")} />
          <Input testID="p-phone" label={t.auth.phone} value={f.phone} onChangeText={(v) => setF((s) => ({ ...s, phone: v }))} keyboardType="phone-pad" ltr error={fieldError(t, fields, "phone")} />
          <T v="label">{isAr ? "لغة الرسائل والإشعارات" : "Language for messages"}</T>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {(["ar", "en"] as const).map((l) => (
              <View key={l} style={{ flex: 1 }}><RadioCard active={f.preferred_locale === l} onPress={() => setF((s) => ({ ...s, preferred_locale: l }))} title={l === "ar" ? "العربية" : "English"} /></View>
            ))}
          </View>
          <CheckRow on={f.marketing_opt_in} onToggle={() => setF((s) => ({ ...s, marketing_opt_in: !s.marketing_opt_in }))} title={t.account.marketing} />
          <Button testID="p-save" title={t.common.save} onPress={save} loading={busy} full size="lg" />

          <View style={{ marginTop: 28, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: c.dangerSoft, gap: 10 }}>
            <T v="label">{isAr ? "حذف الحساب" : "Delete account"}</T>
            <T v="small" color="mute">{isAr ? "تنحذف معلوماتك وعناوينك والمفضلة ونقاطك. طلباتك اللي سويتها تكمل وتوصلك." : "Your details, addresses, favourites and points are removed. Orders you placed still arrive."}</T>
            <Button testID="delete-open" title={isAr ? "حذف حسابي" : "Delete my account"} icon={Trash2} kind="danger" size="sm" onPress={() => setDel(true)} style={{ alignSelf: "flex-start" }} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <DeleteSheet open={del} onClose={() => setDel(false)} />
    </View>
  );
}

function DeleteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isAr } = useI18n();
  const signOut = useSession((s) => s.signOut);
  const tr = (a: string, e: string) => (isAr ? a : e);
  const target = isAr ? "احذف" : "DELETE";
  const [word, setWord] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const ready = word.trim().toLowerCase() === target.toLowerCase();
  const run = async () => {
    setBusy(true);
    try {
      const r = await act<{ ok: true; mode: "deleted" | "requested" }>("account.deleteAccount", { confirm: word, reason });
      if (r.mode === "deleted") {
        await signOut();
        onClose();
        toast.success(tr("انحذف حسابك. نتمنى نشوفك مرة ثانية 🤍", "Your account was deleted. Hope to see you again 🤍"));
        router.replace("/");
      } else setRequested(true);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "generic";
      toast.error(code === "confirm" ? tr(`اكتب «${target}» حتى نتأكد`, `Type “${target}” to confirm`) : code === "rate_limited" ? tr("محاولات كثيرة — جرّب بعد شوية", "Too many tries — try again later") : tr("ما قدرنا نحذفه — جرّب مرة ثانية أو راسلنا", "Couldn't delete it — try again or contact us"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={requested ? tr("وصلنا طلبك ✓", "Request received ✓") : tr("متأكد تريد تحذف حسابك؟", "Delete your account?")}>
      {requested ? (
        <T color="mute">{tr("لأن عندك أرباح أو سجلات بالمتجر، نسوّيها أولاً ونحذف الحساب خلال 7 أيام، ونبلغك بالإيميل.", "Because your account has earnings or records, we settle them first and delete it within 7 days. We'll email you.")}</T>
      ) : (
        <View style={{ gap: 12 }}>
          <T v="small" color="mute">• {tr("تنحذف معلوماتك وعناوينك والمفضلة ونقاط TPAC Club وإشعارات الموبايل — وما ترجع.", "Your details, addresses, favourites, TPAC Club points and phone notifications are removed — for good.")}</T>
          <T v="small" color="mute">• {tr("طلباتك اللي سويتها تكمل عادي وتوصلك، وتقدر تتابعها برقم الطلب.", "Orders you already placed still arrive, and you can track them by order number.")}</T>
          <Input label={tr("ليش؟ (اختياري — يساعدنا نتحسّن)", "Why? (optional — helps us improve)")} value={reason} onChangeText={setReason} maxLength={500} multiline />
          <Input testID="delete-word" label={tr(`للتأكيد اكتب «${target}»`, `To confirm, type “${target}”`)} value={word} onChangeText={setWord} autoCapitalize="none" autoCorrect={false} />
          <Button testID="delete-confirm" title={tr("احذف حسابي نهائياً", "Delete my account for good")} icon={Trash2} kind="danger" disabled={!ready} loading={busy} onPress={run} full />
          <Button title={tr("لا، رجوع", "No, go back")} kind="ghost" onPress={onClose} full />
        </View>
      )}
    </Sheet>
  );
}
