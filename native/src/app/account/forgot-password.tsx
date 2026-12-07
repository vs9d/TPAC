import { useState } from "react";
import { router } from "expo-router";
import { rpc } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { AuthShell, Alert } from "@/components/account/auth-shell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/** Sends the same reset link as the website (the new password is set on the link's page). */
export default function Forgot() {
  const { t, locale } = useI18n();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"idle" | "sent" | "error">("idle");
  const submit = async () => {
    if (!email.trim()) return;
    setBusy(true);
    try {
      await rpc("app.auth.resetPassword", { email: email.trim(), locale });
      setState("sent");
    } catch {
      setState("error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title={t.auth.forgotTitle} body={t.auth.forgotBody}>
      {state === "sent" ? (
        <>
          <Alert tone="pine">{t.auth.linkSent}</Alert>
          <Button title={t.auth.loginTitle} onPress={() => router.back()} full size="lg" kind="outline" />
        </>
      ) : (
        <>
          {state === "error" ? <Alert>{t.app.errorBody}</Alert> : null}
          <Input testID="forgot-email" label={t.auth.email} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" ltr returnKeyType="send" onSubmitEditing={submit} />
          <Button testID="forgot-submit" title={t.auth.sendLink} onPress={submit} loading={busy} full size="lg" />
        </>
      )}
    </AuthShell>
  );
}
