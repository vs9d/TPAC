import { useRef, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { useSession } from "@/lib/session";
import { useWishlist } from "@/lib/wishlist";
import { rpc } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { authError, safeNext } from "@/lib/auth-errors";
import { AuthShell, Alert } from "@/components/account/auth-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { T } from "@/components/ui/text";

/** Sign in with the same account as thetpac.com. */
export default function Login() {
  const { t, locale } = useI18n();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const signIn = useSession((s) => s.signIn);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [resent, setResent] = useState<"idle" | "busy" | "done">("idle");
  const pw = useRef<import("react-native").TextInputInstance>(null);

  const submit = async () => {
    if (!email.trim() || !password) return setError("invalid_credentials");
    setBusy(true);
    setError(undefined);
    const r = await signIn(email.trim(), password);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    void useWishlist.getState().pull();
    const to = safeNext(next);
    if (to) router.replace(to as never);
    else if (router.canGoBack()) router.back();
    else router.replace("/profile");
  };

  const resend = async () => {
    setResent("busy");
    await rpc("account.resendConfirmation", email.trim(), locale).catch(() => undefined);
    setResent("done");
  };

  return (
    <AuthShell title={t.auth.loginTitle}>
      {error === "email_not_confirmed" ? (
        <Alert tone="amber">
          <T v="small">{resent === "done" ? t.auth.resentConfirmation : t.auth.notConfirmed}</T>
          {resent !== "done" ? <Button title={t.auth.resendConfirmation} kind="outline" size="sm" loading={resent === "busy"} onPress={resend} /> : null}
        </Alert>
      ) : error ? <Alert>{authError(t, error) ?? ""}</Alert> : null}
      <Input testID="login-email" label={t.auth.email} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" ltr returnKeyType="next" onSubmitEditing={() => pw.current?.focus()} />
      <View style={{ gap: 6 }}>
        <Input ref={pw} testID="login-password" label={t.auth.password} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
        <Pressy onPress={() => router.push("/account/forgot-password")} hitSlop={8} style={{ alignSelf: "flex-end" }}>
          <T v="small" color="pine">{t.auth.forgot}</T>
        </Pressy>
      </View>
      <Button testID="login-submit" title={t.auth.login} onPress={submit} loading={busy} full size="lg" />
      <Pressy onPress={() => router.replace({ pathname: "/account/register", params: next ? { next } : {} })} style={{ alignSelf: "center", paddingVertical: 8 }}>
        <T v="small" color="mute">{t.auth.noAccount} <T v="small" style={{ fontFamily: "ReadexPro_600SemiBold" }}>{t.auth.registerTitle}</T></T>
      </Pressy>
    </AuthShell>
  );
}
