import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, Send } from "lucide-react-native";
import { act, ApiError } from "@/lib/api";
import { useStaff } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Empty } from "@/components/ui/empty";
import { toast } from "@/components/ui/toast";

type Audience = "opted_in" | "customer" | "team";

/** Admin: send a notification to the TPAC app and browsers, opening a page of the store. */
export default function AdminPush() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { ready, isAdmin } = useStaff();
  const [audience, setAudience] = useState<Audience>("team");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [customer, setCustomer] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const linkOk = !link || /^\/[^\s]*$/.test(link.trim());
  const valid = title.trim().length >= 2 && linkOk && (audience !== "customer" || customer.trim().length >= 5);

  if (ready && !isAdmin) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr("إرسال إشعار", "Send a notification")} cart={false} />
        <Empty icon={Bell} title={tr("للمدير فقط", "Admins only")} />
      </View>
    );
  }

  const send = async () => {
    setBusy(true);
    try {
      const r = await act<{ ok: boolean; sent?: number; people?: number }>("admin.push.sendAdminPush", { audience, title: title.trim(), body: body.trim(), link: link.trim(), customer: customer.trim() });
      toast.success(tr(`انرسل لـ ${r.people ?? 0} شخص (${r.sent ?? 0} جهاز)`, `Sent to ${r.people ?? 0} people (${r.sent ?? 0} devices)`));
      setConfirm(false);
      if (audience !== "team") { setTitle(""); setBody(""); setLink(""); }
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      toast.error(code === "customer_not_found" ? tr("ما لكينا زبون بهالرقم أو الإيميل", "No customer with that phone or email") : code === "rate_limited" ? tr("هواية إرسال، انتظر شوية", "Too many, wait a little") : tr("ما انرسل، جرّب مرة ثانية", "Not sent, try again"));
    } finally {
      setBusy(false);
    }
  };

  const who = { opted_in: tr("الزبائن اللي وافقوا على العروض", "Customers who agreed to offers"), customer: tr("زبون واحد", "One customer"), team: tr("الفريق (للتجربة)", "The team (to test)") };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={tr("إرسال إشعار", "Send a notification")} cart={false} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}>
        <View style={{ gap: 8 }}>
          <T v="label">{tr("لمن؟", "To whom?")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(Object.keys(who) as Audience[]).map((a) => <Chip key={a} testID={`push-aud-${a}`} label={who[a]} active={audience === a} onPress={() => setAudience(a)} />)}
          </View>
          {audience === "opted_in" ? <T v="caption" color="mute">{tr("العروض توصل بس للي وافقوا عليها بحسابهم.", "Offers only reach people who agreed to them in their account.")}</T> : null}
        </View>
        {audience === "customer" ? <Input testID="push-customer" label={tr("رقم الهاتف أو الإيميل", "Phone or email")} value={customer} onChangeText={setCustomer} autoCapitalize="none" ltr /> : null}
        <Input testID="push-title" label={tr("العنوان", "Title")} value={title} onChangeText={setTitle} maxLength={120} />
        <Input testID="push-body" label={tr("النص (اختياري)", "Text (optional)")} value={body} onChangeText={setBody} maxLength={300} multiline />
        <Input testID="push-link" label={tr("يفتح صفحة (اختياري)", "Opens a page (optional)")} value={link} onChangeText={setLink} autoCapitalize="none" ltr placeholder="/collections/new"
          hint={tr("مثل /product/اسم-المنتج أو /design أو /collections/…", "e.g. /product/slug, /design or /collections/…")} error={linkOk ? null : tr("لازم يبدي بـ /", "Must start with /")} />

        {/* preview */}
        <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, flexDirection: "row", gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.pine, alignItems: "center", justifyContent: "center" }}><T v="label" style={{ color: c.onPine }}>T</T></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="label" numberOfLines={1}>{title || tr("عنوان الإشعار", "Notification title")}</T>
            <T v="small" color="mute" numberOfLines={3}>{body || tr("نص الإشعار يطلع هنا", "The text shows here")}</T>
          </View>
        </View>

        <Button testID="push-send" icon={Send} title={tr("ابعث", "Send")} disabled={!valid} onPress={() => (audience === "team" ? void send() : setConfirm(true))} loading={busy && !confirm} />
      </ScrollView>
      <Sheet open={confirm} onClose={() => setConfirm(false)} title={tr("متأكد؟", "Sure?")}
        footer={<Button testID="push-confirm" icon={Send} title={tr("إي، ابعث", "Yes, send")} loading={busy} onPress={() => void send()} />}>
        <T>{tr(`راح يوصل «${title.trim()}» إلى: ${who[audience]}.`, `“${title.trim()}” goes to: ${who[audience]}.`)}</T>
        <T v="small" color="mute">{tr("ما ينسحب بعد ما ينرسل.", "It can't be recalled once sent.")}</T>
      </Sheet>
    </View>
  );
}
