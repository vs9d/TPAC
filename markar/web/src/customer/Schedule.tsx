import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, CalendarClock, Moon, Sun, Sunrise, Zap } from "lucide-react";
import { L, locale } from "../shared/i18n";
import { Button, ErrorBox, Sheet, Skeleton, useToast } from "../shared/ui";
import { api, instantMessage, instantOff, useData } from "./ctx";

type Slot = { start: string; time: string; why?: "full" | "closed" };
type SlotsResp = { enabled: boolean; days: string[]; closedDays?: string[]; fullDays?: string[]; nearest?: string | null; taken?: Slot[]; date?: string; slots: Slot[]; minutes?: number; message?: string };

import * as W from "../shared/when";
const { clock, dayName, dayNum, localDay, monthName } = W;
export { clock, countdown, dayName, dayNum, localDay, monthName, slotLabel } from "../shared/when";
const { slotLabel, countdown } = W;

const PERIODS: { key: string; ar: string; en: string; icon: React.ReactNode; test: (h: number) => boolean }[] = [
  { key: "am", ar: "صباحاً", en: "Morning", icon: <Sunrise size={15} />, test: (h) => h < 12 },
  { key: "noon", ar: "الظهر والعصر", en: "Afternoon", icon: <Sun size={15} />, test: (h) => h >= 12 && h < 17 },
  { key: "pm", ar: "مساءً", en: "Evening", icon: <Moon size={15} />, test: (h) => h >= 17 },
];

/**
 * Day strip + start times. Full and closed times (and closed days) stay in their place in grey and can't be tapped;
 * the rest have a free captain — the final check still happens on confirm.
 */
export function SlotPicker({ lat, lng, serviceId, addonIds, value, onChange, excludeOrder, captains = 1, initialDay }: {
  lat: number; lng: number; serviceId: number; addonIds: number[]; value: string | null; onChange: (iso: string | null) => void; excludeOrder?: string; captains?: number; initialDay?: string | null;
}) {
  const [day, setDay] = useState<string | null>(value ? localDay(new Date(value)) : initialDay ?? null);
  const [data, setData] = useState<SlotsResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    setLoading(true); setErr(null);
    const qs = new URLSearchParams({ lat: String(lat), lng: String(lng), serviceId: String(serviceId), addonIds: addonIds.join(","), ...(day ? { date: day } : {}),
      ...(excludeOrder ? { excludeOrder } : {}), ...(captains > 1 ? { captains: String(captains) } : {}) });
    api.get(`/customer/slots?${qs}`).then((r: SlotsResp) => { setData(r); if (!day && r.date) setDay(r.date); })
      .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [day, lat, lng, serviceId, addonIds.join(","), captains]);
  // A chosen time that vanished (someone took the last captain) is cleared.
  useEffect(() => { if (value && data?.date === localDay(new Date(value)) && !data.slots.some((s) => s.start === value)) onChange(null); }, [data]);

  const groups = useMemo(() => PERIODS.map((p) => ({ ...p, slots: [...(data?.slots ?? []), ...(data?.taken ?? [])].sort((a, b) => a.start.localeCompare(b.start)).filter((s) => p.test(Number(s.time.slice(0, 2)))) })).filter((g) => g.slots.length), [data]);
  if (err) return <ErrorBox message={err} onRetry={load} />;
  if (data && !data.enabled) return <div className="card flat small muted center">{L("الحجز المسبق غير متاح حالياً", "Booking ahead isn't available right now")}</div>;
  return (
    <div className="stack">
      <div className="day-strip" role="listbox" aria-label={L("اختر اليوم", "Choose a day")}>
        {!data ? [1, 2, 3, 4, 5].map((i) => <Skeleton key={i} w={64} h={78} r={20} />) : [...data.days, ...(data.closedDays ?? [])].sort().map((d) => {
          const shut = !!data.closedDays?.includes(d), full = !!data.fullDays?.includes(d);
          return (
          <button key={d} role="option" aria-selected={d === day} disabled={shut} className={`day ${full ? "full" : ""} ${d === day ? "on" : ""}`} onClick={() => { setDay(d); }}>
            <span className="dn">{dayName(d)}</span><b className="num">{dayNum(d)}</b><span className="mn">{shut ? L("مغلق", "Closed") : full ? L("ممتلئ", "Full") : monthName(d)}</span>
          </button>); })}
      </div>
      {!loading && data?.nearest && !value && (!data.slots.length || !!data.taken?.length) && (
        <button className="near-slot rise" onClick={() => { setDay(localDay(new Date(data.nearest!))); onChange(data.nearest!); }}>
          <span className="dot-ic tone-sun"><CalendarCheck size={20} /></span>
          <span className="grow"><span className="xs muted">{data.slots.length ? L("أقرب موعد فارغ", "Nearest free time") : L("هذا اليوم ممتلئ، وأقرب موعد فارغ", "This day is full. Nearest free time")}</span><b>{slotLabel(data.nearest)}</b></span>
          <span className="near-go">{L("اختاره", "Choose")}</span>
        </button>)}
      {loading && !data?.slots?.length ? <div className="slot-grid">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <Skeleton key={i} h={46} r={14} />)}</div>
        : !groups.length ? <div className="card flat center stack-sm" style={{ padding: 22 }}>
            <CalendarClock size={26} style={{ margin: "0 auto", opacity: .5 }} />
            <b>{L("لا توجد أوقات متاحة في هذا اليوم", "No free times on this day")}</b>
            <span className="xs muted">{data?.message ?? L("جرّب يوماً آخر — كل الكباتن محجوزون", "Try another day — all captains are booked")}</span>
          </div>
        : <>
          {!data?.slots.length && <div className="card flat small center">{L("كل مواعيد هذا اليوم ممتلئة أو مغلقة، جرّب يوم ثاني", "Every time on this day is full or closed, try another day")}</div>}
          {groups.map((g) => (
          <div key={g.key} className="stack-sm rise">
            <div className="row xs muted" style={{ gap: 6 }}>{g.icon}{L(g.ar, g.en)}</div>
            <div className="slot-grid">
              {g.slots.map((s) => <button key={s.start} disabled={!!s.why} className={`slot ${value === s.start && !s.why ? "on" : ""}`} onClick={() => onChange(s.start)}>
                <span className="num">{clock(s.start)}</span>{s.why && <span className="slot-why">{s.why === "full" ? L("ممتلئ", "Full") : L("مغلق", "Closed")}</span>}</button>)}
            </div>
          </div>
        ))}</>}
    </div>
  );
}

/** Step in the order flow: now, or a time later. */
export function WhenStep({ spot, serviceId, addonIds, when, setWhen, onNext, preferLater, preferDay, captains = 1 }: any) {
  const { config } = useData();
  const off = instantOff(config);
  const [mode, setMode] = useState<"now" | "later">(when || preferLater || off ? "later" : "now");
  return (
    <div className="stack">
      <div className="grid-2">
        <button className={`tile when ${mode === "now" ? "on" : ""}`} disabled={off} style={off ? { opacity: 0.55 } : undefined} onClick={() => { setMode("now"); setWhen(null); }}>
          <div className="dot-ic tone-sun"><Zap size={22} /></div>
          <b>{L("الآن", "Now")}</b><span className="xs muted">{off ? instantMessage(config, L) : L("أقرب كابتن يصلك خلال دقائق", "The nearest captain comes in minutes")}</span>
        </button>
        <button className={`tile when ${mode === "later" ? "on" : ""}`} onClick={() => setMode("later")}>
          <div className="dot-ic tone-sky"><CalendarClock size={22} /></div>
          <b>{L("موعد لاحق", "Book a time")}</b><span className="xs muted">{L("اختر اليوم والساعة المناسبة لك", "Pick the day and hour that suit you")}</span>
        </button>
      </div>
      {mode === "later" && <SlotPicker lat={spot.lat} lng={spot.lng} serviceId={serviceId} addonIds={addonIds} value={when} onChange={setWhen} captains={captains} initialDay={preferDay} />}
      {mode === "later" && when && <div className="card flat row rise" style={{ background: "var(--sun-50)", borderColor: "transparent" }}>
        <CalendarClock size={18} /><span className="small grow">{L("موعدك", "Your time")}: <b>{slotLabel(when)}</b></span></div>}
      <Button variant="primary" size="lg" block disabled={mode === "later" && !when} onClick={onNext}>{L("التالي", "Next")}</Button>
    </div>
  );
}

/** Move an appointment (same captain kept when they're free then). */
export function RescheduleSheet({ open, onClose, order, onDone }: { open: boolean; onClose: () => void; order: any; onDone: (o: any) => void }) {
  const [when, setWhen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (open) setWhen(null); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={L("تعديل الموعد", "Change time")}>
      {open && <div className="stack">
        <div className="xs muted">{L("الموعد الحالي", "Current time")}: <b>{slotLabel(order.scheduled_at)}</b></div>
        <SlotPicker lat={order.lat} lng={order.lng} serviceId={order.service_id} addonIds={order.addon_ids ?? []} value={when} onChange={setWhen} excludeOrder={order.id} captains={order.captains_needed ?? 1} />
        <Button variant="primary" size="lg" block loading={busy} disabled={!when || when === order.scheduled_at} onClick={async () => {
          setBusy(true);
          try { const o = await api.post(`/customer/orders/${order.id}/reschedule`, { scheduledAt: when }); toast.success(L("تم تعديل موعدك", "Your time was changed")); onDone(o); }
          catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{when ? L(`تأكيد ${slotLabel(when)}`, `Confirm ${slotLabel(when)}`) : L("اختر موعداً جديداً", "Pick a new time")}</Button>
      </div>}
    </Sheet>
  );
}
