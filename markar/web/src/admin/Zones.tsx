import { useMemo, useRef, useState, type FormEvent } from "react";
import { Ban, BellRing, MapPinned, Pencil, Plus, Search, Trash2, Undo2, X } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { L, pick } from "../shared/i18n";
import { BAGHDAD, MapView, zoneShapes, type MapMarker, type MapPolygon } from "../shared/map";
import { Badge, Button, ErrorBox, Field, Segmented, Skeleton, Switch, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { ScheduleEditor } from "./Captains";
import { PageHead } from "./kit";

type Zone = { id?: number; name_ar: string; name_en: string; governorate: string; kind: "service" | "blocked"; polygon: [number, number][]; is_active: boolean;
  accepting_orders: boolean; hours: any; required_captains: number; color: string; captain_ids?: string[] | null; captains_count?: number; branch_id?: number | null; branch_name_ar?: string | null;
  areas?: { name: string; polygon: [number, number][] }[] };
type Place = { id: string; name_ar: string; name_en: string; governorate: string; detail: string; lat: number; lng: number; polygon: [number, number][] | null };
const blank = (): Zone => ({ name_ar: "", name_en: "", governorate: "بغداد", kind: "service", polygon: [], is_active: true, accepting_orders: true, hours: null, required_captains: 0, color: "#12B5CB", captain_ids: [], areas: [] });
/** Above this many points a boundary came from the search: a stray click must not bend it. */
const DRAWN = 40;
const circle = (lat: number, lng: number, m: number): [number, number][] => Array.from({ length: 24 }, (_, i) => {
  const t = (i / 24) * 2 * Math.PI;
  return [Number((lat + (Math.sin(t) * m) / 111320).toFixed(6)), Number((lng + (Math.cos(t) * m) / (111320 * Math.cos((lat * Math.PI) / 180))).toFixed(6))];
});

const inside = (p: { lat: number; lng: number }, poly: [number, number][]) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, d] = poly[j];
    if (b > p.lng !== d > p.lng && p.lat < ((c - a) * (p.lng - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
};
const told = (r: any) => (r?.notified ? L(` ووصل إشعار لـ ${r.notified} زبون`, ` and ${r.notified} waiting customers were notified`) : "");

/** Finds an area by name; the page shows it on the map and offers what to do with it. */
function AreaSearch({ near, picked, onPick }: { near: () => { lat: number; lng: number }; picked: Place | null; onPick: (p: Place | null) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 2 || busy) return;
    setBusy(true); setErr(""); onPick(null);
    try { const c = near(); setFound(await api.get<Place[]>(`/admin/zones/search?${new URLSearchParams({ q: text.trim(), lat: String(c.lat), lng: String(c.lng) })}`)); }
    catch (x: any) { setErr(x.message); setFound(null); } finally { setBusy(false); }
  };
  return (
    <>
      <form className="row" onSubmit={search}>
        <input className="input grow" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={L("اسم المنطقة، مثل: البنوك", "Area name, e.g. Mansour")} aria-label={L("بحث عن منطقة", "Find an area")} />
        <Button type="submit" variant="primary" loading={busy} disabled={text.trim().length < 2} icon={<Search size={16} />}>{L("ابحث", "Search")}</Button>
      </form>
      {err && <div className="small" style={{ color: "var(--danger)" }}>{err}</div>}
      {found && !found.length && <div className="small muted">{L("ما لگينا منطقة بهالاسم. جرّب بدون «حي» أو «منطقة»، أو اكتب وياه المدينة، أو ارسمها بإيدك.", "No area with that name. Try another spelling, add the city, or draw it yourself.")}</div>}
      {!!found?.length && <div className="stack-sm" style={{ maxHeight: 260, overflowY: "auto" }}>{found.map((p) => (
        <button key={p.id} type="button" className={`card flat row tap place-hit ${picked?.id === p.id ? "on" : ""}`} onClick={() => onPick(p)}>
          <MapPinned size={16} style={{ flex: "none" }} />
          <span className="grow"><b className="small">{pick(p, "name")}</b><span className="xs muted" style={{ display: "block" }}>{p.detail || p.governorate}</span></span>
          <Badge tone={p.polygon ? "success" : undefined}>{p.polygon ? L("حدود جاهزة", "Boundary") : L("نقطة", "Point")}</Badge>
        </button>))}</div>}
    </>
  );
}

export function Zones() {
  const { data, error, reload } = useLoad<Zone[]>(api, "/admin/zones");
  const captains = useLoad<any[]>(api, "/admin/captains?status=active");
  // Customers outside the service area who asked to be told («بلّغني»).
  const waiting = useLoad<{ id: string; lat: number; lng: number }[]>(api, "/admin/zones/waiting");
  const { reloadCatalog, can } = useAdmin();
  const branches = useLoad<any[]>(api, can("branches.manage") ? "/admin/branches" : null);
  const [edit, setEdit] = useState<Zone | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  // An area found by name, previewed until it becomes a zone or joins one. Without a known boundary it is a circle.
  const [place, setPlace] = useState<Place | null>(null);
  const [radius, setRadius] = useState(800);
  const [target, setTarget] = useState("");
  const map = useRef<any>(null);
  const shape = useMemo(() => (place ? place.polygon ?? circle(place.lat, place.lng, radius) : null), [place, radius]);
  const drawn = !!edit && edit.polygon.length <= DRAWN;
  const open = (z: Zone) => { setPlace(null); setTarget(""); setEdit({ ...z, captain_ids: z.captain_ids ?? [], areas: z.areas ?? [] }); };

  const polygons = useMemo<MapPolygon[]>(() => [
    ...(data ?? []).filter((z) => !edit || z.id !== edit.id).flatMap((z) => zoneShapes(z, { color: z.is_active ? z.color : "#9aa4b2", blocked: z.kind === "blocked",
      label: `${pick(z, "name")}${!z.is_active ? ` (${L("متوقفة", "inactive")})` : !z.accepting_orders ? ` (${L("الطلبات متوقفة", "orders paused")})` : ""}`, onClick: edit ? undefined : () => open(z) })),
    ...(edit ? zoneShapes({ ...edit, id: "edit" }, { color: edit.kind === "blocked" ? "#e0464c" : "#d98a00", blocked: edit.kind === "blocked" }) : []),
    ...(shape ? [{ id: "found", points: shape, color: "#d98a00" }] : []),
  ], [data, edit, shape]);
  const markers = useMemo<MapMarker[]>(() => [...(waiting.data ?? []).map((w): MapMarker => ({ id: `w${w.id}`, kind: "customer", lat: w.lat, lng: w.lng, title: L("زبون ينتظر نوصل لمنطقته", "A customer waiting for coverage") })),
    ...(drawn ? edit!.polygon : []).map(([lat, lng], i): MapMarker => ({ id: `v${i}`, kind: "me", lat, lng }))], [edit?.polygon, drawn, waiting.data]);
  const here = (shapes: [number, number][][]) => (waiting.data ?? []).filter((w) => shapes.some((s) => s.length > 2 && inside(w, s))).length;
  const waitingIn = edit ? (edit.kind === "service" && edit.is_active && edit.accepting_orders ? here([edit.polygon, ...(edit.areas ?? []).map((a) => a.polygon)]) : 0) : shape ? here([shape]) : 0;
  const lines = shape ? [{ id: "found", points: [...shape, shape[0]], color: "#d98a00", weight: 3 }] : edit && edit.polygon.length >= 2 && edit.polygon.length < 3 ? [{ id: "draft", points: edit.polygon, color: "#d98a00", dashed: true, weight: 3 }] : [];

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      const body = { ...edit, required_captains: Number(edit.required_captains) || 0, hours: edit.hours ?? null };
      delete (body as any).id; delete (body as any).captains_count; delete (body as any).created_at; delete (body as any).min_lat; delete (body as any).max_lat; delete (body as any).min_lng; delete (body as any).max_lng; delete (body as any).branch_name_ar;
      if (!can("branches.manage")) delete (body as any).branch_id;
      const r = edit.id ? await api.put(`/admin/zones/${edit.id}`, body) : await api.post("/admin/zones", body);
      toast.success(L("حُفظت المنطقة", "Zone saved") + told(r)); setEdit(null); void reload(); void waiting.reload(); reloadCatalog();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  return (
    <>
      <PageHead title={L("المناطق والتغطية", "Zones & coverage")} sub={L("ارسم مناطق الخدمة والمناطق المحظورة على الخريطة. الطلبات خارج المناطق المفعّلة تُرفض برسالة واضحة.", "Draw service and blocked areas. Orders outside active zones are refused with a clear message.")}
        actions={!edit && <Button variant="primary" icon={<Plus size={16} />} onClick={() => open(blank())}>{L("منطقة جديدة", "New zone")}</Button>} />
      <div className="livemap">
        <div style={{ position: "relative" }}>
          {!data ? <Skeleton h={560} r={20} /> : <MapView polygons={polygons} markers={markers} lines={lines} zoom={11} style={{ height: "100%" }} mapRef={map} fit={!!shape} fitKey={place ? `${place.id}:${place.polygon ? "" : radius}` : ""}
            onMapClick={edit && drawn ? (p) => setEdit({ ...edit, polygon: [...edit.polygon, [Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6))]] }) : undefined} />}
          {edit && <div className="card row" style={{ position: "absolute", top: 12, insetInlineStart: 12, zIndex: 600, padding: "8px 12px" }}>
            <MapPinned size={16} /><span className="small">{drawn ? L(`اضغط على الخريطة لإضافة نقاط الحدود (${edit.polygon.length})`, `Click the map to add boundary points (${edit.polygon.length})`)
              : L("الحدود جاهزة. امسحها إذا تريد ترسمها بإيدك.", "The boundary is ready. Clear it to draw your own.")}</span>
            {drawn && <Button size="sm" variant="ghost" icon={<Undo2 size={14} />} disabled={!edit.polygon.length} onClick={() => setEdit({ ...edit, polygon: edit.polygon.slice(0, -1) })}>{L("تراجع", "Undo")}</Button>}
            <Button size="sm" variant="ghost" disabled={!edit.polygon.length} onClick={() => setEdit({ ...edit, polygon: [] })}>{L("مسح", "Clear")}</Button>
          </div>}
        </div>
        <div className="panel">
          {edit ? (
            <div className="card stack">
              <h3>{edit.id ? L("تعديل منطقة", "Edit zone") : L("منطقة جديدة", "New zone")}</h3>
              <Segmented value={edit.kind} onChange={(k) => setEdit({ ...edit, kind: k })} options={[{ value: "service", label: L("منطقة خدمة", "Service") }, { value: "blocked", label: L("منطقة محظورة", "Blocked") }]} />
              <Field label={L("الاسم بالعربية", "Arabic name")}><input className="input" value={edit.name_ar} onChange={(e) => setEdit({ ...edit, name_ar: e.target.value })} /></Field>
              <Field label={L("الاسم بالإنجليزية", "English name")}><input className="input ltr" value={edit.name_en} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} /></Field>
              <Field label={L("المحافظة", "Governorate")}><input className="input" value={edit.governorate} onChange={(e) => setEdit({ ...edit, governorate: e.target.value })} /></Field>
              {can("branches.manage") && edit.kind === "service" && <Field label={L("الفرع", "Branch")} hint={L("طلبات المنطقة وكباتنها يروحون لهالفرع", "The zone's orders and captains go to this branch")}>
                <select className="input" value={edit.branch_id ?? ""} onChange={(e) => setEdit({ ...edit, branch_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">{L("المركز الرئيسي", "Head office")}</option>
                  {(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{pick(b, "name")}</option>)}
                </select></Field>}
              {!!edit.areas?.length && <Field label={L("مناطق مضافة لهالزون", "Areas added to this zone")}>
                <div className="row wrap">{edit.areas.map((a, i) => <span key={i} className="chip on">{a.name}
                  <button type="button" className="chip-x" aria-label={L(`شيل ${a.name}`, `Remove ${a.name}`)} onClick={() => setEdit({ ...edit, areas: edit.areas!.filter((_, k) => k !== i) })}><X size={14} /></button></span>)}</div></Field>}
              <div className="row between"><span className="small">{L("مفعّلة", "Active")}</span><Switch on={edit.is_active} onChange={(v) => setEdit({ ...edit, is_active: v })} /></div>
              {edit.kind === "service" && <>
                <div className="row between"><span className="small">{L("تستقبل طلبات الآن", "Accepting orders")}</span><Switch on={edit.accepting_orders} onChange={(v) => setEdit({ ...edit, accepting_orders: v })} /></div>
                <Field label={L("عدد الكباتن المطلوب", "Required captains")}><input className="input ltr num" type="number" min={0} value={edit.required_captains} onChange={(e) => setEdit({ ...edit, required_captains: Number(e.target.value) })} /></Field>
                <Field label={L("اللون", "Color")}><input className="input" type="color" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} /></Field>
                <Field label={L("ساعات العمل", "Operating hours")}><ScheduleEditor value={edit.hours} onChange={(h) => setEdit({ ...edit, hours: h })} /></Field>
                <Field label={L("الكباتن المخصّصون", "Assigned captains")} hint={L("الكابتن غير المخصّص لأي منطقة يعمل في كل المناطق", "A captain with no zones works everywhere")}>
                  <div className="row wrap" style={{ maxHeight: 160, overflowY: "auto" }}>{captains.data?.map((c) => {
                    const on = (edit.captain_ids ?? []).includes(c.id);
                    return <button key={c.id} type="button" className={`chip ${on ? "on" : ""}`} onClick={() => setEdit({ ...edit, captain_ids: on ? edit.captain_ids!.filter((x) => x !== c.id) : [...(edit.captain_ids ?? []), c.id] })}>{c.name}</button>;
                  })}</div>
                </Field>
              </>}
              {waitingIn > 0 && <div className="card flat row small"><BellRing size={16} style={{ flex: "none" }} /><span>{L(`${waitingIn} زبون ينتظر هنا. من تحفظ وتصير المنطقة تستقبل طلبات، يوصلهم إشعار «مركار وصل لمنطقتك».`, `${waitingIn} customers are waiting here. They are notified once you save and the zone takes orders.`)}</span></div>}
              <div className="row">
                <Button className="grow" variant="primary" loading={busy} disabled={edit.polygon.length < 3 || edit.name_ar.trim().length < 2 || edit.name_en.trim().length < 2} onClick={save}>{L("حفظ", "Save")}</Button>
                <Button variant="secondary" onClick={() => setEdit(null)}>{L("إلغاء", "Cancel")}</Button>
              </div>
              {edit.polygon.length < 3 && <div className="xs muted">{L("ارسم 3 نقاط على الأقل", "Draw at least 3 points")}</div>}
            </div>
          ) : <>
            <div className="card stack">
              <h3>{L("أضف منطقة بالبحث", "Add an area by name")}</h3>
              <AreaSearch near={() => map.current?.getCenter() ?? BAGHDAD} picked={place} onPick={(p) => { setPlace(p); setRadius(800); }} />
              {place && shape && <>
                {!place.polygon && <Field label={L(`حجم المنطقة: ${radius} متر من المركز`, `Size: ${radius} m from the centre`)} hint={L("الخرائط ما بيها حدود لهالمنطقة، فحددناها بدائرة. كبّرها أو صغّرها.", "The map has no boundary for this area, so it's a circle. Make it bigger or smaller.")}>
                  <input type="range" min={300} max={4000} step={100} value={radius} onChange={(e) => setRadius(Number(e.target.value))} style={{ width: "100%" }} /></Field>}
                {waitingIn > 0 && <div className="row small"><BellRing size={16} style={{ flex: "none" }} /><span>{L(`${waitingIn} زبون ينتظر بهالمنطقة`, `${waitingIn} customers are waiting in this area`)}</span></div>}
                <Button block variant="primary" icon={<Plus size={16} />} onClick={() => open({ ...blank(), name_ar: place.name_ar, name_en: place.name_en, governorate: place.governorate || "بغداد", polygon: shape })}>{L(`سوّي زون خاص لـ«${place.name_ar}»`, `New zone for ${place.name_en}`)}</Button>
                {!!data?.length && <div className="row">
                  <select className="input grow" value={target} onChange={(e) => setTarget(e.target.value)} aria-label={L("أضفها لزون موجود", "Add to an existing zone")}>
                    <option value="">{L("أو أضفها لزون موجود…", "Or add it to a zone…")}</option>
                    {data.map((z) => <option key={z.id} value={z.id}>{pick(z, "name")}{z.kind === "blocked" ? ` (${L("محظورة", "blocked")})` : ""}</option>)}
                  </select>
                  <Button variant="secondary" disabled={!target} onClick={() => { const z = data.find((x) => String(x.id) === target)!; open({ ...z, areas: [...(z.areas ?? []), { name: place.name_ar, polygon: shape }] }); }}>{L("أضف", "Add")}</Button>
                </div>}
              </>}
            </div>
            {!!waiting.data?.length && <div className="card row" style={{ padding: 12 }}><BellRing size={18} style={{ flex: "none" }} /><span className="small grow"><b>{L(`${waiting.data.length} طلب «بلّغني» من مناطق غير مدعومة أو موقوفة`, `${waiting.data.length} requests from areas you don't cover or paused`)}</b>
              <span className="xs muted" style={{ display: "block" }}>{L("أماكنهم على الخريطة بالدبابيس. من تضيف منطقتهم أو تشغلها يوصلهم إشعار وحده.", "They are the pins on the map. Add or resume their area and they are notified automatically.")}</span></span>
              <Button size="sm" variant="secondary" onClick={() => map.current?.fitBounds(waiting.data!.map((w) => [w.lat, w.lng]), { padding: [50, 50], maxZoom: 14 })}>{L("شوفهم", "Show")}</Button></div>}
            {(data ?? []).map((z) => (
            <div key={z.id} className="card row" style={{ padding: 12 }}>
              <span style={{ width: 12, height: 12, borderRadius: 4, background: z.kind === "blocked" ? "#e0464c" : z.color, flex: "none" }} />
              <div className="grow">
                <div className="small bold">{pick(z, "name")} {z.kind === "blocked" && <Ban size={13} color="var(--danger)" />}</div>
                <div className="xs muted">{z.governorate}{z.areas?.length ? ` • ${L(`${z.areas.length + 1} مناطق`, `${z.areas.length + 1} areas`)}` : ""}{z.branch_name_ar ? ` • ${z.branch_name_ar}` : ""} • {L(`${z.captains_count} كابتن`, `${z.captains_count} captains`)}{z.required_captains ? ` / ${z.required_captains}` : ""}</div>
                <div className="row" style={{ gap: 4, marginTop: 4 }}>
                  {!z.is_active ? <Badge>{L("متوقفة", "Inactive")}</Badge> : z.kind === "blocked" ? <Badge tone="danger">{L("محظورة", "Blocked")}</Badge> : z.accepting_orders ? <Badge tone="success">{L("تستقبل طلبات", "Open")}</Badge> : <Badge tone="warning">{L("الطلبات متوقفة", "Paused")}</Badge>}
                  {z.hours && <Badge>{L("ساعات محددة", "Hours set")}</Badge>}
                </div>
              </div>
              {z.kind === "service" && z.is_active && <Switch on={z.accepting_orders} onChange={async (v) => {
                try { const b: any = { ...z, accepting_orders: v }; ["id", "captains_count", "created_at", "min_lat", "max_lat", "min_lng", "max_lng", "captain_ids"].forEach((k) => delete b[k]); const r = await api.put(`/admin/zones/${z.id}`, b); void reload(); void waiting.reload(); toast.success(v ? (L("استؤنف استقبال الطلبات", "Orders resumed") + told(r)) : L("أوقف استقبال الطلبات", "Orders paused")); }
                catch (e: any) { toast.error(e.message); } }} />}
              <button className="btn ghost icon sm" onClick={() => open(z)} aria-label={L("تعديل", "Edit")}><Pencil size={15} /></button>
              <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
                if (!(await confirm.ask({ title: L("حذف المنطقة؟", "Delete zone?"), danger: true, text: L("إذا كانت مرتبطة بطلبات سابقة ستُعطَّل بدلاً من الحذف.", "If it has past orders it will be deactivated instead.") }))) return;
                try { const r = await api.del(`/admin/zones/${z.id}`); toast.success((r.deactivated ? L("عُطّلت المنطقة", "Zone deactivated") : L("حُذفت", "Deleted")) + told(r)); void reload(); void waiting.reload(); } catch (e: any) { toast.error(e.message); }
              }}><Trash2 size={15} /></button>
            </div>
          ))}</>}
        </div>
      </div>
      {confirm.node}
    </>
  );
}
