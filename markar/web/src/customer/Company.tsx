import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Building2, Car, CarFront, FileText, Pencil, Plus, ReceiptText, Trash2, UserPlus } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { InvoiceDoc, invoiceStatus } from "../shared/invoice";
import { StatusBadge } from "../shared/status";
import { Badge, Button, Empty, ErrorBox, Field, Segmented, Sheet, Skeleton, Tabs, useConfirm, useToast } from "../shared/ui";
import { api } from "./ctx";
import { VehicleForm } from "./OrderFlow";
import { Page } from "./Shell";

type Tab = "cars" | "orders" | "people" | "invoices";

/** The company account: what it spent and owes, its cars, its people, its orders and invoices. */
export function CompanyPage() {
  const co = useLoad<any>(api, "/customer/company");
  const [tab, setTab] = useState<Tab>("cars");
  if (co.error) return <Page title={L("حساب الشركة", "Company account")}><ErrorBox message={co.error} onRetry={co.reload} /></Page>;
  if (co.loading && !co.data) return <Page title={L("حساب الشركة", "Company account")}><div className="stack"><Skeleton h={120} r={24} /><Skeleton h={90} r={20} /></div></Page>;
  if (!co.data) return (
    <Page title={L("حساب الشركة", "Company account")}>
      <Empty icon={<Building2 size={28} />} title={L("حسابك مو مرتبط بشركة", "Your account isn't linked to a company")}
        text={L("شركتك أو دائرتك عدها سيارات هواية؟ نسويلكم حساب شركة: تحجزون لكل السيارات وتدفعون فاتورة وحدة كل شهر.", "Does your company run several cars? We'll set up a company account: book for every car and pay one invoice a month.")}
        action={<Link to="/page/contact" className="btn primary">{L("تواصل ويانا", "Contact us")}</Link>} />
    </Page>
  );
  const { company, role, stats } = co.data;
  const manager = role === "manager";
  const tabs = [{ value: "cars" as Tab, label: L("السيارات", "Cars") }, { value: "orders" as Tab, label: L("الطلبات", "Orders") },
    ...(manager ? [{ value: "people" as Tab, label: L("الأشخاص", "People") }, { value: "invoices" as Tab, label: L("الفواتير", "Invoices") }] : [])];
  return (
    <Page title={L("حساب الشركة", "Company account")}>
      <div className="stack">
        <div className="card company-hero">
          <div className="row">
            <div className="dot-ic tone-lime" style={{ width: 52, height: 52 }}><Building2 size={26} /></div>
            <div className="grow">
              <div className="bold" style={{ fontSize: 18 }}>{company.name}</div>
              <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <Badge tone={manager ? "sun" : "aqua"}>{manager ? L("مدير الحساب", "Account manager") : L("عضو", "Member")}</Badge>
                {company.discount_percent > 0 && <Badge tone="success">{L(`خصم ${company.discount_percent}%`, `${company.discount_percent}% off`)}</Badge>}
                {company.status !== "active" && <Badge tone="danger">{L("موقوف", "Suspended")}</Badge>}
              </div>
            </div>
          </div>
          <div className="company-stats">
            <div><span className="k">{L("هذا الشهر", "This month")}</span><b className="num">{money(stats.month_spend)}</b><span className="xs muted">{L(`${num(stats.month_orders)} غسلة`, `${num(stats.month_orders)} washes`)}</span></div>
            <div><span className="k">{L("المستحق", "Owed")}</span><b className="num">{money(stats.owed)}</b>
              <span className="xs muted">{stats.available != null ? L(`المتاح ${money(stats.available)}`, `${money(stats.available)} left`) : L("بدون حد", "No limit")}</span></div>
            <div><span className="k">{L("وفّرتوا", "Saved")}</span><b className="num">{money(stats.month_saved)}</b><span className="xs muted">{L("خصم الشركة", "Company discount")}</span></div>
          </div>
        </div>

        {manager && stats.open_invoices > 0 && (
          <button className="card row tap" style={{ background: "var(--warning-bg)", borderColor: "transparent" }} onClick={() => setTab("invoices")}>
            <ReceiptText size={20} /><div className="grow small" style={{ textAlign: "start" }}>
              <b>{L(`${stats.open_invoices} فاتورة مفتوحة — ${money(stats.open_total)}`, `${stats.open_invoices} open invoice(s) — ${money(stats.open_total)}`)}</b>
              <div className="xs muted">{L("تستحق بتاريخ", "Due")} {date(stats.next_due)}</div></div>
          </button>
        )}

        {company.status === "active" && <div className="grid-2">
          <Link to="/order" className="btn secondary lg"><Car size={18} />{L("احجز لسيارة", "Book one car")}</Link>
          <Link to="/order?fleet=1" className="btn primary lg"><CarFront size={18} />{L("احجز لعدة سيارات", "Book several cars")}</Link>
        </div>}

        <Tabs value={tab} onChange={setTab} options={tabs} />
        {tab === "cars" && <Cars manager={manager} />}
        {tab === "orders" && <Orders manager={manager} />}
        {tab === "people" && manager && <People onChange={co.reload} />}
        {tab === "invoices" && manager && <Invoices />}
      </div>
    </Page>
  );
}

function Cars({ manager }: { manager: boolean }) {
  const cars = useLoad<any[]>(api, "/customer/company/vehicles");
  const [edit, setEdit] = useState<any>(undefined);
  const confirm = useConfirm();
  const toast = useToast();
  if (cars.error) return <ErrorBox message={cars.error} onRetry={cars.reload} />;
  if (!cars.data) return <Skeleton h={120} r={20} />;
  return (
    <div className="stack-sm">
      {manager && <Button variant="secondary" block icon={<Plus size={16} />} onClick={() => setEdit(null)}>{L("إضافة سيارة للشركة", "Add a company car")}</Button>}
      {!cars.data.length ? <Empty icon={<Car size={26} />} title={L("ماكو سيارات بعد", "No cars yet")} text={manager ? L("أضف سيارات الشركة حتى تحجزولها بضغطة", "Add the company's cars to book them in a tap") : L("يضيفها مدير الحساب", "The account manager adds them")} /> : (
        <div className="list card">{cars.data.map((v) => (
          <div key={v.id} className="list-row">
            <div className="icon-tile"><Car size={18} /></div>
            <div className="grow">
              <div className="bold small">{v.nickname || `${v.make} ${v.model}`} {v.year ?? ""}</div>
              <div className="xs muted">{pick(v, "type")}{v.plate ? ` • ${v.plate}` : ""}{v.color ? ` • ${v.color}` : ""}</div>
              <div className="xs faint">{v.last_wash_at ? `${L("آخر غسلة", "Last wash")} ${date(v.last_wash_at)}` : L("ما انغسلت بعد", "Not washed yet")}</div>
            </div>
            {manager && <>
              <button className="btn ghost icon sm" aria-label={L("تعديل", "Edit")} onClick={() => setEdit(v)}><Pencil size={16} /></button>
              <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
                if (!(await confirm.ask({ title: L("حذف السيارة من الشركة؟", "Remove this car?"), danger: true, confirm: L("حذف", "Remove") }))) return;
                try { await api.del(`/customer/company/vehicles/${v.id}`); void cars.reload(); } catch (e: any) { toast.error(e.message); }
              }}><Trash2 size={16} /></button>
            </>}
          </div>))}</div>
      )}
      {confirm.node}
      {manager && <VehicleForm open={edit !== undefined} initial={edit ?? undefined} base="/customer/company/vehicles" onClose={() => setEdit(undefined)}
        onSaved={() => { setEdit(undefined); void cars.reload(); }} />}
    </div>
  );
}

function Orders({ manager }: { manager: boolean }) {
  const orders = useLoad<any[]>(api, "/customer/company/orders");
  if (orders.error) return <ErrorBox message={orders.error} onRetry={orders.reload} />;
  if (!orders.data) return <Skeleton h={120} r={20} />;
  if (!orders.data.length) return <Empty icon={<ReceiptText size={26} />} title={L("ماكو طلبات بعد", "No orders yet")} />;
  return (
    <div className="list card">
      {!manager && <div className="xs muted" style={{ padding: "4px 2px 8px" }}>{L("تشوف الطلبات اللي حجزتها انت", "You see the orders you booked")}</div>}
      {orders.data.map((o) => {
        const body = <>
          <div className="icon-tile"><Car size={18} /></div>
          <div className="grow">
            <div className="bold small">{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}{o.vehicle_snapshot?.plate ? ` • ${o.vehicle_snapshot.plate}` : ""}</div>
            <div className="xs muted">{pick(o, "service_name")} • {dateTime(o.scheduled_at ?? o.created_at)}{manager && o.booked_by ? ` • ${o.booked_by}` : ""}</div>
            <div style={{ marginTop: 4 }}><StatusBadge status={o.status} /></div>
          </div>
          <span className="num small bold">{money(o.total - o.refunded_amount)}</span>
        </>;
        return o.mine ? <Link key={o.id} to={`/orders/${o.id}`} className="list-row tap">{body}</Link> : <div key={o.id} className="list-row">{body}</div>;
      })}
    </div>
  );
}

function People({ onChange }: { onChange: () => void }) {
  const people = useLoad<any[]>(api, "/customer/company/members");
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"member" | "manager">("member");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); void people.reload(); onChange(); } catch (e: any) { toast.error(e.message); } };
  if (people.error) return <ErrorBox message={people.error} onRetry={people.reload} />;
  if (!people.data) return <Skeleton h={120} r={20} />;
  return (
    <div className="stack-sm">
      <Button variant="secondary" block icon={<UserPlus size={16} />} onClick={() => { setPhone(""); setRole("member"); setErr(null); setAdding(true); }}>{L("إضافة شخص", "Add a person")}</Button>
      <div className="list card">{people.data.map((p) => (
        <div key={p.user_id} className="list-row">
          <div className="avatar">{(p.name || "؟").slice(0, 1)}</div>
          <div className="grow">
            <div className="bold small">{p.name || L("بدون اسم", "No name")} <Badge tone={p.role === "manager" ? "sun" : "aqua"}>{p.role === "manager" ? L("مدير", "Manager") : L("عضو", "Member")}</Badge></div>
            <div className="xs muted ltr" style={{ textAlign: "start" }}>{p.phone}</div>
            <div className="xs faint">{p.signed_in ? L(`${num(p.month_orders)} طلب هذا الشهر`, `${num(p.month_orders)} orders this month`) : L("ما سجّل دخول بعد", "Hasn't signed in yet")}</div>
          </div>
          <button className="btn ghost sm" onClick={() => void act(() => api.patch(`/customer/company/members/${p.user_id}`, { role: p.role === "manager" ? "member" : "manager" }))}>
            {p.role === "manager" ? L("خلّيه عضو", "Make member") : L("خلّيه مدير", "Make manager")}</button>
          <button className="btn ghost icon sm" aria-label={L("إزالة", "Remove")} onClick={async () => {
            if (!(await confirm.ask({ title: L("إزالة من الشركة؟", "Remove from the company?"), text: L("ما يكدر يحجز على حساب الشركة بعدها", "They can no longer book on the company's account"), danger: true, confirm: L("إزالة", "Remove") }))) return;
            void act(() => api.del(`/customer/company/members/${p.user_id}`));
          }}><Trash2 size={16} /></button>
        </div>))}</div>
      {confirm.node}
      <Sheet open={adding} onClose={() => setAdding(false)} title={L("إضافة شخص للشركة", "Add a person")}>
        <div className="stack">
          <p className="small muted">{L("يدخل للتطبيق بهذا الرقم، ويلگى سيارات الشركة جاهزة للحجز.", "They sign in with this number and find the company's cars ready to book.")}</p>
          <Field label={L("رقم الموبايل", "Mobile number")}><input className="input ltr" inputMode="tel" placeholder="07XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label={L("الصلاحية", "Role")}>
            <Segmented value={role} onChange={setRole} options={[{ value: "member", label: L("عضو — يحجز بس", "Member — books") }, { value: "manager", label: L("مدير — يدير الحساب", "Manager — runs it") }]} />
          </Field>
          {err && <ErrorBox message={err} />}
          <Button variant="primary" size="lg" block loading={busy} disabled={phone.trim().length < 10} onClick={async () => {
            setBusy(true); setErr(null);
            try { await api.post("/customer/company/members", { phone, role }); setAdding(false); toast.success(L("تمت الإضافة ✅", "Added ✅")); void people.reload(); }
            catch (e: any) { setErr(e.message); } finally { setBusy(false); }
          }}>{L("إضافة", "Add")}</Button>
        </div>
      </Sheet>
    </div>
  );
}

function Invoices() {
  const list = useLoad<any[]>(api, "/customer/company/invoices");
  if (list.error) return <ErrorBox message={list.error} onRetry={list.reload} />;
  if (!list.data) return <Skeleton h={120} r={20} />;
  if (!list.data.length) return <Empty icon={<FileText size={26} />} title={L("ماكو فواتير بعد", "No invoices yet")} text={L("تطلع الفاتورة أول كل شهر للغسلات اللي خلصت بالشهر اللي قبله", "An invoice is issued on the 1st for the previous month's washes")} />;
  return (
    <div className="list card">{list.data.map((i) => (
      <Link key={i.id} to={`/company/invoices/${i.id}`} className="list-row tap">
        <div className="icon-tile"><FileText size={18} /></div>
        <div className="grow">
          <div className="bold small num">{i.invoice_no}</div>
          <div className="xs muted">{date(i.period_start)} – {date(i.period_end)} • {L(`${i.orders_count} غسلة`, `${i.orders_count} washes`)}</div>
          <div style={{ marginTop: 4 }}>{invoiceStatus(i.status)}</div>
        </div>
        <span className="num small bold">{money(i.total)}</span>
      </Link>))}</div>
  );
}

export function CompanyInvoice() {
  const { id } = useParams();
  const inv = useLoad<any>(api, `/customer/company/invoices/${id}`);
  return (
    <Page title={L("الفاتورة", "Invoice")}>
      {inv.error ? <ErrorBox message={inv.error} onRetry={inv.reload} /> : !inv.data ? <Skeleton h={300} r={20} /> : <InvoiceDoc inv={inv.data} />}
    </Page>
  );
}

