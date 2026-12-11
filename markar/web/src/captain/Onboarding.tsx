import { useEffect, useRef, useState } from "react";
import { Camera, Car, Check, Clock, FileText, IdCard, MapPinned, ShieldCheck, Upload, UserRound } from "lucide-react";
import { L, pick } from "../shared/i18n";
import { Avatar, Badge, Button, Field, useToast } from "../shared/ui";
import { api } from "./ctx";
import { useCaptain } from "./state";
import { missingDocs, useDocs } from "./docs";

type Step = "profile" | "zones" | "vehicle" | "docs" | "review";

/**
 * Registration for a new captain: name and photo, work zones, vehicle, documents — then the account waits for mrcar's team
 * to approve it. Each step saves straight to the server, so the captain can stop and come back later.
 */
export function Onboarding() {
  const { me, setMe, refresh } = useCaptain();
  const toast = useToast();
  const docs = useDocs();
  const docsDone = missingDocs(docs.required, me.documents).length === 0;
  const done: Record<Step, boolean> = {
    profile: !!(me.name && me.name.length >= 2 && me.photo_url),
    zones: me.zones.length > 0,
    vehicle: !!(me.vehicle?.make || me.vehicle?.kind),
    docs: docsDone,
    review: false,
  };
  const order: Step[] = ["profile", "zones", "vehicle", "docs", "review"];
  const [step, setStep] = useState<Step>(() => order.find((s) => !done[s]) ?? "review");
  const idx = order.indexOf(step);
  const go = (s: Step) => setStep(s);
  const next = () => setStep(order[Math.min(order.length - 1, idx + 1)]);
  const labels: Record<Step, [string, string, React.ReactNode]> = {
    profile: ["بياناتك", "You", <UserRound size={16} />], zones: ["منطقتك", "Zone", <MapPinned size={16} />],
    vehicle: ["مركبتك", "Vehicle", <Car size={16} />], docs: ["المستمسكات", "Documents", <FileText size={16} />], review: ["المراجعة", "Review", <ShieldCheck size={16} />],
  };

  return (
    <div className="onb-cap stack">
      <div className="onb-cap-head">
        <b dir="ltr" className="captain-tag">CAPTAIN</b>
        <h2>{L("أهلاً بك في فريق كباتن مركار", "Welcome to the mrcar captain team")}</h2>
        <p className="small muted">{L("أكمل تسجيلك بخطوات بسيطة، وبعد موافقة فريق مركار تبدأ تستقبل الطلبات.", "Finish signing up in a few steps; once mrcar's team approves you, you start receiving orders.")}</p>
      </div>
      <div className="onb-steps">
        {order.map((s, i) => (
          <button key={s} className={`os ${s === step ? "on" : ""} ${done[s] ? "ok" : ""}`} onClick={() => go(s)} disabled={s === "review" && !order.slice(0, 4).every((x) => done[x])}>
            <span className="dot">{done[s] ? <Check size={14} /> : labels[s][2]}</span><span className="xs">{L(labels[s][0], labels[s][1])}</span>
            {i < order.length - 1 && <i />}
          </button>
        ))}
      </div>
      <div className="card rise" key={step}>
        {step === "profile" && <ProfileStep onDone={next} />}
        {step === "zones" && <ZonesStep onDone={next} />}
        {step === "vehicle" && <VehicleStep onDone={next} />}
        {step === "docs" && <DocsStep onDone={next} />}
        {step === "review" && (
          <div className="center stack">
            <div className="icon-tile gold" style={{ margin: "0 auto", width: 64, height: 64, borderRadius: 20 }}><Clock size={28} /></div>
            <h3>{order.slice(0, 4).every((x) => done[x]) ? L("طلبك قيد المراجعة", "Your application is under review") : L("باقي خطوات", "A few steps left")}</h3>
            <p className="small muted">{L("يراجع فريق مركار بياناتك ومستمسكاتك عادةً خلال يوم عمل. يوصلك إشعار أول ما يتفعّل حسابك.", "mrcar's team usually reviews your details within a working day. You'll get a notification as soon as your account is active.")}</p>
            <div className="stack-sm" style={{ textAlign: "start" }}>
              {docs.list.map(({ key: k, ar, en }) => {
                const d = me.documents.find((x: any) => x.kind === k);
                return <div key={k} className="row"><span className="grow small">{L(ar, en)}</span>{d ? <Badge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status === "approved" ? L("مقبول", "Approved") : d.status === "rejected" ? L("مرفوض", "Rejected") : L("قيد المراجعة", "In review")}</Badge> : <Badge>{L("غير مرفوع", "Missing")}</Badge>}</div>;
              })}
            </div>
            <Button variant="secondary" onClick={() => { void refresh(); toast.info(L("تم التحديث", "Refreshed")); }}>{L("تحديث الحالة", "Refresh status")}</Button>
          </div>
        )}
      </div>
    </div>
  );
}

function ProfileStep({ onDone }: { onDone: () => void }) {
    const { me, setMe } = useCaptain(); const toast = useToast();
    const [name, setName] = useState(me.name ?? "");
    const [nid, setNid] = useState(me.national_id ?? "");
    const [busy, setBusy] = useState(false);
    const photo = useRef<HTMLInputElement>(null);
    const upload = async (f: File) => {
      const fd = new FormData(); fd.append("file", f); setBusy(true);
      try { setMe(await api.upload("/captain/me/photo", fd)); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
    };
    return (
      <div className="stack">
        <h3>{L("بياناتك الشخصية", "Your details")}</h3>
        <button className="onb-photo" onClick={() => photo.current?.click()} disabled={busy}>
          <Avatar src={me.photo_url} name={name} size="lg" /><span className="cam">{busy ? <span className="spin" /> : <Camera size={15} />}</span>
          <span className="small bold">{me.photo_url ? L("تغيير الصورة", "Change photo") : L("أضف صورة شخصية واضحة", "Add a clear personal photo")}</span>
        </button>
        <input ref={photo} type="file" accept="image/*" capture="user" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <Field label={L("الاسم الكامل", "Full name")}><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
        <Field label={L("رقم الهوية (اختياري)", "National ID (optional)")}><input className="input ltr" value={nid} onChange={(e) => setNid(e.target.value)} /></Field>
        <div className="small muted ltr" style={{ textAlign: "start" }}>{me.phone}</div>
        <Button variant="primary" size="lg" block disabled={name.trim().length < 2 || !me.photo_url} loading={busy} onClick={async () => {
          setBusy(true);
          try { setMe(await api.patch("/captain/me", { name: name.trim(), nationalId: nid.trim() || undefined })); onDone(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("حفظ والمتابعة", "Save & continue")}</Button>
        {!me.photo_url && <div className="xs muted center">{L("الصورة تظهر للزبون حتى يتعرف عليك", "Your photo is shown to customers so they recognise you")}</div>}
      </div>
    );
  }

function ZonesStep({ onDone }: { onDone: () => void }) {
    const { me, setMe } = useCaptain(); const toast = useToast();
    const [zones, setZones] = useState<any[] | null>(null);
    const [sel, setSel] = useState<number[]>(me.zones.map((z: any) => z.id));
    const [busy, setBusy] = useState(false);
    useEffect(() => { api.get("/zones").then(setZones).catch(() => setZones([])); }, []);
    return (
      <div className="stack">
        <h3>{L("المنطقة اللي تشتغل بيها", "Where you'll work")}</h3>
        <p className="small muted">{L("اختر منطقة أو أكثر. توصلك طلبات هذه المناطق فقط.", "Pick one or more zones. You'll only get orders there.")}</p>
        {!zones ? <span className="spin" /> : !zones.length ? <div className="small muted">{L("لا توجد مناطق مفعّلة حالياً", "No active zones yet")}</div> : (
          <div className="zone-grid">{zones.map((z) => {
            const on = sel.includes(z.id);
            return <button key={z.id} className={`zone-chip ${on ? "on" : ""}`} onClick={() => setSel(on ? sel.filter((x) => x !== z.id) : [...sel, z.id])}>
              <span className="sw" style={{ background: z.color || "var(--aqua-500)" }} /><span className="grow">{pick(z, "name")}</span>{on && <Check size={16} />}</button>;
          })}</div>
        )}
        <Button variant="primary" size="lg" block disabled={!sel.length} loading={busy} onClick={async () => {
          setBusy(true);
          try { setMe(await api.patch("/captain/me", { zoneIds: sel })); onDone(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("حفظ والمتابعة", "Save & continue")}</Button>
      </div>
    );
  }

function VehicleStep({ onDone }: { onDone: () => void }) {
    const { me, setMe } = useCaptain(); const toast = useToast();
    const [v, setV] = useState<any>({ kind: "", make: "", model: "", plate: "", color: "", ...(me.vehicle ?? {}) });
    const [busy, setBusy] = useState(false);
    const set = (k: string) => (e: any) => setV({ ...v, [k]: e.target.value });
    const kinds = [L("سيارة", "Car"), L("دراجة نارية", "Motorbike"), L("ستوتة", "Tuk-tuk"), L("بدون مركبة", "No vehicle")];
    return (
      <div className="stack">
        <h3>{L("مركبتك", "Your vehicle")}</h3>
        <div className="row wrap">{kinds.map((k) => <button key={k} className={`chip ${v.kind === k ? "on" : ""}`} onClick={() => setV({ ...v, kind: k })}>{k}</button>)}</div>
        {v.kind !== L("بدون مركبة", "No vehicle") && <div className="grid-2">
          <Field label={L("الشركة", "Make")}><input className="input" value={v.make} onChange={set("make")} placeholder={L("كيا", "Kia")} /></Field>
          <Field label={L("الطراز", "Model")}><input className="input" value={v.model} onChange={set("model")} placeholder={L("بونكو", "Bongo")} /></Field>
          <Field label={L("رقم اللوحة", "Plate")}><input className="input" value={v.plate} onChange={set("plate")} /></Field>
          <Field label={L("اللون", "Color")}><input className="input" value={v.color} onChange={set("color")} /></Field>
        </div>}
        <Button variant="primary" size="lg" block disabled={!v.kind} loading={busy} onClick={async () => {
          setBusy(true);
          try { setMe(await api.patch("/captain/me", { vehicle: { kind: v.kind, make: v.make || v.kind, model: v.model, plate: v.plate, color: v.color } })); onDone(); }
          catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("حفظ والمتابعة", "Save & continue")}</Button>
      </div>
    );
  }

function DocsStep({ onDone }: { onDone: () => void }) {
    const { me, refresh } = useCaptain(); const toast = useToast();
    const docs = useDocs();
    const docsDone = missingDocs(docs.required, me.documents).length === 0;
    const input = useRef<HTMLInputElement>(null);
    const selfieInput = useRef<HTMLInputElement>(null);
    const [kind, setKind] = useState("");
    const [busy, setBusy] = useState<string | null>(null);
    const upload = async (f: File) => {
      const fd = new FormData(); fd.append("file", f); fd.append("kind", kind); setBusy(kind);
      try { await api.upload("/captain/documents", fd); await refresh(); toast.success(L("تم الرفع", "Uploaded")); } catch (e: any) { toast.error(e.message); } finally { setBusy(null); }
    };
    return (
      <div className="stack">
        <h3>{L("المستمسكات", "Documents")}</h3>
        <p className="small muted">{L("صوّر كل مستمسك بوضوح. تبقى خاصة ولا يطّلع عليها إلا فريق مركار المخوّل.", "Photograph each document clearly. They stay private to authorised mrcar staff.")}</p>
        {docs.list.map(({ key: k, ar, en, required, selfie }) => {
          const d = me.documents.find((x: any) => x.kind === k);
          return (
            <div key={k} className="doc-row">
              <div className="icon-tile"><IdCard size={18} /></div>
              <div className="grow"><div className="small bold">{L(ar, en)}{!required && <span className="xs muted"> {L("(اختياري)", "(optional)")}</span>}</div>
                <div className="xs muted">{!d ? L("غير مرفوع", "Not uploaded") : d.status === "rejected" ? `${L("مرفوض", "Rejected")}${d.note ? ` — ${d.note}` : ""}` : d.status === "approved" ? L("مقبول", "Approved") : L("مرفوع — قيد المراجعة", "Uploaded — in review")}</div></div>
              <Button size="sm" variant={d && d.status !== "rejected" ? "secondary" : "primary"} loading={busy === k} disabled={!!busy}
                icon={d && d.status !== "rejected" ? <Check size={14} /> : <Upload size={14} />} onClick={() => { setKind(k); setTimeout(() => (selfie ? selfieInput : input).current?.click(), 0); }}>
                {d && d.status !== "rejected" ? L("إعادة", "Redo") : L("رفع", "Upload")}</Button>
            </div>
          );
        })}
        <input ref={input} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <input ref={selfieInput} type="file" accept="image/*" capture="user" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <Button variant="primary" size="lg" block disabled={!docsDone} onClick={onDone}>{L("إرسال للمراجعة", "Submit for review")}</Button>
      </div>
    );
  }
