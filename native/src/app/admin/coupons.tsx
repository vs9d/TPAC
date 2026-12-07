import { useState } from "react";
import { Share, View } from "react-native";
import { Copy, Plus, Trash2 } from "lucide-react-native";
import * as Clipboard from "expo-clipboard";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { AdminPage, Card, EmptyList, Filters, Line, Pill, Row, Toggle, dayOf, sendDay, useAdminAct, useSection, validDay } from "@/components/admin/kit";

interface Code {
  id: string; code: string; description: string | null; type: "percent" | "fixed" | "free_shipping"; value: number; min_order_total: number; max_discount: number | null;
  max_uses: number | null; max_uses_per_customer: number | null; used_count: number; starts_at: string | null; ends_at: string | null; is_active: boolean; created_at: string;
  usage: { uses: number; amount: number };
}
type Draft = { orig?: { starts_at: string | null; ends_at: string | null }; id?: string; code: string; description: string; type: Code["type"]; value: string; min_order_total: string; max_discount: string; max_uses: string; max_uses_per_customer: string; starts_at: string; ends_at: string; is_active: boolean };

const EMPTY: Draft = { code: "", description: "", type: "percent", value: "10", min_order_total: "0", max_discount: "", max_uses: "", max_uses_per_customer: "1", starts_at: "", ends_at: "", is_active: true };
const toDraft = (c: Code): Draft => ({
  orig: { starts_at: c.starts_at, ends_at: c.ends_at }, id: c.id, code: c.code, description: c.description ?? "", type: c.type, value: String(c.value), min_order_total: String(c.min_order_total), max_discount: c.max_discount != null ? String(c.max_discount) : "",
  max_uses: c.max_uses != null ? String(c.max_uses) : "", max_uses_per_customer: c.max_uses_per_customer != null ? String(c.max_uses_per_customer) : "", starts_at: dayOf(c.starts_at), ends_at: dayOf(c.ends_at), is_active: c.is_active,
});
const fields = ({ orig, ...d }: Draft) => ({
  ...d, id: d.id ?? "", code: d.code.trim().toUpperCase(), value: d.type === "free_shipping" ? "0" : d.value, is_active: d.is_active ? "1" : "",
  starts_at: sendDay(d.starts_at, orig?.starts_at), ends_at: sendDay(d.ends_at, orig?.ends_at, true),
});

/** Discount codes (thetpac.com/admin/discounts): usage, on/off, create and edit. */
export default function AdminCoupons() {
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const q = useSection<Code[]>("discounts");
  const { run, busy } = useAdminAct();
  const [filter, setFilter] = useState<"active" | "off" | "all">("active");
  const [edit, setEdit] = useState<Draft | null>(null);
  const [del, setDel] = useState<Code | null>(null);
  const now = Date.now();
  const live = (c: Code) => c.is_active && (!c.ends_at || new Date(c.ends_at).getTime() > now) && (c.max_uses == null || c.usage.uses < c.max_uses);
  const rows = (q.data ?? []).filter((c) => (filter === "all" ? true : filter === "active" ? live(c) : !live(c)));
  const label = (c: Pick<Code, "type" | "value">) => (c.type === "percent" ? `${c.value}%` : c.type === "fixed" ? formatIQD(c.value, locale) : tr("توصيل مجاني", "Free delivery"));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setEdit((d) => (d ? { ...d, [k]: v } : d));
  const num = (v: string) => v.replace(/[^\d]/g, "").slice(0, 9);
  const ok = !!edit && /^[A-Z0-9_-]{3,32}$/.test(edit.code.trim().toUpperCase()) && (edit.type !== "percent" || (Number(edit.value) >= 1 && Number(edit.value) <= 100)) && validDay(edit.starts_at) && validDay(edit.ends_at);

  return (
    <AdminPage title={tr("الكوبونات", "Coupons")} site="discounts" loading={q.isLoading} error={q.isError} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-coupons"
      right={undefined}>
      <Button testID="admin-coupon-new" icon={Plus} title={tr("كوبون جديد", "New coupon")} onPress={() => setEdit({ ...EMPTY })} />
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={filter} onChange={setFilter} options={[{ key: "active", label: tr("شغّالة", "Live") }, { key: "off", label: tr("متوقفة / منتهية", "Off / ended") }, { key: "all", label: tr("الكل", "All") }]} />
      </View>
      {!rows.length ? <EmptyList text={tr("ماكو كوبونات هنا", "No coupons here")} /> : rows.map((c) => (
        <Card key={c.id} testID="admin-coupon" title={c.code} right={<Pill label={label(c)} tone="dark" />}>
          {c.description ? <T v="small" color="mute">{c.description}</T> : null}
          <Line k={tr("الاستخدام", "Used")} v={`${c.usage.uses}${c.max_uses ? ` / ${c.max_uses}` : ""} · ${tr("خصم", "off")} ${formatIQD(c.usage.amount, locale)}`} />
          {c.min_order_total ? <Line k={tr("أقل طلب", "Min order")} v={formatIQD(c.min_order_total, locale)} /> : null}
          {c.ends_at ? <Line k={tr("ينتهي", "Ends")} v={formatDate(c.ends_at, locale)} /> : null}
          <Toggle label={tr("شغّال", "Active")} value={c.is_active} disabled={busy === c.id}
            onChange={(v) => void run(c.id, "admin.marketing.saveDiscount", fields({ ...toDraft(c), is_active: v }), v ? tr("اشتغل", "On") : tr("توقف", "Off"))} />
          <Row wrap>
            <Button size="sm" kind="soft" title={tr("تعديل", "Edit")} onPress={() => setEdit(toDraft(c))} />
            <Button size="sm" kind="ghost" icon={Copy} title={tr("نسخ", "Copy")} onPress={async () => { await Clipboard.setStringAsync(c.code); toast.success(tr("انسخ", "Copied")); }} />
            <Button size="sm" kind="ghost" title={tr("مشاركة", "Share")} onPress={() => void Share.share({ message: tr(`استخدم كود ${c.code} على thetpac.com`, `Use code ${c.code} at thetpac.com`) })} />
            <Button size="sm" kind="ghost" icon={Trash2} title={tr("حذف", "Delete")} onPress={() => setDel(c)} />
          </Row>
        </Card>
      ))}

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? edit.code : tr("كوبون جديد", "New coupon")}
        footer={<Button testID="admin-coupon-save" title={tr("احفظ", "Save")} disabled={!ok} loading={busy === "save"}
          onPress={async () => { if (edit && (await run("save", "admin.marketing.saveDiscount", fields(edit), tr("انحفظ الكوبون", "Coupon saved")))) setEdit(null); }} />}>
        {edit ? (
          <View style={{ gap: 12 }}>
            <Input testID="admin-coupon-code" label={tr("الكود", "Code")} value={edit.code} onChangeText={(t) => set("code", t.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32))} autoCapitalize="characters" ltr hint={tr("حروف إنكليزية وأرقام", "Letters and numbers")} />
            <Input label={tr("وصف (اختياري)", "Description (optional)")} value={edit.description} onChangeText={(t) => set("description", t)} maxLength={300} />
            <Row wrap>
              {([["percent", tr("نسبة ٪", "Percent")], ["fixed", tr("مبلغ ثابت", "Fixed")], ["free_shipping", tr("توصيل مجاني", "Free delivery")]] as const).map(([k, l]) => <Chip key={k} label={l} active={edit.type === k} onPress={() => set("type", k)} />)}
            </Row>
            {edit.type !== "free_shipping" ? <Input testID="admin-coupon-value" label={edit.type === "percent" ? "%" : tr("المبلغ (د.ع)", "Amount (IQD)")} value={edit.value} onChangeText={(t) => set("value", num(t))} keyboardType="number-pad" ltr /> : null}
            {edit.type === "percent" ? <Input label={tr("أعلى خصم (د.ع، اختياري)", "Max discount (IQD, optional)")} value={edit.max_discount} onChangeText={(t) => set("max_discount", num(t))} keyboardType="number-pad" ltr /> : null}
            <Input label={tr("أقل مبلغ للطلب", "Minimum order")} value={edit.min_order_total} onChangeText={(t) => set("min_order_total", num(t))} keyboardType="number-pad" ltr />
            <Row gap={10}>
              <View style={{ flex: 1 }}><Input label={tr("عدد الاستخدامات", "Total uses")} placeholder="∞" value={edit.max_uses} onChangeText={(t) => set("max_uses", num(t))} keyboardType="number-pad" ltr /></View>
              <View style={{ flex: 1 }}><Input label={tr("لكل زبون", "Per customer")} placeholder="∞" value={edit.max_uses_per_customer} onChangeText={(t) => set("max_uses_per_customer", num(t))} keyboardType="number-pad" ltr /></View>
            </Row>
            <Row gap={10}>
              <View style={{ flex: 1 }}><Input label={tr("يبدي", "Starts")} placeholder="2026-12-31" value={edit.starts_at} onChangeText={(t) => set("starts_at", t.slice(0, 10))} ltr error={validDay(edit.starts_at) ? undefined : "YYYY-MM-DD"} /></View>
              <View style={{ flex: 1 }}><Input label={tr("ينتهي", "Ends")} placeholder="2026-12-31" value={edit.ends_at} onChangeText={(t) => set("ends_at", t.slice(0, 10))} ltr error={validDay(edit.ends_at) ? undefined : "YYYY-MM-DD"} /></View>
            </Row>
            <Toggle label={tr("شغّال", "Active")} value={edit.is_active} onChange={(v) => set("is_active", v)} />
          </View>
        ) : null}
      </Sheet>

      <Sheet open={!!del} onClose={() => setDel(null)} title={tr(`تحذف ${del?.code ?? ""}؟`, `Delete ${del?.code ?? ""}?`)}
        footer={<Button kind="danger" icon={Trash2} title={tr("إي، احذف", "Yes, delete")} loading={busy === "del"} onPress={async () => { if (del && (await run("del", "admin.marketing.deleteDiscount", { id: del.id }, tr("انحذف", "Deleted")))) setDel(null); }} />}>
        <T color="mute">{tr("إذا تريد توقفه بس، طفّيه بدل الحذف حتى تبقى إحصائياته.", "To just stop it, switch it off instead so its stats stay.")}</T>
      </Sheet>
    </AdminPage>
  );
}
