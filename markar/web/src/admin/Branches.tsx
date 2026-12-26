import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { GitBranch, Pencil, Plus, Printer, ReceiptText, Save, UserPlus } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { Badge, Button, ErrorBox, Field, Segmented, Sheet, SkeletonCards, Switch, Tabs, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Table } from "./kit";

/**
 * Branches: a city run by a partner (e.g. «فرع نينوى»). Its zones, its own staff accounts that see only its work,
 * its own prices, and a monthly statement between mrcar and the partner.
 */

const STATUS: Record<string, { ar: string; en: string; tone: "success" | "warning" | "danger" }> = {
  live: { ar: "شغّال", en: "Live", tone: "success" },
  soon: { ar: "قريباً", en: "Coming soon", tone: "warning" },
  paused: { ar: "متوقف", en: "Paused", tone: "danger" },
};
export const BranchStatus = ({ status }: { status: string }) => {
  const s = STATUS[status] ?? STATUS.soon;
  return <Badge tone={s.tone} dot>{L(s.ar, s.en)}</Badge>;
};
const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const lastMonth = () => {
  const now = new Date();
  return { from: isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: isoDay(new Date(now.getFullYear(), now.getMonth(), 0)) };
};
const thisMonth = () => { const now = new Date(); return { from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDay(now) }; };
const METHOD: Record<string, [string, string]> = {
  cash: ["نقداً", "Cash"], wallet: ["المحفظة", "Wallet"], gateway: ["بطاقة", "Card"], subscription: ["اشتراك", "Subscription"],
  credit: ["رصيد", "Credit"], company: ["حساب شركة", "Company"], transfer: ["تحويل بنكي", "Bank transfer"], zaincash: ["زين كاش", "ZainCash"],
  cheque: ["صك", "Cheque"], other: ["أخرى", "Other"],
};
const method = (m: string) => L(METHOD[m]?.[0] ?? m, METHOD[m]?.[1] ?? m);

// ------------------------------------------------------------------ head office: all branches
export function Branches() {
  const [tab, setTab] = useState<"list" | "compare">("list");
  const { data, error, loading, reload } = useLoad<any[]>(api, "/admin/branches");
  const [form, setForm] = useState(false);
  const nav = useNavigate();
  return (
    <>
      <PageHead title={L("الفروع", "Branches")}
        sub={data ? L(`${num(data.length)} فرع • ${num(data.filter((b) => b.status === "live").length)} شغّال`, `${num(data.length)} branches`) : undefined}
        actions={<Button size="sm" variant="primary" icon={<Plus size={16} />} onClick={() => setForm(true)}>{L("فرع جديد", "New branch")}</Button>} />
      <div className="card small muted" style={{ marginBottom: 12 }}>
        {L("الفرع مدينة يديرها شريك (مستثمر): تربطله مناطقه، وتسويله حسابات إدارة تشوف شغل فرعه بس، وتحدد أسعاره ونسبة مركار من كل طلب، ويطلعله كشف حساب كل شهر.",
          "A branch is a city run by a partner: its zones, staff accounts that see only its work, its own prices and mrcar's share, and a monthly statement.")}
      </div>
      <Tabs value={tab} onChange={setTab} options={[{ value: "list", label: L("الفروع", "Branches") }, { value: "compare", label: L("مقارنة الفروع", "Compare") }]} />
      <div style={{ height: 12 }} />
      {tab === "compare" ? <Compare /> : error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={3} h={44} /> : (
        <Table head={[L("الفرع", "Branch"), L("الحالة", "Status"), L("المناطق", "Zones"), L("الكباتن", "Captains"), L("طلبات الشهر", "Month orders"),
          L("إيراد الشهر", "Month revenue"), L("نسبة مركار", "mrcar share"), L("المستحق لمركار", "Due to mrcar"), L("ينتظرون الافتتاح", "Waitlist")]} empty={!data?.length}>
          {data?.map((b) => (
            <tr key={b.id} className="tap" onClick={() => nav(`/branches/${b.id}`)}>
              <td><b>{pick(b, "name")}</b><div className="xs muted">{b.governorate}{b.owner_name ? ` • ${b.owner_name}` : ""}</div></td>
              <td><BranchStatus status={b.status} /></td>
              <td className="num">{b.zones}</td>
              <td className="num">{b.captains}{b.captains_pending > 0 && <div className="xs" style={{ color: "var(--warning)" }}>{L(`${b.captains_pending} بالمراجعة`, `${b.captains_pending} pending`)}</div>}</td>
              <td className="num">{num(b.month_orders)}</td>
              <td className="num">{money(b.month_revenue)}</td>
              <td className="num">{Number(b.mrcar_share_percent)}%</td>
              <td className="num">{Number(b.open_due) ? money(b.open_due) : "—"}</td>
              <td className="num">{b.waitlist || "—"}</td>
            </tr>
          ))}
        </Table>
      )}
      <BranchForm open={form} onClose={() => setForm(false)} onSaved={(b) => { setForm(false); void reload(); nav(`/branches/${b.id}`); }} />
    </>
  );
}

function Compare() {
  const [range, setRange] = useState(thisMonth());
  const { data, error, reload } = useLoad<any>(api, `/admin/branches/compare?from=${range.from}&to=${range.to}`, [range.from, range.to]);
  const best = (k: string, low = false) => {
    const vals = (data?.rows ?? []).map((r: any) => r[k]).filter((v: any) => v != null && Number(v) > 0).map(Number);
    return vals.length > 1 ? (low ? Math.min(...vals) : Math.max(...vals)) : null;
  };
  const mark = (v: any, b: number | null) => (b != null && Number(v) === b ? { color: "var(--success)", fontWeight: 800 } : undefined);
  return (
    <div className="stack">
      <div className="row wrap" style={{ gap: 10 }}>
        <Field label={L("من", "From")}><input className="input ltr" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
        <Field label={L("إلى", "To")}><input className="input ltr" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        <div className="row" style={{ gap: 6, alignSelf: "flex-end", paddingBottom: 4 }}>
          <Button size="sm" variant="secondary" onClick={() => setRange(thisMonth())}>{L("هذا الشهر", "This month")}</Button>
          <Button size="sm" variant="secondary" onClick={() => setRange(lastMonth())}>{L("الشهر الماضي", "Last month")}</Button>
        </div>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={3} h={44} /> : (() => {
        const bo = best("orders"), br = best("revenue"), bc = best("commission"), bra = best("rating"), ba = best("arrival_min", true);
        return (
          <Table head={[L("الفرع", "Branch"), L("الطلبات", "Orders"), L("الملغية", "Cancelled"), L("الإيراد", "Revenue"), L("عمولة مركار", "Commission"),
            L("التقييم", "Rating"), L("وقت الوصول", "Arrival"), L("الكباتن", "Captains")]} empty={!data.rows.length}>
            {data.rows.map((r: any) => (
              <tr key={r.id ?? "hq"}>
                <td><b>{pick(r, "name")}</b>{r.id && <div><BranchStatus status={r.status} /></div>}</td>
                <td className="num" style={mark(r.orders, bo)}>{num(r.orders)}</td>
                <td className="num">{r.cancelled ? num(r.cancelled) : "—"}{r.orders + r.cancelled > 0 && r.cancelled > 0 &&
                  <div className="xs muted">{Math.round((r.cancelled / (r.orders + r.cancelled)) * 100)}%</div>}</td>
                <td className="num" style={mark(r.revenue, br)}>{money(r.revenue)}</td>
                <td className="num" style={mark(r.commission, bc)}>{money(r.commission)}</td>
                <td className="num" style={mark(r.rating, bra)}>{r.rating ? `★ ${Number(r.rating).toFixed(1)}` : "—"}</td>
                <td className="num" style={mark(r.arrival_min, ba)}>{r.arrival_min ? L(`${r.arrival_min} د`, `${r.arrival_min} min`) : "—"}</td>
                <td className="num">{r.captains}<div className="xs muted">{L(`${r.online} متصل`, `${r.online} online`)}</div></td>
              </tr>
            ))}
          </Table>
        );
      })()}
      <div className="xs muted">{L("الأخضر = الأحسن بين الفروع. وقت الوصول من قبول الكابتن لحد وصوله (الطلبات الفورية).",
        "Green = best across branches. Arrival = from the captain accepting to arriving (on-demand orders).")}</div>
    </div>
  );
}

// ------------------------------------------------------------------ one branch (head office)
type Tab = "zones" | "staff" | "prices" | "statements";

export function BranchDetail() {
  const { id } = useParams();
  const { data, error, reload } = useLoad<any>(api, `/admin/branches/${id}`, [id]);
  const [tab, setTab] = useState<Tab>("zones");
  const [edit, setEdit] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const nav = useNavigate();
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonCards n={3} h={120} />;
  const b = data.branch;
  const setStatus = async (status: string) => {
    const text = status === "live"
      ? L(`الزبائن بمناطقه يگدرون يطلبون من هسه.${data.waitlist.waiting ? ` ويوصل إشعار «مركار صار بـ${b.name_ar}» لـ ${data.waitlist.waiting} زبون سجّلوا.` : ""}`,
        `Customers in its zones can order now.${data.waitlist.waiting ? ` ${data.waitlist.waiting} waiting customers get a launch notification.` : ""}`)
      : status === "paused" ? L("الزبائن بمناطقه ما يگدرون يطلبون لحد ما ترجّعه.", "Customers in its zones can't order until you resume it.")
      : L("يرجع «قريباً»: الزبائن يگدرون يسجلون حتى يوصلهم إشعار الافتتاح.", "Back to coming soon: customers can join the waitlist.");
    if (!(await confirm.ask({ title: status === "live" ? L("افتتاح الفرع؟", "Open the branch?") : status === "paused" ? L("إيقاف الفرع؟", "Pause the branch?") : L("رجوع لـ«قريباً»؟", "Back to coming soon?"),
      text, danger: status === "paused" }))) return;
    try {
      const r = await api.put(`/admin/branches/${id}`, { ...b, status, mrcar_share_percent: Number(b.mrcar_share_percent) });
      toast.success(r.announced ? L(`افتتح الفرع، ووصل الإشعار لـ ${r.announced} زبون`, `Opened — ${r.announced} customers notified`) : L("تم", "Done"));
      void reload();
    } catch (e: any) { toast.error(e.message); }
  };
  return (
    <div className="stack">
      <PageHead title={pick(b, "name")} sub={<BranchStatus status={b.status} />} actions={<>
        <Button size="sm" variant="secondary" icon={<Pencil size={15} />} onClick={() => setEdit(true)}>{L("تعديل", "Edit")}</Button>
        {b.status !== "live" && <Button size="sm" variant="primary" onClick={() => setStatus("live")}>{L("افتتاح الفرع", "Open branch")}</Button>}
        {b.status === "live" && <Button size="sm" variant="soft-danger" onClick={() => setStatus("paused")}>{L("إيقاف مؤقت", "Pause")}</Button>}
        {b.status === "paused" && <Button size="sm" variant="secondary" onClick={() => setStatus("soon")}>{L("قريباً", "Coming soon")}</Button>}
      </>} />

      <div className="kpis">
        <div className="card"><div className="stat"><span className="label">{L("طلبات هذا الشهر", "Orders this month")}</span><span className="value num">{num(b.month_orders)}</span>
          <span className="xs muted">{L(`إيراد ${money(b.month_revenue)}`, `Revenue ${money(b.month_revenue)}`)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("حصة مركار", "mrcar share")}</span><span className="value num">{Number(b.mrcar_share_percent)}%</span>
          <span className="xs muted">{L(`≈ ${money(Math.round(Number(b.month_revenue) * Number(b.mrcar_share_percent) / 100))} هالشهر`, "This month")}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("المستحق لمركار", "Due to mrcar")}</span><span className="value num">{money(b.open_due)}</span>
          <span className="xs muted">{L("من الكشوفات المفتوحة", "Open statements")}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("الكباتن", "Captains")}</span><span className="value num">{num(b.captains)}</span>
          <span className="xs muted">{b.captains_pending ? L(`${b.captains_pending} بالمراجعة`, `${b.captains_pending} pending`) : L(`${b.zones} منطقة`, `${b.zones} zones`)}</span></div></div>
      </div>

      <div className="card"><dl className="kv">
        <dt>{L("المحافظة", "Governorate")}</dt><dd>{b.governorate}</dd>
        <dt>{L("صاحب الفرع", "Partner")}</dt><dd>{b.owner_name || "—"}{b.owner_phone && <span className="ltr xs muted"> {b.owner_phone}</span>}</dd>
        <dt>{L("هاتف الدعم", "Support phone")}</dt><dd><span className="ltr">{b.support_phone || L("رقم مركار العام", "mrcar's main line")}</span></dd>
        <dt>{L("واتساب الدعم", "Support WhatsApp")}</dt><dd><span className="ltr">{b.support_whatsapp || "—"}</span></dd>
        <dt>{L("الافتتاح", "Opened")}</dt><dd>{b.launched_at ? date(b.launched_at) : "—"}</dd>
        <dt>{L("ينتظرون الافتتاح", "Waitlist")}</dt><dd>{L(`${num(data.waitlist.waiting)} زبون (من ${num(data.waitlist.total)})`, `${num(data.waitlist.waiting)} of ${num(data.waitlist.total)}`)}</dd>
        {b.notes && <><dt>{L("ملاحظات", "Notes")}</dt><dd>{b.notes}</dd></>}
      </dl></div>

      <Tabs value={tab} onChange={setTab} options={[
        { value: "zones", label: L(`المناطق (${data.zones.length})`, `Zones (${data.zones.length})`) },
        { value: "staff", label: L(`حسابات الإدارة (${data.staff.length})`, `Staff (${data.staff.length})`) },
        { value: "prices", label: L("الأسعار والخدمات", "Prices & services") },
        { value: "statements", label: L(`كشوفات الحساب (${data.statements.length})`, `Statements (${data.statements.length})`) }]} />
      {tab === "zones" && <ZonesTab branchId={Number(id)} current={data.zones} onChange={reload} />}
      {tab === "staff" && <StaffTab branchId={Number(id)} rows={data.staff} onChange={reload} />}
      {tab === "prices" && <PricesEditor path={`/admin/branches/${id}/prices`} editable onSaved={reload} />}
      {tab === "statements" && <StatementsTab branchId={Number(id)} rows={data.statements} onChange={reload} />}

      <BranchForm open={edit} row={b} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); void reload(); }}
        onDelete={async () => {
          if (!(await confirm.ask({ title: L("حذف الفرع؟", "Delete the branch?"), text: L("يصير بس إذا ما عنده طلبات ولا كشوفات. مناطقه ترجع للمركز الرئيسي وحساباته تتوقف.", "Only without orders or statements."), danger: true }))) return;
          try { await api.del(`/admin/branches/${id}`); toast.success(L("انحذف", "Deleted")); nav("/branches"); } catch (e: any) { toast.error(e.message); }
        }} />
      {confirm.node}
    </div>
  );
}

function BranchForm({ open, row, onClose, onSaved, onDelete }: { open: boolean; row?: any; onClose: () => void; onSaved: (b: any) => void; onDelete?: () => void }) {
  const blank = { name_ar: "", name_en: "", governorate: "", status: "soon", owner_name: "", owner_phone: "", support_phone: "", support_whatsapp: "", mrcar_share_percent: 15, notes: "" };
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
  return (
    <Sheet open={open} onClose={onClose} title={row ? L("تعديل الفرع", "Edit branch") : L("فرع جديد", "New branch")}>
      <div className="stack">
        <div className="grid-2">
          <Field label={L("اسم الفرع", "Name (Arabic)")}><input className="input" value={f.name_ar} placeholder="فرع نينوى" onChange={set("name_ar")} /></Field>
          <Field label={L("الاسم بالإنكليزي", "Name (English)")}><input className="input ltr" value={f.name_en} placeholder="Nineveh" onChange={set("name_en")} /></Field>
        </div>
        <Field label={L("المحافظة", "Governorate")}><input className="input" value={f.governorate} placeholder="نينوى" onChange={set("governorate")} /></Field>
        {!row && <Field label={L("الحالة", "Status")} hint={L("«قريباً»: الزبائن يسجلون وينتظرون الافتتاح", "Coming soon: customers join a waitlist")}>
          <Segmented value={f.status} onChange={(v) => setF({ ...f, status: v })} options={[{ value: "soon", label: L("قريباً", "Soon") }, { value: "live", label: L("شغّال", "Live") }]} />
        </Field>}
        <div className="grid-2">
          <Field label={L("صاحب الفرع (المستثمر)", "Partner")}><input className="input" value={f.owner_name ?? ""} onChange={set("owner_name")} /></Field>
          <Field label={L("هاتفه", "Partner phone")}><input className="input ltr" inputMode="tel" value={f.owner_phone ?? ""} onChange={set("owner_phone")} /></Field>
        </div>
        <div className="grid-2">
          <Field label={L("هاتف دعم الفرع", "Branch support phone")} hint={L("يطلع لزبائن الفرع بدل الرقم العام", "Shown to the branch's customers")}>
            <input className="input ltr" inputMode="tel" value={f.support_phone ?? ""} onChange={set("support_phone")} /></Field>
          <Field label={L("واتساب الدعم", "Support WhatsApp")}><input className="input ltr" inputMode="tel" value={f.support_whatsapp ?? ""} onChange={set("support_whatsapp")} /></Field>
        </div>
        <Field label={L("نسبة مركار من كل طلب %", "mrcar's share of each order %")} hint={L("تنحسب من مبلغ الطلب بعد الاسترجاع", "Of each order's total, after refunds")}>
          <input className="input ltr num" inputMode="decimal" value={f.mrcar_share_percent} onChange={(e) => setF({ ...f, mrcar_share_percent: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
        <Field label={L("ملاحظات داخلية", "Internal notes")}><textarea className="input" value={f.notes ?? ""} onChange={set("notes")} /></Field>
        {err && <ErrorBox message={err} />}
        <Button variant="primary" size="lg" block loading={busy} disabled={f.name_ar.trim().length < 2 || f.name_en.trim().length < 2 || f.governorate.trim().length < 2}
          onClick={async () => {
            setBusy(true); setErr(null);
            try {
              const body = { ...f, status: row ? row.status : f.status, mrcar_share_percent: Number(f.mrcar_share_percent) || 0 };
              onSaved(row ? await api.put(`/admin/branches/${row.id}`, body) : await api.post("/admin/branches", body));
            } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
          }}>{L("حفظ", "Save")}</Button>
        {row && onDelete && <Button variant="ghost" block onClick={onDelete}>{L("حذف الفرع", "Delete branch")}</Button>}
      </div>
    </Sheet>
  );
}

function ZonesTab({ branchId, current, onChange }: { branchId: number; current: any[]; onChange: () => void }) {
  const { data } = useLoad<any[]>(api, "/admin/zones");
  const [sel, setSel] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const chosen = sel ?? current.map((z) => z.id);
  const zones = (data ?? []).filter((z) => z.kind === "service");
  return (
    <div className="card stack">
      <div className="small muted">{L("أشّر على مناطق الفرع. الكباتن المربوطين بهالمناطق ينتقلون للفرع، والطلبات من داخلها تروح إله.",
        "Tick the branch's zones. Captains in them move to the branch, and orders inside them go to it.")}</div>
      {!data ? <SkeletonCards n={2} h={40} /> : zones.length === 0 ? <div className="muted small">{L("ماكو مناطق. سوّي منطقة من صفحة «المناطق» أول.", "No zones yet — draw one on the Zones page first.")}</div> : (
        <div className="stack" style={{ gap: 6 }}>
          {zones.map((z) => {
            const other = z.branch_id && z.branch_id !== branchId;
            return (
              <label key={z.id} className="row" style={{ gap: 10, cursor: "pointer", padding: "6px 2px" }}>
                <input type="checkbox" checked={chosen.includes(z.id)} onChange={(e) => setSel(e.target.checked ? [...chosen, z.id] : chosen.filter((x) => x !== z.id))} />
                <span style={{ width: 12, height: 12, borderRadius: 4, background: z.color || "#12B5CB" }} />
                <span className="grow"><b>{pick(z, "name")}</b> <span className="xs muted">{z.governorate}</span></span>
                {other && <Badge tone="warning">{L(`تابعة لـ${z.branch_name_ar}`, `In ${z.branch_name_ar}`)}</Badge>}
                {!z.branch_id && <span className="xs muted">{L("المركز الرئيسي", "Head office")}</span>}
              </label>
            );
          })}
        </div>
      )}
      <Button variant="primary" icon={<Save size={16} />} loading={busy} disabled={sel === null} onClick={async () => {
        setBusy(true);
        try { await api.put(`/admin/branches/${branchId}/zones`, { zoneIds: chosen }); toast.success(L("انحفظت المناطق", "Zones saved")); setSel(null); onChange(); }
        catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
      }}>{L("حفظ المناطق", "Save zones")}</Button>
    </div>
  );
}

function StaffTab({ branchId, rows, onChange }: { branchId: number; rows: any[]; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const { data: roles } = useLoad<any[]>(api, "/admin/roles");
  const [f, setF] = useState<any>({ name: "", email: "", password: "", phone: "", role_id: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const branchRole = roles?.find((r) => r.key === "branch_manager");
  useEffect(() => { if (open && branchRole && !f.role_id) setF((x: any) => ({ ...x, role_id: String(branchRole.id) })); }, [open, branchRole, f.role_id]);
  return (
    <div className="stack">
      <div className="card small muted">{L("حساب الفرع يدخل نفس لوحة التحكم بإيميله، ويشوف بس طلبات فرعه وكباتنه وزبائنه ومناطقه. ما يگدر يفتح الإعدادات العامة ولا بوابات الدفع ولا المحتوى ولا الفروع الثانية. صلاحياته بالتفصيل تحددها من «الموظفون والصلاحيات» ← الأدوار.",
        "A branch account signs in to this same dashboard and sees only its branch's orders, captains, customers and zones — never global settings, payments, content or other branches. Fine-tune what it may do under Staff & roles.")}</div>
      <Table head={[L("الاسم", "Name"), L("البريد", "Email"), L("الدور", "Role"), L("الحالة", "Status"), L("آخر دخول", "Last sign-in")]} empty={!rows.length}>
        {rows.map((a) => <tr key={a.id}>
          <td><b>{a.name}</b>{a.phone && <div className="xs muted ltr">{a.phone}</div>}</td><td className="ltr">{a.email}</td><td>{a.role_name_ar}</td>
          <td>{a.is_active ? <Badge tone="success" dot>{L("فعّال", "Active")}</Badge> : <Badge dot>{L("موقوف", "Off")}</Badge>}</td>
          <td className="xs">{a.last_login_at ? dateTime(a.last_login_at) : "—"}</td>
        </tr>)}
      </Table>
      <Button variant="primary" icon={<UserPlus size={16} />} onClick={() => setOpen(true)}>{L("حساب إدارة للفرع", "Add branch account")}</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={L("حساب إدارة للفرع", "Branch account")}>
        <div className="stack">
          <Field label={L("الاسم", "Name")}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={L("البريد (للدخول)", "Email (sign-in)")}><input className="input ltr" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label={L("كلمة المرور", "Password")} hint={L("10 أحرف على الأقل", "At least 10 characters")}>
            <input className="input ltr" type="text" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Field label={L("الهاتف (اختياري)", "Phone (optional)")}><input className="input ltr" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label={L("الدور", "Role")} hint={L("«مدير فرع» يشمل كل شغل الفرع عدا الأسعار. تگدر تسوي دور أضيق من صفحة الأدوار.", "«Branch manager» covers the branch's work except prices.")}>
            <select className="input" value={f.role_id} onChange={(e) => setF({ ...f, role_id: e.target.value })}>
              {(roles ?? []).filter((r) => r.key !== "super_admin").map((r) => <option key={r.id} value={r.id}>{r.name_ar}</option>)}
            </select>
          </Field>
          {err && <ErrorBox message={err} />}
          <Button variant="primary" size="lg" block loading={busy} disabled={f.name.trim().length < 2 || !f.email.includes("@") || f.password.length < 10 || !f.role_id} onClick={async () => {
            setBusy(true); setErr(null);
            try {
              await api.post(`/admin/branches/${branchId}/staff`, { ...f, role_id: Number(f.role_id), phone: f.phone || null });
              toast.success(L("انضاف الحساب", "Account added")); setOpen(false); setF({ name: "", email: "", password: "", phone: "", role_id: "" }); onChange();
            } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
          }}>{L("إضافة", "Add")}</Button>
        </div>
      </Sheet>
    </div>
  );
}

// ------------------------------------------------------------------ prices (head office for a branch, or the branch itself)
export function PricesEditor({ path, editable, onSaved }: { path: string; editable: boolean; onSaved?: () => void }) {
  const { catalog } = useAdmin();
  const { data, error, reload } = useLoad<any>(api, path, [path]);
  const [own, setOwn] = useState<Record<string, string> | null>(null);
  const [off, setOff] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data || !catalog) return <SkeletonCards n={3} h={40} />;
  const key = (s: number, v: number) => `${s}:${v}`;
  const base: Record<string, string> = Object.fromEntries(data.prices.map((p: any) => [key(p.service_id, p.vehicle_type_id), String(p.price)]));
  const vals = own ?? base;
  const offIds = off ?? data.off;
  const types: any[] = catalog.vehicleTypes ?? [];
  const dirty = own !== null || off !== null;
  return (
    <div className="stack">
      <div className="card small muted">{L("اترك الخانة فارغة حتى ينطبق السعر العام (الرمادي). طفّي الخدمة حتى ما تطلع لزبائن هالفرع.",
        "Leave a box empty to use the general price (grey). Switch a service off to hide it from this branch's customers.")}</div>
      <div className="table-wrap card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="table">
          <thead><tr><th>{L("الخدمة", "Service")}</th><th>{L("متوفرة", "Offered")}</th>{types.map((t) => <th key={t.id}>{pick(t, "name")}</th>)}</tr></thead>
          <tbody>
            {(catalog.services ?? []).map((s: any) => {
              const isOff = offIds.includes(s.id);
              return (
                <tr key={s.id} style={isOff ? { opacity: 0.5 } : undefined}>
                  <td><b>{pick(s, "name")}</b></td>
                  <td><Switch on={!isOff} disabled={!editable} onChange={(on) => setOff(on ? offIds.filter((x: number) => x !== s.id) : [...offIds, s.id])} /></td>
                  {types.map((t) => {
                    const general = s.prices?.[t.id];
                    if (general == null) return <td key={t.id} className="xs faint">—</td>;
                    return <td key={t.id} style={{ minWidth: 110 }}>
                      {editable ? <input className="input ltr num" inputMode="numeric" style={{ padding: "6px 8px", minHeight: 0 }} placeholder={String(general)}
                        value={vals[key(s.id, t.id)] ?? ""} disabled={isOff}
                        onChange={(e) => setOwn({ ...vals, [key(s.id, t.id)]: e.target.value.replace(/[^\d]/g, "") })} />
                        : <span className="num">{money(Number(vals[key(s.id, t.id)] ?? general))}</span>}
                      {vals[key(s.id, t.id)] && <div className="xs faint">{L("العام", "General")} {money(general)}</div>}
                    </td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && <Button variant="primary" icon={<Save size={16} />} loading={busy} disabled={!dirty} onClick={async () => {
        setBusy(true);
        try {
          const prices = (catalog.services ?? []).flatMap((s: any) => types.filter((t) => s.prices?.[t.id] != null).map((t) => {
            const v = vals[key(s.id, t.id)];
            return { service_id: s.id, vehicle_type_id: t.id, price: v ? Number(v) : null };
          })).filter((p: any) => p.price !== null || base[key(p.service_id, p.vehicle_type_id)] !== undefined);
          await api.put(path, { prices, off: offIds });
          toast.success(L("انحفظت الأسعار", "Prices saved")); setOwn(null); setOff(null); void reload(); onSaved?.();
        } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
      }}>{L("حفظ الأسعار", "Save prices")}</Button>}
    </div>
  );
}

// ------------------------------------------------------------------ statements
const stStatus = (s: string) => s === "paid" ? <Badge tone="success" dot>{L("مسدد", "Paid")}</Badge>
  : s === "void" ? <Badge dot>{L("ملغي", "Void")}</Badge> : <Badge tone="warning" dot>{L("مفتوح", "Open")}</Badge>;

export function StatementsList({ rows, onOpen }: { rows: any[]; onOpen: (id: string) => void }) {
  return (
    <Table head={[L("الكشف", "Statement"), L("الفترة", "Period"), L("الطلبات", "Orders"), L("الإيراد", "Revenue"), L("حصة مركار", "mrcar"),
      L("صافي الفرع", "Branch net"), L("المستحق لمركار", "Due to mrcar"), L("الحالة", "Status")]} empty={!rows.length}>
      {rows.map((s) => <tr key={s.id} className="tap" onClick={() => onOpen(s.id)}>
        <td className="num"><b>{s.statement_no}</b></td><td className="xs">{date(s.period_start)} – {date(s.period_end)}</td>
        <td className="num">{num(s.orders_count)}</td><td className="num">{money(s.revenue)}</td><td className="num">{money(s.mrcar_share)}</td>
        <td className="num">{money(s.branch_net)}</td>
        <td className="num" style={{ color: Number(s.due_amount) < 0 ? "var(--success)" : undefined }}>{Number(s.due_amount) < 0 ? L(`مركار تدفع ${money(-s.due_amount)}`, `mrcar pays ${money(-s.due_amount)}`) : money(s.due_amount)}</td>
        <td>{stStatus(s.status)}</td>
      </tr>)}
    </Table>
  );
}

function StatementsTab({ branchId, rows, onChange }: { branchId: number; rows: any[]; onChange: () => void }) {
  const [issue, setIssue] = useState(false);
  const [range, setRange] = useState(lastMonth());
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => {
    if (!issue) return;
    setPreview(null);
    api.get(`/admin/branches/${branchId}/preview?from=${range.from}&to=${range.to}`).then(setPreview).catch(() => setPreview(null));
  }, [issue, range.from, range.to, branchId]);
  return (
    <div className="stack">
      <div className="card small muted">{L("كل شهر بأول يوم يطلع كشف الشهر الماضي وحده. «المستحق لمركار» = حصة مركار ناقص اللي استلمته مركار إلكترونياً (بطاقة ومحفظة) من زبائن الفرع. إذا طلع بالسالب، مركار هي اللي تدفع للفرع.",
        "On the 1st, last month's statement is issued automatically. Due to mrcar = mrcar's share minus what mrcar already collected electronically. Negative means mrcar pays the branch.")}</div>
      <StatementsList rows={rows} onOpen={setOpenId} />
      <Button variant="primary" icon={<ReceiptText size={16} />} onClick={() => setIssue(true)}>{L("إصدار كشف", "Issue a statement")}</Button>
      <Sheet open={issue} onClose={() => setIssue(false)} title={L("كشف حساب جديد", "New statement")}>
        <div className="stack">
          <div className="grid-2">
            <Field label={L("من", "From")}><input className="input ltr" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
            <Field label={L("إلى", "To")}><input className="input ltr" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <Button size="sm" variant="secondary" onClick={() => setRange(lastMonth())}>{L("الشهر الماضي", "Last month")}</Button>
            <Button size="sm" variant="secondary" onClick={() => setRange(thisMonth())}>{L("هذا الشهر لحد اليوم", "This month so far")}</Button>
          </div>
          {preview ? <Totals t={preview} /> : <SkeletonCards n={1} h={120} />}
          <Button variant="primary" size="lg" block loading={busy} onClick={async () => {
            setBusy(true);
            try { const s = await api.post(`/admin/branches/${branchId}/statements`, range); toast.success(L(`انصدر الكشف ${s.statement_no}`, `Issued ${s.statement_no}`)); setIssue(false); onChange(); setOpenId(s.id); }
            catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
          }}>{L("إصدار الكشف", "Issue")}</Button>
        </div>
      </Sheet>
      <StatementSheet id={openId} path="/admin/branches/statements" hq onClose={() => setOpenId(null)} onChange={onChange} />
    </div>
  );
}

function Totals({ t }: { t: any }) {
  const due = Number(t.due_amount);
  return (
    <dl className="kv card">
      <dt>{L("الطلبات المكتملة", "Completed orders")}</dt><dd className="num">{num(t.orders_count)}</dd>
      <dt>{L("مجموع الطلبات", "Total revenue")}</dt><dd className="num"><b>{money(t.revenue)}</b></dd>
      <dt>{L("استلمه الكباتن نقداً", "Collected in cash by captains")}</dt><dd className="num">{money(t.cash)}</dd>
      <dt>{L("دخل لمركار إلكترونياً", "Collected electronically by mrcar")}</dt><dd className="num">{money(t.electronic)}</dd>
      <dt>{L("أجور الكباتن", "Captains' earnings")}</dt><dd className="num">{money(t.captain_earnings)}</dd>
      <dt>{L(`حصة مركار (${Number(t.mrcar_share_percent)}%)`, `mrcar share (${Number(t.mrcar_share_percent)}%)`)}</dt><dd className="num"><b>{money(t.mrcar_share)}</b></dd>
      <dt>{L("صافي الفرع", "Branch net")}</dt><dd className="num"><b>{money(t.branch_net)}</b></dd>
      <dt>{due >= 0 ? L("المستحق على الفرع لمركار", "Branch owes mrcar") : L("المستحق على مركار للفرع", "mrcar owes the branch")}</dt>
      <dd className="num"><b style={{ color: due >= 0 ? "var(--ink-900)" : "var(--success)" }}>{money(Math.abs(due))}</b></dd>
    </dl>
  );
}

export function StatementSheet({ id, path, hq, onClose, onChange }: { id: string | null; path: string; hq?: boolean; onClose: () => void; onChange?: () => void }) {
  const [s, setS] = useState<any>(null);
  const [pay, setPay] = useState<{ method: string; ref: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  useEffect(() => { setS(null); setPay(null); if (id) api.get(`${path}/${id}`).then(setS).catch((e) => toast.error(e.message)); }, [id, path]);
  const canPrint = typeof window !== "undefined" && !(window as any).Capacitor?.isNativePlatform?.();
  const act = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { setS(await fn()); toast.success(ok); setPay(null); onChange?.(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Sheet open={!!id} onClose={onClose} title={s ? L(`كشف ${s.statement_no}`, `Statement ${s.statement_no}`) : L("كشف الحساب", "Statement")} wide>
      {!s ? <SkeletonCards n={2} h={120} /> : (
        <div className="stack">
          <div className="invoice-doc">
            <div className="inv-head">
              <div><img src="/img/wordmark.png" alt="mrcar" className="inv-logo" />
                <div className="xs muted">{L("كشف حساب فرع", "Branch statement")}</div></div>
              <div className="inv-title"><h2>{pick(s, "branch_name")}</h2><div className="num bold">{s.statement_no}</div>{stStatus(s.status)}</div>
            </div>
            <div className="inv-meta">
              <div><div className="xs muted">{L("الشريك", "Partner")}</div><div className="bold">{s.owner_name || "—"}</div></div>
              <div className="inv-dates">
                <div><span className="xs muted">{L("الفترة", "Period")}</span><b>{date(s.period_start)} – {date(s.period_end)}</b></div>
                <div><span className="xs muted">{L("تاريخ الإصدار", "Issued")}</span><b>{date(s.created_at)}</b></div>
                {s.paid_at && <div><span className="xs muted">{L("التسديد", "Paid")}</span><b>{date(s.paid_at)} • {method(s.paid_method)}</b></div>}
              </div>
            </div>
            <Totals t={s} />
            {s.by_method?.length > 0 && <div className="inv-table-wrap"><table className="inv-table">
              <thead><tr><th>{L("طريقة الدفع", "Payment")}</th><th>{L("الطلبات", "Orders")}</th><th className="end">{L("المبلغ", "Amount")}</th></tr></thead>
              <tbody>{s.by_method.map((m: any) => <tr key={m.payment_method}><td>{method(m.payment_method)}</td><td className="num">{num(m.n)}</td><td className="end num">{money(m.amount)}</td></tr>)}</tbody>
            </table></div>}
            {s.void_reason && <div className="small" style={{ color: "var(--danger)" }}>{L("سبب الإلغاء", "Void reason")}: {s.void_reason}</div>}
          </div>
          <div className="row wrap no-print" style={{ gap: 8 }}>
            {canPrint && <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>{L("طباعة / PDF", "Print / PDF")}</Button>}
            {hq && s.status === "open" && <>
              <Button variant="primary" onClick={() => setPay({ method: "transfer", ref: "" })}>{L("تسجيل التسديد", "Record payment")}</Button>
              <Button variant="ghost" loading={busy} onClick={async () => {
                const reason = window.prompt(L("سبب إلغاء الكشف؟", "Why void it?"));
                if (!reason || reason.trim().length < 3) return;
                if (!(await confirm.ask({ title: L("إلغاء الكشف؟", "Void the statement?"), danger: true }))) return;
                void act(() => api.post(`${path}/${s.id}/void`, { reason }), L("انلغى الكشف", "Voided"));
              }}>{L("إلغاء الكشف", "Void")}</Button>
            </>}
          </div>
          {pay && <div className="card stack no-print">
            <Field label={L("طريقة التسديد", "Method")}>
              <select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                {["transfer", "cash", "zaincash", "cheque", "other"].map((m) => <option key={m} value={m}>{method(m)}</option>)}
              </select></Field>
            <Field label={L("رقم المرجع (اختياري)", "Reference (optional)")}><input className="input ltr" value={pay.ref} onChange={(e) => setPay({ ...pay, ref: e.target.value })} /></Field>
            <Button variant="primary" loading={busy} onClick={() => act(() => api.post(`${path}/${s.id}/pay`, { method: pay.method, ref: pay.ref || undefined }), L("انسجل التسديد", "Payment recorded"))}>
              {L("تأكيد", "Confirm")}</Button>
          </div>}
          {confirm.node}
        </div>
      )}
    </Sheet>
  );
}

// ------------------------------------------------------------------ a branch account's own page
export function MyBranch() {
  const { can } = useAdmin();
  const { data, error, reload } = useLoad<any>(api, "/admin/branch");
  const [tab, setTab] = useState<"info" | "prices" | "statements">("info");
  const st = useLoad<any[]>(api, can("branch.statements") ? "/admin/branch/statements" : null);
  const [openId, setOpenId] = useState<string | null>(null);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonCards n={3} h={120} />;
  const b = data.branch;
  return (
    <div className="stack">
      <PageHead title={pick(b, "name")} sub={<BranchStatus status={b.status} />} />
      <div className="kpis">
        <div className="card"><div className="stat"><span className="label">{L("طلبات هذا الشهر", "Orders this month")}</span><span className="value num">{num(b.month_orders)}</span>
          <span className="xs muted">{L(`إيراد ${money(b.month_revenue)}`, `Revenue ${money(b.month_revenue)}`)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("الكباتن", "Captains")}</span><span className="value num">{num(b.captains)}</span>
          <span className="xs muted">{b.captains_pending ? L(`${b.captains_pending} ينتظرون مراجعتك`, `${b.captains_pending} awaiting review`) : L(`${b.zones} منطقة`, `${b.zones} zones`)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("حصة مركار", "mrcar share")}</span><span className="value num">{Number(b.mrcar_share_percent)}%</span>
          <span className="xs muted">{L("من كل طلب", "of each order")}</span></div></div>
        {can("branch.statements") && <div className="card"><div className="stat"><span className="label">{L("المستحق لمركار", "Due to mrcar")}</span><span className="value num">{money(b.open_due)}</span>
          <span className="xs muted">{L("من الكشوفات المفتوحة", "Open statements")}</span></div></div>}
      </div>
      <Tabs value={tab} onChange={setTab} options={[
        { value: "info", label: L("معلومات الفرع", "Branch") },
        { value: "prices", label: L("الأسعار والخدمات", "Prices & services") },
        ...(can("branch.statements") ? [{ value: "statements" as const, label: L("كشوفات الحساب", "Statements") }] : [])]} />
      {tab === "info" && <div className="card"><dl className="kv">
        <dt>{L("المحافظة", "Governorate")}</dt><dd>{b.governorate}</dd>
        <dt>{L("المناطق", "Zones")}</dt><dd>{data.zones.map((z: any) => pick(z, "name")).join("، ") || "—"}</dd>
        <dt>{L("هاتف الدعم", "Support phone")}</dt><dd><span className="ltr">{b.support_phone || "—"}</span></dd>
        <dt>{L("واتساب الدعم", "Support WhatsApp")}</dt><dd><span className="ltr">{b.support_whatsapp || "—"}</span></dd>
        <dt>{L("الافتتاح", "Opened")}</dt><dd>{b.launched_at ? date(b.launched_at) : L("قريباً", "Coming soon")}</dd>
      </dl><div className="xs muted" style={{ marginTop: 10 }}>{L("لتغيير معلومات الفرع أو نسبة مركار، تواصل ويا الإدارة العامة.", "To change these, contact mrcar's head office.")}</div></div>}
      {tab === "prices" && <PricesEditor path="/admin/branch/prices" editable={can("branch.prices")} />}
      {tab === "statements" && (st.error ? <ErrorBox message={st.error} /> : !st.data ? <SkeletonCards n={2} h={44} /> : <StatementsList rows={st.data} onOpen={setOpenId} />)}
      <StatementSheet id={openId} path="/admin/branch/statements" onClose={() => setOpenId(null)} />
    </div>
  );
}

export const BranchIcon = GitBranch;
