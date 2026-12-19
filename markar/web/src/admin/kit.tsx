import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { isRtl, L, pick } from "../shared/i18n";
import { Badge, Button, Empty, ErrorBox, Field, Sheet, SkeletonCards, Switch, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";

/** The section name shown in the top bar; a page heading that only repeats it is hidden on a phone. */
export const SectionTitle = createContext("");

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  const section = useContext(SectionTitle);
  return <div className={`row between wrap page-head ${title === section ? "dup" : ""}`} style={{ marginBottom: 18 }}><div><h1 style={{ fontSize: 24 }}>{title}</h1>{sub && <div className="small muted" style={{ marginTop: 2 }}>{sub}</div>}</div><div className="row wrap">{actions}</div></div>;
}

export function Pager({ offset, limit, total, onChange }: { offset: number; limit: number; total: number; onChange: (o: number) => void }) {
  const Prev = isRtl() ? ChevronRight : ChevronLeft, Next = isRtl() ? ChevronLeft : ChevronRight;
  if (total <= limit) return null;
  return (
    <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
      <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}><Prev size={16} /></Button>
      <span className="small muted num">{offset + 1}–{Math.min(total, offset + limit)} / {total}</span>
      <Button size="sm" variant="secondary" disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}><Next size={16} /></Button>
    </div>
  );
}

/** A table on a computer; on a phone each row becomes a card, every cell labelled with its column's heading. */
export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const label = () => {
      const names = [...el.querySelectorAll("thead th")].map((th) => (th.textContent || "").trim());
      el.querySelectorAll("tbody tr").forEach((tr) => [...tr.children].forEach((td, i) => {
        const n = names[i] ?? "";
        if (td.getAttribute("data-label") !== n) td.setAttribute("data-label", n);
      }));
    };
    label();
    const mo = new MutationObserver(label);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return (
    <div className="table-wrap cards" ref={ref}>
      <table className="table"><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table>
      {empty && <Empty title={L("لا توجد بيانات", "Nothing here yet")} />}
    </div>
  );
}

export const OnOff = ({ on }: { on: boolean }) => <Badge tone={on ? "success" : ""} dot>{on ? L("مفعّل", "On") : L("متوقف", "Off")}</Badge>;

// --------------------------------------------------------- generic CRUD page
export type FieldDef = {
  name: string; label: string; type?: "text" | "textarea" | "number" | "bool" | "select" | "multi" | "date" | "color" | "map" | "lines";
  options?: { value: any; label: string }[]; required?: boolean; hint?: string; default?: any; nullable?: boolean; half?: boolean;
};
export type Column = { label: string; render: (row: any) => ReactNode };

/** Table + create/edit form for one admin-managed resource (served by the API's generic `crud()` routes). */
export function CrudPage({ path, title, sub, fields, columns, perm, deleteLabel, transform }: {
  path: string; title: string; sub?: ReactNode; fields: FieldDef[]; columns: Column[]; perm: string; deleteLabel?: string;
  transform?: (body: any) => any;
}) {
  const { data, error, loading, reload } = useLoad<any[]>(api, `/admin/${path}`);
  const { can, reloadCatalog } = useAdmin();
  const [edit, setEdit] = useState<any>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const allowed = can(perm);
  return (
    <>
      <PageHead title={title} sub={sub} actions={allowed && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit({})}>{L("إضافة", "Add")}</Button>} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={3} h={50} /> : (
        <Table head={[...columns.map((c) => c.label), ""]} empty={!data?.length}>
          {data?.map((r) => (
            <tr key={r.id}>
              {columns.map((c, i) => <td key={i}>{c.render(r)}</td>)}
              <td style={{ whiteSpace: "nowrap", textAlign: "end" }}>{allowed && <>
                <button className="btn ghost icon sm" aria-label={L("تعديل", "Edit")} onClick={() => setEdit(r)}><Pencil size={15} /></button>
                <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
                  if (!(await confirm.ask({ title: deleteLabel ?? L("حذف العنصر؟", "Delete item?"), danger: true, confirm: L("حذف", "Delete"), text: L("إن كان العنصر مستخدماً سيتم إيقافه بدلاً من حذفه.", "If it's in use it will be deactivated instead.") }))) return;
                  try { await api.del(`/admin/${path}/${r.id}`); void reload(); reloadCatalog(); } catch (e: any) { toast.error(e.message); }
                }}><Trash2 size={15} /></button></>}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <CrudForm open={!!edit} row={edit} fields={fields} title={edit?.id ? L("تعديل", "Edit") : L("إضافة جديدة", "New")} onClose={() => setEdit(null)}
        onSave={async (body) => {
          const b = transform ? transform(body) : body;
          if (edit?.id) await api.put(`/admin/${path}/${edit.id}`, b); else await api.post(`/admin/${path}`, b);
          setEdit(null); void reload(); reloadCatalog(); toast.success(L("تم الحفظ", "Saved"));
        }} />
      {confirm.node}
    </>
  );
}

export function CrudForm({ open, row, fields, title, onClose, onSave }: { open: boolean; row: any; fields: FieldDef[]; title: string; onClose: () => void; onSave: (b: any) => Promise<void> }) {
  const [f, setF] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key, setKey] = useState<any>(null);
  if (open && key !== row) {
    setKey(row);
    setErr(null);
    setF(Object.fromEntries(fields.map((d) => {
      const v = row?.[d.name];
      // "lines": a list of [arabic, english] pairs, edited as one line each ("عربي | English").
      if (d.type === "lines") return [d.name, (Array.isArray(v) ? v : []).map((x: any) => (x[1] ? `${x[0]} | ${x[1]}` : x[0])).join("\n")];
      if (v !== undefined && v !== null) return [d.name, d.type === "date" ? String(v).slice(0, 10) : v];
      return [d.name, d.default ?? (d.type === "bool" ? true : d.type === "multi" ? [] : d.type === "map" ? {} : d.type === "number" ? (d.nullable ? null : 0) : d.nullable ? null : "")];
    })));
  }
  if (!open && key !== null) setKey(null);
  const set = (n: string, v: any) => setF((x: any) => ({ ...x, [n]: v }));

  return (
    <Sheet open={open} onClose={onClose} title={title} wide>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try {
          const body = Object.fromEntries(fields.map((d) => {
            let v = f[d.name];
            if (d.type === "number") v = v === "" || v == null ? (d.nullable ? null : 0) : Number(v);
            if ((d.type === "text" || d.type === "textarea" || d.type === "date" || d.type === "select") && v === "" && d.nullable) v = null;
            // A number per option: empty boxes are left out.
            if (d.type === "lines") v = String(v ?? "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((x) => x[0]).map((x) => [x[0], x[1] ?? ""]);
            if (d.type === "map") v = Object.fromEntries(Object.entries(v ?? {}).filter(([, x]) => x !== "" && x != null && Number(x) > 0).map(([k, x]) => [k, Number(x)]));
            return [d.name, v];
          }));
          await onSave(body);
        } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
      }}>
        <div className="grid-2" style={{ alignItems: "start" }}>
          {fields.map((d) => (
            <div key={d.name} style={{ gridColumn: d.half || d.type === "bool" || d.type === "number" || d.type === "date" || d.type === "color" || d.type === "select" ? undefined : "1 / -1" }}>
              <Field label={d.label + (d.required ? " *" : "")} hint={d.hint}>
                {d.type === "textarea" || d.type === "lines" ? <textarea className="input" value={f[d.name] ?? ""} onChange={(e) => set(d.name, e.target.value)} />
                  : d.type === "bool" ? <div><Switch on={!!f[d.name]} onChange={(v) => set(d.name, v)} /></div>
                  : d.type === "select" ? <select className="input" value={f[d.name] ?? ""} onChange={(e) => { const o = d.options!.find((x) => String(x.value) === e.target.value); set(d.name, o ? o.value : null); }}>
                      {d.nullable && <option value="">—</option>}{d.options!.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}</select>
                  : d.type === "map" ? <div className="grid-2">{d.options!.map((o) => (
                      <label key={String(o.value)} className="stack-sm small"><span className="muted">{o.label}</span>
                        <input className="input ltr num" type="number" min={0} value={f[d.name]?.[o.value] ?? ""} placeholder="—"
                          onChange={(e) => set(d.name, { ...(f[d.name] ?? {}), [o.value]: e.target.value })} /></label>))}</div>
                  : d.type === "multi" ? <div className="row wrap">{d.options!.map((o) => {
                      const on = (f[d.name] ?? []).includes(o.value);
                      return <button type="button" key={String(o.value)} className={`chip ${on ? "on" : ""}`} onClick={() => set(d.name, on ? f[d.name].filter((x: any) => x !== o.value) : [...(f[d.name] ?? []), o.value])}>{o.label}</button>;
                    })}</div>
                  : <input className={`input ${d.type === "number" || d.type === "date" ? "ltr num" : ""}`} type={d.type === "number" ? "number" : d.type === "date" ? "date" : d.type === "color" ? "color" : "text"}
                      step="any" value={f[d.name] ?? ""} required={d.required} onChange={(e) => set(d.name, e.target.value)} />}
              </Field>
            </div>
          ))}
        </div>
        {err && <div className="small" style={{ color: "var(--danger)" }}>{err}</div>}
        <div className="row"><Button type="submit" variant="primary" loading={busy}>{L("حفظ", "Save")}</Button><Button type="button" variant="secondary" onClick={onClose}>{L("إلغاء", "Cancel")}</Button></div>
      </form>
    </Sheet>
  );
}

export const nameCol = (base = "name"): Column => ({ label: L("الاسم", "Name"), render: (r) => <b>{pick(r, base)}</b> });
