import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { MailCheck } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useWishlist } from "@/lib/wishlist";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { authError, fieldError, safeNext } from "@/lib/auth-errors";
import { AuthShell, Alert } from "@/components/account/auth-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { T } from "@/components/ui/text";

/** Create an account (same rules and profile data as the website's sign-up). */
export default function Register() {
  const { t, locale } = useI18n();
  const { c } = useTheme();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const signUp = useSession((s) => s.signUp);
  const [f, setF] = useState({ full_name: "", email: "", phone: "", password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [fields, setFields] = useState<Record<string, string>>();
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => { setF((s) => ({ ...s, [k]: v })); setFields((x) => (x ? { ...x, [k]: "" } : x)); };

  const submit = async () => {
    if (f.password !== f.confirm) return setFields({ confirm: "mismatch" });
    setBusy(true);
    setError(undefined);
    const r = await signUp({ ...f, email: f.email.trim(), locale });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      setFields(r.fields);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      return;
    }
    if (r.confirm) return setSent(true);
    void useWishlist.getState().pull();
    const to = safeNext(next);
    router.replace((to ?? "/profile") as never);
  };

  if (sent) {
    return (
      <AuthShell title={t.auth.registerTitle}>
        <Alert tone="pine">
          <MailCheck size={28} color={c.pine} />
          <T>{t.auth.checkEmail}</T>
        </Alert>
        <Button title={t.auth.loginTitle} onPress={() => router.replace("/account/login")} full size="lg" />
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t.auth.registerTitle}>
      {error && authError(t, error) ? <Alert>{authError(t, error)!}</Alert> : null}
      <Input testID="reg-name" label={t.auth.fullName} value={f.full_name} onChangeText={set("full_name")} autoComplete="name" textContentType="name" error={fieldError(t, fields, "full_name")} />
      <Input testID="reg-email" label={t.auth.email} value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" ltr error={fieldError(t, fields, "email")} />
      <Input testID="reg-phone" label={t.auth.phone} value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" placeholder="07xx xxx xxxx" ltr error={fieldError(t, fields, "phone")} />
      <Input testID="reg-password" label={t.auth.password} value={f.password} onChangeText={set("password")} secureTextEntry autoComplete="new-password" textContentType="newPassword" hint={t.auth.passwordHint} error={fieldError(t, fields, "password")} />
      <Input testID="reg-confirm" label={t.auth.confirmPassword} value={f.confirm} onChangeText={set("confirm")} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={fieldError(t, fields, "confirm")} returnKeyType="go" onSubmitEditing={submit} />
      <Button testID="reg-submit" title={t.auth.register} onPress={submit} loading={busy} full size="lg" />
      <Pressy onPress={() => router.replace({ pathname: "/account/login", params: next ? { next } : {} })} style={{ alignSelf: "center", paddingVertical: 8 }}>
        <T v="small" color="mute">{t.auth.haveAccount} <T v="small" style={{ fontFamily: "ReadexPro_600SemiBold" }}>{t.auth.loginTitle}</T></T>
      </Pressy>
    </AuthShell>
  );
}
