import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Building2, FileText, Pencil, Plus, ReceiptText, Trash2, UserPlus } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { InvoiceDoc, invoiceStatus } from "../shared/invoice";
import { StatusBadge } from "../shared/status";
import { Badge, Button, ErrorBox, Field, Segmented, Sheet, SkeletonCards, Tabs, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Table } from "./kit";

/** Companies and government offices with a monthly account: their people, cars, orders and invoices. */
export function Companies() {
  const { data, error, loading, reload } = useLoad<any[]>(api, "/admin/companies");
  const [form, setForm] = useState(false);
  const nav = useNavigate();
  const active = data?.filter((c) => c.status === "active").length ?? 0;
  const owed = data?.reduce((s, c) => s + Number(c.owed ?? 0), 0) ?? 0;
  return (
    <>
      <PageHead title={L("الشركات", "Companies")}
        sub={data ? L(`${num(active)} شركة فعّالة • المستحق ${money(owed)}`, `${num(active)} active • ${money(owed)} owed`) : undefined}
        actions={<Button size="sm" variant="primary" icon={<Plus size={16} />} onClick={() => setForm(true)}>{L("شركة جديدة", "New company")}</Button>} />
      <div className="card small muted" style={{ marginBottom: 12 }}>
        {L("حساب الشركة: موظفيها يحجزون لسياراتها من تطبيق مركار، والغسلات تنحسب على حسابها بخصمها الخاص، وتطلع فاتورة وحدة كل شهر.",
          "A company account: its people book its cars in the mrcar app, washes go on its account at its own discount, and one invoice is issued each month.")}
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={4} h={44} /> : (
        <Table head={[L("الشركة", "Company"), L("الحالة", "Status"), L("الأشخاص", "People"), L("السيارات", "Cars"), L("الخصم", "Discount"),
          L("هذا الشهر", "This month"), L("المستحق", "Owed"), L("الفواتير المفتوحة", "Open invoices")]} empty={!data?.length}>
          {data?.map((c) => (
            <tr key={c.id} className="tap" onClick={() => nav(`/companies/${c.id}`)}>
              <td><b>{c.name}</b>{c.contact_name && <div className="xs muted">{c.contact_name}</div>}</td>
              <td><StatusPill status={c.status} /></td>
              <td className="num">{c.members_count}</td><td className="num">{c.cars_count}</td>
              <td className="num">{Number(c.discount_percent) > 0 ? `${Number(c.discount_percent)}%` : "—"}</td>
              <td className="num">{money(c.month_spend)}</td>
              <td className="num">{money(c.owed)}{Number(c.credit_limit) > 0 && <div className="xs faint">{L("من", "of")} {money(c.credit_limit)}</div>}</td>
              <td>{c.open_invoices > 0 ? <Badge tone={c.overdue_invoices > 0 ? "danger" : "warning"}>
                {c.overdue_invoices > 0 ? L(`${c.open_invoices} (${c.overdue_invoices} متأخرة)`, `${c.open_invoices} (${c.overdue_invoices} overdue)`) : c.open_invoices}</Badge> : "—"}</td>
            </tr>
          ))}
        </Table>
      )}
      <CompanyForm open={form} onClose={() => setForm(false)} onSaved={(c) => { setForm(false); void reload(); nav(`/companies/${c.id}`); }} />
    </>
  );
}

const StatusPill = ({ status }: { status: string }) =>
  <Badge tone={status === "active" ? "success" : "danger"} dot>{status === "active" ? L("فعّال", "Active") : L("موقوف", "Suspended")}</Badge>;

type Tab = "people" | "cars" | "orders" | "invoices";

export function CompanyDetail() {
  const { id } = useParams();
  const { data, error, reload } = useLoad<any>(api, `/admin/companies/${id}`, [id]);
  const [tab, setTab] = useState<Tab>("people");
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonCards n={3} h={120} />;
  const c = data.company;
  const s = data.stats;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); void reload(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <PageHead title={c.name} sub={<StatusPill status={c.status} />} actions={<>
        <Button size="sm" variant="secondary" icon={<Pencil size={15} />} onClick={() => setEdit(true)}>{L("تعديل", "Edit")}</Button>
        {s.uninvoiced_orders > 0 && <Button size="sm" variant="primary" loading={busy} icon={<ReceiptText size={15} />} onClick={async () => {
          if (!(await confirm.ask({ title: L("إصدار فاتورة الآن؟", "Issue an invoice now?"),
            text: L(`تشمل ${s.uninvoiced_orders} غسلة خلصت وما انفوترت بعد، مجموعها ${money(s.uninvoiced_total)}.`, `Covers ${s.uninvoiced_orders} finished, uninvoiced washes totalling ${money(s.uninvoiced_total)}.`) }))) return;
          void run(() => api.post(`/admin/companies/${id}/invoices`, {}), L("انصدرت الفاتورة", "Invoice issued"));
        }}>{L("إصدار فاتورة", "Issue invoice")}</Button>}
        <Button size="sm" variant={c.status === "active" ? "soft-danger" : "primary"} loading={busy} onClick={async () => {
          const next = c.status === "active" ? "suspended" : "active";
          if (!(await confirm.ask({ title: next === "suspended" ? L("إيقاف حساب الشركة؟", "Suspend the company?") : L("إعادة تفعيل الشركة؟", "Reactivate the company?"),
            text: next === "suspended" ? L("موظفيها ما يگدرون يحجزون على حسابها لحد ما تفعّله.", "Its people can't book on its account until you reactivate it.") : undefined,
            danger: next === "suspended" }))) return;
          void run(() => api.patch(`/admin/companies/${id}`, { status: next }), L("تم", "Done"));
        }}>{c.status === "active" ? L("إيقاف", "Suspend") : L("تفعيل", "Activate")}</Button>
      </>} />

      <div className="kpis">
        <div className="card"><div className="stat"><span className="label">{L("المستحق", "Owed")}</span><span className="value num">{money(s.owed)}</span>
          <span className="xs muted">{s.credit_limit > 0 ? L(`الحد ${money(s.credit_limit)} • المتاح ${money(s.available)}`, `Limit ${money(s.credit_limit)} • ${money(s.available)} left`) : L("بدون حد", "No limit")}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("هذا الشهر", "This month")}</span><span className="value num">{money(s.month_spend)}</span>
          <span className="xs muted">{L(`${num(s.month_orders)} غسلة • وفّروا ${money(s.month_saved)}`, `${num(s.month_orders)} washes • saved ${money(s.month_saved)}`)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("بدون فاتورة", "Not invoiced")}</span><span className="value num">{money(s.uninvoiced_total)}</span>
          <span className="xs muted">{L(`${num(s.uninvoiced_orders)} غسلة خلصت`, `${num(s.uninvoiced_orders)} finished washes`)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("الفواتير المفتوحة", "Open invoices")}</span><span className="value num">{money(s.open_total)}</span>
          <span className="xs muted">{s.open_invoices > 0 ? L(`${s.open_invoices} فاتورة • تستحق ${date(s.next_due)}`, `${s.open_invoices} • due ${date(s.next_due)}`) : L("ماكو", "None")}</span></div></div>
      </div>

      <div className="card"><dl className="kv">
        <dt>{L("المسؤول", "Contact")}</dt><dd>{c.contact_name || "—"}</dd>
        <dt>{L("الهاتف", "Phone")}</dt><dd><span className="ltr">{c.phone || "—"}</span></dd>
        <dt>{L("البريد", "Email")}</dt><dd>{c.email || "—"}</dd>
        <dt>{L("العنوان", "Address")}</dt><dd>{c.address || "—"}</dd>
        <dt>{L("الرقم الضريبي", "Tax no.")}</dt><dd>{c.tax_no || "—"}</dd>
        <dt>{L("خصم الشركة", "Discount")}</dt><dd>{Number(c.discount_percent) > 0 ? `${Number(c.discount_percent)}%` : "—"}</dd>
        <dt>{L("حد الائتمان", "Credit limit")}</dt><dd>{Number(c.credit_limit) > 0 ? money(c.credit_limit) : L("بدون حد", "No limit")}</dd>
        <dt>{L("مدة التسديد", "Payment terms")}</dt><dd>{L(`${c.payment_terms_days} يوم من الفاتورة`, `${c.payment_terms_days} days`)}</dd>
        {c.notes && <><dt>{L("ملاحظات", "Notes")}</dt><dd>{c.notes}</dd></>}
      </dl></div>

      <Tabs value={tab} onChange={setTab} options={[
        { value: "people", label: L(`الأشخاص (${data.members.length})`, `People (${data.members.length})`) },
        { value: "cars", label: L(`السيارات (${data.cars.length})`, `Cars (${data.cars.length})`) },
        { value: "orders", label: L("الطلبات", "Orders") },
        { value: "invoices", label: L(`الفواتير (${data.invoices.length})`, `Invoices (${data.invoices.length})`) }]} />
      {tab === "people" && <People companyId={id!} rows={data.members} onChange={reload} />}
      {tab === "cars" && <Cars companyId={id!} rows={data.cars} hasMembers={data.members.length > 0} onChange={reload} />}
      {tab === "orders" && <Table head={[L("الطلب", "Order"), L("السيارة", "Car"), L("الخدمة", "Service"), L("حجزه", "Booked by"), L("الحالة", "Status"),
        L("المبلغ", "Total"), L("الفاتورة", "Invoice"), L("التاريخ", "Date")]} empty={!data.orders.length}>
        {data.orders.map((o: any) => <tr key={o.id}>
          <td><Link className="link num" to={`/orders/${o.id}`}>{o.order_no}</Link></td>
          <td>{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}{o.vehicle_snapshot?.plate ? <div className="xs muted">{o.vehicle_snapshot.plate}</div> : null}</td>
          <td>{o.service_name_ar}</td><td>{o.booked_by || "—"}</td><td><StatusBadge status={o.status} /></td>
          <td className="num">{money(o.total - o.refunded_amount)}</td>
          <td>{o.invoice_id ? <Badge tone="success">{L("مفوترة", "Invoiced")}</Badge> : "—"}</td><td className="xs">{dateTime(o.created_at)}</td>
        </tr>)}
      </Table>}
      {tab === "invoices" && <Invoices rows={data.invoices} onChange={reload} />}

      <CompanyForm open={edit} row={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); void reload(); }} />
      {confirm.node}
    </div>
  );
}

// ------------------------------------------------------------------ the company's details
function CompanyForm({ open, row, onClose, onSaved }: { open: boolean; row?: any; onClose: () => void; onSaved: (c: any) => void }) {
  const blank = { name: "", contact_name: "", phone: "", email: "", address: "", tax_no: "", discount_percent: 0, credit_limit: 0, payment_terms_days: 15, notes: "" };
  const [f, setF] = useState<any>(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [seen, setSeen] = useState<any>(null);
  if (open && seen !== (row ?? "new")) {
    setSeen(row ?? "new"); setErr(null);
    setF(row ? Object.fromEntries(Object.keys(blank).map((k) => [k, row[k] ?? (blank as any)[k]])) : blank);
  }
  if (!open && seen) setSeen(null);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const numSet = (k: string) => (e: any) => setF({ ...f, [k]: Number(String(e.target.value).replace(/[^\d.]/g, "")) || 0 });
  return (
    <Sheet open={open} onClose={onClose} title={row ? L("تعديل الشركة", "Edit company") : L("شركة جديدة", "New company")}>
      <div className="stack">
        <Field label={L("اسم الشركة أو الدائرة", "Company / office name")}><input className="input" value={f.name} onChange={set("name")} /></Field>
        <div className="grid-2">
          <Field label={L("اسم المسؤول", "Contact name")}><input className="input" value={f.contact_name ?? ""} onChange={set("contact_name")} /></Field>
          <Field label={L("هاتف المسؤول", "Contact phone")}><input className="input ltr" inputMode="tel" value={f.phone ?? ""} onChange={set("phone")} /></Field>
        </div>
        <div className="grid-2">
          <Field label={L("البريد (اختياري)", "Email (optional)")}><input className="input ltr" value={f.email ?? ""} onChange={set("email")} /></Field>
          <Field label={L("الرقم الضريبي (اختياري)", "Tax no. (optional)")}><input className="input ltr" value={f.tax_no ?? ""} onChange={set("tax_no")} /></Field>
        </div>
        <Field label={L("العنوان", "Address")}><input className="input" value={f.address ?? ""} onChange={set("address")} /></Field>
        <div className="grid-2">
          <Field label={L("خصم الشركة %", "Discount %")} hint={L("ينطبق على كل غسلاتها", "On every wash")}>
            <input className="input ltr num" inputMode="decimal" value={f.discount_percent || ""} placeholder="0" onChange={numSet("discount_percent")} /></Field>
          <Field label={L("حد الائتمان (د.ع)", "Credit limit (IQD)")} hint={L("0 = بدون حد", "0 = no limit")}>
            <input className="input ltr num" inputMode="numeric" value={f.credit_limit || ""} placeholder="0" onChange={numSet("credit_limit")} /></Field>
        </div>
        <Field label={L("مدة التسديد بعد الفاتورة (أيام)", "Days to pay after an invoice")}>
          <input className="input ltr num" inputMode="numeric" value={f.payment_terms_days} onChange={numSet("payment_terms_days")} /></Field>
        <Field label={L("ملاحظات داخلية", "Internal notes")}><textarea className="input" value={f.notes ?? ""} onChange={set("notes")} /></Field>
        {err && <ErrorBox message={err} />}
        <Button variant="primary" size="lg" block loading={busy} disabled={f.name.trim().length < 2} onClick={async () => {
          setBusy(true); setErr(null);
          const body = { ...f, email: f.email || null, discount_percent: Number(f.discount_percent), credit_limit: Number(f.credit_limit), payment_terms_days: Number(f.payment_terms_days) };
          try { onSaved(row ? await api.patch(`/admin/companies/${row.id}`, body) : await api.post("/admin/companies", body)); }
          catch (e: any) { setErr(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------ people
function People({ companyId, rows, onChange }: { companyId: string; rows: any[]; onChange: () => void }) {
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"member" | "manager">("manager");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); onChange(); } catch (e: any) { toast.error(e.message); } };
  return (
    <div className="stack-sm">
      <div className="row between">
        <span className="small muted">{L("المدير يضيف السيارات والأشخاص ويشوف الفواتير من التطبيق؛ العضو يحجز بس.", "Managers add cars and people and see invoices in the app; members only book.")}</span>
        <Button size="sm" variant="secondary" icon={<UserPlus size={15} />} onClick={() => { setPhone(""); setRole(rows.length ? "member" : "manager"); setErr(null); setAdding(true); }}>{L("إضافة شخص", "Add a person")}</Button>
      </div>
      <Table head={[L("الاسم", "Name"), L("الهاتف", "Phone"), L("الصلاحية", "Role"), L("طلبات الشهر", "Orders this month"), ""]} empty={!rows.length}>
        {rows.map((p) => <tr key={p.user_id}>
          <td><b>{p.name || L("بدون اسم", "No name")}</b>{!p.signed_in && <div className="xs faint">{L("ما سجّل دخول بعد", "Hasn't signed in yet")}</div>}</td>
          <td className="ltr" style={{ textAlign: "start" }}>{p.phone}</td>
          <td><Badge tone={p.role === "manager" ? "sun" : "aqua"}>{p.role === "manager" ? L("مدير", "Manager") : L("عضو", "Member")}</Badge></td>
          <td className="num">{p.month_orders}</td>
          <td style={{ whiteSpace: "nowrap" }}>
            <button className="btn ghost sm" onClick={() => void act(() => api.patch(`/admin/companies/${companyId}/members/${p.user_id}`, { role: p.role === "manager" ? "member" : "manager" }))}>
              {p.role === "manager" ? L("خلّيه عضو", "Make member") : L("خلّيه مدير", "Make manager")}</button>
            <button className="btn ghost icon sm" aria-label={L("إزالة", "Remove")} onClick={async () => {
              if (!(await confirm.ask({ title: L("إزالة من الشركة؟", "Remove from the company?"), danger: true, confirm: L("إزالة", "Remove") }))) return;
              void act(() => api.del(`/admin/companies/${companyId}/members/${p.user_id}`));
            }}><Trash2 size={15} /></button>
          </td>
        </tr>)}
      </Table>
      {!rows.length && <div className="card small" style={{ background: "var(--warning-bg)" }}>{L("ابدأ بإضافة مدير حساب الشركة برقم موبايله، وبعدها تگدر تضيف السيارات.", "Start by adding the company's account manager by mobile number; then you can add cars.")}</div>}
      <Sheet open={adding} onClose={() => setAdding(false)} title={L("إضافة شخص للشركة", "Add a person")}>
        <div className="stack">
          <p className="small muted">{L("يدخل لتطبيق مركار بهذا الرقم ويلگى حساب الشركة جاهز. إذا ما عنده حساب، ينخلقله.", "They sign in to mrcar with this number and find the company account. An account is created if they don't have one.")}</p>
          <Field label={L("رقم الموبايل", "Mobile number")}><input className="input ltr" inputMode="tel" placeholder="07XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label={L("الصلاحية", "Role")}>
            <Segmented value={role} onChange={setRole} options={[{ value: "manager", label: L("مدير — يدير الحساب", "Manager") }, { value: "member", label: L("عضو — يحجز بس", "Member — books") }]} />
          </Field>
          {err && <ErrorBox message={err} />}
          <Button variant="primary" size="lg" block loading={busy} disabled={phone.trim().length < 10} onClick={async () => {
            setBusy(true); setErr(null);
            try { await api.post(`/admin/companies/${companyId}/members`, { phone, role }); setAdding(false); toast.success(L("تمت الإضافة", "Added")); onChange(); }
            catch (e: any) { setErr(e.message); } finally { setBusy(false); }
          }}>{L("إضافة", "Add")}</Button>
        </div>
      </Sheet>
      {confirm.node}
    </div>
  );
}

// -------------------------------------------------------------------- cars
function Cars({ companyId, rows, hasMembers, onChange }: { companyId: string; rows: any[]; hasMembers: boolean; onChange: () => void }) {
  const { catalog } = useAdmin();
  const types: any[] = catalog?.vehicleTypes ?? [];
  const [edit, setEdit] = useState<any>(undefined);
  const [f, setF] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const open = (v: any) => {
    setErr(null); setEdit(v);
    setF(v ? { vehicleTypeId: v.vehicle_type_id, make: v.make, model: v.model, year: v.year ?? "", color: v.color ?? "", plate: v.plate ?? "", nickname: v.nickname ?? "" }
      : { vehicleTypeId: types[0]?.id, make: "", model: "", year: "", color: "", plate: "", nickname: "" });
  };
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="stack-sm">
      <div className="row between">
        <span className="small muted">{hasMembers ? L("أي شخص بالشركة يگدر يحجز لهذني السيارات.", "Anyone in the company can book these cars.") : L("أضف مدير الحساب أولاً.", "Add the account manager first.")}</span>
        <Button size="sm" variant="secondary" icon={<Plus size={15} />} disabled={!hasMembers} onClick={() => open(null)}>{L("إضافة سيارة", "Add a car")}</Button>
      </div>
      <Table head={[L("السيارة", "Car"), L("الفئة", "Category"), L("اللوحة", "Plate"), L("اللون", "Color"), L("آخر غسلة", "Last wash"), ""]} empty={!rows.length}>
        {rows.map((v) => <tr key={v.id}>
          <td><b>{v.nickname || `${v.make} ${v.model}`}</b> {v.year ?? ""}{v.nickname && <div className="xs muted">{v.make} {v.model}</div>}</td>
          <td>{pick(v, "type")}</td><td>{v.plate || "—"}</td><td>{v.color || "—"}</td>
          <td className="xs">{v.last_wash_at ? date(v.last_wash_at) : "—"}</td>
          <td style={{ whiteSpace: "nowrap" }}>
            <button className="btn ghost icon sm" aria-label={L("تعديل", "Edit")} onClick={() => open(v)}><Pencil size={15} /></button>
            <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
              if (!(await confirm.ask({ title: L("حذف السيارة من الشركة؟", "Remove this car?"), danger: true, confirm: L("حذف", "Remove") }))) return;
              try { await api.del(`/admin/companies/${companyId}/vehicles/${v.id}`); onChange(); } catch (e: any) { toast.error(e.message); }
            }}><Trash2 size={15} /></button>
          </td>
        </tr>)}
      </Table>
      <Sheet open={edit !== undefined} onClose={() => setEdit(undefined)} title={edit ? L("تعديل السيارة", "Edit car") : L("سيارة للشركة", "Company car")}>
        <div className="stack">
          <Field label={L("فئة السيارة", "Category")}>
            <Segmented value={String(f.vehicleTypeId ?? "")} onChange={(v) => setF({ ...f, vehicleTypeId: Number(v) })} options={types.map((t) => ({ value: String(t.id), label: pick(t, "name") }))} />
          </Field>
          <div className="grid-2">
            <Field label={L("الشركة المصنعة", "Make")}><input className="input" placeholder={L("تويوتا", "Toyota")} value={f.make ?? ""} onChange={set("make")} /></Field>
            <Field label={L("الموديل", "Model")}><input className="input" placeholder={L("هايلكس", "Hilux")} value={f.model ?? ""} onChange={set("model")} /></Field>
          </div>
          <div className="grid-2">
            <Field label={L("رقم اللوحة", "Plate")}><input className="input" value={f.plate ?? ""} onChange={set("plate")} /></Field>
            <Field label={L("اللون", "Color")}><input className="input" value={f.color ?? ""} onChange={set("color")} /></Field>
          </div>
          <div className="grid-2">
            <Field label={L("سنة الصنع", "Year")}><input className="input ltr num" inputMode="numeric" value={f.year ?? ""} onChange={set("year")} /></Field>
            <Field label={L("اسم مختصر", "Nickname")}><input className="input" placeholder={L("سيارة المدير", "Director's car")} value={f.nickname ?? ""} onChange={set("nickname")} /></Field>
          </div>
          {err && <ErrorBox message={err} />}
          <Button variant="primary" size="lg" block loading={busy} disabled={!f.make?.trim() || !f.model?.trim() || !f.vehicleTypeId} onClick={async () => {
            setBusy(true); setErr(null);
            const body = { vehicleTypeId: Number(f.vehicleTypeId), make: f.make.trim(), model: f.model.trim(), year: f.year ? Number(f.year) : null,
              color: f.color || null, plate: f.plate || null, nickname: f.nickname || null };
            try {
              if (edit) await api.patch(`/admin/companies/${companyId}/vehicles/${edit.id}`, body);
              else await api.post(`/admin/companies/${companyId}/vehicles`, body);
              setEdit(undefined); onChange();
            } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
          }}>{L("حفظ", "Save")}</Button>
        </div>
      </Sheet>
      {confirm.node}
    </div>
  );
}

// ---------------------------------------------------------------- invoices
const METHODS = [["transfer", "تحويل بنكي", "Bank transfer"], ["cash", "نقداً", "Cash"], ["zaincash", "زين كاش", "ZainCash"], ["cheque", "صك", "Cheque"], ["other", "أخرى", "Other"]];

function Invoices({ rows, onChange }: { rows: any[]; onChange: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {!rows.length ? <div className="card small muted">{L("تنصدر الفاتورة تلقائياً أول كل شهر للغسلات اللي خلصت بالشهر اللي قبله، أو تصدرها هسه من زر «إصدار فاتورة».",
        "Invoices are issued automatically on the 1st for last month's finished washes, or now with “Issue invoice”.")}</div> : (
        <Table head={[L("الفاتورة", "Invoice"), L("الفترة", "Period"), L("الغسلات", "Washes"), L("المبلغ", "Total"), L("الحالة", "Status"), L("تستحق", "Due"), L("التسديد", "Paid")]}>
          {rows.map((i) => {
            const overdue = i.status === "issued" && new Date(i.due_at).getTime() < Date.now();
            return <tr key={i.id} className="tap" onClick={() => setOpen(i.id)}>
              <td className="num bold"><FileText size={14} style={{ verticalAlign: -2 }} /> {i.invoice_no}</td>
              <td className="xs">{date(i.period_start)} – {date(i.period_end)}</td><td className="num">{i.orders_count}</td><td className="num">{money(i.total)}</td>
              <td>{invoiceStatus(i.status)}{overdue && <> <Badge tone="danger">{L("متأخرة", "Overdue")}</Badge></>}</td>
              <td className="xs">{date(i.due_at)}</td><td className="xs">{i.paid_at ? date(i.paid_at) : "—"}</td>
            </tr>;
          })}
        </Table>
      )}
      <InvoiceSheet id={open} onClose={() => setOpen(null)} onChange={onChange} />
    </>
  );
}

function InvoiceSheet({ id, onClose, onChange }: { id: string | null; onClose: () => void; onChange: () => void }) {
  const inv = useLoad<any>(api, id ? `/admin/company-invoices/${id}` : null, [id]);
  const [method, setMethod] = useState("transfer");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const done = (msg: string) => { toast.success(msg); void inv.reload(); onChange(); };
  return (
    <Sheet open={!!id} onClose={onClose} title={L("الفاتورة", "Invoice")}>
      {inv.error ? <ErrorBox message={inv.error} onRetry={inv.reload} /> : !inv.data ? <SkeletonCards n={2} h={120} /> : <div className="stack">
        <InvoiceDoc inv={inv.data} />
        {inv.data.status === "issued" && <div className="card stack-sm">
          <b>{L("تسجيل التسديد", "Record payment")}</b>
          <Segmented value={method} onChange={setMethod} options={METHODS.map(([v, ar, en]) => ({ value: v, label: L(ar, en) }))} />
          <Field label={L("رقم الحوالة أو الصك (اختياري)", "Transfer / cheque no. (optional)")}><input className="input ltr" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
          <div className="row" style={{ gap: 8 }}>
            <Button className="grow" variant="primary" loading={busy} onClick={async () => {
              setBusy(true);
              try { await api.post(`/admin/company-invoices/${id}/pay`, { method, ref: ref || null }); done(L("انسجلت مسددة", "Marked paid")); }
              catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
            }}>{L("مسددة", "Mark paid")} — {money(inv.data.total)}</Button>
            <Button variant="soft-danger" loading={busy} onClick={async () => {
              const reason = await confirm.ask({ title: L("إلغاء الفاتورة؟", "Void the invoice?"), text: L("طلباتها ترجع بدون فاتورة وتنضاف للفاتورة الجاية.", "Its orders go back to uninvoiced and join the next invoice."), reason: true, danger: true });
              if (!reason) return;
              setBusy(true);
              try { await api.post(`/admin/company-invoices/${id}/void`, { reason }); done(L("انلغت الفاتورة", "Invoice voided")); }
              catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
            }}>{L("إلغاء", "Void")}</Button>
          </div>
        </div>}
      </div>}
      {confirm.node}
    </Sheet>
  );
}

