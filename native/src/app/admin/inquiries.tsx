import { useState } from "react";
import { Linking, View } from "react-native";
import { Check, Mail, MessageCircle, RotateCcw } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { useI18n } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { AdminPage, Card, EmptyList, Filters, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Inquiry { id: string; name: string; phone: string | null; email: string | null; message: string; is_resolved: boolean; created_at: string }

/** Messages from the contact page (thetpac.com/admin/inquiries): reply on WhatsApp/email, mark as done. */
export default function AdminInquiries() {
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useSection<Inquiry[]>("inquiries");
  const { run, busy } = useAdminAct();
  const [filter, setFilter] = useState<"open" | "done">("open");
  const rows = (q.data ?? []).filter((x) => (filter === "open" ? !x.is_resolved : x.is_resolved));
  const open = (q.data ?? []).filter((x) => !x.is_resolved).length;
  return (
    <AdminPage title={tr("رسائل التواصل", "Messages")} site="inquiries" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-inquiries">
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={filter} onChange={setFilter} options={[{ key: "open", label: tr("تحتاج رد", "Open"), count: open }, { key: "done", label: tr("خلصت", "Done") }]} />
      </View>
      {!rows.length ? <EmptyList text={filter === "open" ? tr("ماكو رسائل تنتظر 👌", "Inbox zero 👌") : tr("ماكو", "Nothing")} /> : rows.map((x) => (
        <Card key={x.id} testID="admin-inquiry" title={x.name}>
          <T v="caption" color="mute">{formatDate(x.created_at, locale, true)}</T>
          <T selectable>{x.message}</T>
          <Row wrap>
            {x.phone ? <Button size="sm" kind="soft" icon={MessageCircle} title={formatIraqiPhone(x.phone)} onPress={() => void Linking.openURL(`https://wa.me/${x.phone}`)} /> : null}
            {x.email ? <Button size="sm" kind="ghost" icon={Mail} title={tr("إيميل", "Email")} onPress={() => void Linking.openURL(`mailto:${x.email}`)} /> : null}
            <Button testID="admin-inquiry-resolve" size="sm" kind={x.is_resolved ? "outline" : "primary"} icon={x.is_resolved ? RotateCcw : Check} title={x.is_resolved ? tr("رجّعها", "Reopen") : tr("خلصت ✓", "Done ✓")}
              loading={busy === x.id} onPress={() => void run(x.id, "admin.settings.resolveInquiry", { id: x.id, resolved: x.is_resolved ? "" : "1" })} />
          </Row>
        </Card>
      ))}
    </AdminPage>
  );
}
