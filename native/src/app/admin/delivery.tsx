import { useState } from "react";
import { View } from "react-native";
import { useStaff } from "@/lib/admin";
import { useI18n } from "@/lib/i18n";
import { formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { AdminPage, Card, Pill, Row, Toggle, useAdminAct, useSection } from "@/components/admin/kit";

interface Zone {
  id: string; governorate: string; name_ar: string; name_en: string; standard_fee: number; express_fee: number | null; pickup_available: boolean;
  estimated_days_min: number; estimated_days_max: number; free_shipping_threshold: number | null; is_active: boolean;
}
type Draft = { id: string; name: string; standard_fee: string; express_fee: string; pickup_available: boolean; estimated_days_min: string; estimated_days_max: string; free_shipping_threshold: string; is_active: boolean };
const str = (n: number | null) => (n == null ? "" : String(n));
const fields = (d: Draft) => ({ ...d, name: undefined, pickup_available: d.pickup_available ? "1" : "", is_active: d.is_active ? "1" : "" });

/** Delivery fees per governorate (thetpac.com/admin/settings). Staff can look, admins can change. */
export default function AdminDelivery() {
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { isAdmin } = useStaff();
  const q = useSection<Zone[]>("delivery");
  const { run, busy } = useAdminAct();
  const [edit, setEdit] = useState<Draft | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setEdit((d) => (d ? { ...d, [k]: v } : d));
  const num = (t: string, n = 9) => t.replace(/[^\d]/g, "").slice(0, n);
  const ok = !!edit && edit.standard_fee !== "" && edit.estimated_days_min !== "" && edit.estimated_days_max !== "" && Number(edit.estimated_days_max) >= Number(edit.estimated_days_min) && Number(edit.estimated_days_max) <= 60;
  return (
    <AdminPage title={tr("التوصيل", "Delivery")} site="settings" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-delivery">
      {!isAdmin ? <T v="caption" color="mute">{tr("التعديل للمدير فقط.", "Only admins can change fees.")}</T> : null}
      {(q.data ?? []).map((z) => (
        <Pressy key={z.id} disabled={!isAdmin} testID="admin-zone"
          onPress={() => setEdit({ id: z.id, name: isAr ? z.name_ar : z.name_en, standard_fee: String(z.standard_fee), express_fee: str(z.express_fee), pickup_available: z.pickup_available, estimated_days_min: String(z.estimated_days_min), estimated_days_max: String(z.estimated_days_max), free_shipping_threshold: str(z.free_shipping_threshold), is_active: z.is_active })}>
          <Card title={isAr ? z.name_ar : z.name_en} right={!z.is_active ? <Pill label={tr("متوقف", "Off")} tone="bad" /> : z.pickup_available ? <Pill label={tr("استلام ✓", "Pickup ✓")} tone="good" /> : undefined}>
            <Row wrap gap={14}>
              <T v="small">{tr("عادي", "Standard")}: <T v="label">{formatIQD(z.standard_fee, locale)}</T></T>
              {z.express_fee != null ? <T v="small">{tr("مستعجل", "Express")}: <T v="label">{formatIQD(z.express_fee, locale)}</T></T> : null}
            </Row>
            <T v="caption" color="mute">
              {tr(`${z.estimated_days_min}–${z.estimated_days_max} يوم`, `${z.estimated_days_min}–${z.estimated_days_max} days`)}
              {z.free_shipping_threshold != null ? tr(` · مجاني فوق ${formatIQD(z.free_shipping_threshold, locale)}`, ` · free over ${formatIQD(z.free_shipping_threshold, locale)}`) : ""}
            </T>
          </Card>
        </Pressy>
      ))}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.name}
        footer={<Button testID="admin-zone-save" title={tr("احفظ", "Save")} disabled={!ok} loading={busy === "zone"} onPress={async () => { if (edit && (await run("zone", "admin.settings.saveDeliveryZone", fields(edit), tr("انحفظ", "Saved")))) setEdit(null); }} />}>
        {edit ? (
          <View style={{ gap: 12 }}>
            <Row gap={10}>
              <View style={{ flex: 1 }}><Input label={tr("أجرة عادي", "Standard fee")} value={edit.standard_fee} onChangeText={(t) => set("standard_fee", num(t))} keyboardType="number-pad" ltr /></View>
              <View style={{ flex: 1 }}><Input label={tr("أجرة مستعجل", "Express fee")} placeholder={tr("ماكو", "None")} value={edit.express_fee} onChangeText={(t) => set("express_fee", num(t))} keyboardType="number-pad" ltr /></View>
            </Row>
            <Row gap={10}>
              <View style={{ flex: 1 }}><Input label={tr("من (يوم)", "From (days)")} value={edit.estimated_days_min} onChangeText={(t) => set("estimated_days_min", num(t, 2))} keyboardType="number-pad" ltr /></View>
              <View style={{ flex: 1 }}><Input label={tr("إلى (يوم)", "To (days)")} value={edit.estimated_days_max} onChangeText={(t) => set("estimated_days_max", num(t, 2))} keyboardType="number-pad" ltr /></View>
            </Row>
            <Input label={tr("توصيل مجاني فوق (اختياري)", "Free delivery over (optional)")} value={edit.free_shipping_threshold} onChangeText={(t) => set("free_shipping_threshold", num(t))} keyboardType="number-pad" ltr />
            <Toggle label={tr("استلام من المحل", "Store pickup")} value={edit.pickup_available} onChange={(v) => set("pickup_available", v)} />
            <Toggle label={tr("التوصيل شغّال لهالمحافظة", "Delivering to this governorate")} value={edit.is_active} onChange={(v) => set("is_active", v)} />
          </View>
        ) : null}
      </Sheet>
    </AdminPage>
  );
}
