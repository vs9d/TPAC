import { useEffect, useState } from "react";
import { Megaphone, Send } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { dateTime, L, num, pick } from "../shared/i18n";
import { Badge, Button, ErrorBox, Field, Segmented, Sheet, SkeletonCards, Switch, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Table } from "./kit";

const AUD: Record<string, [string, string]> = { all_customers: ["كل الزبائن", "All customers"], all_captains: ["كل الكباتن", "All captains"], segment: ["شريحة زبائن", "Customer segment"],
  customers: ["زبائن محددون", "Specific customers"], captains: ["كباتن محددون", "Specific captains"] };
const ST: Record<string, string> = { scheduled: "warning", sending: "info", sent: "success", cancelled: "" };

export function Campaigns() {
  const { data, error, reload } = useLoad<any[]>(api, "/admin/campaigns");
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <PageHead title={L("حملات الإشعارات", "Notification campaigns")} sub={L("تُرسل داخل التطبيق وكإشعارات فورية للأجهزة المفعّلة", "Delivered in-app and as push to enabled devices")} actions={<Button variant="primary" icon={<Megaphone size={16} />} onClick={() => setOpen(true)}>{L("حملة جديدة", "New campaign")}</Button>} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={4} h={50} /> : (
        <Table head={[L("العنوان", "Title"), L("الجمهور", "Audience"), L("الموعد", "Scheduled"), L("الحالة", "Status"), L("المستلمون", "Recipients"), L("بواسطة", "By"), ""]} empty={!data.length}>
          {data.map((c) => <tr key={c.id}><td><b>{c.title}</b><div className="xs muted">{c.body}</div></td><td>{AUD[c.audience] ? L(AUD[c.audience][0], AUD[c.audience][1]) : c.audience}</td>
            <td className="xs">{dateTime(c.scheduled_at)}</td><td><Badge tone={ST[c.status]}>{c.status}</Badge></td><td className="num">{c.recipients_count ?? "—"}</td><td className="small">{c.created_by_name}</td>
            <td>{c.status === "scheduled" && <Button size="sm" variant="soft-danger" onClick={async () => { try { await api.post(`/admin/campaigns/${c.id}/cancel`); void reload(); } catch (e: any) { toast.error(e.message); } }}>{L("إلغاء", "Cancel")}</Button>}</td></tr>)}
        </Table>
      )}
      <NewCampaign open={open} onClose={() => setOpen(false)} onDone={() => { setOpen(false); void reload(); }} />
    </>
  );
}

function NewCampaign({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { catalog } = useAdmin();
  const [audience, setAudience] = useState("all_customers");
  const [segment, setSegment] = useState<any>({});
  const [ids, setIds] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [later, setLater] = useState(false);
  const [at, setAt] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const targetIds = ids.split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s));
  const payload = { audience, segment: audience === "segment" ? segment : undefined, target_ids: ["customers", "captains"].includes(audience) ? targetIds : undefined };
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => api.post("/admin/campaigns/count", payload).then((r) => setCount(r.count)).catch(() => setCount(null)), 300);
    return () => clearTimeout(t);
  }, [open, audience, JSON.stringify(segment), ids]);
  return (
    <Sheet open={open} onClose={onClose} title={L("حملة إشعارات جديدة", "New campaign")} wide>
      <div className="stack">
        <Field label={L("الجمهور", "Audience")}><select className="input" value={audience} onChange={(e) => setAudience(e.target.value)}>{Object.entries(AUD).map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}</select></Field>
        {audience === "segment" && <div className="grid-2">
          <Field label={L("المستوى", "Tier")}><select className="input" value={segment.tier ?? ""} onChange={(e) => setSegment({ ...segment, tier: e.target.value || undefined })}><option value="">{L("أي مستوى", "Any")}</option>{catalog?.tiers.map((t: any) => <option key={t.key} value={t.key}>{pick(t, "name")}</option>)}</select></Field>
          <Field label={L("لديه اشتراك فعّال", "Has active plan")}><select className="input" value={segment.has_subscription == null ? "" : String(segment.has_subscription)} onChange={(e) => setSegment({ ...segment, has_subscription: e.target.value === "" ? undefined : e.target.value === "true" })}>
            <option value="">{L("لا يهم", "Any")}</option><option value="true">{L("نعم", "Yes")}</option><option value="false">{L("لا", "No")}</option></select></Field>
          <Field label={L("غير نشط منذ (يوم)", "Inactive for (days)")}><input className="input ltr num" type="number" value={segment.inactive_days ?? ""} onChange={(e) => setSegment({ ...segment, inactive_days: e.target.value ? Number(e.target.value) : undefined })} /></Field>
          <Field label={L("أقل عدد طلبات", "Min orders")}><input className="input ltr num" type="number" value={segment.min_orders ?? ""} onChange={(e) => setSegment({ ...segment, min_orders: e.target.value ? Number(e.target.value) : undefined })} /></Field>
        </div>}
        {["customers", "captains"].includes(audience) && <Field label={L("المعرّفات (UUID)، مفصولة بفواصل", "IDs (UUID), comma separated")} hint={L(`${targetIds.length} معرّف صالح — انسخها من صفحة الزبون/الكابتن`, `${targetIds.length} valid IDs — copy from the profile URL`)}>
          <textarea className="input ltr" value={ids} onChange={(e) => setIds(e.target.value)} /></Field>}
        <div className="card flat row"><Send size={16} /><span className="small">{count == null ? "—" : L(`سيصل إلى ${num(count)} مستلم`, `Reaches ${num(count)} recipients`)}</span></div>
        <Field label={L("العنوان", "Title")}><input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label={L("النص", "Message")}><textarea className="input" maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        <Field label={L("رابط داخل التطبيق (اختياري)", "In-app link (optional)")} hint="/order, /subscriptions, /gifts"><input className="input ltr" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        <div className="row"><Switch on={later} onChange={setLater} /><span className="small">{L("جدولة لوقت لاحق", "Schedule for later")}</span>{later && <input className="input ltr" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ width: "auto" }} />}</div>
        <Button variant="primary" loading={busy} disabled={title.trim().length < 2 || body.trim().length < 2 || !count || (later && !at)} onClick={async () => {
          setBusy(true);
          try {
            await api.post("/admin/campaigns", { ...payload, title, body, link: link || undefined, scheduled_at: later && at ? new Date(at).toISOString() : null });
            toast.success(later ? L("جُدولت الحملة", "Campaign scheduled") : L("أُرسلت الحملة", "Campaign sent")); setTitle(""); setBody(""); onDone();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{later ? L("جدولة", "Schedule") : L("إرسال الآن", "Send now")}</Button>
      </div>
    </Sheet>
  );
}
