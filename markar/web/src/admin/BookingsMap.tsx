import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { useInterval, useLoad, useNow } from "../shared/hooks";
import { km, L, num, pick } from "../shared/i18n";
import { MapView, zoneShapes, type MapLine, type MapMarker } from "../shared/map";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { Empty, ErrorBox, Segmented, Skeleton } from "../shared/ui";
import { clock, dayName, dayNum, localDay, monthName } from "../shared/when";
import { api, sock } from "./ctx";
import { Detail, LiveMap } from "./LiveMap";

/** The map page: what is happening now, or a day's bookings. */
export function MapPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "bookings" ? "bookings" : "live";
  return (
    <>
      <div className="map-tabs"><Segmented value={view} onChange={(v) => setParams(v === "live" ? {} : { view: v }, { replace: true })}
        options={[{ value: "live", label: L("الآن", "Now") }, { value: "bookings", label: L("الحجوزات", "Bookings") }]} /></div>
      {view === "live" ? <LiveMap /> : <BookingsMap />}
    </>
  );
}

const NONE = "none", RED = "#d3262b";
const COLORS = ["#2563eb", "#15803d", "#7c3aed", "#b45309", "#0e7490", "#be185d", "#4d7c0f", "#4338ca", "#7c4a21", "#334155"];
const DONE = ["completed", "closed"];

function metres(a: any, b: any) {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(x));
}

function BookingsMap() {
  const [params, setParams] = useSearchParams();
  const today = localDay(new Date());
  const asked = params.get("date") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today;
  const { data, error, reload } = useLoad<any>(api, `/admin/map/bookings?date=${date}`, [date]);
  const [only, setOnly] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const now = useNow(30_000);
  useSocketEvent(sock, "admin:order", () => setDirty(true));
  useInterval(() => { if (dirty) { setDirty(false); void reload(); } }, 3000);
  useInterval(() => void reload(), 60_000);
  useEffect(() => { setOnly(null); setSelected(null); }, [date]);
  // On a phone the panel is under the map.
  useEffect(() => { if (selected && innerWidth <= 960) panel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [selected]);

  const ready = data?.date === date;
  const bookings: any[] = ready ? data.bookings : [];
  const days = useMemo(() => {
    const from = new Date(`${today}T12:00:00+03:00`).getTime();
    const list = Array.from({ length: 14 }, (_, i) => localDay(new Date(from + i * 86400_000)));
    return list.includes(date) ? list : [date, ...list];
  }, [today, date]);

  /** Bookings by captain in time order; those without a captain come first. */
  const groups = useMemo(() => {
    const by = new Map<string, any[]>();
    for (const b of bookings) { const k = b.captain_id ?? NONE; by.set(k, [...(by.get(k) ?? []), b]); }
    const caps = [...by.keys()].filter((k) => k !== NONE).sort();
    return [...(by.has(NONE) ? [NONE] : []), ...caps].map((id) => {
      const rows = by.get(id)!;
      return { id, rows, color: id === NONE ? RED : COLORS[caps.indexOf(id) % COLORS.length], name: rows[0].captain_name,
        far: id === NONE ? 0 : rows.slice(1).reduce((s, b, i) => s + metres(rows[i], b), 0) };
    });
  }, [data, date]);
  const shown = only && groups.some((g) => g.id === only) ? groups.filter((g) => g.id === only) : groups;

  const markers = useMemo<MapMarker[]>(() => {
    const pile = new Map<string, number>();   // several cars at one address are stacked, not hidden under each other
    return shown.flatMap((g) => g.rows.map((b) => ({ b, g }))).sort((x, y) => String(y.b.scheduled_at).localeCompare(String(x.b.scheduled_at))).map(({ b, g }) => {
      const spot = `${b.lat.toFixed(4)},${b.lng.toFixed(4)}`, n = pile.get(spot) ?? 0;
      pile.set(spot, n + 1);
      return { id: b.id, kind: "booking" as const, lat: b.lat, lng: b.lng, title: `${b.order_no} • ${b.captain_name ?? L("بدون كابتن", "No captain")}`, onClick: () => setSelected(b.id),
        tag: { text: `${g.id === NONE ? "! " : ""}${clock(b.scheduled_at)}`, color: g.color, dim: DONE.includes(b.status), on: b.id === selected, pile: n } };
    });
  }, [shown, selected]);
  const lines = useMemo<MapLine[]>(() => shown.filter((g) => g.id !== NONE && g.rows.length > 1).map((g) => ({ id: `${g.id}-${g.color}`, color: g.color, weight: 3, dashed: true,
    points: g.rows.map((b) => [b.lat, b.lng] as [number, number]) })), [shown]);
  const polygons = useMemo(() => (data?.zones ?? []).flatMap((z: any) => zoneShapes(z, { color: z.color, blocked: z.kind === "blocked", label: pick(z, "name") })), [data?.zones]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const missing = groups.find((g) => g.id === NONE)?.rows.length ?? 0;
  return (
    <>
      <div className="day-strip bk-strip">{days.map((x) => <button key={x} className={`day ${x === date ? "on" : ""}`} aria-pressed={x === date} onClick={() => setParams({ view: "bookings", date: x }, { replace: true })}>
        <span className="xs">{dayName(x)}</span><b className="num">{dayNum(x)}</b><span className="xs">{data?.days?.[x] ? L(`${num(data.days[x])} حجز`, `${num(data.days[x])} booked`) : monthName(x)}</span></button>)}</div>
      <div className="livemap bk">
        <div style={{ position: "relative" }}>
          {!data ? <Skeleton h={480} r={20} /> : <MapView markers={markers} lines={lines} polygons={polygons} zoom={11} fit={markers.length > 0} fitKey={`${date}:${ready}:${only ?? ""}`} style={{ height: "100%" }} />}
        </div>
        <div className="panel" ref={panel}>
          {selected ? <Detail key={selected} sel={{ type: "order", id: selected }} order={null} onClose={() => setSelected(null)} now={now} />
            : !ready ? <Skeleton h={160} r={20} />
            : !bookings.length ? <Empty title={L("ماكو حجوزات بهذا اليوم", "No bookings on this day")} />
            : <>
              <div className="card row between" style={{ padding: 12 }}><b>{L(`${num(bookings.length)} حجز`, `${num(bookings.length)} bookings`)}</b>
                {only ? <button className="link small" onClick={() => setOnly(null)}>{L("عرض كل الكباتن", "Show all captains")}</button>
                  : missing > 0 ? <span className="small bold row" style={{ color: RED, gap: 5 }}><AlertTriangle size={15} />{L(`${num(missing)} بدون كابتن`, `${num(missing)} without a captain`)}</span>
                  : <span className="small muted">{L("كلها عندها كابتن", "All have a captain")}</span>}</div>
              {shown.map((g) => (
                <div key={g.id} className="card" style={{ padding: 12 }}>
                  <button className="bk-head" aria-pressed={only === g.id} onClick={() => setOnly(only === g.id ? null : g.id)}>
                    <i className="bk-dot" style={{ background: g.color }} /><b className="grow">{g.id === NONE ? L("بدون كابتن", "No captain") : g.name}</b>
                    <span className="xs muted">{L(`${num(g.rows.length)} حجز`, `${num(g.rows.length)} booked`)}{g.far > 0 && <> • {km(g.far)}</>}</span>
                  </button>
                  <div style={{ marginTop: 8 }}>{g.rows.map((b) => (
                    <button key={b.id} className="bk-row" onClick={() => setSelected(b.id)}>
                      <span className="t num">{clock(b.scheduled_at)}</span>
                      <span className="grow"><span className="small bold">{b.customer_name || "—"}</span><span className="xs muted" style={{ display: "block" }}>{pick(b, "service_name")}{b.zone_name_ar ? ` • ${pick(b, "zone_name")}` : ""}</span></span>
                      <StatusBadge status={b.status} />
                    </button>))}</div>
                </div>))}
              <div className="xs muted center">{L("المسافة تقريبية بخط مستقيم بين حجوزات الكابتن. دوس اسم الكابتن حتى تشوف حجوزاته وحدها.", "Distance is a rough straight line between a captain's bookings. Tap a captain to see only theirs.")}</div>
            </>}
        </div>
      </div>
    </>
  );
}
