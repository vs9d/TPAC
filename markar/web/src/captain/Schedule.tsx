import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, CalendarDays, Car, ChevronDown, Coffee, MapPin, Navigation, Phone, StickyNote } from "lucide-react";
import { useNow } from "../shared/hooks";
import { L, money, num, pick } from "../shared/i18n";
import { navUrl } from "../shared/map";
import { paymentLabel } from "../shared/status";
import { Badge, Empty, ErrorBox, Segmented, SkeletonCards } from "../shared/ui";
import { clock, countdown, dayName, dayNum, localDay, monthName } from "../shared/when";
import { api } from "./ctx";
import { useCaptain } from "./state";

type Item = { id: string; order_no: string; kind: "scheduled" | "on_demand"; status: string; starts_at: string; ends_at: string; scheduled_at: string | null;
  duration_min: number | null; address_text: string | null; lat: number; lng: number; notes: string | null; total: number; payment_method: string;
  vehicle_snapshot: any; created_at: string; service_name_ar: string; service_name_en: string; customer_name: string | null; customer_phone?: string | null };
type Resp = { from: string; days: number; hours: Record<string, string[][]>; buffer_min: number; items: Item[] };

const ACTIVE = ["accepted", "en_route", "arrived", "washing"];
const addDays = (day: string, n: number) => localDay(new Date(new Date(`${day}T12:00:00+03:00`).getTime() + n * 86400_000));
const dow = (day: string) => new Date(`${day}T12:00:00+03:00`).getUTCDay();
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+03:00`).getTime();

/** new (booked in the last 12h) / current / completed / booked. */
function stateOf(it: Item, now: number) {
  if (ACTIVE.includes(it.status)) return { key: "current", ar: "جاري الآن", en: "In progress", tone: "aqua" };
  if (["completed", "closed"].includes(it.status)) return { key: "done", ar: "مكتمل", en: "Completed", tone: "success" };
  if (it.status === "scheduled" && now - new Date(it.created_at).getTime() < 12 * 3600_000) return { key: "new", ar: "حجز جديد", en: "New booking", tone: "warning" };
  return { key: "booked", ar: "محجوز", en: "Booked", tone: "" };
}

function useSchedule() {
  const { scheduleVersion } = useCaptain();
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = localDay(new Date());
  useEffect(() => {
    let stop = false;
    const load = () => api.get(`/captain/schedule?from=${today}&days=7`).then((r) => { if (!stop) { setData(r); setError(null); } }).catch((e) => !stop && setError(e.message));
    void load();
    const t = setInterval(load, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [scheduleVersion, today]);
  return { data, error, today };
}

/** «جدولي»: the captain's bookings by day or week, with free gaps between them; refreshes live. */
export function CaptainSchedule() {
  const { data, error, today } = useSchedule();
  const now = useNow(30_000);
  const [view, setView] = useState<"day" | "week">("day");
  const [day, setDay] = useState(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const byDay = useMemo(() => {
    const m: Record<string, Item[]> = {};
    for (const it of data?.items ?? []) (m[localDay(new Date(it.starts_at))] ??= []).push(it);
    return m;
  }, [data]);

  return (
    <>
      <div className="topbar"><h1>{L("جدولي", "My schedule")}</h1><div className="grow" />
        <Segmented value={view} onChange={setView} options={[{ value: "day", label: L("يومي", "Day") }, { value: "week", label: L("أسبوعي", "Week") }]} /></div>
      <main className="app-main stack">
        {error && !data && <ErrorBox message={error} />}
        {!data ? <SkeletonCards n={4} /> : view === "week" ? (
          <div className="stack-sm">
            {days.map((d) => {
              const list = byDay[d] ?? [];
              const hours = data.hours?.[String(dow(d))] ?? [];
              return (
                <button key={d} className="card tap week-row" onClick={() => { setDay(d); setView("day"); }}>
                  <div className="date-tile"><span className="xs">{dayName(d)}</span><b className="num">{dayNum(d)}</b><span className="xs">{monthName(d)}</span></div>
                  <div className="grow" style={{ minWidth: 0, textAlign: "start" }}>
                    <div className="bold">{list.length ? L(`${num(list.length)} حجز`, `${list.length} bookings`) : L("لا توجد حجوزات", "No bookings")}</div>
                    <div className="xs muted">{hours.length ? <span className="num" dir="ltr">{hours.map((h) => h.join("–")).join(", ")}</span> : L("يوم عطلة", "Day off")}</div>
                    {list.length > 0 && <div className="week-chips">{list.map((it) => <span key={it.id} className={`wchip s-${stateOf(it, now).key}`}>{clock(it.starts_at)}</span>)}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className="day-strip">
              {days.map((d) => (
                <button key={d} className={`day ${d === day ? "on" : ""}`} onClick={() => setDay(d)}>
                  <span className="xs">{dayName(d)}</span><b className="num">{dayNum(d)}</b>
                  <span className="xs">{byDay[d]?.length ? L(`${num(byDay[d].length)} حجز`, `${byDay[d].length}`) : monthName(d)}</span>
                </button>
              ))}
            </div>
            <DayTimeline day={day} items={byDay[day] ?? []} hours={data.hours?.[String(dow(day))] ?? []} now={now} />
          </>
        )}
      </main>
    </>
  );
}

function DayTimeline({ day, items, hours, now }: { day: string; items: Item[]; hours: string[][]; now: number }) {
  if (!hours.length && !items.length) return <Empty icon={<Coffee size={26} />} title={L("يوم عطلة", "Day off")} text={L("لا توجد ساعات عمل في هذا اليوم", "No working hours on this day")} />;
  // Work hours minus bookings = free gaps (only the future part of today).
  const rows: ({ t: "item"; it: Item } | { t: "gap"; from: number; to: number })[] = [];
  const sorted = [...items].sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at));
  for (const [f, t] of hours) {
    let cur = Math.max(at(day, f), now);
    const end = at(day, t);
    for (const it of sorted) {
      const s = +new Date(it.starts_at), e = +new Date(it.ends_at);
      if (e <= cur || s >= end) continue;
      if (s - cur >= 30 * 60_000) rows.push({ t: "gap", from: cur, to: s });
      cur = Math.max(cur, e);
    }
    if (end - cur >= 30 * 60_000) rows.push({ t: "gap", from: cur, to: end });
  }
  for (const it of sorted) rows.push({ t: "item", it });
  rows.sort((a, b) => (a.t === "item" ? +new Date(a.it.starts_at) : a.from) - (b.t === "item" ? +new Date(b.it.starts_at) : b.from));
  return (
    <div className="timeline">
      {hours.length > 0 && <div className="xs muted" style={{ marginBottom: 6 }}>{L("ساعات العمل", "Working hours")}: <span className="num" dir="ltr">{hours.map((h) => h.join("–")).join(", ")}</span></div>}
      {!items.length && <div className="card flat small muted center">{L("لا توجد حجوزات بعد — الأوقات كلها متاحة", "No bookings yet — all times are free")}</div>}
      {rows.map((r, i) => r.t === "gap"
        ? <div key={`g${i}`} className="gap-row"><span className="num">{clock(new Date(r.from).toISOString())} – {clock(new Date(r.to).toISOString())}</span><span>{L("وقت فارغ", "Free")}</span></div>
        : <BookingCard key={r.it.id} it={r.it} now={now} />)}
    </div>
  );
}

function BookingCard({ it, now }: { it: Item; now: number }) {
  const [open, setOpen] = useState(false);
  const st = stateOf(it, now);
  const v = it.vehicle_snapshot ?? {};
  return (
    <div className={`card bk-item s-${st.key}`}>
      <button className="row bk-head" onClick={() => setOpen(!open)}>
        <div className="bk-time"><b className="num">{clock(it.starts_at)}</b><span className="xs num">{clock(it.ends_at)}</span></div>
        <div className="grow" style={{ minWidth: 0, textAlign: "start" }}>
          <div className="row" style={{ gap: 6 }}><b className="small">{pick(it, "service_name")}</b><Badge tone={st.tone}>{L(st.ar, st.en)}</Badge></div>
          <div className="xs muted ellipsis">{it.customer_name || L("زبون", "Customer")} • {v.make ?? ""} {v.model ?? ""}</div>
          <div className="xs muted ellipsis"><MapPin size={11} /> {it.address_text || L("موقع على الخريطة", "Pinned location")}</div>
        </div>
        <ChevronDown size={18} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
      </button>
      {open && (
        <div className="bk-more">
          <dl className="kv">
            <dt>{L("رقم الطلب", "Order")}</dt><dd className="num">{it.order_no}</dd>
            <dt>{L("الوقت", "Time")}</dt><dd className="num">{clock(it.starts_at)} – {clock(it.ends_at)}{it.status === "scheduled" ? ` (${countdown(it.starts_at, now)})` : ""}</dd>
            <dt><Car size={13} /> {L("السيارة", "Car")}</dt><dd>{v.make} {v.model} {v.color ? `• ${v.color}` : ""} {v.plate ? `• ${v.plate}` : ""}</dd>
            <dt>{L("الدفع", "Payment")}</dt><dd>{paymentLabel(it.payment_method)} • {money(it.total)}</dd>
            {it.notes && <><dt><StickyNote size={13} /> {L("ملاحظة", "Note")}</dt><dd>{it.notes}</dd></>}
          </dl>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <a className="btn sm primary grow" href={navUrl(it.lat, it.lng)} target="_blank" rel="noreferrer"><Navigation size={14} />{L("موقع الزبون", "Customer location")}</a>
            {it.customer_phone && <a className="btn sm secondary" href={`tel:${it.customer_phone}`}><Phone size={14} /></a>}
          </div>
          {it.status === "scheduled" && <div className="xs muted" style={{ marginTop: 8 }}>{L("يتحول الحجز إلى طلب نشط قبل موعده بقليل وتصلك تنبيهة.", "The booking becomes your active job shortly before its time and you'll get an alert.")}</div>}
        </div>
      )}
    </div>
  );
}

/** Work screen teaser: the next booked appointment. */
export function NextBooking() {
  const { data } = useSchedule();
  const now = useNow(30_000);
  const next = data?.items.find((it) => it.status === "scheduled" && +new Date(it.starts_at) > now);
  const todayCount = (data?.items ?? []).filter((it) => localDay(new Date(it.starts_at)) === localDay(new Date()) && it.status !== "cancelled").length;
  if (!data || (!next && !todayCount)) return null;
  return (
    <Link to="/schedule" className="card tap ink rise next-bk">
      {next ? <div className="date-tile" style={{ background: "rgba(255,255,255,.1)" }}><span className="xs">{dayName(localDay(new Date(next.starts_at)))}</span><b className="num" style={{ fontSize: 14, whiteSpace: "nowrap" }}>{clock(next.starts_at)}</b></div>
        : <div className="dot-ic tone-sun"><CalendarDays size={20} /></div>}
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="xs" style={{ opacity: .7 }}>{next ? L("حجزك القادم", "Your next booking") : L("جدول اليوم", "Today's schedule")}</div>
        {next ? <><div className="bold">{pick(next, "service_name")} • {next.customer_name || L("زبون", "Customer")}</div>
          <div className="xs" style={{ opacity: .75 }}><CalendarClock size={11} /> {countdown(next.starts_at, now)} • {next.address_text || L("موقع على الخريطة", "Pinned location")}</div></>
          : <div className="bold">{L(`${num(todayCount)} حجز اليوم`, `${todayCount} bookings today`)}</div>}
      </div>
      <span className="small" style={{ color: "var(--sun-500)" }}>{L("جدولي", "Schedule")}</span>
    </Link>
  );
}
