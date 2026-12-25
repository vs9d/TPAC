import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Eye, Plus, Search } from "lucide-react";
import { uid } from "../shared/api";
import { BarChart } from "../shared/charts";
import { useLoad } from "../shared/hooks";
import { ago, date, dateTime, L, money, num, pick } from "../shared/i18n";
import { ledgerKind, paymentLabel, StatusBadge } from "../shared/status";
import { Sticker } from "../shared/thanks";
import { Avatar, Badge, Button, ErrorBox, Field, Segmented, Sheet, SkeletonCards, Stars, Switch, Tabs, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Table } from "./kit";

const ST: Record<string, [string, string, string]> = { active: ["فعّال", "Active", "success"], pending_review: ["قيد المراجعة", "Under review", "warning"], suspended: ["موقوف", "Suspended", "danger"], deleted: ["محذوف", "Deleted", ""] };
const DAYS: [string, string][] = [["الأحد", "Sun"], ["الاثنين", "Mon"], ["الثلاثاء", "Tue"], ["الأربعاء", "Wed"], ["الخميس", "Thu"], ["الجمعة", "Fri"], ["السبت", "Sat"]];
const DOCS: Record<string, [string, string]> = { national_id: ["الهوية الوطنية", "National ID"], driving_license: ["إجازة السوق", "Driving licence"], vehicle_registration: ["سنوية السيارة", "Vehicle registration"], photo: ["صورة شخصية", "Photo"], other: ["أخرى", "Other"] };

export function Captains() {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useLoad<any[]>(api, `/admin/captains?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(status ? { status } : {}) })}`, [term, status]);
  const { can } = useAdmin();
  const nav = useNavigate();
  const [create, setCreate] = useState(false);
  return (
    <>
      <PageHead title={L("الكباتن", "Captains")} sub={data ? L(`${data.length} كابتن`, `${data.length} captains`) : undefined}
        actions={can("captains.manage") && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreate(true)}>{L("إضافة كابتن", "Add captain")}</Button>} />
      <div className="toolbar">
        <form className="input-group" style={{ flex: 1, minWidth: 240 }} onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()); }}><span className="addon"><Search size={16} /></span><input className="input" placeholder={L("الاسم أو الهاتف", "Name or phone")} value={q} onChange={(e) => setQ(e.target.value)} /></form>
        <Segmented value={status} onChange={setStatus} options={[{ value: "", label: L("الكل", "All") }, { value: "pending_review", label: L("قيد المراجعة", "Review") }, { value: "active", label: L("فعّال", "Active") }, { value: "suspended", label: L("موقوف", "Suspended") }]} />
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={6} h={50} /> : (
        <Table head={[L("الكابتن", "Captain"), L("الحالة", "Status"), L("الاتصال", "Online"), L("الطلب الحالي", "Current job"), L("المكتملة", "Completed"), L("التقييم", "Rating"), L("ملصقات الشكر", "Thanks"), L("الرصيد", "Balance"), L("آخر موقع", "Last fix")]} empty={!data?.length}>
          {data?.map((c) => (
            <tr key={c.id} className="tap" onClick={() => nav(`/captains/${c.id}`)}>
              <td><div className="row"><Avatar src={c.photo_url} name={c.name} /><div><div className="bold">{c.name || "—"}</div><div className="xs faint ltr" style={{ textAlign: "start" }}>{c.phone}</div></div></div></td>
              <td><Badge tone={ST[c.status][2]}>{L(ST[c.status][0], ST[c.status][1])}</Badge>{c.pending_docs > 0 && <Badge tone="warning">{c.pending_docs} {L("مستند", "docs")}</Badge>}</td>
              <td><Badge dot tone={c.is_online ? "success" : ""}>{c.is_online ? L("متصل", "Online") : L("غير متصل", "Offline")}</Badge></td>
              <td className="num">{c.current_order ?? "—"}</td><td className="num">{c.completed}</td>
              <td><span className="num">{Number(c.rating_avg).toFixed(1)}</span> <span className="xs faint">({c.rating_count})</span></td>
              <td className="num">{c.thanks || "—"}</td>
              <td className="num" style={{ color: c.balance < 0 ? "var(--danger)" : undefined }}>{money(c.balance)}</td>
              <td className="xs">{c.location_at ? ago(c.location_at) : "—"}</td>
            </tr>
          ))}
        </Table>
      )}
      <CaptainForm open={create} onClose={() => setCreate(false)} onSaved={(c) => { setCreate(false); nav(`/captains/${c.id}`); }} />
    </>
  );
}

export function ScheduleEditor({ value, onChange }: { value: Record<string, [string, string][]> | null; onChange: (v: Record<string, [string, string][]> | null) => void }) {
  const on = value != null;
  return (
    <div className="stack-sm">
      <div className="row"><Switch on={on} onChange={(v) => onChange(v ? Object.fromEntries([0, 1, 2, 3, 4, 6].map((d) => [String(d), [["08:00", "22:00"]]])) : null)} /><span className="small">{on ? L("أوقات عمل محددة", "Fixed working hours") : L("بدون قيود على الأوقات", "No time restriction")}</span></div>
      {on && DAYS.map(([ar, en], i) => {
        const r = value![String(i)]?.[0];
        return <div key={i} className="row">
          <label className="row small" style={{ width: 110 }}><input type="checkbox" checked={!!r} onChange={(e) => { const n = { ...value! }; if (e.target.checked) n[String(i)] = [["08:00", "22:00"]]; else delete n[String(i)]; onChange(n); }} />{L(ar, en)}</label>
          {r && <><input className="input ltr" type="time" value={r[0]} onChange={(e) => onChange({ ...value!, [String(i)]: [[e.target.value, r[1]]] })} style={{ width: 130 }} />
            <span>–</span><input className="input ltr" type="time" value={r[1]} onChange={(e) => onChange({ ...value!, [String(i)]: [[r[0], e.target.value]] })} style={{ width: 130 }} /></>}
        </div>;
      })}
      {on && <div className="xs muted">{L("التوقيت حسب بغداد. إذا كان وقت النهاية قبل البداية فالوردية تمتد لما بعد منتصف الليل.", "Baghdad time. An end before the start means the shift runs past midnight.")}</div>}
    </div>
  );
}

function CaptainForm({ open, onClose, onSaved, captain, zoneIds }: { open: boolean; onClose: () => void; onSaved: (c: any) => void; captain?: any; zoneIds?: number[] }) {
  const { can } = useAdmin();
  const zones = useLoad<any[]>(api, open ? "/admin/zones" : null, [open]);
  const [f, setF] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setF({ name: captain?.name ?? "", phone: captain?.phone ?? "", nationalId: captain?.national_id ?? "", vehicle: captain?.vehicle ?? {},
      commissionType: captain?.commission_type ?? null, commissionValue: captain?.commission_value != null ? Number(captain.commission_value) : null,
      schedule: captain?.schedule ?? null, zoneIds: zoneIds ?? [], status: captain ? undefined : "active" });
  }, [open]);
  if (!f) return null;
  const v = (k: string) => (e: any) => setF({ ...f, vehicle: { ...f.vehicle, [k]: e.target.value } });
  return (
    <Sheet open={open} onClose={onClose} title={captain ? L("تعديل بيانات الكابتن", "Edit captain") : L("كابتن جديد", "New captain")} wide>
      <div className="stack">
        <div className="grid-2">
          <Field label={L("الاسم", "Name")}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={L("الهاتف", "Phone")}><input className="input ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="07XX XXX XXXX" /></Field>
          <Field label={L("رقم الهوية", "National ID")}><input className="input ltr" value={f.nationalId} onChange={(e) => setF({ ...f, nationalId: e.target.value })} /></Field>
          <Field label={L("نوع المركبة", "Vehicle kind")}><input className="input" value={f.vehicle.kind ?? ""} onChange={v("kind")} /></Field>
          <Field label={L("الشركة/الطراز", "Make/model")}><input className="input" value={f.vehicle.make ?? ""} onChange={v("make")} /></Field>
          <Field label={L("اللوحة", "Plate")}><input className="input" value={f.vehicle.plate ?? ""} onChange={v("plate")} /></Field>
        </div>
        {can("captains.finance") && <div className="grid-2">
          <Field label={L("العمولة", "Commission")}><select className="input" value={f.commissionType ?? ""} onChange={(e) => setF({ ...f, commissionType: e.target.value || null, commissionValue: e.target.value ? f.commissionValue ?? 0 : null })}>
            <option value="">{L("الافتراضية من الإعدادات", "Default from settings")}</option><option value="percent">{L("نسبة مئوية", "Percent")}</option><option value="fixed">{L("مبلغ ثابت", "Fixed amount")}</option></select></Field>
          {f.commissionType && <Field label={f.commissionType === "percent" ? "%" : L("د.ع لكل طلب", "IQD per order")}><input className="input ltr num" type="number" value={f.commissionValue ?? ""} onChange={(e) => setF({ ...f, commissionValue: Number(e.target.value) })} /></Field>}
        </div>}
        <Field label={L("مناطق العمل", "Zones")} hint={L("بدون اختيار = يعمل في كل المناطق", "None = all zones")}>
          <div className="row wrap">{zones.data?.filter((z) => z.kind === "service").map((z) => {
            const on = f.zoneIds.includes(z.id);
            return <button key={z.id} type="button" className={`chip ${on ? "on" : ""}`} onClick={() => setF({ ...f, zoneIds: on ? f.zoneIds.filter((x: number) => x !== z.id) : [...f.zoneIds, z.id] })}>{pick(z, "name")}</button>;
          })}</div>
        </Field>
        <Field label={L("أوقات العمل", "Working hours")}><ScheduleEditor value={f.schedule} onChange={(s) => setF({ ...f, schedule: s })} /></Field>
        {err && <div className="small" style={{ color: "var(--danger)" }}>{err}</div>}
        <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true); setErr(null);
          try {
            const body: any = { name: f.name, phone: f.phone, nationalId: f.nationalId || null, vehicle: f.vehicle, schedule: f.schedule, zoneIds: f.zoneIds };
            if (can("captains.finance")) { body.commissionType = f.commissionType; body.commissionValue = f.commissionType ? f.commissionValue : null; }
            onSaved(captain ? await api.patch(`/admin/captains/${captain.id}`, body) : await api.post("/admin/captains", { ...body, status: "active" }));
          } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </Sheet>
  );
}

export function CaptainDetail() {
  const { id } = useParams();
  const { can } = useAdmin();
  const { data, error, reload } = useLoad<any>(api, `/admin/captains/${id}`, [id]);
  const [tab, setTab] = useState<"overview" | "orders" | "wallet" | "docs" | "shifts">("overview");
  const [edit, setEdit] = useState(false);
  const [money_, setMoney] = useState<"adjust" | "settle" | "reward" | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  // The document opens inside the page: a new window with a blob address is blocked or blank on iPhone (Safari and the app).
  const [doc, setDoc] = useState<{ url: string; mime: string; title: string } | null>(null);
  useEffect(() => () => { if (doc) URL.revokeObjectURL(doc.url); }, [doc]);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonCards n={3} h={120} />;
  const c = data.captain, b = data.balances, s = data.stats;
  const setStatus = async (status: string) => {
    const r = await confirm.ask({ title: status === "active" ? L("تفعيل الكابتن؟", "Activate captain?") : status === "suspended" ? L("إيقاف الكابتن؟", "Suspend captain?") : L("إعادة للمراجعة؟", "Back to review?"), reason: true, danger: status === "suspended" });
    if (!r) return;
    try { await api.post(`/admin/captains/${id}/status`, { status, reason: r }); toast.success(L("تم", "Done")); void reload(); } catch (e: any) { toast.error(e.message); }
  };
  const openDoc = async (docId: string, title: string) => {
    try {
      const r = await fetch(`/api/admin/documents/${docId}/file`, { headers: { authorization: `Bearer ${api.accessToken}` } });
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob();
      setDoc({ url: URL.createObjectURL(blob), mime: blob.type || r.headers.get("content-type") || "", title });
    } catch { toast.error(L("تعذر فتح الملف", "Couldn't open the file")); }
  };

  return (
    <div className="stack">
      <Sheet open={!!doc} onClose={() => setDoc(null)} title={doc?.title} wide>
        {doc && (doc.mime.startsWith("image/")
          ? <img src={doc.url} alt={doc.title} style={{ display: "block", width: "100%", maxHeight: "75vh", objectFit: "contain", borderRadius: 12, background: "#0001" }} />
          : <iframe src={doc.url} title={doc.title} style={{ width: "100%", height: "75vh", border: 0, borderRadius: 12, background: "#fff" }} />)}
        {doc && <div className="row" style={{ gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
          <a className="btn secondary sm" href={doc.url} download={doc.title}>{L("تنزيل", "Download")}</a>
          <Button size="sm" variant="ghost" onClick={() => setDoc(null)}>{L("إغلاق", "Close")}</Button>
        </div>}
      </Sheet>
      <PageHead title={c.name || c.phone} sub={<span className="row" style={{ gap: 8 }}><Badge tone={ST[c.status][2]}>{L(ST[c.status][0], ST[c.status][1])}</Badge><Badge dot tone={c.is_online ? "success" : ""}>{c.is_online ? L("متصل", "Online") : L("غير متصل", "Offline")}</Badge><span className="ltr">{c.phone}</span></span>}
        actions={<>
          {can("captains.manage") && <Button size="sm" variant="secondary" onClick={() => setEdit(true)}>{L("تعديل", "Edit")}</Button>}
          {can("captains.manage") && c.status !== "active" && <Button size="sm" variant="primary" onClick={() => setStatus("active")}>{L("تفعيل", "Activate")}</Button>}
          {can("captains.manage") && c.status === "active" && <Button size="sm" variant="soft-danger" onClick={() => setStatus("suspended")}>{L("إيقاف", "Suspend")}</Button>}
          {can("captains.manage") && c.is_online && <Button size="sm" variant="secondary" onClick={async () => { try { await api.post(`/admin/captains/${id}/force-offline`); void reload(); } catch (e: any) { toast.error(e.message); } }}>{L("تحويل لغير متاح", "Force offline")}</Button>}
          {can("captains.finance") && <Button size="sm" variant="secondary" onClick={() => setMoney("settle")}>{L("تسوية نقدية", "Cash settlement")}</Button>}
          {can("captains.finance") && <Button size="sm" variant="secondary" onClick={() => setMoney("adjust")}>{L("تعديل الرصيد", "Adjust balance")}</Button>}
          {can("rewards.manage") && <Button size="sm" variant="secondary" onClick={() => setMoney("reward")}>{L("منح مكافأة", "Give bonus")}</Button>}
        </>} />
      {c.status_reason && c.status !== "active" && <div className="card small" style={{ background: "var(--warning-bg)" }}>{c.status_reason}</div>}
      <div className="kpis">
        <div className="card"><div className="stat"><span className="label">{L("الرصيد المتاح", "Available")}</span><span className="value num" style={{ color: b.available < 0 ? "var(--danger)" : undefined }}>{money(b.available)}</span>{b.available < 0 && <span className="xs" style={{ color: "var(--danger)" }}>{L("مديونية نقدية للشركة", "Cash owed to company")}</span>}</div></div>
        <div className="card"><div className="stat"><span className="label">{L("معلّق", "Pending")}</span><span className="value num">{money(b.pending)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("محجوز للسحب", "On hold")}</span><span className="value num">{money(b.withdrawal_hold)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("التقييم", "Rating")}</span><span className="value num">{Number(c.rating_avg).toFixed(2)}</span><span className="xs muted">{c.rating_count} {L("تقييم", "ratings")} • #{s.rank}/{s.rank_total}</span></div></div>
      </div>
      <Tabs value={tab} onChange={setTab} options={[{ value: "overview", label: L("الأداء", "Performance") }, { value: "orders", label: L("الطلبات", "Orders") }, { value: "wallet", label: L("المحفظة", "Wallet") },
        { value: "docs", label: L(`المستندات (${data.documents.length})`, `Documents (${data.documents.length})`) }, { value: "shifts", label: L("الورديات", "Shifts") }]} />
      {tab === "overview" && <div className="grid-2" style={{ alignItems: "start" }}>
        <div className="card">
          <Table head={["", L("اليوم", "Today"), L("هذا الشهر", "This month"), L("الشهر الماضي", "Last month")]}>
            {([["completed", "مكتملة", "Completed"], ["offers_received", "عروض مستلمة", "Offers"], ["accepted", "مقبولة", "Accepted"], ["declined", "مرفوضة", "Declined"], ["expired", "بلا رد", "No response"],
              ["acceptance_rate", "نسبة القبول %", "Acceptance %"], ["completion_rate", "نسبة الإنجاز %", "Completion %"], ["online_hours", "ساعات العمل", "Online hours"], ["earnings", "الأرباح", "Earnings"], ["rewards", "المكافآت", "Bonuses"], ["rating", "التقييم", "Rating"]] as const)
              .map(([k, ar, en]) => <tr key={k}><td className="muted">{L(ar, en)}</td>{(["today", "month", "prev_month"] as const).map((p) => <td key={p} className="num">{s[p][k] == null ? "—" : k === "earnings" || k === "rewards" ? money(s[p][k]) : s[p][k]}</td>)}</tr>)}
          </Table>
        </div>
        <div className="stack">
          <div className="card"><div className="card-title"><h3>{L("أرباح الشهر يومياً", "Daily earnings")}</h3></div>
            {s.daily.length ? <BarChart data={s.daily.map((d: any) => ({ ...d, label: d.day.slice(8) }))} x="label" series={[{ key: "earnings", label: L("الأرباح", "Earnings"), color: "var(--aqua-500)" }]} /> : <div className="small muted">—</div>}</div>
          {data.thanks?.total > 0 && <div className="card"><div className="card-title"><h3>{L("شكر الزبائن", "Customer thanks")}</h3><span className="thanks-n">{L(`${data.thanks.total} ملصق`, `${data.thanks.total} stickers`)}</span></div>
            <div className="thanks-row">{data.thanks.counts.map((t: any) => <div key={t.sticker}><Sticker name={t.sticker} size={64} /><b className="num ltr">×{t.count}</b></div>)}</div></div>}
          <div className="card"><dl className="kv">
            <dt>{L("المركبة", "Vehicle")}</dt><dd>{[c.vehicle?.kind, c.vehicle?.make, c.vehicle?.model, c.vehicle?.plate, c.vehicle?.color].filter(Boolean).join(" • ") || "—"}</dd>
            <dt>{L("رقم الهوية", "National ID")}</dt><dd>{c.national_id || "—"}</dd>
            <dt>{L("العمولة", "Commission")}</dt><dd>{c.commission_type ? (c.commission_type === "percent" ? `${Number(c.commission_value)}%` : money(c.commission_value)) : L("الافتراضية", "Default")}</dd>
            <dt>{L("أوقات العمل", "Hours")}</dt><dd>{!c.schedule ? L("بدون قيود", "Unrestricted") : DAYS.map(([ar, en], i) => c.schedule[String(i)]?.length ? `${L(ar, en)} ${c.schedule[String(i)][0].join("–")}` : null).filter(Boolean).join(" • ")}</dd>
            <dt>{L("آخر موقع", "Last fix")}</dt><dd>{c.location_at ? `${dateTime(c.location_at)} (${ago(c.location_at)})` : "—"}</dd>
            <dt>{L("انضم", "Joined")}</dt><dd>{date(c.created_at)}</dd>
          </dl></div>
        </div>
      </div>}
      {tab === "orders" && <Table head={[L("الطلب", "Order"), L("الحالة", "Status"), L("الزبون", "Customer"), L("الدفع", "Payment"), L("المبلغ", "Total"), L("العمولة", "Commission"), L("ربح الكابتن", "Earning"), L("التقييم", "Rating"), L("القبول", "Accepted")]} empty={!data.orders.length}>
        {data.orders.map((o: any) => <tr key={o.id}><td><Link className="link num" to={`/orders/${o.id}`}>{o.order_no}</Link></td><td><StatusBadge status={o.status} /></td><td>{o.customer_name}</td><td>{paymentLabel(o.payment_method)}</td>
          <td className="num">{money(o.total)}</td><td className="num">{o.commission != null ? money(o.commission) : "—"}</td><td className="num">{o.captain_earning != null ? money(o.captain_earning) : "—"}</td><td>{o.rating ? <Stars value={o.rating} size={12} /> : "—"}</td><td className="xs">{dateTime(o.accepted_at)}</td></tr>)}
      </Table>}
      {tab === "wallet" && <div className="stack">
        <Table head={[L("النوع", "Type"), L("الوصف", "Description"), L("المبلغ", "Amount"), L("الرصيد بعد", "After"), L("التاريخ", "Date")]} empty={!data.entries.length}>
          {data.entries.map((e: any) => <tr key={e.id}><td>{ledgerKind(e.kind)}</td><td className="small">{e.description}{e.order_no ? <span className="faint num">{" • "}<bdi>{e.order_no}</bdi></span> : null}{e.reason ? <div className="xs faint">{e.reason}</div> : null}</td>
            <td className="num" style={{ color: e.amount > 0 ? "var(--success)" : "var(--danger)" }}>{e.amount > 0 ? "+" : ""}{num(e.amount)}</td><td className="num">{num(e.balance_after)}</td><td className="xs">{dateTime(e.created_at)}</td></tr>)}
        </Table>
        <h3>{L("طلبات السحب", "Withdrawals")}</h3>
        <Table head={[L("المبلغ", "Amount"), L("الطريقة", "Method"), L("الحالة", "Status"), L("الطلب", "Requested"), L("ملاحظة", "Note")]} empty={!data.withdrawals.length}>
          {data.withdrawals.map((w: any) => <tr key={w.id}><td className="num">{money(w.amount)}</td><td>{w.method}</td><td>{w.status}</td><td className="xs">{dateTime(w.requested_at)}</td><td className="small">{w.note}</td></tr>)}
        </Table>
        <h3>{L("المكافآت", "Bonuses")}</h3>
        <Table head={[L("المكافأة", "Bonus"), L("المبلغ", "Amount"), L("الفترة", "Period"), L("التاريخ", "Date")]} empty={!data.grants.length}>
          {data.grants.map((g: any) => <tr key={g.id}><td>{g.name_ar || g.note}</td><td className="num">{money(g.amount)}</td><td className="xs">{g.period_key}</td><td className="xs">{dateTime(g.created_at)}</td></tr>)}
        </Table>
      </div>}
      {tab === "docs" && data.missing_docs?.length > 0 && <div className="card small" style={{ marginBottom: 10, background: "#FFF6DB", border: "1px solid #F5C542" }}>
        {L("مستمسكات إجبارية ما رفعها بعد: ", "Required documents not uploaded yet: ")}<b>{data.missing_docs.map((d: any) => L(d.ar, d.en)).join("، ")}</b></div>}
      {tab === "docs" && <Table head={[L("المستند", "Document"), L("الحالة", "Status"), L("رُفع", "Uploaded"), L("ملاحظة", "Note"), ""]} empty={!data.documents.length}>
        {data.documents.map((d: any) => <tr key={d.id}>
          <td>{(() => { const lb = data.doc_labels?.[d.kind] ?? DOCS[d.kind]; return lb ? L(lb[0], lb[1]) : d.kind; })()}</td>
          <td><Badge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status}</Badge></td>
          <td className="xs">{dateTime(d.uploaded_at)}</td><td className="small">{d.note}</td>
          <td style={{ whiteSpace: "nowrap" }}>
            <Button size="sm" variant="ghost" icon={<Eye size={14} />} onClick={() => { const lb = data.doc_labels?.[d.kind] ?? DOCS[d.kind]; void openDoc(d.id, lb ? L(lb[0], lb[1]) : d.kind); }}>{L("عرض", "View")}</Button>
            {can("captains.manage") && d.status !== "approved" && <Button size="sm" variant="secondary" onClick={async () => { try { await api.post(`/admin/documents/${d.id}/review`, { status: "approved" }); void reload(); } catch (e: any) { toast.error(e.message); } }}>{L("قبول", "Approve")}</Button>}
            {can("captains.manage") && d.status !== "rejected" && <Button size="sm" variant="soft-danger" onClick={async () => {
              const r = await confirm.ask({ title: L("رفض المستند", "Reject document"), reason: true, danger: true }); if (!r) return;
              try { await api.post(`/admin/documents/${d.id}/review`, { status: "rejected", note: r }); void reload(); } catch (e: any) { toast.error(e.message); } }}>{L("رفض", "Reject")}</Button>}
          </td></tr>)}
      </Table>}
      {tab === "shifts" && <Table head={[L("البداية", "Start"), L("النهاية", "End"), L("المدة", "Duration")]} empty={!data.shifts.length}>
        {data.shifts.map((sh: any, i: number) => <tr key={i}><td>{dateTime(sh.started_at)}</td><td>{sh.ended_at ? dateTime(sh.ended_at) : <Badge tone="success">{L("جارية", "Ongoing")}</Badge>}</td>
          <td className="num">{(((sh.ended_at ? new Date(sh.ended_at).getTime() : Date.now()) - new Date(sh.started_at).getTime()) / 3600000).toFixed(1)} h</td></tr>)}
      </Table>}

      <CaptainForm open={edit} onClose={() => setEdit(false)} captain={c} zoneIds={data.zone_ids} onSaved={() => { setEdit(false); void reload(); toast.success(L("تم الحفظ", "Saved")); }} />
      <MoneySheet kind={money_} captainId={id!} available={b.available} onClose={() => setMoney(null)} onDone={() => { setMoney(null); void reload(); }} />
      {confirm.node}
    </div>
  );
}

function MoneySheet({ kind, captainId, available, onClose, onDone }: { kind: "adjust" | "settle" | "reward" | null; captainId: string; available: number; onClose: () => void; onDone: () => void }) {
  const [dir, setDir] = useState<"add" | "sub">("add");
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [key, setKey] = useState(uid());
  const [busy, setBusy] = useState(false);
  const rules = useLoad<any[]>(api, kind === "reward" ? "/admin/reward-rules" : null, [kind]);
  const [ruleId, setRuleId] = useState<number | null>(null);
  const toast = useToast();
  useEffect(() => { if (kind) { setAmount(kind === "settle" && available < 0 ? -available : 0); setNote(""); setDir("add"); setKey(uid()); setRuleId(null); } }, [kind]);
  const title = kind === "settle" ? L("تسوية نقدية (استلام نقد من الكابتن)", "Cash settlement (cash received from captain)") : kind === "reward" ? L("منح مكافأة", "Give bonus") : L("تعديل رصيد الكابتن", "Adjust captain balance");
  return (
    <Sheet open={!!kind} onClose={onClose} title={title}>
      <div className="stack">
        {kind === "settle" && <p className="small muted">{L("استخدمها عند تسليم الكابتن النقد المحصّل للمكتب. يُضاف المبلغ لرصيده المتاح ويُسدّد المديونية.", "Use when the captain hands collected cash to the office. It's credited to their available balance, clearing the debt.")}</p>}
        {kind === "adjust" && <Segmented value={dir} onChange={setDir} options={[{ value: "add", label: L("إضافة", "Credit") }, { value: "sub", label: L("خصم", "Debit") }]} />}
        {kind === "reward" && rules.data && <Field label={L("مرتبطة بقاعدة (اختياري)", "Linked rule (optional)")}><select className="input" value={ruleId ?? ""} onChange={(e) => { const r = rules.data!.find((x) => x.id === Number(e.target.value)); setRuleId(r?.id ?? null); if (r) setAmount(Number(r.amount)); }}>
          <option value="">{L("مكافأة يدوية", "Manual bonus")}</option>{rules.data.map((r) => <option key={r.id} value={r.id}>{pick(r, "name")}</option>)}</select></Field>}
        <Field label={L("المبلغ (د.ع)", "Amount (IQD)")}><input className="input ltr num" inputMode="numeric" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} /></Field>
        <Field label={L("السبب / الملاحظة (إلزامي)", "Reason / note (required)")}><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Button variant="primary" loading={busy} disabled={amount <= 0 || note.trim().length < 3} onClick={async () => {
          setBusy(true);
          try {
            if (kind === "settle") await api.post(`/admin/captains/${captainId}/settle`, { amount, note, requestKey: key });
            else if (kind === "reward") await api.post(`/admin/captains/${captainId}/reward`, { amount, note, ruleId });
            else await api.post(`/admin/captains/${captainId}/wallet-adjust`, { amount: dir === "add" ? amount : -amount, reason: note, requestKey: key });
            toast.success(L("تم التنفيذ", "Done")); onDone();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("تأكيد", "Confirm")}</Button>
      </div>
    </Sheet>
  );
}
