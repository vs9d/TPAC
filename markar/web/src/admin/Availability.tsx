import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Ban, CalendarClock, CalendarX, CheckCircle2, Clock, MapPin, Megaphone, Trash2, Users } from "lucide-react";
import { useInterval, useLoad } from "../shared/hooks";
import { L, num, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { Avatar, Badge, Button, ErrorBox, Field, Sheet, SkeletonCards, useConfirm, useToast } from "../shared/ui";
import { clock, dayName, dayNum, localDay, monthName } from "../shared/when";
import { api, sock, useAdmin } from "./ctx";
import { DayCancelSheet } from "./DayCancel";
import { PageHead } from "./kit";

const addDays = (day: string, n: number) => localDay(new Date(new Date(`${day}T12:00:00+03:00`).getTime() + n * 86400_000));
const STATE: Record<string, [string, string, string]> = { available: ["متاح", "Available", "success"], busy: ["مشغول", "Busy", "warning"], offline: ["غير متصل", "Offline", ""] };
const LATE: Record<string, [string, string]> = { not_started: ["لم يبدأ الحجز بموعده", "Booking not started"], not_moving: ["الكابتن لم يتحرك", "Captain not moving"],
  unassigned: ["بدون كابتن", "No captain"], slow: ["متأخر", "Running late"] };

/** Captain availability and booking capacity: per-hour free captains, each captain's day, closures, zone staffing, late orders. */
export function Availability() {
  const { can, me } = useAdmin();
  const today = localDay(new Date());
  const [date, setDate] = useState(today);
  const [zone, setZone] = useState<string>("");
  const board = useLoad<any>(api, `/admin/availability?date=${date}${zone ? `&zone=${zone}` : ""}`, [date, zone]);
  const late = useLoad<any[]>(api, "/admin/late-orders");
  const [block, setBlock] = useState<{ start?: string; end?: string; kind?: "full" } | null>(null);
  const [staff, setStaff] = useState(false);
  const [dayOff, setDayOff] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const [dirty, setDirty] = useState(false);
  useSocketEvent(sock, "admin:order", () => setDirty(true));
  useInterval(() => { if (dirty) { setDirty(false); void board.reload(); void late.reload(); } }, 3000);
  useInterval(() => { void board.reload(); void late.reload(); }, 60_000);
  const manage = can("orders.manage");
  const d = board.data;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const counts = { available: 0, busy: 0, offline: 0 } as Record<string, number>;
  for (const c of d?.captains ?? []) counts[c.state]++;
  const open = (d?.slots ?? []).filter((s: any) => !s.past && !s.blocked);
  const full = open.filter((s: any) => s.free === 0).length;

  return (
    <div className="stack-lg">
      <PageHead title={L("التوفر والمواعيد", "Availability & bookings")} sub={L("كم كابتن فارغ بكل ساعة، وجدول كل كابتن، وإيقاف الحجز", "Free captains per hour, each captain's day, and closures")}
        actions={<>{can("map.view") && <Link className="btn secondary" to={`/map?view=bookings&date=${date}`}><MapPin size={16} />{L("على الخريطة", "On the map")}</Link>}
          {manage && <Button variant="secondary" icon={<CalendarX size={16} />} onClick={() => setBlock({})}>{L("إيقاف الحجز", "Close bookings")}</Button>}
          {manage && <Button variant="secondary" icon={<Ban size={16} />} onClick={() => setBlock({ kind: "full" })}>{L("خلي الموعد ممتلئ", "Mark as full")}</Button>}
          {manage && can("notifications.send") && !me?.branch_id && <Button variant="soft-danger" icon={<Megaphone size={16} />} onClick={() => setDayOff(true)}>{L("إلغاء حجوزات يوم", "Call off a day")}</Button>}</>} />

      {(late.data?.length ?? 0) > 0 && (
        <div className="card late-card">
          <div className="row" style={{ marginBottom: 8 }}><AlertTriangle size={18} color="var(--danger, #d33)" /><b>{L("طلبات متأخرة أو بدون استلام", "Late or unassigned orders")}</b><Badge tone="danger">{num(late.data!.length)}</Badge></div>
          <div className="stack-sm">{late.data!.map((o) => (
            <Link key={o.id} to={`/orders/${o.id}`} className="late-row">
              <span className="num bold">{o.order_no}</span><StatusBadge status={o.status} />
              <span className="grow small">{L(...(LATE[o.reason] ?? [o.reason, o.reason]))}{o.captain_name ? ` • ${o.captain_name}` : ""}</span>
              {o.scheduled_at && <span className="xs muted num">{clock(o.scheduled_at)}</span>}
            </Link>
          ))}</div>
        </div>
      )}

      <div className="day-strip">
        {days.map((x) => <button key={x} className={`day ${x === date ? "on" : ""}`} onClick={() => setDate(x)}><span className="xs">{dayName(x)}</span><b className="num">{dayNum(x)}</b><span className="xs">{monthName(x)}</span></button>)}
      </div>

      {board.error ? <ErrorBox message={board.error} onRetry={board.reload} /> : !d ? <SkeletonCards n={3} /> : <>
        <div className="kpis">
          <div className="card"><div className="stat"><span className="label"><CalendarClock size={15} />{L("حجوزات مؤكدة", "Confirmed bookings")}</span><span className="value num">{num(d.confirmed)}</span></div></div>
          <div className="card"><div className="stat"><span className="label"><CheckCircle2 size={15} />{L("كباتن متاحون الآن", "Captains available")}</span><span className="value num">{num(counts.available)}</span></div></div>
          <div className="card"><div className="stat"><span className="label"><Clock size={15} />{L("مشغولون / غير متصلين", "Busy / offline")}</span><span className="value num">{num(counts.busy)} / {num(counts.offline)}</span></div></div>
          <div className="card"><div className="stat"><span className="label"><Ban size={15} />{L("ساعات ممتلئة", "Full times")}</span><span className="value num">{num(full)} / {num(open.length)}</span></div></div>
        </div>

        <div className="card">
          <div className="row between" style={{ marginBottom: 10 }}>
            <b>{L("الكباتن المطلوبون لكل منطقة", "Captains needed per zone")}</b>
            {can("settings.manage") && <button className="link small" onClick={() => setStaff(true)}>{L("تعديل العدد المطلوب", "Edit targets")}</button>}
          </div>
          <div className="zone-staff">
            {d.zones.map((z: any) => {
              const short = z.min > 0 && z.online < z.min;
              return <button key={z.id} className={`zs ${String(z.id) === zone ? "on" : ""} ${short ? "short" : ""}`} onClick={() => setZone(String(z.id) === zone ? "" : String(z.id))}>
                <span className="sw" style={{ background: z.color || "var(--aqua-500)" }} /><span className="grow" style={{ textAlign: "start" }}><b className="small">{pick(z, "name")}</b>
                  <span className="xs muted" style={{ display: "block" }}>{L(`متصل ${z.online} من ${z.active}`, `${z.online} online of ${z.active}`)}{z.min ? L(` • المطلوب ${z.min}`, ` • target ${z.min}`) : ""}</span></span>
                {short ? <Badge tone="danger">{L("نقص", "Short")}</Badge> : z.min ? <Badge tone="success">{L("مكتمل", "OK")}</Badge> : null}
              </button>;
            })}
          </div>
          {zone && <div className="xs muted" style={{ marginTop: 8 }}>{L("المعروض لهذه المنطقة فقط — اضغطها مرة ثانية لعرض الكل", "Showing this zone only — tap it again to show all")}</div>}
        </div>

        <div className="card">
          <div className="row between" style={{ marginBottom: 10 }}><b>{L("الكباتن الفارغون بكل وقت", "Free captains per time")}</b><span className="xs muted">{L("اضغط على وقت حتى توقفه أو تخليه ممتلئ", "Tap a time to close it or mark it full")}</span></div>
          {!d.slots.length ? <div className="small muted">{L("لا توجد ساعات عمل في هذا اليوم", "No working hours on this day")}</div> : (
            <div className="cap-grid">
              {d.slots.map((s: any) => {
                const pct = s.total ? (s.free / s.total) * 100 : 0;
                const tone = s.blocked ? "blocked" : s.past ? "past" : s.free === 0 ? "full" : pct <= 34 ? "low" : "ok";
                return <button key={s.start} className={`cap-slot ${tone}`} disabled={!manage || s.past || s.blocked}
                  onClick={() => { const end = new Date(new Date(s.start).getTime() + (d.settings.slot_min ?? 30) * 60000); setBlock({ start: s.time, end: hhmm(end) }); }}>
                  <span className="num t">{s.time}</span>
                  <span className="bar"><i style={{ width: `${s.blocked ? 100 : pct}%` }} /></span>
                  <span className="xs num">{s.marked ? L("ممتلئ (منك)", "Marked full") : s.blocked ? L("موقوف", "Closed") : s.past ? "—" : `${s.free}/${s.total}`}</span>
                </button>;
              })}
            </div>
          )}
          <div className="row wrap legend xs muted" style={{ marginTop: 10 }}>
            <span><i className="ok" />{L("متاح", "Free")}</span><span><i className="low" />{L("قليل", "Few left")}</span><span><i className="full" />{L("ممتلئ — يطلع رصاصي للزبون", "Full — grey for customers")}</span><span><i className="blocked" />{L("موقوف", "Closed")}</span>
          </div>
        </div>

        {d.blocks.length > 0 && <div className="card">
          <b>{L("أوقات موقوفة أو ممتلئة", "Closed or marked full")}</b>
          <div className="stack-sm" style={{ marginTop: 10 }}>{d.blocks.map((b: any) => (
            <div key={b.id} className="row block-row">
              <CalendarX size={16} />
              <span className="grow small">{b.start_time ? <span className="num" dir="ltr">{b.start_time.slice(0, 5)}–{b.end_time.slice(0, 5)}</span> : L("اليوم كامل", "Whole day")}
                {b.zone_name_ar ? ` • ${b.zone_name_ar}` : ` • ${L("كل المناطق", "All zones")}`}{b.reason ? ` — ${b.reason}` : ""}</span>
              <Badge tone={b.kind === "full" ? "warning" : ""}>{b.kind === "full" ? L("ممتلئ", "Full") : L("مغلق", "Closed")}</Badge>
              {manage && <button className="btn sm ghost" aria-label={L("حذف", "Delete")} onClick={async () => {
                if (!(await confirm.ask({ title: L("فتح الحجز مرة ثانية؟", "Reopen bookings?"), confirm: L("فتح", "Reopen") }))) return;
                try { await api.del(`/admin/booking-blocks/${b.id}`); void board.reload(); } catch (e: any) { toast.error(e.message); }
              }}><Trash2 size={15} /></button>}
            </div>
          ))}</div>
        </div>}

        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}><Users size={17} /><b>{L("جدول الكباتن", "Captains' day")}</b></div>
          <div className="stack-sm">
            {d.captains.length === 0 && <div className="small muted">{L("لا يوجد كباتن فعّالون", "No active captains")}</div>}
            {d.captains.map((c: any) => (
              <div key={c.id} className="cap-day">
                <Link to={`/captains/${c.id}`} className="row" style={{ minWidth: 170 }}><Avatar src={c.photo_url} name={c.name} /><div><div className="small bold">{c.name}</div>
                  <Badge tone={STATE[c.state][2]} dot>{L(STATE[c.state][0], STATE[c.state][1])}</Badge></div></Link>
                <div className="cap-jobs">
                  {c.bookings.length === 0 ? <span className="xs muted">{L("فارغ طول اليوم", "Free all day")}</span> : c.bookings.map((b: any) => (
                    <Link key={b.order_id} to={`/orders/${b.order_id}`} className={`job-chip ${b.kind}`}>
                      <span className="num" dir="ltr">{clock(b.starts_at)}–{clock(b.ends_at)}</span><span className="xs">{pick(b, "service_name")}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </>}

      <BlockSheet open={!!block} init={block} date={date} zones={d?.zones ?? []} onClose={() => setBlock(null)} onDone={() => { setBlock(null); void board.reload(); }} />
      <DayCancelSheet open={dayOff} date={date} zones={d?.zones ?? []} onClose={() => setDayOff(false)} onDone={() => { void board.reload(); void late.reload(); }} />
      <StaffSheet open={staff} zones={d?.zones ?? []} onClose={() => setStaff(false)} onDone={() => { setStaff(false); void board.reload(); }} />
      {confirm.node}
    </div>
  );
}

const hhmm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

function BlockSheet({ open, init, date, zones, onClose, onDone }: { open: boolean; init: { start?: string; end?: string; kind?: "full" } | null; date: string; zones: any[]; onClose: () => void; onDone: () => void }) {
  const [whole, setWhole] = useState(false);
  const [full, setFull] = useState(false);
  const [f, setF] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const key = JSON.stringify(init);
  const [seen, setSeen] = useState("");
  if (open && seen !== key) { setSeen(key); setFull(init?.kind === "full"); setWhole(!init?.start); setF({ day: date, startTime: init?.start ?? "12:00", endTime: init?.end ?? "13:00", zoneId: "", reason: "" }); }
  return (
    <Sheet open={open} onClose={onClose} title={L("إيقاف استقبال الحجوزات", "Close bookings")}>
      <div className="stack">
        <Field label={L("شلون يطلع للزبون؟", "How customers see it")}><div className="row wrap">
          <button className={`chip ${full ? "on" : ""}`} onClick={() => setFull(true)}>{L("ممتلئ", "Full")}</button><button className={`chip ${!full ? "on" : ""}`} onClick={() => setFull(false)}>{L("مغلق", "Closed")}</button></div></Field>
        <Field label={L("اليوم", "Day")}><input className="input ltr" type="date" value={f.day ?? ""} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
        <div className="row wrap"><button className={`chip ${whole ? "on" : ""}`} onClick={() => setWhole(true)}>{L("اليوم كامل", "Whole day")}</button><button className={`chip ${!whole ? "on" : ""}`} onClick={() => setWhole(false)}>{L("ساعات معينة", "Some hours")}</button></div>
        {!whole && <div className="grid-2">
          <Field label={L("من", "From")}><input className="input ltr" type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
          <Field label={L("إلى", "To")}><input className="input ltr" type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></Field>
        </div>}
        <Field label={L("المنطقة", "Zone")}><select className="input" value={f.zoneId} onChange={(e) => setF({ ...f, zoneId: e.target.value })}>
          <option value="">{L("كل المناطق", "All zones")}</option>{zones.map((z) => <option key={z.id} value={z.id}>{pick(z, "name")}</option>)}</select></Field>
        <Field label={L("السبب (اختياري)", "Reason (optional)")}><input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={L("عطلة رسمية", "Public holiday")} /></Field>
        <div className="xs muted">{L("يطلع رصاصي وما ينحجز، ويقترح التطبيق أقرب موعد فارغ. الحجوزات الموجودة تبقى.", "It shows in grey and can't be booked; the app suggests the nearest free time. Existing bookings stay.")}</div>
        <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true);
          try {
            await api.post("/admin/booking-blocks", { day: f.day, startTime: whole ? null : f.startTime, endTime: whole ? null : f.endTime, zoneId: f.zoneId ? Number(f.zoneId) : null, reason: f.reason || undefined, kind: full ? "full" : "closed" });
            toast.success(full ? L("صار يطلع ممتلئ للزبائن", "Now shown as full") : L("تم إيقاف الحجز", "Bookings closed")); onDone();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{full ? L("خليه ممتلئ", "Mark as full") : L("إيقاف", "Close")}</Button>
      </div>
    </Sheet>
  );
}

function StaffSheet({ open, zones, onClose, onDone }: { open: boolean; zones: any[]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<Record<string, number>>({});
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (open && !seen) { setSeen(true); setV(Object.fromEntries(zones.map((z) => [String(z.id), z.min]))); }
  if (!open && seen) setSeen(false);
  return (
    <Sheet open={open} onClose={onClose} title={L("عدد الكباتن المطلوب لكل منطقة", "Captains needed per zone")}>
      <div className="stack">
        <div className="xs muted">{L("يظهر تنبيه «نقص» إذا كان عدد الكباتن المتصلين أقل من المطلوب.", "A “Short” warning shows when fewer captains are online than needed.")}</div>
        {zones.map((z) => <div key={z.id} className="row"><span className="grow small bold">{pick(z, "name")}</span>
          <input className="input ltr num" style={{ width: 90 }} type="number" min={0} value={v[String(z.id)] ?? 0} onChange={(e) => setV({ ...v, [String(z.id)]: Math.max(0, Number(e.target.value) || 0) })} /></div>)}
        <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true);
          try { await api.put("/admin/settings/booking", { zone_min: v }); toast.success(L("تم الحفظ", "Saved")); onDone(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </Sheet>
  );
}
