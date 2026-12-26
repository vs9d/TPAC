import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Car, MapPin, Phone, Search, X } from "lucide-react";
import { useInterval, useLoad, useNow } from "../shared/hooks";
import { ago, L, mins, pick, time } from "../shared/i18n";
import { zoneShapes, MapView, type MapLine, type MapMarker } from "../shared/map";
import { useSocketEvent } from "../shared/socket";
import { statusLabel, StatusBadge } from "../shared/status";
import { Avatar, Badge, Button, ErrorBox, Segmented, Skeleton, useConfirm, useToast } from "../shared/ui";
import { slotLabel } from "../shared/when";
import { api, sock, useAdmin } from "./ctx";

const ACTIVE = ["accepted", "en_route", "arrived", "washing"];
const OPEN = ["received", "searching", "no_captain", ...ACTIVE];
type CapState = "available" | "busy" | "offline" | "offer" | "stale";

export function LiveMap() {
  const { data, error, reload } = useLoad<any>(api, "/admin/map");
  const [captains, setCaptains] = useState<Record<string, any>>({});
  const [orders, setOrders] = useState<Record<string, any>>({});
  const [selected, setSelected] = useState<{ type: "captain" | "order"; id: string } | null>(null);
  const [filter, setFilter] = useState<"all" | CapState>("all");
  const [q, setQ] = useState("");
  const [freshSec, setFreshSec] = useState(120);
  const now = useNow(5000);

  useEffect(() => { api.get("/admin/settings").then((s) => setFreshSec(s.dispatch.location_fresh_sec)).catch(() => {}); }, []);
  useEffect(() => {
    if (!data) return;
    setCaptains(Object.fromEntries(data.captains.map((c: any) => [c.id, c])));
    setOrders(Object.fromEntries(data.orders.map((o: any) => [o.id, o])));
  }, [data]);
  useInterval(() => void reload(), 60000);

  useSocketEvent(sock, "map:location", (p: any) => setCaptains((m) => m[p.id] ? { ...m, [p.id]: { ...m[p.id], lat: p.lat, lng: p.lng, heading: p.heading, location_at: p.at, eta_seconds: p.eta_seconds ?? m[p.id].eta_seconds } } : m));
  useSocketEvent(sock, "map:captain", (c: any) => { if (c?.id) setCaptains((m) => (c.lat == null ? m : { ...m, [c.id]: c })); });
  useSocketEvent(sock, "admin:order", (o: any) => {
    setOrders((m) => {
      const n = { ...m };
      if (OPEN.includes(o.status)) n[o.id] = { ...m[o.id], id: o.id, order_no: o.order_no, status: o.status, lat: o.lat, lng: o.lng, address_text: o.address_text, captain_id: o.captain_id, created_at: o.created_at, eta_seconds: o.eta_seconds, customer_name: o.customer_name, service_name_ar: o.service_name_ar };
      else delete n[o.id];
      return n;
    });
    // Keep the captain's job info in step.
    if (o.captain_id) setCaptains((m) => m[o.captain_id] ? { ...m, [o.captain_id]: { ...m[o.captain_id], order_id: ACTIVE.includes(o.status) ? o.id : null, order_no: ACTIVE.includes(o.status) ? o.order_no : null,
      order_status: ACTIVE.includes(o.status) ? o.status : null, order_lat: o.lat, order_lng: o.lng, customer_name: o.customer_name } } : m);
  });
  useSocketEvent(sock, "admin:offer", (p: any) => setCaptains((m) => m[p.captain_id] ? { ...m, [p.captain_id]: { ...m[p.captain_id], offer_order_id: p.order_id } } : m));

  const stateOf = (c: any): CapState => {
    const stale = !c.location_at || now - new Date(c.location_at).getTime() > freshSec * 1000;
    if (!c.is_online || c.status !== "active") return "offline";
    if (stale) return "stale";
    if (c.order_id) return "busy";
    if (c.offer_order_id) return "offer";
    return "available";
  };
  const list = Object.values(captains);
  const counts = list.reduce((a: Record<string, number>, c) => { const s = stateOf(c); a[s] = (a[s] ?? 0) + 1; return a; }, {});
  const visible = list.filter((c) => (filter === "all" || stateOf(c) === filter) && (!q || `${c.name} ${c.phone} ${c.order_no ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  const markers = useMemo<MapMarker[]>(() => [
    ...visible.map((c) => ({ id: `c-${c.id}`, kind: "captain" as const, lat: c.lat, lng: c.lng, heading: c.heading, state: stateOf(c) === "offer" ? "available" as const : stateOf(c),
      title: c.name, onClick: () => setSelected({ type: "captain", id: c.id }) })),
    ...Object.values(orders).filter((o: any) => !o.captain_id || !ACTIVE.includes(o.status) || filter === "all").map((o: any) => ({ id: `o-${o.id}`, kind: "order" as const, lat: o.lat, lng: o.lng,
      state: ACTIVE.includes(o.status) ? undefined : "offer" as const, title: o.order_no, onClick: () => setSelected({ type: "order", id: o.id }) })),
  ], [visible, orders, now]);
  const lines = useMemo<MapLine[]>(() => visible.filter((c) => c.order_id && c.order_lat != null).map((c) => ({ id: `l-${c.id}`, points: [[c.lat, c.lng], [c.order_lat, c.order_lng]] as [number, number][], dashed: true, color: "#0e97aa", weight: 3 })), [visible]);
  const polygons = useMemo(() => (data?.zones ?? []).flatMap((z: any) => zoneShapes(z, { color: z.color, blocked: z.kind === "blocked", label: pick(z, "name") })), [data]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  return (
    <div className="livemap tabbed">
      <div style={{ position: "relative" }}>
        {!data ? <Skeleton h={600} r={20} /> : <MapView markers={markers} lines={lines} polygons={polygons} zoom={12} style={{ height: "100%" }} />}
        <div className="card" style={{ position: "absolute", bottom: 12, insetInlineStart: 12, zIndex: 600, padding: "8px 12px" }}>
          <div className="legend">
            <span><i style={{ background: "var(--success)" }} />{L("متاح", "Available")}</span><span><i style={{ background: "var(--aqua-600)" }} />{L("مشغول", "Busy")}</span>
            <span><i style={{ background: "var(--ink-400)" }} />{L("غير متصل", "Offline")}</span><span><i style={{ background: "#d98a00" }} />{L("طلب بانتظار كابتن", "Waiting order")}</span>
            <span><i style={{ background: "#e0464c" }} />{L("موقع زبون", "Customer")}</span><span><i style={{ background: "var(--ink-200)" }} />{L("موقع قديم", "Stale GPS")}</span>
          </div>
        </div>
      </div>
      <div className="panel">
        {selected ? <Detail sel={selected} captain={captains[selected.id]} order={orders[selected.id]} onClose={() => setSelected(null)} stateOf={stateOf} now={now} /> : <>
          <Segmented value={filter} onChange={setFilter} options={[
            { value: "all", label: `${L("الكل", "All")} ${list.length}` }, { value: "available", label: `${L("متاح", "Free")} ${counts.available ?? 0}` },
            { value: "busy", label: `${L("مشغول", "Busy")} ${counts.busy ?? 0}` }, { value: "stale", label: `${L("قديم", "Stale")} ${counts.stale ?? 0}` }]} />
          <div className="input-group"><span className="addon"><Search size={16} /></span><input className="input" placeholder={L("بحث بالاسم أو الهاتف أو رقم الطلب", "Search name, phone or order")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {Object.values(orders).filter((o: any) => ["received", "searching", "no_captain"].includes(o.status)).length > 0 && (
            <div className="card" style={{ padding: 12 }}>
              <div className="small bold" style={{ marginBottom: 6 }}>{L("طلبات بانتظار كابتن", "Orders waiting for a captain")}</div>
              {Object.values(orders).filter((o: any) => ["received", "searching", "no_captain"].includes(o.status)).map((o: any) => (
                <div key={o.id} className="list-row tap" onClick={() => setSelected({ type: "order", id: o.id })}><MapPin size={16} color="#d98a00" /><span className="grow small num">{o.order_no}</span><StatusBadge status={o.status} /><span className="xs faint">{ago(o.created_at, now)}</span></div>
              ))}
            </div>
          )}
          {visible.map((c) => {
            const s = stateOf(c);
            return <div key={c.id} className="card tap row" style={{ padding: 12 }} onClick={() => setSelected({ type: "captain", id: c.id })}>
              <Avatar src={c.photo_url} name={c.name} />
              <div className="grow"><div className="small bold">{c.name}</div><div className="xs muted">{c.order_no ? `${c.order_no} • ${statusLabel(c.order_status)}` : L("بدون طلب", "No job")} • {ago(c.location_at, now)}</div></div>
              <CapBadge s={s} />
            </div>;
          })}
        </>}
      </div>
    </div>
  );
}

export const CapBadge = ({ s }: { s: CapState }) => <Badge dot tone={s === "available" ? "success" : s === "busy" ? "aqua" : s === "offer" ? "warning" : s === "stale" ? "warning" : ""}>
  {s === "available" ? L("متاح", "Available") : s === "busy" ? L("مشغول", "Busy") : s === "offer" ? L("لديه عرض", "Has offer") : s === "stale" ? L("موقع قديم", "Stale GPS") : L("غير متصل", "Offline")}</Badge>;

export function Detail({ sel, captain, order, onClose, stateOf, now }: any) {
  const { can } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const info = useLoad<any>(api, sel.type === "captain" ? `/admin/map/captains/${sel.id}` : `/admin/orders/${sel.id}`, [sel.id]);
  const head = <div className="row between"><b>{sel.type === "captain" ? L("الكابتن", "Captain") : L("الطلب", "Order")}</b><button className="btn ghost icon sm" onClick={onClose}><X size={16} /></button></div>;
  if (sel.type === "captain") {
    const c = captain ?? info.data?.captain;
    if (!c) return <div className="card">{head}<Skeleton h={120} /></div>;
    const s = stateOf(c);
    return (
      <div className="card stack">
        {head}
        <div className="row"><Avatar src={c.photo_url} name={c.name} size="lg" /><div className="grow"><div className="bold">{c.name}</div><div className="small muted ltr" style={{ textAlign: "start" }}>{c.phone}</div><CapBadge s={s} /></div></div>
        <dl className="kv">
          <dt>{L("آخر موقع", "Last fix")}</dt><dd>{c.location_at ? `${time(c.location_at)} (${ago(c.location_at, now)})` : "—"}{s === "stale" && <div className="xs" style={{ color: "var(--warning)" }}>{L("هذا آخر موقع معروف وليس موقعاً حياً", "Last known position, not live")}</div>}</dd>
          <dt>{L("الدقة", "Accuracy")}</dt><dd className="num">{c.accuracy ? `±${Math.round(c.accuracy)} m` : "—"}</dd>
          <dt>{L("السرعة", "Speed")}</dt><dd className="num">{c.speed != null ? `${Math.round(c.speed * 3.6)} km/h` : "—"}</dd>
          <dt>{L("التقييم", "Rating")}</dt><dd className="num">{Number(c.rating_avg).toFixed(1)}</dd>
          <dt>{L("المركبة", "Vehicle")}</dt><dd>{[c.vehicle?.make, c.vehicle?.model, c.vehicle?.plate].filter(Boolean).join(" • ") || "—"}</dd>
          {c.order_id && <><dt>{L("الطلب الحالي", "Current job")}</dt><dd><Link className="link" to={`/orders/${c.order_id}`}>{c.order_no}</Link> • {statusLabel(c.order_status)}</dd>
            <dt>{L("الزبون", "Customer")}</dt><dd>{c.customer_name ?? "—"}</dd>
            <dt>{L("الوصول المتوقع", "ETA")}</dt><dd>{["accepted", "en_route"].includes(c.order_status) ? mins(c.eta_seconds) : "—"}</dd>
            <dt>{L("وقت القبول", "Accepted")}</dt><dd>{time(c.accepted_at)}</dd></>}
        </dl>
        <div className="row wrap">
          <a className="btn secondary sm" href={`tel:${c.phone}`}><Phone size={14} />{L("اتصال", "Call")}</a>
          <Link className="btn secondary sm" to={`/captains/${c.id}`}><Car size={14} />{L("الملف", "Profile")}</Link>
          {can("captains.manage") && c.is_online && <Button size="sm" variant="soft-danger" onClick={async () => {
            if (!(await confirm.ask({ title: L("تحويل الكابتن إلى غير متاح؟", "Force offline?"), danger: true }))) return;
            try { await api.post(`/admin/captains/${c.id}/force-offline`); toast.success(L("تم", "Done")); } catch (e: any) { toast.error(e.message); }
          }}>{L("إيقاف الاستقبال", "Force offline")}</Button>}
        </div>
        {info.data?.recent?.length > 0 && <div><div className="small bold" style={{ margin: "6px 0" }}>{L("آخر الطلبات", "Recent orders")}</div>
          {info.data.recent.map((o: any) => <Link key={o.id} to={`/orders/${o.id}`} className="list-row"><span className="grow small num">{o.order_no}</span><StatusBadge status={o.status} /></Link>)}</div>}
        {confirm.node}
      </div>
    );
  }
  const o = info.data?.order ?? order;
  if (!o) return <div className="card">{head}<Skeleton h={120} /></div>;
  return (
    <div className="card stack">
      {head}
      <div className="row between"><b className="num">{o.order_no}</b><StatusBadge status={o.status} /></div>
      <dl className="kv">
        <dt>{L("الزبون", "Customer")}</dt><dd>{o.customer_name}</dd>
        <dt>{L("الخدمة", "Service")}</dt><dd>{o.service_name_ar}</dd>
        {o.scheduled_at && <><dt>{L("الموعد", "Booked for")}</dt><dd>{slotLabel(o.scheduled_at)}</dd></>}
        <dt>{L("العنوان", "Address")}</dt><dd>{o.address_text || "—"}</dd>
        <dt>{L("الكابتن", "Captain")}</dt><dd>{o.captain_name || "—"}</dd>
        <dt>{L("محاولات الإسناد", "Dispatch attempts")}</dt><dd className="num">{o.dispatch_attempts ?? "—"}</dd>
        <dt>{L("أُنشئ", "Created")}</dt><dd>{ago(o.created_at, now)}</dd>
      </dl>
      <Link to={`/orders/${o.id}`} className="btn primary sm">{L("إدارة الطلب", "Manage order")}</Link>
    </div>
  );
}
