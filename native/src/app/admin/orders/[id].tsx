import { useState } from "react";
import { Linking, RefreshControl, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import {
  Brush, Check, CreditCard, Download, ExternalLink, FileImage, MessageCircle, Palette, Phone, Printer, RefreshCw, Send, Store, StickyNote, Zap,
} from "lucide-react-native";
import { governorateName } from "@site/iraq";
import { formatIraqiPhone } from "@site/phone";
import { isOrderStatus } from "@site/order-status";
import { act, form, rpc, ApiError } from "@/lib/api";
import { useStaff, openSiteAdmin, PAYMENT_LABEL, PAYMENT_STATUSES, SOURCE_LABEL, type AdminOrderDetail } from "@/lib/admin";
import { useI18n, loc } from "@/lib/i18n";
import { radius, useTheme } from "@/lib/theme";
import { formatDate, formatIQD } from "@/lib/format";
import { Header } from "@/components/header";
import { T } from "@/components/ui/text";
import { Img } from "@/components/ui/img";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pressy } from "@/components/ui/pressy";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { ErrorState } from "@/components/state";
import { StatusBadge } from "@/components/order/badge";
import { StatusTimeline } from "@/components/order/timeline";
import { BarqCard, useBarqExcel } from "@/components/admin/barq";

const open = (url: string) => void WebBrowser.openBrowserAsync(url).catch(() => undefined);

/** One order for the team (thetpac.com/admin/orders/[id]): production status, customer, items, designs and print files, notes. */
export default function AdminOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const { t, isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const barq = useBarqExcel();
  const { ready, isStaff } = useStaff();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-order", id], enabled: ready && isStaff && !!id, refetchOnMount: "always", queryFn: () => rpc<AdminOrderDetail | null>("app.admin.order", id) });
  const d = q.data;
  const [statusOpen, setStatusOpen] = useState(false);
  const [next, setNext] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: string, fields: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      const r = await act<{ ok: boolean; message?: string }>(fn, null, form({ order_id: id, ...fields }));
      toast.success(r.message ?? done);
      await Promise.all([q.refetch(), qc.invalidateQueries({ queryKey: ["admin-orders"] }), qc.invalidateQueries({ queryKey: ["admin-home"] })]);
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError && e.code && e.code.length > 12 ? e.code : tr("ما صار، جرّب مرة ثانية", "Didn't work, try again"));
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={tr("الطلب", "Order")} cart={false} />
        {q.isError || (q.isFetched && !d) ? <ErrorState onRetry={() => void q.refetch()} /> : (
          <View style={{ padding: 16, gap: 12 }}><Skeleton h={110} r={radius.lg} /><Skeleton h={180} r={radius.lg} /><Skeleton h={220} r={radius.lg} /></View>
        )}
      </View>
    );
  }

  const o = d.order;
  const express = o.delivery_method === "express";
  const sources = [...new Set(d.items.map((i) => i.source))];
  const phone = o.phone.replace(/\D/g, "");
  const wa = `https://wa.me/${phone}?text=${encodeURIComponent(`${isAr ? "مرحباً" : "Hello"} ${o.customer_name} — TPAC ${o.order_number}`)}`;
  const files = d.items.flatMap((it) => it.files.map((f) => ({ ...f, item: loc(it as never, "name", locale) })));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={o.order_number} cart={false} />
      <ScrollView testID="admin-order" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.pine} colors={[c.pine]} />}>

        {/* head */}
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T v="title" style={{ flex: 1 }}>{tr("الطلب", "Order")} {o.order_number}</T>
            <StatusBadge status={o.status} />
          </View>
          <T v="small" color="mute">{formatDate(o.created_at, locale, true)}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {sources.map((s) => {
              const Icon = s === "creator" ? Palette : s === "custom" ? Brush : Store;
              return (
                <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: s === "creator" ? c.ink : s === "custom" ? c.amberSoft : c.bone }}>
                  <Icon size={12} color={s === "creator" ? c.bg : c.ink} /><T v="caption" style={{ color: s === "creator" ? c.bg : c.ink }}>{SOURCE_LABEL[s]?.[isAr ? 0 : 1]}</T>
                </View>
              );
            })}
          </View>
          {express ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: c.danger }}>
              <Zap size={16} color="#fff" fill="#fff" />
              <T v="small" style={{ color: "#fff", flex: 1 }}>{tr("طلب مستعجل — جهّزه قبل الطلبات العادية", "Express order — do it before regular orders")}</T>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
            <Button size="sm" kind="soft" icon={Phone} title={tr("اتصال", "Call")} onPress={() => void Linking.openURL(`tel:+${phone}`)} />
            <Button size="sm" kind="soft" icon={MessageCircle} title="WhatsApp" onPress={() => void Linking.openURL(wa)} />
            <Button size="sm" kind="outline" icon={Printer} title={tr("الفاتورة", "Invoice")} onPress={() => openSiteAdmin(`orders/${o.id}/invoice`, locale)} />
            <Button testID="admin-job-sheet" size="sm" kind="outline" icon={Printer} title={tr("ورقة الشغل", "Job sheet")} onPress={() => openSiteAdmin(`orders/${o.id}/production`, locale)} />
          </View>
        </Card>

        {/* production status */}
        <Card title={tr("مراحل الإنتاج", "Production status")}>
          {isOrderStatus(o.status) ? <StatusTimeline status={o.status} history={d.history} /> : null}
          {d.allowed.length ? (
            <Button testID="admin-status-open" icon={RefreshCw} title={tr("غيّر الحالة", "Change status")} onPress={() => { setNext(d.allowed[0] ?? null); setStatusNote(""); setStatusOpen(true); }} />
          ) : <T v="small" color="mute">{tr("هذا الطلب خلص — ماكو حالة بعدها.", "This order is finished.")}</T>}
          <Button kind="outline" icon={Send} title={tr("ابعث رسالة الحالة بالواتساب", "Send status on WhatsApp")} loading={busy === "wa"}
            onPress={() => void run("wa", "admin.whatsapp.sendOrderWhatsApp", {}, tr("انرسلت", "Sent"))} />
        </Card>

        {/* customer */}
        <Card title={tr("الزبون والتوصيل", "Customer & delivery")}>
          <Line k={tr("الاسم", "Name")} v={o.customer_name} />
          <Line k={tr("الهاتف", "Phone")} v={formatIraqiPhone(o.phone)} ltr />
          {o.email ? <Line k={tr("الإيميل", "Email")} v={o.email} ltr /> : null}
          <Line k={tr("العنوان", "Address")} v={`${governorateName(o.governorate, locale)} · ${o.city} · ${o.address_line}`} />
          {o.delivery_notes ? <Line k={tr("ملاحظات التوصيل", "Delivery notes")} v={o.delivery_notes} /> : null}
          <Line k={tr("التوصيل", "Delivery")} v={o.delivery_method === "express" ? tr("سريع", "Express") : o.delivery_method === "pickup" ? tr("استلام", "Pickup") : tr("عادي", "Standard")} />
        </Card>

        {/* Al-Barq receipt */}
        <Card title={tr("وصل البرق", "Al-Barq receipt")}>
          <BarqCard order={o} items={d.items} />
          <Button kind="ghost" size="sm" icon={barq.icon} title={tr("ملف Excel لهالطلب", "Excel for this order")} loading={barq.busy} onPress={() => void barq.share({ ids: [o.id] })} />
        </Card>

        {/* payment */}
        <Card title={tr("الدفع", "Payment")}>
          <Line k={tr("الطريقة", "Method")} v={o.payment_method === "online" ? tr("دفع إلكتروني", "Online") : tr("الدفع عند الاستلام", "Cash on delivery")} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {PAYMENT_STATUSES.map((p) => (
              <Chip key={p} testID={`admin-pay-${p}`} label={PAYMENT_LABEL[p]![isAr ? 0 : 1]} active={o.payment_status === p} disabled={busy === "pay"}
                onPress={() => { if (p !== o.payment_status) void run("pay", "admin.orders.updateOrderDetails", { payment_status: p, city: o.city, address_line: o.address_line, delivery_notes: o.delivery_notes ?? "" }, tr("تم الحفظ", "Saved")); }} />
            ))}
          </View>
          {o.payment_method === "online" && o.payment_status !== "paid" ? (
            <Button kind="outline" size="sm" icon={CreditCard} title={tr("تحقّق من الدفع هسه", "Check the payment now")} loading={busy === "check"}
              onPress={() => void run("check", "admin.orders.checkOnlinePayment", {}, tr("تم التحديث", "Updated"))} />
          ) : null}
        </Card>

        {/* items */}
        <Card title={tr("المنتجات", "Items")}>
          {d.items.map((it) => (
            <View key={it.id} style={{ flexDirection: "row", gap: 12, paddingVertical: 6 }}>
              <Pressy disabled={!it.image} onPress={() => it.image && open(it.image)}><Img src={it.image} style={{ width: 72, height: 86, borderRadius: radius.md }} /></Pressy>
              <View style={{ flex: 1, gap: 3 }}>
                <T v="label" numberOfLines={2}>{loc(it as never, "name", locale)}</T>
                <T v="caption" color="mute">
                  {[it.size_code, isAr ? it.color_name_ar : it.color_name_en, `× ${it.quantity}`, it.sku].filter(Boolean).join(" · ")}
                </T>
                {it.options?.filter((x) => x.key !== "size_1").map((x) => <T key={x.key} v="caption" color="mute">{isAr ? x.label_ar : x.label_en}: {x.value}</T>)}
                {it.creator ? (
                  <Pressy onPress={() => router.push(`/creator/${it.creator!.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Palette size={12} color={c.amberDeep} /><T v="caption" style={{ color: c.amberDeep }}>{it.creator.display_name} · {it.creator.title}</T>
                  </Pressy>
                ) : null}
                {it.product ? (
                  <Pressy onPress={() => router.push(`/product/${it.product!.slug}`)}>
                    <T v="caption" style={{ textDecorationLine: "underline" }}>{tr("صفحة المنتج", "Product page")}{it.product.published ? "" : tr(" (مخفي)", " (hidden)")}</T>
                  </Pressy>
                ) : null}
                <T v="label">{formatIQD(it.line_total, locale)}</T>
              </View>
            </View>
          ))}
          <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10, gap: 4 }}>
            <Line k={t.cart.subtotal} v={formatIQD(o.subtotal, locale)} />
            {o.discount_total > 0 ? <Line k={`${tr("الخصم", "Discount")}${o.discount_code ? ` (${o.discount_code})` : ""}`} v={`− ${formatIQD(o.discount_total, locale)}`} /> : null}
            <Line k={tr("التوصيل", "Delivery")} v={formatIQD(o.delivery_fee, locale)} />
            <Line k={tr("المجموع", "Total")} v={formatIQD(o.total, locale)} bold />
          </View>
        </Card>

        {/* custom designs */}
        {d.designs.length ? (
          <Card title={tr("التصاميم الخاصة", "Custom designs")}>
            {d.designs.map((g, i) => (
              <View key={g.key} style={{ gap: 8, paddingBottom: 8, borderBottomWidth: i < d.designs.length - 1 ? 1 : 0, borderBottomColor: c.line }}>
                <T v="caption" color="mute">{[g.name, g.garment, g.sizes.join("، "), g.locations.map((l) => t.designer.locations[l as keyof typeof t.designer.locations] ?? l).join("، ")].filter(Boolean).join(" · ")}</T>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {g.previews.map((p) => (
                    <Pressy key={p.key} onPress={() => open(p.url)} style={{ alignItems: "center", gap: 4 }}>
                      <Img src={p.url} contentFit="contain" style={{ width: 120, height: 140, borderRadius: radius.md }} />
                      <T v="caption" color="mute">{t.designer.locations[p.key as keyof typeof t.designer.locations] ?? p.key}</T>
                    </Pressy>
                  ))}
                </ScrollView>
                {g.texts.map((x, j) => (
                  <View key={j} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    {x.color ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: x.color, borderWidth: 1, borderColor: c.line }} /> : null}
                    <T v="small" style={{ flex: 1 }} selectable>«{x.text}» · {x.font ?? ""} · {t.designer.locations[x.location as keyof typeof t.designer.locations] ?? x.location}</T>
                  </View>
                ))}
                {g.reference ? <T v="small">📷 {tr("مثل الصورة:", "Like the photo:")} {g.reference}</T> : null}
                {g.notes ? <T v="small" color="mute">{g.notes}</T> : null}
              </View>
            ))}
          </Card>
        ) : null}

        {/* print files */}
        {files.length || d.uploads.length ? (
          <Card title={tr("ملفات الطباعة", "Print files")}>
            {files.map((f, i) => (
              <FileRow key={`p${i}`} label={`${f.item} · ${isAr ? f.area_ar : f.area_en}${f.cm_w && f.cm_h ? ` · ${f.cm_w}×${f.cm_h} سم` : ""}`} onPress={() => open(f.url)} />
            ))}
            {d.uploads.map((u) => <FileRow key={u.id} label={`${tr("ملف الزبون", "Customer file")} · ${u.name}`} onPress={() => open(u.url)} />)}
            <T v="caption" color="mute">{tr("تنزيل الكل كـ ZIP من لوحة الموقع.", "Download all as ZIP from the website dashboard.")}</T>
          </Card>
        ) : null}

        {/* notes */}
        <Card title={tr("ملاحظات الفريق", "Team notes")}>
          <Input testID="admin-note" value={note} onChangeText={setNote} placeholder={tr("اكتب ملاحظة داخلية…", "Write an internal note…")} multiline maxLength={4000} />
          <Button testID="admin-note-add" size="sm" icon={StickyNote} title={tr("أضف الملاحظة", "Add note")} disabled={!note.trim()} loading={busy === "note"}
            onPress={async () => { if (await run("note", "admin.orders.addOrderNote", { body: note.trim() }, tr("انضافت", "Added"))) setNote(""); }} />
          {d.notes.map((n) => (
            <View key={n.id} style={{ padding: 10, borderRadius: radius.md, backgroundColor: c.bone, gap: 2 }}>
              <T v="small">{n.body}</T>
              <T v="caption" color="mute">{n.author ?? "—"} · {formatDate(n.at, locale, true)}</T>
            </View>
          ))}
        </Card>

        {/* whatsapp log */}
        {d.whatsapp.length ? (
          <Card title={tr("سجل الواتساب", "WhatsApp log")}>
            {d.whatsapp.map((w) => (
              <View key={w.id} style={{ flexDirection: "row", gap: 6 }}>
                <T v="caption" style={{ flex: 1 }}>{w.event} · {formatDate(w.created_at, locale, true)}</T>
                <T v="caption" style={{ color: w.status === "sent" || w.status === "delivered" || w.status === "read" ? c.success : w.status === "failed" ? c.danger : c.mute }}>{w.status}</T>
              </View>
            ))}
          </Card>
        ) : null}

        <Button kind="ghost" icon={ExternalLink} title={tr("افتح الطلب بلوحة الموقع", "Open in the website dashboard")} onPress={() => openSiteAdmin(`orders/${o.id}`, locale)} />
      </ScrollView>

      <Sheet open={statusOpen} onClose={() => setStatusOpen(false)} title={tr("الحالة الجديدة", "New status")}
        footer={<Button testID="admin-status-save" icon={Check} title={tr("احفظ", "Save")} loading={busy === "status"} disabled={!next}
          onPress={async () => { if (await run("status", "admin.orders.updateOrderStatus", { status: next, note: statusNote.trim() }, tr("تغيّرت الحالة", "Status changed"))) setStatusOpen(false); }} />}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {d.allowed.map((s) => <Chip key={s} testID={`admin-next-${s}`} label={t.status[s] ?? s} active={next === s} onPress={() => setNext(s)} />)}
        </View>
        <Input label={tr("ملاحظة (اختياري)", "Note (optional)")} value={statusNote} onChangeText={setStatusNote} maxLength={500} />
        <T v="caption" color="mute">{tr("الزبون يوصله إشعار بالحالة الجديدة.", "The customer is notified of the new status.")}</T>
      </Sheet>
    </View>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, gap: 10 }}>
      {title ? <T v="title">{title}</T> : null}
      {children}
    </View>
  );
}

function Line({ k, v, bold, ltr }: { k: string; v: string; bold?: boolean; ltr?: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <T v="small" color="mute" style={{ width: 104 }}>{k}</T>
      <T v={bold ? "label" : "small"} style={{ flex: 1, ...(ltr ? { writingDirection: "ltr" as const } : {}) }} selectable>{v}</T>
    </View>
  );
}

function FileRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressy onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
      <FileImage size={18} color={c.pine} />
      <T v="small" style={{ flex: 1 }} numberOfLines={2}>{label}</T>
      <Download size={16} color={c.mute} />
    </Pressy>
  );
}
