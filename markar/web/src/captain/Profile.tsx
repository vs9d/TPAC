import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Award, BarChart3, Bell, Camera, Check, FileText, Globe, LogOut, MapPin, Monitor, Upload } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, pick, time, useI18n } from "../shared/i18n";
import { enableNotifications, isNativeApp, nativeToken } from "../shared/nativePush";
import { paymentLabel, statusLabel, StatusBadge } from "../shared/status";
import { Avatar, Badge, Button, Empty, ErrorBox, Field, Skeleton, SkeletonCards, Stars, useConfirm, useToast } from "../shared/ui";
import { Sessions } from "../customer/Profile";
import { api } from "./ctx";
import { useCaptain } from "./state";

const DOCS: [string, string, string][] = [["national_id", "الهوية الوطنية", "National ID"], ["driving_license", "إجازة السوق", "Driving licence"],
  ["vehicle_registration", "سنوية السيارة", "Vehicle registration"], ["photo", "صورة شخصية", "Personal photo"], ["other", "مستند آخر", "Other"]];
const DAYS: [string, string][] = [["الأحد", "Sun"], ["الاثنين", "Mon"], ["الثلاثاء", "Tue"], ["الأربعاء", "Wed"], ["الخميس", "Thu"], ["الجمعة", "Fri"], ["السبت", "Sat"]];
const ACC: Record<string, [string, string, string]> = { active: ["فعّال", "Active", "success"], pending_review: ["قيد المراجعة", "Under review", "warning"], suspended: ["موقوف", "Suspended", "danger"] };

export function CaptainProfile() {
  const { me, setMe, refresh } = useCaptain();
  const { locale, setLocale } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  const photo = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const [docKind, setDocKind] = useState("national_id");
  const [uploading, setUploading] = useState<string | null>(null);
  const [form, setForm] = useState<any>(null);
  const [sessions, setSessions] = useState(false);
  if (!me) return <main className="app-main"><SkeletonCards /></main>;
  const st = ACC[me.status] ?? [me.status, me.status, ""];
  const f = form ?? { name: me.name ?? "", nationalId: me.national_id ?? "", ...(me.vehicle ?? {}) };
  const set = (k: string) => (e: any) => setForm({ ...f, [k]: e.target.value });
  const locked = me.status === "active";

  const upload = async (file: File, path: string, kind?: string) => {
    const fd = new FormData(); fd.append("file", file); if (kind) fd.append("kind", kind);
    setUploading(kind ?? "photo");
    try { const r = await api.upload(path, fd); if (path.endsWith("photo")) setMe(r); else void refresh(); toast.success(L("تم الرفع", "Uploaded")); }
    catch (e: any) { toast.error(e.message); } finally { setUploading(null); }
  };

  return (
    <>
      <div className="topbar"><h1>{L("حسابي", "Account")}</h1></div>
      <main className="app-main stack">
        <div className="card row">
          <div style={{ position: "relative" }}>
            <Avatar src={me.photo_url} name={me.name} size="lg" />
            <button className="btn primary icon sm" style={{ position: "absolute", bottom: -4, insetInlineEnd: -4, width: 30, height: 30, minHeight: 30, padding: 0 }} onClick={() => photo.current?.click()} aria-label={L("تغيير الصورة", "Change photo")}><Camera size={14} /></button>
            <input ref={photo} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) void upload(x, "/captain/me/photo"); e.target.value = ""; }} />
          </div>
          <div className="grow">
            <div className="bold">{me.name || L("بدون اسم", "No name")}</div>
            <div className="small muted ltr" style={{ textAlign: "start" }}>{me.phone}</div>
            <div className="row" style={{ gap: 6, marginTop: 4 }}><Badge tone={st[2]}>{L(st[0], st[1])}</Badge><Stars value={Number(me.rating_avg)} size={12} /><span className="xs num">{Number(me.rating_avg).toFixed(1)}</span></div>
          </div>
        </div>

        <div className="grid-3">
          <button className="card tap center" style={{ padding: 12 }} onClick={() => nav("/stats")}><BarChart3 size={20} color="var(--aqua-500)" /><div className="small bold">{L("إحصائياتي", "Stats")}</div></button>
          <button className="card tap center" style={{ padding: 12 }} onClick={() => nav("/rewards")}><Award size={20} color="var(--aqua-500)" /><div className="small bold">{L("المكافآت", "Rewards")}</div></button>
          <button className="card tap center" style={{ padding: 12 }} onClick={() => nav("/history")}><FileText size={20} color="var(--aqua-500)" /><div className="small bold">{L("سجل الطلبات", "History")}</div></button>
        </div>

        <div className="card stack">
          <div className="card-title"><h3>{L("بياناتي ومركبتي", "Me & my vehicle")}</h3></div>
          <Field label={L("الاسم الكامل", "Full name")} hint={locked ? L("لتعديل الاسم أو الهوية تواصل مع الدعم", "Contact operations to change name or ID") : undefined}><input className="input" value={f.name} onChange={set("name")} disabled={locked} /></Field>
          <Field label={L("رقم الهوية", "National ID")}><input className="input ltr" value={f.nationalId} onChange={set("nationalId")} disabled={locked} /></Field>
          <div className="grid-2">
            <Field label={L("نوع المركبة", "Vehicle")}><input className="input" value={f.kind ?? ""} onChange={set("kind")} placeholder={L("دراجة / سيارة", "Bike / car")} /></Field>
            <Field label={L("الشركة والطراز", "Make & model")}><input className="input" value={f.make ?? ""} onChange={set("make")} /></Field>
            <Field label={L("رقم اللوحة", "Plate")}><input className="input" value={f.plate ?? ""} onChange={set("plate")} /></Field>
            <Field label={L("اللون", "Color")}><input className="input" value={f.color ?? ""} onChange={set("color")} /></Field>
          </div>
          <Button variant="primary" disabled={!form} onClick={async () => {
            try {
              const body: any = { vehicle: { kind: f.kind, make: f.make, model: f.model, plate: f.plate, color: f.color } };
              if (!locked) { body.name = f.name; body.nationalId = f.nationalId; }
              setMe(await api.patch("/captain/me", body)); setForm(null); toast.success(L("تم الحفظ", "Saved"));
            } catch (e: any) { toast.error(e.message); }
          }}>{L("حفظ", "Save")}</Button>
        </div>

        <div className="card">
          <div className="card-title"><h3>{L("المستندات", "Documents")}</h3></div>
          <div className="list">{me.documents.length === 0 ? <div className="small muted">{L("لم ترفع أي مستند بعد", "No documents uploaded")}</div> : me.documents.map((d: any) => {
            const k = DOCS.find((x) => x[0] === d.kind);
            return <div key={d.id} className="list-row"><FileText size={18} className="faint" />
              <div className="grow"><div className="small bold">{k ? L(k[1], k[2]) : d.kind}</div><div className="xs muted">{date(d.uploaded_at)}{d.note ? ` • ${d.note}` : ""}</div></div>
              <Badge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status === "approved" ? L("مقبول", "Approved") : d.status === "rejected" ? L("مرفوض", "Rejected") : L("قيد المراجعة", "In review")}</Badge></div>;
          })}</div>
          <div className="row" style={{ marginTop: 10 }}>
            <select className="input grow" value={docKind} onChange={(e) => setDocKind(e.target.value)}>{DOCS.map(([k, ar, en]) => <option key={k} value={k}>{L(ar, en)}</option>)}</select>
            <Button variant="secondary" icon={<Upload size={16} />} loading={!!uploading && uploading !== "photo"} onClick={() => docInput.current?.click()}>{L("رفع", "Upload")}</Button>
            <input ref={docInput} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) void upload(x, "/captain/documents", docKind); e.target.value = ""; }} />
          </div>
          <div className="xs muted" style={{ marginTop: 6 }}>{L("المستندات خاصة ولا يطّلع عليها إلا موظفو مركار المخوّلون.", "Documents are private and visible only to authorised staff.")}</div>
        </div>

        <div className="card">
          <div className="card-title"><h3>{L("العمل", "Work")}</h3></div>
          <dl className="kv">
            <dt>{L("مناطق العمل", "Zones")}</dt><dd>{me.zones.length ? me.zones.map((z: any) => pick(z, "name")).join("، ") : L("كل المناطق المفعّلة", "All active zones")}</dd>
            <dt>{L("العمولة", "Commission")}</dt><dd>{me.commission.type === "percent" ? `${me.commission.value}%` : money(me.commission.value)} {L("لكل طلب", "per order")}</dd>
            <dt>{L("أوقات العمل", "Hours")}</dt><dd>{!me.schedule || !Object.keys(me.schedule).length ? L("بدون قيود", "No restriction") :
              <div className="stack-sm">{DAYS.map(([ar, en], i) => me.schedule[String(i)]?.length ? <div key={i} className="small"><b>{L(ar, en)}</b>: <span className="ltr num">{me.schedule[String(i)].map((r: string[]) => r.join("–")).join(", ")}</span></div> : null)}</div>}</dd>
          </dl>
        </div>

        <div className="card" style={{ padding: "4px 16px" }}><div className="list">
          <div className="list-row tap" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}><div className="icon-tile"><Globe size={18} /></div><span className="grow small bold">{L("اللغة", "Language")}</span><span className="small muted">{locale === "ar" ? "العربية" : "English"}</span></div>
          <div className="list-row tap" onClick={async () => { const r = await enableNotifications(api, "/captain", "captain"); r === "granted" ? toast.success(L("تم تفعيل الإشعارات", "Notifications enabled")) : toast.error(r === "denied" && isNativeApp() ? L("الإشعارات مطفية لمركار كابتن — فعّلها من إعدادات الهاتف ← مركار كابتن ← الإشعارات", "Notifications are off — turn them on in your phone's Settings › mrcar Captain › Notifications") : L("تعذر تفعيل الإشعارات على هذا الجهاز", "Couldn't enable notifications here")); }}>
            <div className="icon-tile"><Bell size={18} /></div><span className="grow small bold">{L("تفعيل إشعارات الطلبات", "Enable order alerts")}</span></div>
          <div className="list-row tap" onClick={() => setSessions(true)}><div className="icon-tile"><Monitor size={18} /></div><span className="grow small bold">{L("الأجهزة والجلسات", "Devices & sessions")}</span></div>
        </div></div>
        <Button variant="soft-danger" block icon={<LogOut size={18} />} onClick={async () => {
          if (me.is_online) { toast.error(L("حوّل نفسك إلى غير متاح أولاً", "Go offline first")); return; }
          if (!(await confirm.ask({ title: L("تسجيل الخروج؟", "Sign out?"), confirm: L("خروج", "Sign out") }))) return;
          await api.post("/captain/logout", { nativeToken: nativeToken() }).catch(() => {}); api.setTokens(null);
        }}>{L("تسجيل الخروج", "Sign out")}</Button>
        <button type="button" className="btn ghost sm" style={{ alignSelf: "center", color: "var(--danger)" }} onClick={async () => {
          if (!(await confirm.ask({
            title: L("حذف الحساب نهائياً؟", "Delete your account permanently?"), danger: true, confirm: L("حذف حسابي", "Delete my account"),
            text: L("ستُحذف بياناتك ومستمسكاتك وصورتك ومناطق عملك ولا يمكن التراجع. يجب أن تكون بلا طلب جارٍ أو موعد قادم وأن يكون رصيدك مسوّى. طلباتك السابقة تبقى بدون اسمك لأغراض المحاسبة.",
              "Your details, documents, photo and work areas will be erased and this can't be undone. You must have no job or upcoming appointment and a settled balance. Past jobs are kept without your name for accounting."),
          }))) return;
          try {
            await api.post("/captain/me/delete");
            toast.success(L("تم حذف حسابك", "Your account was deleted"));
            api.setTokens(null);
          } catch (e: any) { toast.error(e.message); }
        }}>{L("حذف الحساب", "Delete account")}</button>
      </main>
      <Sessions open={sessions} onClose={() => setSessions(false)} base="/captain" client={api} />
      {confirm.node}
    </>
  );
}

export function History() {
  const { data, error, reload, loading } = useLoad<any[]>(api, "/captain/orders");
  const nav = useNavigate();
  return (
    <>
      <div className="topbar"><h1>{L("سجل الطلبات", "Order history")}</h1></div>
      <main className="app-main">
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={4} /> : !data?.length ? <Empty icon={<FileText size={26} />} title={L("لا توجد طلبات بعد", "No orders yet")} /> : (
          <div className="stack-sm">{data.map((o) => (
            <div key={o.id} className="card tap" onClick={() => nav(`/history/${o.id}`)}>
              <div className="row between"><span className="xs faint num">{o.order_no}</span><StatusBadge status={o.status} /></div>
              <div className="row between" style={{ marginTop: 6 }}>
                <div><div className="bold small">{pick(o, "service_name")} • {o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}</div><div className="xs muted">{dateTime(o.accepted_at ?? o.created_at)} • {paymentLabel(o.payment_method)}</div></div>
                <div style={{ textAlign: "end" }}>{o.captain_earning != null ? <b className="num" style={{ color: "var(--success)" }}>+{money(o.captain_earning)}</b> : <span className="small num">{money(o.total)}</span>}{o.rating ? <div><Stars value={o.rating} size={11} /></div> : null}</div>
              </div>
            </div>))}</div>
        )}
      </main>
    </>
  );
}

export function HistoryDetail() {
  const { id } = useParams();
  const { data, error, reload } = useLoad<any>(api, `/captain/orders/${id}`, [id]);
  const o = data?.order;
  return (
    <>
      <div className="topbar"><button className="btn ghost sm" onClick={() => history.back()}>{L("رجوع", "Back")}</button><h1>{o?.order_no ?? ""}</h1></div>
      <main className="app-main stack">
        {error ? <ErrorBox message={error} onRetry={reload} /> : !o ? <Skeleton h={200} /> : <>
          <div className="card">
            <div className="row between"><b>{pick(o, "service_name")}</b><StatusBadge status={o.status} /></div>
            <div className="small muted" style={{ marginTop: 4 }}>{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model} • {pick(o, "vehicle_type")}</div>
            <div style={{ marginTop: 10 }}>
              {o.items.map((i: any) => <div key={`${i.kind}-${i.serviceId}`} className="price-row"><span>{pick(i, "name")}</span><span className="num">{money(i.price)}</span></div>)}
              <div className="price-row"><span className="muted">{L("طريقة الدفع", "Payment")}</span><span>{paymentLabel(o.payment_method)}</span></div>
              <div className="price-row total"><span>{L("الإجمالي", "Total")}</span><span className="num">{money(o.total)}</span></div>
              {o.captain_earning != null && <div className="price-row" style={{ color: "var(--success)" }}><span>{L("ربحك", "Your earning")}</span><b className="num">{money(o.captain_earning)}</b></div>}
            </div>
            {o.rating && <div className="row" style={{ marginTop: 8 }}><Stars value={o.rating} /><span className="small muted">{o.rating_comment}</span></div>}
          </div>
          <div className="card"><h3 style={{ marginBottom: 12 }}>{L("سجل الأحداث", "Timeline")}</h3>
            <div className="timeline">{data.events.map((e: any) => (
              <div key={e.id} className="tl-step done"><div className="tl-dot"><Check size={12} strokeWidth={3} /></div>
                <div className="tl-text grow row between"><span className="small">{statusLabel(e.status)}{e.note ? <span className="faint"> — {e.note}</span> : null}</span><span className="xs faint">{time(e.created_at)}</span></div></div>
            ))}</div>
          </div>
          <div className="card row small"><MapPin size={16} className="faint" /><span>{o.address_text || `${o.lat.toFixed(5)}, ${o.lng.toFixed(5)}`}</span></div>
        </>}
      </main>
    </>
  );
}
