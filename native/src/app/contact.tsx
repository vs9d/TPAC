import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { AtSign, Clock, Mail, MapPin, MessageCircle, Phone, Send, type LucideIcon } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { form, rpc, rpcPublic } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Alert } from "@/components/account/auth-shell";

interface Info { contact: { phone: string; whatsapp: string; email: string; address_ar: string; address_en: string; hours_ar: string; hours_en: string }; social: Record<string, string> }
const digits = (s: string) => s.replace(/[^\d]/g, "");

function Row({ icon: I, label, value, onPress, ltr }: { icon: LucideIcon; label: string; value: string; onPress?: () => void; ltr?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressy disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "link" : undefined} style={[s.row, { borderColor: c.line, backgroundColor: c.surface }]}>
      <View style={[s.icon, { backgroundColor: c.pineSoft }]}><I size={18} color={c.pine} /></View>
      <View style={{ flex: 1 }}>
        <T v="caption" color="mute">{label}</T>
        <T v="label" style={ltr ? { writingDirection: "ltr" } : undefined}>{value}</T>
      </View>
    </Pressy>
  );
}

/** Contact (thetpac.com/contact): WhatsApp, call, email, Instagram, address and hours — plus a message form. */
export default function Contact() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr } = useI18n();
  const me = useSession((st) => st.me);
  const q = useQuery({ queryKey: ["contact-info"], staleTime: 30 * 60_000, queryFn: () => rpcPublic<Info>("app.contact") });
  const [f, setF] = useState({ name: me?.profile?.full_name ?? "", phone: me?.profile?.phone ?? "", email: me?.email ?? "", message: "" });
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ ok: boolean; msg: string } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const d = q.data;
  const wa = d ? digits(d.contact.whatsapp) : "";
  const send = async () => {
    setState(null);
    setFields({});
    if (f.name.trim().length < 2 || f.message.trim().length < 5) return setFields({ ...(f.name.trim().length < 2 ? { name: "min" } : {}), ...(f.message.trim().length < 5 ? { message: "min" } : {}) });
    setBusy(true);
    type R = { ok: boolean; error?: string; fields?: Record<string, string> } | null;
    const r = await rpc<R>("forms.submitContact", null, form({ name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim(), message: f.message.trim() })).catch((): R => ({ ok: false, error: "generic" }));
    setBusy(false);
    if (!r?.ok) {
      setFields(r?.fields ?? {});
      return setState({ ok: false, msg: r?.error === "rate_limited" ? (isAr ? "رسائل كثيرة — جرّب بعد شوي" : "Too many messages — try again later") : r?.error === "validation" ? (isAr ? "تأكد من الخانات" : "Check the fields") : (isAr ? "ما وصلت — جرّب مرة ثانية" : "Didn't send — try again") });
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    setState({ ok: true, msg: t.contact.success });
    setF((x) => ({ ...x, message: "" }));
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t.contact.title} cart={false} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView testID="contact" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 40 }}>
          <T color="mute">{t.contact.body}</T>
          {wa ? <Button kind="primary" size="lg" icon={MessageCircle} title={isAr ? "راسلنا على واتساب" : "Message us on WhatsApp"} onPress={() => void Linking.openURL(`https://wa.me/${wa}`).catch(() => undefined)} /> : null}
          {d?.contact.phone ? <Row icon={Phone} label={isAr ? "اتصل بينا" : "Call us"} value={formatIraqiPhone(digits(d.contact.phone))} ltr onPress={() => void Linking.openURL(`tel:+${digits(d.contact.phone)}`).catch(() => undefined)} /> : null}
          {wa ? <Row icon={MessageCircle} label={t.contact.whatsapp} value={formatIraqiPhone(wa)} ltr onPress={() => void Linking.openURL(`https://wa.me/${wa}`).catch(() => undefined)} /> : null}
          {d?.contact.email ? <Row icon={Mail} label="Email" value={d.contact.email} ltr onPress={() => void Linking.openURL(`mailto:${d.contact.email}`).catch(() => undefined)} /> : null}
          {d?.social.instagram ? <Row icon={AtSign} label="Instagram" value="@thetpac" ltr onPress={() => void Linking.openURL(d.social.instagram!).catch(() => undefined)} /> : null}
          {d ? <Row icon={MapPin} label={t.contact.address} value={isAr ? d.contact.address_ar : d.contact.address_en} /> : null}
          {d ? <Row icon={Clock} label={t.contact.hours} value={(isAr ? d.contact.hours_ar : d.contact.hours_en) || t.contact.hoursValue} /> : null}

          <View style={{ backgroundColor: c.bone, borderRadius: radius.xl, padding: 16, gap: 12, marginTop: 6 }}>
            <T v="h3">{isAr ? "أو اكتبلنا هنا" : "Or write to us here"}</T>
            {state ? <Alert tone={state.ok ? "pine" : "danger"}>{state.msg}</Alert> : null}
            <Input testID="ct-name" label={t.contact.name} value={f.name} onChangeText={(v) => setF({ ...f, name: v })} error={fields.name ? (isAr ? "اكتب اسمك" : "Your name") : null} />
            <Input label={t.checkout.phone} ltr keyboardType="phone-pad" placeholder="07xx xxx xxxx" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} error={fields.phone ? (isAr ? "رقم الهاتف غير صحيح" : "Invalid phone") : null} />
            <Input label="Email" ltr autoCapitalize="none" keyboardType="email-address" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} error={fields.email ? (isAr ? "إيميل غير صحيح" : "Invalid email") : null} />
            <Input testID="ct-message" label={t.contact.message} multiline value={f.message} onChangeText={(v) => setF({ ...f, message: v })} style={{ minHeight: 110, textAlignVertical: "top" }} error={fields.message ? (isAr ? "اكتب رسالتك" : "Write your message") : null} />
            <Button testID="ct-send" icon={Send} loading={busy} title={t.contact.send} onPress={() => void send()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: radius.lg, padding: 12, minHeight: 60 },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
});
