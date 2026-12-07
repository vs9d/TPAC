import { useEffect, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, MessageCircle, Phone, Plus, ShoppingBag } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { act, form, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Input } from "@/components/ui/input";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { AdminPage, Card, Line, Pill, Row, useAdminAct, useSection, validDay } from "@/components/admin/kit";
import { BULK_STATUS, PRODUCT } from "./index";

interface QItem { description: string; size?: string; quantity: number; unit_price: number }
interface Quote { id: string; quote_number: string; items: QItem[]; subtotal: number; discount: number; delivery_fee: number; total: number; valid_until: string | null; status: string; notes: string | null; order_id: string | null; created_at: string }
interface Detail {
  request: {
    id: string; request_number: string; organization_name: string; contact_name: string; phone: string; email: string | null; product_type: string; estimated_quantity: number;
    quantity_min: number | null; quantity_max: number | null; preferred_color: string | null; size_breakdown: Record<string, number> | null; printing_requirements: string | null; notes: string | null;
    status: string; admin_notes: string | null; quoted_unit_price: number | null; quoted_quantity: number | null; created_at: string;
  };
  suggestedUnit: number | null;
  quotations: Quote[];
  files: { id: string; name: string; type: string; url: string | null }[];
  members: { id: string; name: string; size_code: string; quantity: number; print_name: string | null; preview: string | null }[];
}
const Q_STATUS: Record<string, [string, string]> = { draft: ["مسودة", "Draft"], sent: ["انرسل", "Sent"], approved: ["موافق", "Approved"], rejected: ["مرفوض", "Rejected"], expired: ["منتهي", "Expired"] };
const EDITABLE = ["new", "contacted", "quoted", "approved", "rejected"];
const digits = (t: string, n = 9) => t.replace(/[^\d]/g, "").slice(0, n);

/** One quotation request: details, files, group members, status + price, quotations, and turning it into an order. */
export default function AdminBulkRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const qc = useQueryClient();
  const q = useSection<Detail>("bulkRequest", { id });
  const d = q.data;
  const r = d?.request;
  const { run, busy } = useAdminAct();
  const [status, setStatus] = useState("new");
  const [notes, setNotes] = useState("");
  const [unit, setUnit] = useState("");
  const [qty, setQty] = useState("");
  const [quote, setQuote] = useState<{ description: string; size: string; quantity: string; unit_price: string; discount: string; delivery_fee: string; valid_until: string; notes: string; status: string } | null>(null);
  const [converting, setConverting] = useState<string | null>(null);
  useEffect(() => {
    if (!r) return;
    setStatus(r.status); setNotes(r.admin_notes ?? "");
    setUnit(r.quoted_unit_price != null ? String(r.quoted_unit_price) : d?.suggestedUnit != null ? String(d.suggestedUnit) : "");
    setQty(String(r.quoted_quantity ?? r.quantity_max ?? r.estimated_quantity));
  }, [r, d?.suggestedUnit]);

  /** The website's convert actions end with a redirect to the new order: follow it in the app. */
  const convert = async (key: string, fn: string, qid: string) => {
    setConverting(key);
    try {
      const res = await act<{ ok?: boolean; redirect?: string | null }>(fn, null, form({ id: qid, locale }));
      await qc.invalidateQueries({ queryKey: ["admin-section"] });
      const order = res?.redirect?.match(/\/admin\/orders\/([0-9a-f-]{36})/)?.[1];
      toast.success(tr("صار طلب ✓", "Order created ✓"));
      if (order) router.replace(`/admin/orders/${order}`);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      toast.error(code === "quotation_not_approved" ? tr("لازم يكون موافق عليه أولاً", "Must be approved first") : code.length > 14 ? code : tr("ما صار، جرّب مرة ثانية", "Didn't work, try again"));
    } finally { setConverting(null); }
  };
  const quoteFields = (x: Quote, st: string) => ({
    id: x.id, bulk_request_id: id, status: st, discount: String(x.discount), delivery_fee: String(x.delivery_fee), valid_until: x.valid_until ?? "", notes: x.notes ?? "",
    item_description: x.items.map((i) => i.description), item_size: x.items.map((i) => i.size ?? ""), item_quantity: x.items.map((i) => String(i.quantity)), item_unit_price: x.items.map((i) => String(i.unit_price)),
  });
  const qTotal = quote ? Math.max(0, (Number(quote.quantity) || 0) * (Number(quote.unit_price) || 0) - (Number(quote.discount) || 0)) + (Number(quote.delivery_fee) || 0) : 0;
  const locked = r?.status === "converted";

  return (
    <AdminPage title={r?.organization_name ?? tr("طلب جملة", "Bulk request")} site={`bulk/${id}`} loading={q.isLoading} error={q.isError || (q.isFetched && !d)} onRefresh={() => void q.refetch()} refreshing={q.isRefetching} testID="admin-bulk-request">
      {r && d ? (
        <>
          <Card title={r.request_number} right={BULK_STATUS[r.status] ? <Pill label={BULK_STATUS[r.status]![isAr ? 0 : 1]} tone={BULK_STATUS[r.status]![2]} /> : undefined}>
            <Line k={tr("الجهة", "Organisation")} v={r.organization_name} />
            <Line k={tr("المسؤول", "Contact")} v={r.contact_name} />
            <Line k={tr("الهاتف", "Phone")} v={formatIraqiPhone(r.phone)} ltr />
            {r.email ? <Line k={tr("الإيميل", "Email")} v={r.email} ltr /> : null}
            <Line k={tr("المنتج", "Product")} v={PRODUCT[r.product_type]?.[isAr ? 0 : 1] ?? r.product_type} />
            <Line k={tr("الكمية", "Quantity")} v={r.quantity_min && r.quantity_max ? `${r.quantity_min} – ${r.quantity_max}` : String(r.estimated_quantity)} bold />
            {r.preferred_color ? <Line k={tr("اللون", "Colour")} v={r.preferred_color} /> : null}
            {r.size_breakdown && Object.keys(r.size_breakdown).length ? <Line k={tr("المقاسات", "Sizes")} v={Object.entries(r.size_breakdown).filter(([, n]) => n).map(([s, n]) => `${s}×${n}`).join("  ")} ltr /> : null}
            {r.printing_requirements ? <Line k={tr("الطباعة", "Printing")} v={r.printing_requirements} /> : null}
            {r.notes ? <Line k={tr("ملاحظات", "Notes")} v={r.notes} /> : null}
            <Line k={tr("التاريخ", "Date")} v={formatDate(r.created_at, locale, true)} />
            <Row wrap>
              <Button size="sm" kind="soft" icon={MessageCircle} title="WhatsApp" onPress={() => void Linking.openURL(`https://wa.me/${r.phone}`)} />
              <Button size="sm" kind="ghost" icon={Phone} title={tr("اتصال", "Call")} onPress={() => void Linking.openURL(`tel:${r.phone}`)} />
            </Row>
          </Card>

          {d.files.length ? (
            <Card title={tr("الملفات", "Files")}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {d.files.map((f) => (
                  <Pressy key={f.id} accessibilityLabel={f.name} onPress={() => f.url && void WebBrowser.openBrowserAsync(f.url).catch(() => undefined)}
                    style={{ width: 110, gap: 4 }}>
                    {f.type.startsWith("image/") && f.url ? <Img src={f.url} contentFit="contain" style={{ width: 110, height: 110, borderRadius: radius.md, backgroundColor: c.bone }} />
                      : <View style={{ width: 110, height: 110, borderRadius: radius.md, backgroundColor: c.bone, alignItems: "center", justifyContent: "center" }}><FileText size={28} color={c.mute} /></View>}
                    <T v="caption" color="mute" numberOfLines={1}>{f.name}</T>
                  </Pressy>
                ))}
              </ScrollView>
            </Card>
          ) : null}

          {d.members.length ? (
            <Card title={tr(`أعضاء الطلب الجماعي (${d.members.reduce((n, m) => n + m.quantity, 0)} قطعة)`, `Group members (${d.members.reduce((n, m) => n + m.quantity, 0)} pcs)`)}>
              {d.members.map((m) => (
                <Row key={m.id} gap={10}>
                  {m.preview ? <Img src={m.preview} contentFit="contain" style={{ width: 44, height: 44, borderRadius: radius.sm, backgroundColor: c.bone }} /> : null}
                  <T style={{ flex: 1 }}>{m.name}{m.print_name ? ` · «${m.print_name}»` : ""}</T>
                  <T v="label">{m.size_code} × {m.quantity}</T>
                </Row>
              ))}
            </Card>
          ) : null}

          {!locked ? (
            <Card title={tr("الحالة والسعر", "Status & price")}>
              <Row wrap>{EDITABLE.map((k) => <Chip key={k} label={BULK_STATUS[k]![isAr ? 0 : 1]} active={status === k} onPress={() => setStatus(k)} />)}</Row>
              <Row gap={10}>
                <View style={{ flex: 1 }}><Input testID="admin-bulk-unit" label={tr("سعر القطعة", "Unit price")} value={unit} onChangeText={(t) => setUnit(digits(t))} keyboardType="number-pad" ltr
                  hint={d.suggestedUnit != null ? tr(`المقترح: ${formatIQD(d.suggestedUnit, locale)}`, `Suggested: ${formatIQD(d.suggestedUnit, locale)}`) : undefined} /></View>
                <View style={{ flex: 1 }}><Input label={tr("الكمية", "Quantity")} value={qty} onChangeText={(t) => setQty(digits(t, 6))} keyboardType="number-pad" ltr /></View>
              </Row>
              {unit && qty ? <T v="label">{tr("المجموع", "Total")}: {formatIQD(Number(unit) * Number(qty), locale)}</T> : null}
              <Input label={tr("ملاحظات الفريق", "Team notes")} value={notes} onChangeText={setNotes} multiline maxLength={4000} />
              <Button testID="admin-bulk-save" title={tr("احفظ", "Save")} loading={busy === "save"} disabled={qty === "0"}
                onPress={() => void run("save", "admin.bulk.updateBulkRequest", { id, status, admin_notes: notes, quoted_unit_price: unit, quoted_quantity: qty }, tr("انحفظ", "Saved"))} />
              {r.status === "approved" && r.quoted_unit_price != null ? (
                <Button kind="soft" icon={ShoppingBag} title={tr("حوّله لطلب", "Turn into an order")} loading={converting === "req"} onPress={() => void convert("req", "admin.bulk.convertRequestToOrder", id)} />
              ) : r.status !== "approved" ? <T v="caption" color="mute">{tr("حتى تحوّله لطلب: سجّل السعر والكمية وخلي الحالة «موافق».", "To turn it into an order: save the price and quantity and set it to Approved.")}</T> : null}
            </Card>
          ) : null}

          <Card title={tr("عروض الأسعار", "Quotations")} right={!locked ? <Button size="sm" kind="soft" icon={Plus} title={tr("عرض جديد", "New quote")}
            onPress={() => setQuote({ description: `${PRODUCT[r.product_type]?.[0] ?? r.product_type} — ${r.organization_name}`, size: "", quantity: qty || String(r.estimated_quantity), unit_price: unit, discount: "0", delivery_fee: "0", valid_until: "", notes: "", status: "sent" })} /> : undefined}>
            {!d.quotations.length ? <T v="small" color="mute">{tr("ماكو عروض بعد.", "No quotations yet.")}</T> : d.quotations.map((x) => (
              <View key={x.id} style={{ gap: 6, paddingVertical: 8, borderTopWidth: 1, borderColor: c.line }}>
                <Row>
                  <T v="label" style={{ flex: 1 }}>{x.quote_number} · {formatIQD(x.total, locale)}</T>
                  <Pill label={x.order_id ? tr("صار طلب", "Ordered") : Q_STATUS[x.status]?.[isAr ? 0 : 1] ?? x.status} tone={x.order_id ? "dark" : x.status === "approved" ? "good" : "neutral"} />
                </Row>
                {x.items.map((i, n) => <T key={n} v="small" color="mute">{`${i.description}${i.size ? ` (${i.size})` : ""} — ${i.quantity} × ${formatIQD(i.unit_price, locale)}`}</T>)}
                {x.order_id ? <Button size="sm" kind="ghost" title={tr("افتح الطلب", "Open order")} onPress={() => router.push(`/admin/orders/${x.order_id}`)} /> : (
                  <Row wrap>
                    {(["sent", "approved", "rejected"] as const).filter((st) => st !== x.status).map((st) => (
                      <Button key={st} size="sm" kind="outline" title={Q_STATUS[st]![isAr ? 0 : 1]} loading={busy === `${x.id}-${st}`} onPress={() => void run(`${x.id}-${st}`, "admin.bulk.saveQuotation", quoteFields(x, st))} />
                    ))}
                    {x.status === "approved" ? <Button size="sm" icon={ShoppingBag} title={tr("حوّله لطلب", "Turn into an order")} loading={converting === x.id} onPress={() => void convert(x.id, "admin.bulk.convertQuotation", x.id)} /> : null}
                  </Row>
                )}
              </View>
            ))}
          </Card>

          <Sheet open={!!quote} onClose={() => setQuote(null)} title={tr("عرض سعر جديد", "New quotation")}
            footer={<Button title={tr(`احفظ · ${formatIQD(qTotal, locale)}`, `Save · ${formatIQD(qTotal, locale)}`)} loading={busy === "quote"}
              disabled={!quote || !quote.description.trim() || !Number(quote.quantity) || quote.unit_price === "" || !validDay(quote.valid_until)}
              onPress={async () => {
                if (!quote) return;
                const ok = await run("quote", "admin.bulk.saveQuotation", {
                  bulk_request_id: id, status: quote.status, discount: quote.discount || "0", delivery_fee: quote.delivery_fee || "0", valid_until: quote.valid_until, notes: quote.notes,
                  item_description: [quote.description.trim()], item_size: [quote.size.trim()], item_quantity: [quote.quantity], item_unit_price: [quote.unit_price],
                }, tr("انحفظ العرض", "Quotation saved"));
                if (ok) setQuote(null);
              }} />}>
            {quote ? (
              <View style={{ gap: 12 }}>
                <Input label={tr("الوصف", "Description")} value={quote.description} onChangeText={(t) => setQuote({ ...quote, description: t })} maxLength={300} />
                <Row gap={10}>
                  <View style={{ flex: 1 }}><Input label={tr("الكمية", "Qty")} value={quote.quantity} onChangeText={(t) => setQuote({ ...quote, quantity: digits(t, 6) })} keyboardType="number-pad" ltr /></View>
                  <View style={{ flex: 1 }}><Input label={tr("سعر القطعة", "Unit price")} value={quote.unit_price} onChangeText={(t) => setQuote({ ...quote, unit_price: digits(t) })} keyboardType="number-pad" ltr /></View>
                </Row>
                <Input label={tr("المقاس (اختياري)", "Size (optional)")} value={quote.size} onChangeText={(t) => setQuote({ ...quote, size: t })} maxLength={40} />
                <Row gap={10}>
                  <View style={{ flex: 1 }}><Input label={tr("خصم", "Discount")} value={quote.discount} onChangeText={(t) => setQuote({ ...quote, discount: digits(t) })} keyboardType="number-pad" ltr /></View>
                  <View style={{ flex: 1 }}><Input label={tr("التوصيل", "Delivery")} value={quote.delivery_fee} onChangeText={(t) => setQuote({ ...quote, delivery_fee: digits(t) })} keyboardType="number-pad" ltr /></View>
                </Row>
                <Input label={tr("صالح لغاية", "Valid until")} placeholder="2026-12-31" value={quote.valid_until} onChangeText={(t) => setQuote({ ...quote, valid_until: t.slice(0, 10) })} ltr />
                <Input label={tr("ملاحظات", "Notes")} value={quote.notes} onChangeText={(t) => setQuote({ ...quote, notes: t })} multiline maxLength={4000} />
                <Row wrap>{(["draft", "sent", "approved"] as const).map((st) => <Chip key={st} label={Q_STATUS[st]![isAr ? 0 : 1]} active={quote.status === st} onPress={() => setQuote({ ...quote, status: st })} />)}</Row>
                <T v="caption" color="mute">{tr("لعرض بأكثر من سطر، استخدم لوحة الموقع.", "For a quote with several lines, use the website dashboard.")}</T>
              </View>
            ) : null}
          </Sheet>
        </>
      ) : null}
    </AdminPage>
  );
}
