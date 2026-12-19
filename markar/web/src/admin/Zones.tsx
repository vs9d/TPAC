import { useMemo, useState } from "react";
import { Ban, MapPinned, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { L, pick } from "../shared/i18n";
import { MapView, type MapMarker, type MapPolygon } from "../shared/map";
import { Badge, Button, ErrorBox, Field, Segmented, Skeleton, Switch, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { ScheduleEditor } from "./Captains";
import { PageHead } from "./kit";

type Zone = { id?: number; name_ar: string; name_en: string; governorate: string; kind: "service" | "blocked"; polygon: [number, number][]; is_active: boolean;
  accepting_orders: boolean; hours: any; required_captains: number; color: string; captain_ids?: string[] | null; captains_count?: number; branch_id?: number | null; branch_name_ar?: string | null };
const blank = (): Zone => ({ name_ar: "", name_en: "", governorate: "بغداد", kind: "service", polygon: [], is_active: true, accepting_orders: true, hours: null, required_captains: 0, color: "#12B5CB", captain_ids: [] });

export function Zones() {
  const { data, error, reload } = useLoad<Zone[]>(api, "/admin/zones");
  const captains = useLoad<any[]>(api, "/admin/captains?status=active");
  const { reloadCatalog, can } = useAdmin();
  const branches = useLoad<any[]>(api, can("branches.manage") ? "/admin/branches" : null);
  const [edit, setEdit] = useState<Zone | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const polygons = useMemo<MapPolygon[]>(() => [
    ...(data ?? []).filter((z) => !edit || z.id !== edit.id).map((z) => ({ id: z.id!, points: z.polygon, color: z.is_active ? z.color : "#9aa4b2", blocked: z.kind === "blocked",
      label: `${pick(z, "name")}${!z.is_active ? ` (${L("متوقفة", "inactive")})` : !z.accepting_orders ? ` (${L("الطلبات متوقفة", "orders paused")})` : ""}`, onClick: edit ? undefined : () => setEdit({ ...z, captain_ids: z.captain_ids ?? [] }) })),
    ...(edit && edit.polygon.length >= 3 ? [{ id: "edit", points: edit.polygon, color: edit.kind === "blocked" ? "#e0464c" : "#d98a00", blocked: edit.kind === "blocked" }] : []),
  ], [data, edit]);
  const markers = useMemo<MapMarker[]>(() => (edit?.polygon ?? []).map(([lat, lng], i) => ({ id: `v${i}`, kind: "me", lat, lng })), [edit?.polygon]);
  const lines = edit && edit.polygon.length >= 2 && edit.polygon.length < 3 ? [{ id: "draft", points: edit.polygon, color: "#d98a00", dashed: true, weight: 3 }] : [];

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      const body = { ...edit, required_captains: Number(edit.required_captains) || 0, hours: edit.hours ?? null };
      delete (body as any).id; delete (body as any).captains_count; delete (body as any).created_at; delete (body as any).min_lat; delete (body as any).max_lat; delete (body as any).min_lng; delete (body as any).max_lng; delete (body as any).branch_name_ar;
      if (!can("branches.manage")) delete (body as any).branch_id;
      if (edit.id) await api.put(`/admin/zones/${edit.id}`, body); else await api.post("/admin/zones", body);
      toast.success(L("حُفظت المنطقة", "Zone saved")); setEdit(null); void reload(); reloadCatalog();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  return (
    <>
      <PageHead title={L("المناطق والتغطية", "Zones & coverage")} sub={L("ارسم مناطق الخدمة والمناطق المحظورة على الخريطة. الطلبات خارج المناطق المفعّلة تُرفض برسالة واضحة.", "Draw service and blocked areas. Orders outside active zones are refused with a clear message.")}
        actions={!edit && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit(blank())}>{L("منطقة جديدة", "New zone")}</Button>} />
      <div className="livemap">
        <div style={{ position: "relative" }}>
          {!data ? <Skeleton h={560} r={20} /> : <MapView polygons={polygons} markers={markers} lines={lines} zoom={11} style={{ height: "100%" }}
            onMapClick={edit ? (p) => setEdit({ ...edit, polygon: [...edit.polygon, [Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6))]] }) : undefined} />}
          {edit && <div className="card row" style={{ position: "absolute", top: 12, insetInlineStart: 12, zIndex: 600, padding: "8px 12px" }}>
            <MapPinned size={16} /><span className="small">{L(`اضغط على الخريطة لإضافة نقاط الحدود (${edit.polygon.length})`, `Click the map to add boundary points (${edit.polygon.length})`)}</span>
            <Button size="sm" variant="ghost" icon={<Undo2 size={14} />} disabled={!edit.polygon.length} onClick={() => setEdit({ ...edit, polygon: edit.polygon.slice(0, -1) })}>{L("تراجع", "Undo")}</Button>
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
              <div className="row">
                <Button className="grow" variant="primary" loading={busy} disabled={edit.polygon.length < 3 || edit.name_ar.trim().length < 2 || edit.name_en.trim().length < 2} onClick={save}>{L("حفظ", "Save")}</Button>
                <Button variant="secondary" onClick={() => setEdit(null)}>{L("إلغاء", "Cancel")}</Button>
              </div>
              {edit.polygon.length < 3 && <div className="xs muted">{L("ارسم 3 نقاط على الأقل", "Draw at least 3 points")}</div>}
            </div>
          ) : (data ?? []).map((z) => (
            <div key={z.id} className="card row" style={{ padding: 12 }}>
              <span style={{ width: 12, height: 12, borderRadius: 4, background: z.kind === "blocked" ? "#e0464c" : z.color, flex: "none" }} />
              <div className="grow">
                <div className="small bold">{pick(z, "name")} {z.kind === "blocked" && <Ban size={13} color="var(--danger)" />}</div>
                <div className="xs muted">{z.governorate}{z.branch_name_ar ? ` • ${z.branch_name_ar}` : ""} • {L(`${z.captains_count} كابتن`, `${z.captains_count} captains`)}{z.required_captains ? ` / ${z.required_captains}` : ""}</div>
                <div className="row" style={{ gap: 4, marginTop: 4 }}>
                  {!z.is_active ? <Badge>{L("متوقفة", "Inactive")}</Badge> : z.kind === "blocked" ? <Badge tone="danger">{L("محظورة", "Blocked")}</Badge> : z.accepting_orders ? <Badge tone="success">{L("تستقبل طلبات", "Open")}</Badge> : <Badge tone="warning">{L("الطلبات متوقفة", "Paused")}</Badge>}
                  {z.hours && <Badge>{L("ساعات محددة", "Hours set")}</Badge>}
                </div>
              </div>
              {z.kind === "service" && z.is_active && <Switch on={z.accepting_orders} onChange={async (v) => {
                try { const b: any = { ...z, accepting_orders: v }; ["id", "captains_count", "created_at", "min_lat", "max_lat", "min_lng", "max_lng", "captain_ids"].forEach((k) => delete b[k]); await api.put(`/admin/zones/${z.id}`, b); void reload(); toast.success(v ? L("استؤنف استقبال الطلبات", "Orders resumed") : L("أوقف استقبال الطلبات", "Orders paused")); }
                catch (e: any) { toast.error(e.message); } }} />}
              <button className="btn ghost icon sm" onClick={() => setEdit({ ...z, captain_ids: z.captain_ids ?? [] })} aria-label={L("تعديل", "Edit")}><Pencil size={15} /></button>
              <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
                if (!(await confirm.ask({ title: L("حذف المنطقة؟", "Delete zone?"), danger: true, text: L("إذا كانت مرتبطة بطلبات سابقة ستُعطَّل بدلاً من الحذف.", "If it has past orders it will be deactivated instead.") }))) return;
                try { const r = await api.del(`/admin/zones/${z.id}`); toast.success(r.deactivated ? L("عُطّلت المنطقة", "Zone deactivated") : L("حُذفت", "Deleted")); void reload(); } catch (e: any) { toast.error(e.message); }
              }}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      </div>
      {confirm.node}
    </>
  );
}
