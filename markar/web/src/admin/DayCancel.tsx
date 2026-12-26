import { useState } from "react";
import { Phone } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { L, num, pick } from "../shared/i18n";
import { StatusBadge } from "../shared/status";
import { Badge, Button, ErrorBox, Field, Sheet, SkeletonCards, Switch, useConfirm, useToast } from "../shared/ui";
import { clock, fmt } from "../shared/when";
import { api, useAdmin } from "./ctx";

/** Calls off all of one day's bookings and sends each customer one apology with their own discount code. */
const TITLE = "نعتذر منك 🙏 انلغى حجزك";
const BODY = "انلغى حجزك ليوم {day} بسبب ظروف قاهرة خارج عن إرادتنا. تگدر تحجز بغير يوم، وإلك خصم {discount}% هدية اعتذار من عدنا. كودك {code} وصالح لحد {until}.";
const BODY_PLAIN = "انلغى حجزك ليوم {day} بسبب ظروف قاهرة خارج عن إرادتنا. تگدر تحجز بغير يوم، ونعتذر منك.";
const dayText = (d: string) => fmt({ weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00+03:00`));

export function DayCancelSheet({ open, date, zones, onClose, onDone }: { open: boolean; date: string; zones: any[]; onClose: () => void; onDone: () => void }) {
  return <Sheet open={open} onClose={onClose} wide title={L("إلغاء حجوزات يوم والاعتذار", "Call off a day and apologise")}>{open && <Body date={date} zones={zones} onClose={onClose} onDone={onDone} />}</Sheet>;
}

function Body({ date, zones, onClose, onDone }: { date: string; zones: any[]; onClose: () => void; onDone: () => void }) {
  const { can } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const gifts = can("catalog.manage");
  const [f, setF] = useState({ day: date, zone: "", included: true, closeDay: true, discount: gifts ? 50 : 0, max: "", days: 30, title: TITLE, body: "" });
  const set = (x: Partial<typeof f>) => setF({ ...f, ...x });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null);
  const { data, error, loading, reload } = useLoad<any>(api, `/admin/day-cancel?date=${f.day}${f.zone ? `&zone=${f.zone}` : ""}`, [f.day, f.zone]);
  // Until the text is edited it follows the discount.
  const body = f.body || (f.discount > 0 ? BODY : BODY_PLAIN);
  const until = new Date(Date.now() + f.days * 86400_000);
  const sample = body.replaceAll("{day}", dayText(f.day)).replaceAll("{discount}", String(f.discount)).replaceAll("{code}", f.discount > 0 ? "S7K2M9Q" : "")
    .replaceAll("{until}", fmt({ day: "numeric", month: "long" }).format(until));

  if (done) return (
    <div className="stack">
      <div className="card flat"><b>{L(`انلغى ${num(done.cancelled)} حجز، وانرسلت الرسالة لـ ${num(done.customers)} زبون`, `${num(done.cancelled)} bookings cancelled, ${num(done.customers)} customers messaged`)}</b>
        {done.codes > 0 && <div className="small muted">{L(`كل زبون صار عنده كود خصم خاص بيه (${num(done.codes)})`, `${num(done.codes)} personal codes created`)}</div>}</div>
      {done.failed.length > 0 && <div className="card" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}><span className="small">{L("ما انلغت، راجعها وحدها: ", "Not cancelled, check them: ")}<b dir="ltr">{done.failed.join("، ")}</b></span></div>}
      {done.unreachable.length > 0 && <div className="card">
        <b>{L("اتصل بهؤلاء", "Call these customers")}</b>
        <div className="xs muted" style={{ margin: "4px 0 10px" }}>{L("ما مفعّلين إشعارات التطبيق، وما يشوفون الرسالة إلا إذا فتحوه.", "Notifications are off for them; they only see the message on opening the app.")}</div>
        <div className="stack-sm">{done.unreachable.map((p: any) => <a key={p.id} className="row late-row" href={`tel:${p.phone}`}><Phone size={16} /><span className="grow small bold">{p.name || "—"}</span><span className="num small" dir="ltr">{p.phone}</span></a>)}</div>
      </div>}
      <Button variant="primary" onClick={onClose}>{L("تمام", "Done")}</Button>
    </div>
  );

  const open: any[] = data?.open ?? [], before: any[] = data?.cancelled ?? [];
  const people = new Set([...open, ...(f.included ? before : [])].map((o) => o.user_id));
  const silent = new Set([...open, ...(f.included ? before : [])].filter((o) => !o.reach).map((o) => o.user_id)).size;
  return (
    <div className="stack">
      <div className="grid-2">
        <Field label={L("اليوم", "Day")}><input className="input ltr" type="date" value={f.day} onChange={(e) => e.target.value && set({ day: e.target.value })} /></Field>
        <Field label={L("المنطقة", "Zone")}><select className="input" value={f.zone} onChange={(e) => set({ zone: e.target.value })}>
          <option value="">{L("كل المناطق", "All zones")}</option>{zones.map((z) => <option key={z.id} value={z.id}>{pick(z, "name")}</option>)}</select></Field>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={1} h={90} /> : (
        <div className="card flat" style={{ opacity: loading ? .5 : 1 }}>
          <b>{open.length ? L(`${num(open.length)} حجز راح ينلغي`, `${num(open.length)} bookings will be cancelled`) : L("ماكو حجوزات مفتوحة بهذا اليوم", "No open bookings on this day")}</b>
          <div className="small muted">{dayText(f.day)}{people.size ? ` • ${L(`الرسالة توصل لـ ${num(people.size)} زبون`, `${num(people.size)} customers get the message`)}` : ""}</div>
          {open.length > 0 && <div className="day-list">{open.map((o) => <div key={o.id} className="row small"><span className="num" dir="ltr">{clock(o.scheduled_at)}</span><span className="grow">{o.customer_name || o.customer_phone} • {pick(o, "service_name")}</span><StatusBadge status={o.status} /></div>)}</div>}
          {silent > 0 && <div className="xs" style={{ color: "var(--danger)", marginTop: 8 }}>{L(`${num(silent)} زبون ما مفعّل الإشعارات. بعد الإرسال نطلعلك أرقامهم حتى تتصل بيهم.`, `${num(silent)} customers have notifications off. You get their numbers after sending.`)}</div>}
          {data.underway.length > 0 && <div className="xs muted" style={{ marginTop: 6 }}>{L(`${num(data.underway.length)} غسلة الكابتن واصل بيها، وما راح تنلغي.`, `${num(data.underway.length)} washes already underway stay as they are.`)}</div>}
        </div>
      )}
      {before.length > 0 && <label className="row"><span className="grow small">{L(`ارسلها هم للزبائن اللي ألغيتوا حجوزاتهم قبل (${num(before.length)})`, `Also message customers whose bookings you already cancelled (${num(before.length)})`)}</span><Switch on={f.included} onChange={(v) => set({ included: v })} /></label>}
      <label className="row"><span className="grow small">{L("وقف الحجز بهذا اليوم حتى محد يحجز من جديد", "Close this day so nobody books it again")}</span><Switch on={f.closeDay} onChange={(v) => set({ closeDay: v })} /></label>
      {gifts && <div className="grid-3">
        <Field label={L("خصم الهدية %", "Gift discount %")} hint={L("0 = بدون خصم", "0 = none")}><input className="input ltr num" type="number" min={0} max={100} value={f.discount} onChange={(e) => set({ discount: Math.max(0, Math.min(100, Math.trunc(Number(e.target.value) || 0))) })} /></Field>
        <Field label={L("صالح (يوم)", "Valid (days)")}><input className="input ltr num" type="number" min={1} max={365} value={f.days} onChange={(e) => set({ days: Math.max(1, Math.min(365, Math.trunc(Number(e.target.value) || 1))) })} /></Field>
        <Field label={L("أعلى خصم (د.ع)", "Max discount (IQD)")} hint={L("فارغ = بدون حد", "Empty = no limit")}><input className="input ltr num" type="number" min={250} value={f.max} onChange={(e) => set({ max: e.target.value })} /></Field>
      </div>}
      <Field label={L("عنوان الرسالة", "Title")}><input className="input" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
      <Field label={L("نص الرسالة", "Message")} hint={L("{day} اليوم، {discount} الخصم، {code} كود الزبون، {until} تاريخ الانتهاء", "{day}, {discount}, {code} and {until} are filled in for each customer")}>
        <textarea className="input" rows={4} maxLength={480} value={body} onChange={(e) => set({ body: e.target.value })} /></Field>
      <div className="card flat push-sample"><Badge>{L("هيج توصل للزبون", "What the customer sees")}</Badge><b>{f.title.replaceAll("{day}", dayText(f.day))}</b><div className="small">{sample}</div>
        <div className="xs muted">{L("إذا دافع، ينضاف سطر إن مبلغه رجع لمحفظته. وإذا داس على الإشعار، يفتحله الحجز والكود جاهز.", "Paid customers also read that their money is back in the wallet. Tapping it opens booking with the code applied.")}</div></div>
      <Button variant="danger" loading={busy} disabled={!people.size || f.title.trim().length < 2 || body.trim().length < 5} onClick={async () => {
        const ok = await confirm.ask({ title: open.length ? L(`تلغي ${num(open.length)} حجز؟`, `Cancel ${num(open.length)} bookings?`) : L("ترسل الاعتذار؟", "Send the apology?"), danger: true, confirm: L("إي، نفّذ", "Yes, do it"),
          text: L(`${dayText(f.day)} — توصل الرسالة لـ ${num(people.size)} زبون${f.discount ? ` ويا خصم ${f.discount}%` : ""}. الإلغاء ما يتراجع عنه.`, `${dayText(f.day)}: ${num(people.size)} customers are messaged${f.discount ? ` with ${f.discount}% off` : ""}. This can't be undone.`) });
        if (!ok) return;
        setBusy(true);
        try {
          setDone(await api.post("/admin/day-cancel", { date: f.day, zoneId: f.zone ? Number(f.zone) : null, includeCancelled: f.included, closeDay: f.closeDay, discount: f.discount,
            maxDiscount: f.discount > 0 && Number(f.max) > 0 ? Number(f.max) : null, validDays: f.days, title: f.title.trim(), body: body.replaceAll("{discount}", String(f.discount)).trim() }));
          onDone();
        } catch (e: any) { toast.error(e.message); void reload(); } finally { setBusy(false); }
      }}>{open.length ? L("إلغاء الحجوزات وإرسال الاعتذار", "Cancel bookings and send") : L("إرسال الاعتذار", "Send apology")}</Button>
      {confirm.node}
    </div>
  );
}
