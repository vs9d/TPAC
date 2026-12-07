import { useState } from "react";
import { Linking, ScrollView, Switch, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Check, Eye, EyeOff, MessageCircle, Pause, Pencil, X } from "lucide-react-native";
import { formatIraqiPhone } from "@site/phone";
import { useStaff } from "@/lib/admin";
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
import { AdminPage, Card, EmptyList, Filters, Line, Pill, Row, useAdminAct, useSection } from "@/components/admin/kit";

interface Totals { pieces: number; orders: number; sales: number; earned: number; paid: number; listings: number; published: number }
interface Creator { user_id: string; username: string; display_name: string; avatar_url: string | null; bio: string | null; phone: string | null; status: string; auto_approve: boolean; commission_mode: string | null; commission_value: number | null; created_at: string; totals: Totals | null }
interface Design { id: string; title: string; description: string | null; markup: number; base_price: number; status: string; submitted_at: string | null; review_note: string | null; creators: { username: string; display_name: string }; slug: string | null; price: number; images: string[]; artwork: string[] }
interface Withdrawal { id: string; amount: number; method: string; account: string; status: string; admin_note: string | null; created_at: string; creators: { username: string; display_name: string }; balance: { available: number; total: number } | null }

type Tab = "creators" | "designs" | "withdrawals";

/** TPAC Creators (thetpac.com/admin/creators): approve creators, review their designs, pay withdrawals. */
export default function AdminCreators() {
  const { isAr } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [tab, setTab] = useState<Tab>("creators");
  const counts = useSection<{ counts: { pending: number; designs: number; withdrawals: number } }>("creators", { status: "pending" });
  const n = counts.data?.counts;
  return (
    <AdminPage title="TPAC Creators" site="creators" scroll={false}>
      <Filters value={tab} onChange={setTab} testPrefix="admin-creators-tab" options={[
        { key: "creators", label: tr("المبدعين", "Creators"), count: n?.pending },
        { key: "designs", label: tr("مراجعة التصاميم", "Design review"), count: n?.designs },
        { key: "withdrawals", label: tr("السحوبات", "Withdrawals"), count: n?.withdrawals },
      ]} />
      {tab === "creators" ? <CreatorsTab /> : tab === "designs" ? <DesignsTab /> : <WithdrawalsTab />}
    </AdminPage>
  );
}

const CREATOR_STATUS: Record<string, [string, string, "good" | "warn" | "neutral" | "bad"]> = {
  pending: ["بانتظار الموافقة", "Pending", "warn"], approved: ["مفعّل", "Active", "good"], suspended: ["موقوف", "Suspended", "bad"], rejected: ["مرفوض", "Rejected", "neutral"],
};

function CreatorsTab() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { isAdmin } = useStaff();
  const [status, setStatus] = useState("pending");
  const q = useSection<{ items: Creator[] }>("creators", { status });
  const { run, busy } = useAdminAct();
  const [money, setMoney] = useState<Creator | null>(null);
  const [mode, setMode] = useState("");
  const [value, setValue] = useState("");
  const set = (cr: Creator, st: string) => run(`${cr.user_id}-${st}`, "admin.creators.setCreatorStatus", { id: cr.user_id, status: st });
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 60 }}>
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={status} onChange={setStatus} options={["pending", "approved", "suspended", "rejected", "all"].map((k) => ({ key: k, label: k === "all" ? tr("الكل", "All") : CREATOR_STATUS[k]![isAr ? 0 : 1] }))} />
      </View>
      {q.isLoading ? null : !(q.data?.items ?? []).length ? <EmptyList text={tr("ماكو أحد هنا", "Nobody here")} /> : q.data!.items.map((cr) => {
        const st = CREATOR_STATUS[cr.status];
        const x = cr.totals;
        return (
          <Card key={cr.user_id} testID="admin-creator">
            <Row gap={12}>
              <Img src={cr.avatar_url} style={{ width: 52, height: 52, borderRadius: 26 }} />
              <View style={{ flex: 1, gap: 2 }}>
                <T v="label">{cr.display_name}</T>
                <Pressy onPress={() => router.push(`/creator/${cr.username}`)}><T v="caption" color="mute" style={{ writingDirection: "ltr" }}>@{cr.username}</T></Pressy>
                <T v="caption" color="mute">{formatDate(cr.created_at, locale)}</T>
              </View>
              <View style={{ gap: 4, alignItems: "flex-end" }}>
                {st ? <Pill label={st[isAr ? 0 : 1]} tone={st[2]} /> : null}
                {cr.auto_approve ? <Pill label={tr("موثوق ✓", "Trusted ✓")} tone="good" /> : null}
              </View>
            </Row>
            {cr.bio ? <T v="small" color="mute" numberOfLines={3}>{cr.bio}</T> : null}
            {x ? (
              <Row gap={8}>
                {[[tr("التصاميم", "Designs"), `${x.listings}`, tr(`${x.published} منشور`, `${x.published} live`)], [tr("الطلبات", "Orders"), `${x.orders}`, tr(`${x.pieces} قطعة`, `${x.pieces} pcs`)], [tr("المبيعات", "Sales"), formatIQD(x.sales, locale), tr(`ربحه ${formatIQD(x.earned, locale)}`, `earned ${formatIQD(x.earned, locale)}`)]].map(([k, v, sub]) => (
                  <View key={k} style={{ flex: 1, padding: 8, borderRadius: radius.md, backgroundColor: c.bone, alignItems: "center" }}>
                    <T v="caption" color="mute">{k}</T><T v="label">{v}</T><T v="caption" color="mute" numberOfLines={1}>{sub}</T>
                  </View>
                ))}
              </Row>
            ) : null}
            <Row wrap>
              {cr.phone ? <Button size="sm" kind="soft" icon={MessageCircle} title={formatIraqiPhone(cr.phone)} onPress={() => void Linking.openURL(`https://wa.me/${cr.phone}`)} /> : null}
              {cr.status !== "approved" ? <Button testID="admin-creator-approve" size="sm" icon={Check} title={cr.status === "pending" ? tr("موافقة", "Approve") : tr("تفعيل", "Activate")} loading={busy === `${cr.user_id}-approved`} onPress={() => void set(cr, "approved")} /> : null}
              {cr.status === "pending" ? <Button size="sm" kind="outline" icon={X} title={tr("رفض", "Reject")} loading={busy === `${cr.user_id}-rejected`} onPress={() => void set(cr, "rejected")} /> : null}
              {cr.status === "approved" ? <Button size="sm" kind="danger" icon={Pause} title={tr("إيقاف", "Suspend")} loading={busy === `${cr.user_id}-suspended`} onPress={() => void set(cr, "suspended")} /> : null}
              {isAdmin ? <Button size="sm" kind="ghost" icon={Pencil} title={tr("الأرباح والثقة", "Earnings & trust")} onPress={() => { setMoney(cr); setMode(cr.commission_mode ?? ""); setValue(cr.commission_value != null ? String(cr.commission_value) : ""); }} /> : null}
            </Row>
          </Card>
        );
      })}
      <Sheet open={!!money} onClose={() => setMoney(null)} title={money?.display_name}
        footer={<Button title={tr("احفظ النسبة", "Save rate")} loading={busy === "commission"} disabled={!!mode && !/^\d+$/.test(value)}
          onPress={async () => { if (money && (await run("commission", "admin.creators.setCreatorCommission", { id: money.user_id, mode, value: mode ? value : "0" }))) setMoney(null); }} />}>
        <T v="label">{tr("نسبة أرباحه (للمبيعات الجاية)", "Earning rate (future sales)")}</T>
        <Row wrap>
          {[["", tr("النسبة العامة", "Platform default")], ["percent", tr("نسبة ٪ من إضافته", "% of markup")], ["fixed", tr("مبلغ لكل قطعة", "Fixed per piece")]].map(([k, l]) => <Chip key={k} label={l!} active={mode === k} onPress={() => setMode(k!)} />)}
        </Row>
        {mode ? <Input label={mode === "percent" ? "%" : tr("د.ع لكل قطعة", "IQD per piece")} value={value} onChangeText={(t) => setValue(t.replace(/[^\d]/g, ""))} keyboardType="number-pad" ltr /> : null}
        {money ? (
          <Row>
            <View style={{ flex: 1 }}>
              <T v="label">{tr("موثوق: تصاميمه تنشر بدون مراجعة", "Trusted: designs go live without review")}</T>
              <T v="caption" color="mute">{tr("يوصله إشعار وإيميل.", "They get a notification and an email.")}</T>
            </View>
            <Switch value={money.auto_approve} disabled={busy === "trust"} trackColor={{ true: c.pine, false: c.stone }}
              onValueChange={async (v) => { if (await run("trust", "admin.creators.setCreatorAutoApprove", { id: money.user_id, auto_approve: v ? "1" : "" })) setMoney({ ...money, auto_approve: v }); }} />
          </Row>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}

const DESIGN_STATUS: Record<string, [string, string]> = { pending: ["بالانتظار", "Pending"], approved: ["منشور", "Live"], changes_requested: ["مطلوب تعديل", "Changes asked"], rejected: ["مرفوض", "Rejected"], hidden: ["مخفي", "Hidden"] };

function DesignsTab() {
  const { c } = useTheme();
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const [status, setStatus] = useState("pending");
  const q = useSection<Design[]>("creatorDesigns", { status });
  const { run, busy } = useAdminAct();
  const [ask, setAsk] = useState<{ d: Design; action: "reject" | "changes" | "hide" } | null>(null);
  const [note, setNote] = useState("");
  const review = (d: Design, action: string, n?: string) => run(`${d.id}-${action}`, "admin.creators.reviewCreatorDesign", { id: d.id, action, note: n ?? "" });
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 60 }}>
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={status} onChange={setStatus} options={Object.entries(DESIGN_STATUS).map(([k, l]) => ({ key: k, label: l[isAr ? 0 : 1] }))} />
      </View>
      {status === "pending" ? <T v="caption" color="mute">{tr("انشر بس الشغل الأصلي: بدون شعارات ماركات أو شخصيات محمية أو صور ناس بدون إذن أو محتوى مسيء.", "Publish original work only: no brand logos, protected characters, people's photos without consent, or offensive content.")}</T> : null}
      {q.isLoading ? null : !(q.data ?? []).length ? <EmptyList text={tr("ماكو تصاميم هنا", "Nothing here")} /> : q.data!.map((d) => (
        <Card key={d.id} testID="admin-creator-design" title={`«${d.title}»`}>
          <Pressy onPress={() => router.push(`/creator/${d.creators.username}`)}><T v="caption" color="mute">{d.creators.display_name} · @{d.creators.username}</T></Pressy>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[...d.images, ...d.artwork].map((u, i) => (
              <Pressy key={`${u}-${i}`} onPress={() => void WebBrowser.openBrowserAsync(u).catch(() => undefined)}>
                <Img src={u} contentFit={i >= d.images.length ? "contain" : "cover"} style={{ width: 120, height: 120, borderRadius: radius.md, backgroundColor: i >= d.images.length ? c.bone : undefined }} />
              </Pressy>
            ))}
          </ScrollView>
          {d.description ? <T v="small" color="mute">{d.description}</T> : null}
          <Line k={tr("السعر", "Price")} v={`${formatIQD(d.price, locale)} (${tr("إضافته", "markup")} ${formatIQD(d.markup, locale)})`} />
          {d.submitted_at ? <Line k={tr("انرسل", "Sent")} v={formatDate(d.submitted_at, locale, true)} /> : null}
          {d.review_note ? <Line k={tr("الملاحظة", "Note")} v={d.review_note} /> : null}
          <Row wrap>
            {d.status !== "approved" ? <Button testID="admin-design-approve" size="sm" icon={Check} title={tr("انشر", "Publish")} loading={busy === `${d.id}-approve`} onPress={() => void review(d, "approve")} /> : null}
            {d.status === "pending" ? <Button size="sm" kind="outline" icon={Pencil} title={tr("اطلب تعديل", "Ask for changes")} onPress={() => { setAsk({ d, action: "changes" }); setNote(""); }} /> : null}
            {d.status === "pending" ? <Button size="sm" kind="outline" icon={X} title={tr("رفض", "Reject")} onPress={() => { setAsk({ d, action: "reject" }); setNote(""); }} /> : null}
            {d.status === "approved" ? <Button size="sm" kind="danger" icon={EyeOff} title={tr("إخفاء", "Hide")} onPress={() => { setAsk({ d, action: "hide" }); setNote(""); }} /> : null}
            {d.slug && d.status === "approved" ? <Button size="sm" kind="ghost" icon={Eye} title={tr("بالمتجر", "In store")} onPress={() => router.push(`/product/${d.slug}`)} /> : null}
          </Row>
        </Card>
      ))}
      <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask ? (ask.action === "changes" ? tr("شنو التعديل المطلوب؟", "What should change?") : ask.action === "reject" ? tr("ليش انرفض؟", "Why rejected?") : tr("ليش ينخفي؟", "Why hide it?")) : undefined}
        footer={<Button title={tr("ابعث للمبدع", "Send to creator")} loading={!!ask && busy === `${ask.d.id}-${ask.action}`} disabled={ask?.action !== "hide" && note.trim().length < 3}
          onPress={async () => { if (ask && (await review(ask.d, ask.action, note.trim()))) setAsk(null); }} />}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} placeholder={tr("المبدع يشوف هالملاحظة", "The creator sees this note")} />
      </Sheet>
    </ScrollView>
  );
}

const WD_STATUS: Record<string, [string, string]> = { requested: ["طلبات جديدة", "Requested"], approved: ["موافق عليها", "Approved"], paid: ["انحولت", "Paid"], rejected: ["مرفوضة", "Rejected"] };

function WithdrawalsTab() {
  const { isAr, locale } = useI18n();
  const tr = (a: string, e: string) => (isAr ? a : e);
  const { isAdmin } = useStaff();
  const [status, setStatus] = useState("requested");
  const q = useSection<Withdrawal[]>("withdrawals", { status });
  const { run, busy } = useAdminAct();
  const [ask, setAsk] = useState<{ w: Withdrawal; action: "approve" | "paid" | "reject" } | null>(null);
  const [note, setNote] = useState("");
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 60 }}>
      <View style={{ marginHorizontal: -16 }}>
        <Filters value={status} onChange={setStatus} options={Object.entries(WD_STATUS).map(([k, l]) => ({ key: k, label: l[isAr ? 0 : 1] }))} />
      </View>
      {q.isLoading ? null : !(q.data ?? []).length ? <EmptyList text={tr("ماكو طلبات سحب", "No withdrawals")} /> : q.data!.map((w) => (
        <Card key={w.id} testID="admin-withdrawal" title={formatIQD(w.amount, locale)}>
          <Line k={tr("المبدع", "Creator")} v={`${w.creators.display_name} · @${w.creators.username}`} />
          <Line k={tr("الطريقة", "Method")} v={w.method} />
          <Line k={tr("الحساب", "Account")} v={w.account} ltr />
          <Line k={tr("التاريخ", "Date")} v={formatDate(w.created_at, locale, true)} />
          {w.balance ? <Line k={tr("المتاح بمحفظته", "Available")} v={formatIQD(w.balance.available, locale)} bold /> : null}
          {w.admin_note ? <Line k={tr("ملاحظة", "Note")} v={w.admin_note} /> : null}
          {isAdmin && (w.status === "requested" || w.status === "approved") ? (
            <Row wrap>
              {w.status === "requested" ? <Button size="sm" kind="soft" icon={Check} title={tr("موافقة", "Approve")} onPress={() => { setAsk({ w, action: "approve" }); setNote(""); }} /> : null}
              <Button testID="admin-withdrawal-paid" size="sm" icon={Check} title={tr("انحولت ✓", "Mark paid ✓")} onPress={() => { setAsk({ w, action: "paid" }); setNote(""); }} />
              {w.status === "requested" ? <Button size="sm" kind="outline" icon={X} title={tr("رفض", "Reject")} onPress={() => { setAsk({ w, action: "reject" }); setNote(""); }} /> : null}
            </Row>
          ) : null}
        </Card>
      ))}
      <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask ? `${ask.action === "paid" ? tr("تأكيد التحويل", "Confirm transfer") : ask.action === "approve" ? tr("موافقة على السحب", "Approve withdrawal") : tr("رفض السحب", "Reject withdrawal")} · ${formatIQD(ask.w.amount, locale)}` : undefined}
        footer={<Button title={tr("أكّد", "Confirm")} loading={!!ask && busy === ask.w.id} disabled={ask?.action === "reject" && note.trim().length < 3}
          onPress={async () => { if (ask && (await run(ask.w.id, "admin.creators.processWithdrawal", { id: ask.w.id, action: ask.action, note: note.trim() }))) setAsk(null); }} />}>
        <Input label={ask?.action === "paid" ? tr("رقم الحوالة أو ملاحظة (اختياري)", "Transfer ref or note (optional)") : tr("ملاحظة للمبدع", "Note to the creator")} value={note} onChangeText={setNote} maxLength={300} />
      </Sheet>
    </ScrollView>
  );
}
