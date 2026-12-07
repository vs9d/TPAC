import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MessageCircle, Phone } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { useStaff } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { AdminPage, Card, Line, Pill, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Detail {
  profile: { id: string; full_name: string | null; phone: string | null; email: string | null; role: string; marketing_opt_in: boolean; preferred_locale: string; created_at: string };
  orders: { id: string; order_number: string; status: string; total: number; created_at: string }[];
  addresses: { id: string; label: string | null; full_name: string; phone: string; governorate: string; city: string; address_line: string; notes: string | null }[];
  points: number;
}
const ROLES = [["customer", "زبون", "Customer"], ["staff", "فريق", "Staff"], ["admin", "مدير", "Admin"]] as const;

/** One customer: contact, orders, addresses, club points; admins can fix the name/phone and change the role. */
export default function AdminCustomer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { t, isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { isAdmin, me } = useStaff();
  const q = useSection<Detail>("customer", { id });
  const d = q.data;
  const p = d?.profile;
  const { run, busy } = useAdminAct();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => { if (p) { setName(p.full_name ?? ""); setPhone(p.phone ?? ""); } }, [p]);
  const self = me?.id === id;

  return (
    <AdminPage title={p?.full_name || tr("زبون", "Customer")} site={`customers/${id}`} loading={q.isLoading} error={q.isError || (q.isFetched && !d)} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-customer">
      {p && d ? (
        <>
          <Card>
            {p.phone ? <Line k={tr("الهاتف", "Phone")} v={formatIraqiPhone(p.phone)} ltr /> : null}
            {p.email ? <Line k={tr("الإيميل", "Email")} v={p.email} ltr /> : null}
            <Line k={tr("الدور", "Role")} v={ROLES.find((r) => r[0] === p.role)?.[isAr ? 1 : 2] ?? p.role} />
            <Line k={tr("نقاط النادي", "Club points")} v={String(d.points)} bold />
            <Line k={tr("عروض وإشعارات", "Marketing")} v={p.marketing_opt_in ? tr("موافق ✓", "Opted in ✓") : tr("لا", "No")} />
            <Line k={tr("سجّل", "Joined")} v={formatDate(p.created_at, locale)} />
            {p.phone ? (
              <Row wrap>
                <Button size="sm" kind="soft" icon={MessageCircle} title="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/${p.phone}`)} />
                <Button size="sm" kind="ghost" icon={Phone} title={tr("اتصال", "Call")} onPress={() => void Linking.openURL(`tel:${p.phone}`)} />
              </Row>
            ) : null}
          </Card>

          <Card title={tr(`الطلبات (${d.orders.length})`, `Orders (${d.orders.length})`)}>
            {!d.orders.length ? <T v="small" color="mute">{tr("ماكو طلبات", "No orders")}</T> : d.orders.map((o) => (
              <Pressy key={o.id} onPress={() => router.push(`/admin/orders/${o.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, borderTopWidth: 1, borderColor: c.line }}>
                <T v="label" style={{ flex: 1 }}>#{o.order_number}</T>
                <Pill label={(t.status as Record<string, string>)[o.status] ?? o.status} />
                <T v="small">{formatIQD(o.total, locale)}</T>
              </Pressy>
            ))}
          </Card>

          {d.addresses.length ? (
            <Card title={tr("العناوين", "Addresses")}>
              {d.addresses.map((a) => (
                <View key={a.id} style={{ gap: 2 }}>
                  <T v="label">{a.label || a.full_name}</T>
                  <T v="small" color="mute">{[a.governorate, a.city, a.address_line].filter(Boolean).join("، ")}</T>
                  {a.notes ? <T v="caption" color="mute">{a.notes}</T> : null}
                </View>
              ))}
            </Card>
          ) : null}

          {isAdmin ? (
            <Card title={tr("تعديل (للمدير)", "Edit (admin)")}>
              <Input label={tr("الاسم", "Name")} value={name} onChangeText={setName} maxLength={120} />
              <Input label={tr("الهاتف", "Phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" ltr />
              <Button title={tr("احفظ", "Save")} loading={busy === "edit"} disabled={name === (p.full_name ?? "") && phone === (p.phone ?? "")}
                onPress={() => void run("edit", "admin.customers.updateCustomer", { id, full_name: name.trim(), phone: phone.trim() }, tr("انحفظ", "Saved"))} />
              {!self ? (
                <>
                  <T v="label">{tr("الدور", "Role")}</T>
                  <Row wrap>{ROLES.map(([k, ar, en]) => <Chip key={k} label={isAr ? ar : en} active={p.role === k} onPress={() => { if (k !== p.role) setRole(k); }} />)}</Row>
                </>
              ) : null}
            </Card>
          ) : null}

          <Sheet open={!!role} onClose={() => setRole(null)} title={tr("تغيير الدور؟", "Change role?")}
            footer={<Button title={tr("أكّد", "Confirm")} loading={busy === "role"} onPress={async () => { if (role && (await run("role", "admin.customers.setRole", { id, role }, tr("تغيّر الدور", "Role changed")))) setRole(null); }} />}>
            <T color="mute">{role === "customer" ? tr("راح يفقد الوصول للوحة التحكم.", "They lose dashboard access.") : role === "admin" ? tr("المدير يقدر يسوي كلشي، حتى يغيّر أدوار غيره.", "Admins can do everything, including changing roles.") : tr("الفريق يشوف الطلبات ويدير المتجر.", "Staff see orders and run the store.")}</T>
          </Sheet>
        </>
      ) : null}
    </AdminPage>
  );
}
