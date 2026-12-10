import { useEffect, useMemo, useState } from "react";
import { CalendarClock, Moon, Sun, Sunrise, Zap } from "lucide-react";
import { L, locale } from "../shared/i18n";
import { Button, ErrorBox, Sheet, Skeleton, useToast } from "../shared/ui";
import { api } from "./ctx";

type Slot = { start: string; time: string };
type SlotsResp = { enabled: boolean; days: string[]; date?: string; slots: Slot[]; minutes?: number; message?: string };

const TZ = "Asia/Baghdad";
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale() === "ar" ? "ar-IQ" : "en-GB", { timeZone: TZ, ...o });
const localDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** «اليوم» / «غداً» / weekday for a YYYY-MM-DD in Baghdad. */
export function dayName(day: string) {
  const today = localDay(new Date());
  const tomorrow = localDay(new Date(Date.now() + 86400_000));
  if (day === today) return L("اليوم", "Today");
  if (day === tomorrow) return L("غداً", "Tomorrow");
  return fmt({ weekday: "long" }).format(new Date(`${day}T12:00:00+03:00`));
}
export const dayNum = (day: string) => fmt({ day: "numeric" }).format(new Date(`${day}T12:00:00+03:00`));
export const monthName = (day: string) => fmt({ month: "short" }).format(new Date(`${day}T12:00:00+03:00`));
export const clock = (iso: string) => fmt({ hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** "الخميس 12 كانون الأول • 10:00 ص" */
export function slotLabel(iso: string) {
  const day = localDay(new Date(iso));
  return `${dayName(day)} ${fmt({ day: "numeric", month: "long" }).format(new Date(iso))} • ${clock(iso)}`;
}

/** Time until an appointment, in words ("بعد 3 ساعات"). */
export function countdown(iso: string, now = Date.now()) {
  const m = Math.round((new Date(iso).getTime() - now) / 60000);
  if (m <= 0) return L("الآن", "now");
  if (m < 60) return L(`بعد ${m} دقيقة`, `in ${m} min`);
  const h = Math.round(m / 60);
  if (h < 24) return L(`بعد ${h} ساعة`, `in ${h} h`);
  const d = Math.round(h / 24);
  return L(d === 1 ? "بعد يوم" : `بعد ${d} أيام`, d === 1 ? "in 1 day" : `in ${d} days`);
}

const PERIODS: { key: string; ar: string; en: string; icon: React.ReactNode; test: (h: number) => boolean }[] = [
  { key: "am", ar: "صباحاً", en: "Morning", icon: <Sunrise size={15} />, test: (h) => h < 12 },
  { key: "noon", ar: "الظهر والعصر", en: "Afternoon", icon: <Sun size={15} />, test: (h) => h >= 12 && h < 17 },
  { key: "pm", ar: "مساءً", en: "Evening", icon: <Moon size={15} />, test: (h) => h >= 17 },
];

/**
 * Day strip + free start times. Only times with a free captain are listed (the server hides full ones),
 * so whatever the customer taps can be booked — the final check still happens on confirm.
 */
export function SlotPicker({ lat, lng, serviceId, addonIds, value, onChange, excludeOrder }: {
  lat: number; lng: number; serviceId: number; addonIds: number[]; value: string | null; onChange: (iso: string | null) => void; excludeOrder?: string;
}) {
  const [day, setDay] = useState<string | null>(value ? localDay(new Date(value)) : null);
  const [data, setData] = useState<SlotsResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    setLoading(true); setErr(null);
    const qs = new URLSearchParams({ lat: String(lat), lng: String(lng), serviceId: String(serviceId), addonIds: addonIds.join(","), ...(day ? { date: day } : {}),
      ...(excludeOrder ? { excludeOrder } : {}) });
    api.get(`/customer/slots?${qs}`).then((r: SlotsResp) => { setData(r); if (!day && r.date) setDay(r.date); })
      .catch((e) => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [day, lat, lng, serviceId, addonIds.join(",")]);
  // A chosen time that vanished (someone took the last captain) is cleared.
  useEffect(() => { if (value && data?.date === localDay(new Date(value)) && !data.slots.some((s) => s.start === value)) onChange(null); }, [data]);

  const groups = useMemo(() => PERIODS.map((p) => ({ ...p, slots: (data?.slots ?? []).filter((s) => p.test(Number(s.time.slice(0, 2)))) })).filter((g) => g.slots.length), [data]);
  if (err) return <ErrorBox message={err} onRetry={load} />;
  if (data && !data.enabled) return <div className="card flat small muted center">{L("الحجز المسبق غير متاح حالياً", "Booking ahead isn't available right now")}</div>;
  return (
    <div className="stack">
      <div className="day-strip" role="listbox" aria-label={L("اختر اليوم", "Choose a day")}>
        {!data ? [1, 2, 3, 4, 5].map((i) => <Skeleton key={i} w={64} h={78} r={20} />) : data.days.map((d) => (
          <button key={d} role="option" aria-selected={d === day} className={`day ${d === day ? "on" : ""}`} onClick={() => { setDay(d); }}>
            <span className="dn">{dayName(d)}</span><b className="num">{dayNum(d)}</b><span className="mn">{monthName(d)}</span>
          </button>))}
      </div>
      {loading && !data?.slots?.length ? <div className="slot-grid">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <Skeleton key={i} h={46} r={14} />)}</div>
        : !groups.length ? <div className="card flat center stack-sm" style={{ padding: 22 }}>
            <CalendarClock size={26} style={{ margin: "0 auto", opacity: .5 }} />
            <b>{L("لا توجد أوقات متاحة في هذا اليوم", "No free times on this day")}</b>
            <span className="xs muted">{data?.message ?? L("جرّب يوماً آخر — كل الكباتن محجوزون", "Try another day — all captains are booked")}</span>
          </div>
        : groups.map((g) => (
          <div key={g.key} className="stack-sm rise">
            <div className="row xs muted" style={{ gap: 6 }}>{g.icon}{L(g.ar, g.en)}</div>
            <div className="slot-grid">
              {g.slots.map((s) => <button key={s.start} className={`slot ${value === s.start ? "on" : ""}`} onClick={() => onChange(s.start)}><span className="num">{clock(s.start)}</span></button>)}
            </div>
          </div>
        ))}
    </div>
  );
}

/** Step in the order flow: now, or a time later. */
export function WhenStep({ spot, serviceId, addonIds, when, setWhen, onNext, preferLater }: any) {
  const [mode, setMode] = useState<"now" | "later">(when || preferLater ? "later" : "now");
  return (
    <div className="stack">
      <div className="grid-2">
        <button className={`tile when ${mode === "now" ? "on" : ""}`} onClick={() => { setMode("now"); setWhen(null); }}>
          <div className="dot-ic tone-sun"><Zap size={22} /></div>
          <b>{L("الآن", "Now")}</b><span className="xs muted">{L("أقرب كابتن يصلك خلال دقائق", "The nearest captain comes in minutes")}</span>
        </button>
        <button className={`tile when ${mode === "later" ? "on" : ""}`} onClick={() => setMode("later")}>
          <div className="dot-ic tone-sky"><CalendarClock size={22} /></div>
          <b>{L("موعد لاحق", "Book a time")}</b><span className="xs muted">{L("اختر اليوم والساعة المناسبة لك", "Pick the day and hour that suit you")}</span>
        </button>
      </div>
      {mode === "later" && <SlotPicker lat={spot.lat} lng={spot.lng} serviceId={serviceId} addonIds={addonIds} value={when} onChange={setWhen} />}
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
        <SlotPicker lat={order.lat} lng={order.lng} serviceId={order.service_id} addonIds={order.addon_ids ?? []} value={when} onChange={setWhen} excludeOrder={order.id} />
        <Button variant="primary" size="lg" block loading={busy} disabled={!when || when === order.scheduled_at} onClick={async () => {
          setBusy(true);
          try { const o = await api.post(`/customer/orders/${order.id}/reschedule`, { scheduledAt: when }); toast.success(L("تم تعديل موعدك", "Your time was changed")); onDone(o); }
          catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{when ? L(`تأكيد ${slotLabel(when)}`, `Confirm ${slotLabel(when)}`) : L("اختر موعداً جديداً", "Pick a new time")}</Button>
      </div>}
    </Sheet>
  );
}
