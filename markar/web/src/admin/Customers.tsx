import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Car, MessageCircle, Search, UserX, Users } from "lucide-react";
import { uid } from "../shared/api";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { ledgerKind, paymentLabel, StatusBadge } from "../shared/status";
import { Badge, Button, Empty, ErrorBox, Field, Segmented, Sheet, SkeletonCards, Stars, Tabs, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Pager, Table } from "./kit";

const LIMIT = 30;
export function Customers() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const offset = Number(params.get("offset") ?? 0);
  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset), ...(params.get("q") ? { q: params.get("q")! } : {}) }).toString();
  const { data, error, loading, reload } = useLoad<{ items: any[]; total: number }>(api, `/admin/customers?${qs}`, [qs]);
  const nav = useNavigate();
  const cars = params.get("tab") === "cars";
  return (
    <>
      <PageHead title={L("الزبائن", "Customers")} sub={data ? L(`${num(data.total)} زبون`, `${num(data.total)} customers`) : undefined} />
      <div style={{ marginBottom: 14 }}><Segmented value={cars ? "cars" : "list"} onChange={(v) => setParams(v === "cars" ? { tab: "cars" } : {})} options={[{ value: "list", label: L("القائمة", "List") }, { value: "cars", label: L("سيارات الزبائن", "Customers' cars") }]} /></div>
      {cars ? <CustomerCars /> : <>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setParams(q.trim() ? { q: q.trim() } : {}); }}>
        <div className="input-group" style={{ flex: 1, minWidth: 260 }}><span className="addon"><Search size={16} /></span><input className="input" placeholder={L("الاسم أو الهاتف أو البريد", "Name, phone or email")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </form>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={6} h={44} /> : <>
        <Table head={[L("الزبون", "Customer"), L("الهاتف", "Phone"), L("الحالة", "Status"), L("المستوى", "Tier"), L("المحفظة", "Wallet"), L("النقاط", "Points"), L("الطلبات", "Orders"), L("الإنفاق", "Spent"), L("التسجيل", "Joined")]} empty={!data?.items.length}>
          {data?.items.map((u) => (
            <tr key={u.id} className="tap" onClick={() => nav(`/customers/${u.id}`)}>
              <td className="bold">{u.name || "—"}</td><td className="ltr" style={{ textAlign: "start" }}>{u.phone}</td>
              <td><Badge tone={u.status === "active" ? "success" : "danger"}>{u.status === "active" ? L("فعّال", "Active") : L("موقوف", "Suspended")}</Badge></td>
              <td>{u.tier_name_ar && <span className="badge" style={{ background: `${u.tier_color}22`, color: u.tier_color }}>{u.tier_name_ar}</span>}</td>
              <td className="num">{money(u.wallet_balance)}</td><td className="num">{num(u.points_balance)}</td><td className="num">{u.orders_count}</td>
              <td className="num">{money(u.total_spent)}</td><td className="xs">{date(u.created_at)}</td>
            </tr>
          ))}
        </Table>
        {data && <Pager offset={offset} limit={LIMIT} total={data.total} onChange={(o) => setParams({ ...(params.get("q") ? { q: params.get("q")! } : {}), offset: String(o) })} />}
      </>}
      </>}
    </>
  );
}

/** «سيارات الزبائن»: how many cars of each size, and which makes and models. */
function CustomerCars() {
  const { data: d, error, reload } = useLoad<any>(api, "/admin/customers/cars");
  const [by, setBy] = useState<"models" | "makes">("models");
  const [all, setAll] = useState(false);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!d) return <SkeletonCards n={3} h={120} />;
  const kpi = (icon: React.ReactNode, label: string, value: number, tone = "") => (
    <div className="card" style={{ height: "100%" }}><div className="stat"><span className="label"><span className={`icon-tile ${tone}`} style={{ width: 30, height: 30, borderRadius: 9 }}>{icon}</span>{label}</span><span className="value num">{num(value)}</span></div></div>);
  const rows: { name: string; count: number }[] = by === "makes" ? d.makes.map((m: any) => ({ name: m.make || L("غير مكتوبة", "Not given"), count: m.count }))
    : d.models.map((m: any) => ({ name: [m.make, m.model].filter(Boolean).join(" ") || L("غير مكتوبة", "Not given"), count: m.count }));
  return (
    <div className="stack">
      <div className="kpis">
        {kpi(<Car size={16} />, L("مجموع السيارات", "Cars"), d.total, "gold")}
        {kpi(<Users size={16} />, L("زبائن عندهم سيارة", "Customers with a car"), d.owners, "aqua")}
        {kpi(<UserX size={16} />, L("زبائن بدون سيارة", "Customers without a car"), d.customers - d.owners)}
      </div>
      {!d.total ? <Empty title={L("ماكو سيارات بعد", "No cars yet")} text={L("من يضيف الزبون سيارته بالتطبيق تطلع هنا.", "Cars appear here once customers add them in the app.")} /> : <>
        <div className="card">
          <div className="card-title"><h3>{L("حسب الحجم", "By size")}</h3></div>
          <CarBars rows={d.types.map((t: any) => ({ name: pick(t, "name"), count: t.count }))} total={d.total} />
        </div>
        <div className="card">
          <div className="card-title"><h3>{by === "makes" ? L("حسب الشركة", "By make") : L("حسب السيارة", "By model")}</h3>
            <Segmented value={by} onChange={(v) => { setBy(v as any); setAll(false); }} options={[{ value: "models", label: L("السيارة", "Model") }, { value: "makes", label: L("الشركة", "Make") }]} /></div>
          <CarBars rows={all ? rows : rows.slice(0, 15)} total={d.total} />
          {rows.length > 15 && !all && <Button size="sm" variant="secondary" onClick={() => setAll(true)}>{L(`شوف الكل (${num(rows.length)})`, `Show all (${num(rows.length)})`)}</Button>}
        </div>
      </>}
      {d.company_cars > 0 && <span className="xs muted">{L(`سيارات الشركات (${num(d.company_cars)}) ما محسوبة هنا، تلگاها بصفحة الشركات.`, `Company cars (${num(d.company_cars)}) aren't counted here; see the Companies page.`)}</span>}
    </div>
  );
}

function CarBars({ rows, total }: { rows: { name: string; count: number }[]; total: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return <div className="stack" style={{ gap: 12 }}>{rows.map((r) => (
    <div key={r.name} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "5px 12px" }}>
      <b className="sm">{r.name}</b>
      <span className="num sm"><b>{num(r.count)}</b> <span className="xs muted">{r.count / total < 0.005 ? "<1" : Math.round((r.count / total) * 100)}%</span></span>
      <span style={{ gridColumn: "1 / -1", background: "var(--ink-50)", borderRadius: 4, height: 8, overflow: "hidden" }}>
        <span style={{ display: "block", width: `${(r.count / max) * 100}%`, height: "100%", background: "#257de0", borderRadius: 4 }} /></span>
    </div>))}</div>;
}

export function CustomerDetail() {
  const { id } = useParams();
  const { can, catalog, me } = useAdmin();
  const nav = useNavigate();
  const { data, error, reload } = useLoad<any>(api, `/admin/customers/${id}`, [id]);
  const [tab, setTab] = useState<"orders" | "wallet" | "subs" | "points" | "gifts" | "cars">("orders");
  const [adjust, setAdjust] = useState<"wallet" | "points" | "sub" | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonCards n={3} h={120} />;
  const u = data.customer;
  return (
    <div className="stack">
      <PageHead title={u.status === "deleted" ? L("حساب محذوف", "Deleted account") : (u.name || u.phone)} sub={u.status === "deleted" ? undefined : <span className="ltr">{u.phone}</span>} actions={u.status === "deleted" ? undefined : <>
        {can("orders.manage") && !me?.branch_id && <Button size="sm" variant="secondary" icon={<MessageCircle size={15} />} onClick={() => nav(`/support/${id}`)}>{L("مراسلة", "Message")}</Button>}
        {can("wallets.adjust") && <Button size="sm" variant="secondary" onClick={() => setAdjust("wallet")}>{L("تعديل المحفظة", "Adjust wallet")}</Button>}
        {can("customers.manage") && <Button size="sm" variant="secondary" onClick={() => setAdjust("points")}>{L("تعديل النقاط", "Adjust points")}</Button>}
        {can("customers.manage") && <Button size="sm" variant="secondary" onClick={() => setAdjust("sub")}>{L("منح اشتراك", "Grant plan")}</Button>}
        {can("customers.manage") && <Button size="sm" variant={u.status === "active" ? "soft-danger" : "primary"} onClick={async () => {
          const next = u.status === "active" ? "suspended" : "active";
          const r = await confirm.ask({ title: next === "suspended" ? L("إيقاف حساب الزبون؟", "Suspend customer?") : L("إعادة تفعيل الحساب؟", "Reactivate?"), reason: true, danger: next === "suspended",
            text: next === "suspended" ? L("سيتم تسجيل خروجه من جميع الأجهزة ولن يستطيع الطلب.", "They'll be signed out everywhere and can't order.") : undefined });
          if (!r) return;
          try { await api.post(`/admin/customers/${id}/status`, { status: next, reason: r }); toast.success(L("تم", "Done")); void reload(); } catch (e: any) { toast.error(e.message); }
        }}>{u.status === "active" ? L("إيقاف الحساب", "Suspend") : L("تفعيل الحساب", "Activate")}</Button>}
      </>} />
      {u.status === "deleted" && <div className="card" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}>{L("حذف الزبون حسابه من التطبيق — بياناته الشخصية مُسحت وبقيت طلباته للمحاسبة.", "The customer deleted their account; personal data erased, orders kept for accounting.")}</div>}
      {u.status === "suspended" && <div className="card" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}>{L("الحساب موقوف", "Suspended")}: {u.suspended_reason}</div>}
      <div className="kpis">
        <div className="card"><div className="stat"><span className="label">{L("رصيد المحفظة", "Wallet")}</span><span className="value num">{money(data.wallet_balance)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("النقاط", "Points")}</span><span className="value num">{num(u.points_balance)}</span><span className="xs muted">{u.tier_name_ar} • {L("مدى الحياة", "lifetime")} {num(u.lifetime_points)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("الطلبات المكتملة", "Completed orders")}</span><span className="value num">{data.totals.orders}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("إجمالي الإنفاق", "Total spent")}</span><span className="value num">{money(data.totals.spent)}</span></div></div>
      </div>
      <div className="card"><dl className="kv">
        <dt>{L("البريد", "Email")}</dt><dd>{u.email || "—"}</dd><dt>{L("رمز الدعوة", "Referral code")}</dt><dd className="ltr" style={{ textAlign: "start" }}>{u.referral_code}</dd>
        <dt>{L("اللغة", "Language")}</dt><dd>{u.locale}</dd><dt>{L("تاريخ التسجيل", "Joined")}</dt><dd>{dateTime(u.created_at)}</dd>
      </dl></div>
      <Tabs value={tab} onChange={setTab} options={[{ value: "orders", label: L("الطلبات", "Orders") }, { value: "wallet", label: L("المحفظة", "Wallet") }, { value: "subs", label: L("الاشتراكات", "Plans") },
        { value: "points", label: L("النقاط", "Points") }, { value: "gifts", label: L("الهدايا", "Gifts") }, { value: "cars", label: L("السيارات", "Cars") }]} />
      {tab === "orders" && <Table head={[L("الطلب", "Order"), L("الحالة", "Status"), L("الخدمة", "Service"), L("الكابتن", "Captain"), L("الدفع", "Payment"), L("المبلغ", "Total"), L("التقييم", "Rating"), L("التاريخ", "Date")]} empty={!data.orders.length}>
        {data.orders.map((o: any) => <tr key={o.id}><td><Link className="link num" to={`/orders/${o.id}`}>{o.order_no}</Link></td><td><StatusBadge status={o.status} /></td><td>{o.service_name_ar}</td><td>{o.captain_name || "—"}</td>
          <td>{paymentLabel(o.payment_method)}</td><td className="num">{money(o.total)}</td><td>{o.rating ? <Stars value={o.rating} size={12} /> : "—"}</td><td className="xs">{dateTime(o.created_at)}</td></tr>)}
      </Table>}
      {tab === "wallet" && <Table head={[L("النوع", "Type"), L("الوصف", "Description"), L("المبلغ", "Amount"), L("الرصيد بعد", "Balance after"), L("التاريخ", "Date")]} empty={!data.wallet.length}>
        {data.wallet.map((e: any) => <tr key={e.id}><td>{ledgerKind(e.kind)}</td><td className="small">{e.description}{e.reason ? <div className="xs faint">{e.reason}</div> : null}{e.order_no ? <span className="xs faint num">{" • "}<bdi>{e.order_no}</bdi></span> : null}</td>
          <td className="num" style={{ color: e.amount > 0 ? "var(--success)" : "var(--danger)" }}>{e.amount > 0 ? "+" : ""}{num(e.amount)}</td><td className="num">{num(e.balance_after)}</td><td className="xs">{dateTime(e.created_at)}</td></tr>)}
      </Table>}
      {tab === "subs" && <Table head={[L("الباقة", "Plan"), L("الحالة", "Status"), L("المتبقي", "Left"), L("ينتهي", "Expires"), L("المصدر", "Source"), L("تجديد تلقائي", "Auto-renew")]} empty={!data.subscriptions.length && !data.credits.length}>
        {data.subscriptions.map((s: any) => <tr key={s.id}><td>{s.plan_snapshot.name_ar}</td><td><Badge tone={s.status === "active" ? "success" : ""}>{s.status}</Badge></td><td className="num">{s.remaining} / {s.washes_total}</td><td className="xs">{date(s.expires_at)}</td><td>{s.source}</td><td>{s.auto_renew ? "✓" : "—"}</td></tr>)}
        {data.credits.map((c: any) => <tr key={c.id}><td>{L("غسلة مجانية", "Free wash")}: {c.service_name_ar}</td><td><Badge tone={c.status === "available" ? "success" : ""}>{c.status}</Badge></td><td>1</td><td className="xs">{date(c.expires_at)}</td><td>{c.source}</td><td>—</td></tr>)}
      </Table>}
      {tab === "points" && <Table head={[L("السبب", "Reason"), L("ملاحظة", "Note"), L("النقاط", "Points"), L("الرصيد بعد", "After"), L("التاريخ", "Date")]} empty={!data.points.length}>
        {data.points.map((p: any) => <tr key={p.id}><td>{p.reason}</td><td className="small">{p.note}</td><td className="num" style={{ color: p.points > 0 ? "var(--success)" : "var(--danger)" }}>{p.points > 0 ? "+" : ""}{p.points}</td><td className="num">{p.balance_after}</td><td className="xs">{dateTime(p.created_at)}</td></tr>)}
      </Table>}
      {tab === "gifts" && <Table head={[L("الاتجاه", "Direction"), L("النوع", "Kind"), L("المبلغ", "Amount"), L("الحالة", "Status"), L("المستلم", "Recipient"), L("التاريخ", "Date")]} empty={!data.gifts.length}>
        {data.gifts.map((g: any) => <tr key={g.id}><td>{g.sent ? L("مرسلة", "Sent") : L("مستلمة", "Received")}</td><td>{g.kind}</td><td className="num">{money(g.amount)}</td><td>{g.status}</td><td className="ltr" style={{ textAlign: "start" }}>{g.recipient_phone}</td><td className="xs">{dateTime(g.created_at)}</td></tr>)}
      </Table>}
      {tab === "cars" && <Table head={[L("السيارة", "Car"), L("النوع", "Type"), L("اللون", "Color"), L("اللوحة", "Plate")]} empty={!data.vehicles.length}>
        {data.vehicles.map((v: any) => <tr key={v.id}><td>{v.make} {v.model} {v.year ?? ""}</td><td>{v.type_ar}</td><td>{v.color || "—"}</td><td>{v.plate || "—"}</td></tr>)}
      </Table>}

      <AdjustSheet kind={adjust} onClose={() => setAdjust(null)} customerId={id!} plans={catalog?.plans ?? []} onDone={() => { setAdjust(null); void reload(); }} />
      {confirm.node}
    </div>
  );
}

function AdjustSheet({ kind, onClose, customerId, plans, onDone }: { kind: "wallet" | "points" | "sub" | null; onClose: () => void; customerId: string; plans: any[]; onDone: () => void }) {
  const [dir, setDir] = useState<"add" | "sub">("add");
  const [amount, setAmount] = useState(0);
  const [planId, setPlanId] = useState<number | null>(null);
  const [vtId, setVtId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(uid());
  const toast = useToast();
  const { me, catalog } = useAdmin();
  const plan = plans.find((p) => p.id === planId);
  const sizes = Object.keys(plan?.prices ?? {}).map(Number);
  const reset = () => { setAmount(0); setReason(""); setDir("add"); setKey(uid()); };
  return (
    <Sheet open={!!kind} onClose={() => { reset(); onClose(); }} title={kind === "wallet" ? L("تعديل رصيد المحفظة", "Adjust wallet") : kind === "points" ? L("تعديل النقاط", "Adjust points") : L("منح اشتراك", "Grant subscription")}>
      <div className="stack">
        {kind === "sub" ? (
          <Field label={L("الباقة", "Plan")}><select className="input" value={planId ?? ""} onChange={(e) => setPlanId(Number(e.target.value) || null)}><option value="">—</option>{plans.map((p) => <option key={p.id} value={p.id}>{pick(p, "name")}{Object.keys(p.prices ?? {}).length ? "" : ` — ${money(p.price)}`}</option>)}</select></Field>
        ) : <>
          <Segmented value={dir} onChange={setDir} options={[{ value: "add", label: L("إضافة", "Add") }, { value: "sub", label: L("خصم", "Deduct") }]} />
          <Field label={kind === "wallet" ? L("المبلغ (د.ع)", "Amount (IQD)") : L("عدد النقاط", "Points")}><input className="input ltr num" inputMode="numeric" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} /></Field>
        </>}
        {kind === "sub" && sizes.length > 0 && (
          <Field label={L("حجم السيارة", "Car size")}><select className="input" value={vtId ?? ""} onChange={(e) => setVtId(Number(e.target.value) || null)}><option value="">—</option>
            {sizes.map((id) => { const t = (catalog?.vehicleTypes ?? []).find((x: any) => x.id === id); return <option key={id} value={id}>{t ? pick(t, "name") : id} — {money(plan.prices[id])}</option>; })}</select></Field>
        )}
        <Field label={L("السبب (إلزامي، يظهر في سجل التدقيق)", "Reason (required, audited)")}><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="xs muted">{L(`سيُسجَّل الإجراء باسم ${me?.name}`, `Recorded under ${me?.name}`)}</div>
        <Button variant="primary" loading={busy} disabled={reason.trim().length < 3 || (kind === "sub" ? !planId || (sizes.length > 0 && !vtId) : amount <= 0)} onClick={async () => {
          setBusy(true);
          try {
            const signed = dir === "add" ? amount : -amount;
            if (kind === "wallet") await api.post(`/admin/customers/${customerId}/wallet-adjust`, { amount: signed, reason, requestKey: key });
            else if (kind === "points") await api.post(`/admin/customers/${customerId}/points-adjust`, { points: signed, reason });
            else await api.post(`/admin/customers/${customerId}/subscription`, { planId, reason, vehicleTypeId: sizes.length ? vtId : undefined });
            toast.success(L("تم التنفيذ", "Done")); reset(); onDone();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("تأكيد", "Confirm")}</Button>
      </div>
    </Sheet>
  );
}
