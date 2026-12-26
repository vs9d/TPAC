import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { dateTime, L, money, num, pick } from "../shared/i18n";
import { LEDGER_KIND, ledgerKind } from "../shared/status";
import { Badge, Button, ErrorBox, Segmented, SkeletonCards, Switch, useConfirm, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { rangeQuery, RangeBar, rangeText, useRange } from "./DateRange";
import { PageHead, Pager, Table } from "./kit";

const SYS: Record<string, [string, string, string]> = {
  escrow: ["أموال محجوزة لطلبات قيد التنفيذ", "Escrow (orders in progress)", "مدفوعات إلكترونية/محفظة لطلبات لم تكتمل بعد"],
  company_revenue: ["إيرادات الشركة (عمولات)", "Company revenue (commission)", ""],
  promo_expense: ["تكلفة الخصومات والمكافآت", "Discounts & rewards expense", "قيمة سالبة = ما تحمّلته الشركة"],
  deferred_revenue: ["إيرادات مؤجلة (اشتراكات وغسلات مسبقة)", "Deferred revenue (prepaid washes)", ""],
  gift_liability: ["التزامات الهدايا غير المستلمة", "Unclaimed gift liability", ""],
  gateway_clearing: ["تسوية بوابات الدفع", "Gateway clearing", "سالب = مبالغ مستلمة عبر البوابات"],
  captain_payouts: ["مدفوعات وتسويات الكباتن", "Captain payouts & settlements", ""],
  rewards_expense: ["مكافآت الكباتن", "Captain bonuses", ""],
  refund_expense: ["تعويضات", "Goodwill refunds", ""],
  adjustments: ["تعديلات يدوية", "Manual adjustments", "رصيد أضافته الإدارة للزبائن أو خصمته"],
  company_receivable: ["ديون الشركات (فواتير)", "Owed by companies", "سالب = مبالغ لم تسددها الشركات بعد"],
  company_receipts: ["تسديدات الشركات", "Company payments received", ""],
};

const PAID_BY: Record<string, [string, string]> = {
  cash: ["نقداً", "Cash"], wallet: ["من المحفظة", "Wallet"], gateway: ["دفع إلكتروني", "Online"], company: ["على حساب الشركات", "Company account"],
  subscription: ["غسلات من الاشتراكات", "Subscription washes"], credit: ["غسلات مجانية", "Free washes"],
};
const Stat = ({ label, value, sub, bad }: { label: string; value: string; sub?: string; bad?: boolean }) => (
  <div className="card"><div className="stat"><span className="label">{label}</span><span className="value num" style={{ color: bad ? "var(--danger)" : undefined }}>{value}</span>{sub && <span className="xs faint">{sub}</span>}</div></div>
);

/** What the company sold and earned between the two chosen dates. */
function Period({ p }: { p: any }) {
  const line = (label: string, value: string, hint?: string) => <div className="fin-row" key={label}><div><b>{label}</b>{hint && <div className="xs faint">{hint}</div>}</div><span className="num">{value}</span></div>;
  return (
    <>
      <div className="kpis fin-kpis">
        <Stat label={L("المبيعات", "Sales")} value={money(p.sales)} />
        <Stat label={L("حصة الشركة (عمولات)", "Company share (commission)")} value={money(p.commission)} />
        <Stat label={L("ربح الشركة", "Company profit")} value={money(p.net)} bad={p.net < 0} sub={L("بعد الخصومات والمكافآت والتعويضات", "After discounts, bonuses and goodwill")} />
        <Stat label={L("غسلات مكتملة", "Completed washes")} value={num(p.washes)} sub={p.cancelled ? L(`ملغية: ${num(p.cancelled)}`, `Cancelled: ${num(p.cancelled)}`) : undefined} />
      </div>
      <div className="card fin-list">
        {p.methods.map((m: any) => line(PAID_BY[m.method] ? L(PAID_BY[m.method][0], PAID_BY[m.method][1]) : m.method, money(m.sales), L(`عدد الغسلات: ${num(m.n)}`, `Washes: ${num(m.n)}`)))}
        {line(L("أرباح الكباتن من الغسلات", "Captains' earnings"), money(p.captain_earnings))}
        {line(L("تكلفة الخصومات والجوائز", "Discounts and prizes"), money(p.promo_cost), L("خصومات، كاش باك، عجلة الحظ، مكافآت النقاط", "Discounts, cashback, wheel, points rewards"))}
        {line(L("مكافآت الكباتن", "Captain bonuses"), money(p.captain_bonuses))}
        {line(L("تعويضات الزبائن", "Goodwill refunds"), money(p.goodwill))}
        {line(L("اشتراكات مباعة", "Subscriptions sold"), money(p.subscriptions.total), L(`العدد: ${num(p.subscriptions.n)}. لا تدخل بالمبيعات، وربحها يُحسب مع كل غسلة تُستخدم`, `Count: ${num(p.subscriptions.n)}. Not part of sales; profit is counted as each wash is used`))}
      </div>
      <p className="xs faint" style={{ margin: 0 }}>{L("ربح الشركة قبل مصاريفك الخارجية مثل المواد والإعلانات ورسوم بوابة الدفع.", "Profit is before outside costs such as supplies, ads and gateway fees.")}</p>
    </>
  );
}

export function Finance() {
  const [range, setRange] = useRange();
  const qs = rangeQuery(range);
  const { data, error, loading, reload } = useLoad<any>(api, `/admin/finance/summary${qs ? `?${qs}` : ""}`, [qs]);
  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonCards n={4} h={90} />;
  const t = data.totals;
  return (
    <div className="stack">
      <PageHead title={L("الملخص المالي", "Finance overview")} sub={L("كل الأرقام محسوبة من دفتر القيود المزدوج غير القابل للتعديل", "All figures come from the immutable double-entry ledger")} />
      <RangeBar value={range} onChange={setRange} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      <h2 className="fin-h">{L("حساب الفترة", "This period")} <small>{rangeText(range)}</small></h2>
      <div className="stack" style={{ opacity: loading ? .55 : 1, transition: "opacity .15s" }}><Period p={data.period} /></div>
      <h2 className="fin-h">{L("الأرصدة الحالية", "Balances now")} <small>{L("ما تتغير بتغيير التاريخ", "Not affected by the dates")}</small></h2>
      <div className="kpis fin-kpis">
        <div className="card"><div className="stat"><span className="label">{L("محافظ الزبائن", "Customer wallets")}</span><span className="value num">{money(t.customer_wallets)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("أرصدة كباتن متاحة", "Captain available")}</span><span className="value num">{money(t.captain_available)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("أرباح كباتن معلّقة", "Captain pending")}</span><span className="value num">{money(t.captain_pending)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("نقد بذمة الكباتن", "Cash owed by captains")}</span><span className="value num" style={{ color: t.captain_cash_debt ? "var(--danger)" : undefined }}>{money(t.captain_cash_debt)}</span></div></div>
      </div>
      <div className={`card row`} style={{ background: t.integrity_issues ? "var(--danger-bg)" : "var(--success-bg)" }}>
        {t.integrity_issues ? <ShieldAlert color="var(--danger)" /> : <ShieldCheck color="var(--success)" />}
        <div className="grow"><b>{t.integrity_issues ? L(`تنبيه: ${t.integrity_issues} حساب لا يطابق مجموع قيوده`, `Warning: ${t.integrity_issues} accounts don't match their entries`) : L("سلامة الدفتر: كل الأرصدة مطابقة لقيودها وكل معاملة متوازنة", "Ledger integrity: every balance matches its entries and every transaction balances")}</b></div>
      </div>
      <Table head={[L("الحساب", "Account"), L("حركة الفترة", "Moved in period"), L("الرصيد الحالي", "Balance now"), ""]}>
        {data.system.map((a: any) => <tr key={a.id}><td><b>{SYS[a.kind] ? L(SYS[a.kind][0], SYS[a.kind][1]) : a.kind}</b>{SYS[a.kind]?.[2] && <div className="xs faint">{SYS[a.kind][2]}</div>}</td>
          <td className="num">{num(data.period.movement[a.kind] ?? 0)}</td><td className="num" style={{ color: a.balance < 0 ? "var(--danger)" : undefined }}>{num(a.balance)}</td><td><Link className="link small" to={`/transactions`}>{L("المعاملات", "Transactions")}</Link></td></tr>)}
        <tr><td><b>{L("أموال محجوزة لطلبات سحب", "Held for withdrawals")}</b></td><td>—</td><td className="num">{num(t.captain_hold)}</td><td><Link className="link small" to="/withdrawals">{L("السحوبات", "Withdrawals")}</Link></td></tr>
      </Table>
    </div>
  );
}

const LIMIT = 50;
export function Transactions() {
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const [range, setRange] = useRange();
  const dates = rangeQuery(range);
  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset), ...(kind ? { kind } : {}), ...(term ? { q: term } : {}), ...Object.fromEntries(new URLSearchParams(dates)) }).toString();
  const { data, error, reload } = useLoad<any[]>(api, `/admin/finance/transactions?${qs}`, [qs]);
  return (
    <>
      <PageHead title={L("سجل المعاملات المالية", "Ledger")} sub={L("كل معاملة متوازنة (مجموع قيودها صفر) ولا يمكن تعديلها أو حذفها", "Every transaction balances to zero and can never be edited or deleted")} />
      <RangeBar value={range} onChange={(v) => { setOffset(0); setRange(v); }} />
      <div className="toolbar">
        <form className="input-group" style={{ flex: 1, minWidth: 240 }} onSubmit={(e) => { e.preventDefault(); setOffset(0); setTerm(q.trim()); }}><span className="addon"><Search size={16} /></span><input className="input" placeholder={L("رقم الطلب أو الوصف أو السبب", "Order no, description or reason")} value={q} onChange={(e) => setQ(e.target.value)} /></form>
        <select className="input" value={kind} onChange={(e) => { setOffset(0); setKind(e.target.value); }}><option value="">{L("كل الأنواع", "All kinds")}</option>{Object.keys(LEDGER_KIND).map((k) => <option key={k} value={k}>{ledgerKind(k)}</option>)}</select>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={6} h={50} /> : <>
        <Table head={[L("التاريخ", "Date"), L("النوع", "Kind"), L("الوصف", "Description"), L("القيود", "Entries"), L("بواسطة", "By")]} empty={!data.length}>
          {data.map((t) => <tr key={t.id}>
            <td className="xs">{dateTime(t.created_at)}</td><td>{ledgerKind(t.kind)}</td>
            <td className="small">{t.description}{t.order_no && <span className="faint num">{" • "}<bdi>{t.order_no}</bdi></span>}{t.reason && <div className="xs faint">{t.reason}</div>}</td>
            <td>{t.entries.map((e: any, i: number) => <div key={i} className="row between xs" style={{ gap: 14 }}><span className="muted">{e.owner_type}/{e.kind}</span><span className="num" style={{ color: e.amount > 0 ? "var(--success)" : "var(--danger)" }}>{e.amount > 0 ? "+" : ""}{num(e.amount)}</span></div>)}</td>
            <td className="small">{t.admin_name ?? t.actor_type ?? L("النظام", "System")}</td>
          </tr>)}
        </Table>
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - LIMIT))}>{L("الأحدث", "Newer")}</Button>
          <Button size="sm" variant="secondary" disabled={data.length < LIMIT} onClick={() => setOffset(offset + LIMIT)}>{L("الأقدم", "Older")}</Button>
        </div>
      </>}
    </>
  );
}

const PAY: Record<string, string> = { created: "", pending: "warning", succeeded: "success", failed: "danger", cancelled: "" };
export function Payments() {
  const [range, setRange] = useRange();
  const qs = rangeQuery(range);
  const { data, error, reload } = useLoad<any[]>(api, `/admin/payments${qs ? `?${qs}` : ""}`, [qs]);
  return (
    <>
      <PageHead title={L("المدفوعات الإلكترونية", "Online payments")} sub={L("تُعتمد العملية فقط بعد التحقق منها مع بوابة الدفع", "A payment counts only after server-side verification with the gateway")} />
      <RangeBar value={range} onChange={setRange} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={6} h={44} /> : (
        <Table head={[L("التاريخ", "Date"), L("الزبون", "Customer"), L("الغرض", "Purpose"), L("البوابة", "Gateway"), L("المبلغ", "Amount"), L("الحالة", "Status"), L("مرجع البوابة", "Gateway ref"), L("تحقق", "Verified")]} empty={!data.length}>
          {data.map((p) => <tr key={p.id}><td className="xs">{dateTime(p.created_at)}</td><td>{p.customer_name || "—"}<div className="xs faint ltr" style={{ textAlign: "start" }}>{p.customer_phone}</div></td>
            <td>{p.purpose}{p.purpose === "order" && p.ref_id && <> • <Link className="link" to={`/orders/${p.ref_id}`}>{L("الطلب", "order")}</Link></>}</td><td>{p.gateway}</td><td className="num">{money(p.amount)}</td>
            <td><Badge tone={PAY[p.status]}>{p.status}</Badge>{p.error && <div className="xs ltr" style={{ color: "var(--danger, #c0392b)", marginTop: 4, maxWidth: 320, whiteSpace: "normal", wordBreak: "break-word", textAlign: "start" }}>{p.error}</div>}</td><td className="xs ltr">{p.gateway_ref ?? "—"}</td><td className="xs">{p.verified_at ? dateTime(p.verified_at) : "—"}</td></tr>)}
        </Table>
      )}
    </>
  );
}

const METHOD: Record<string, [string, string]> = { cash_office: ["نقداً من المكتب", "Cash at office"], zaincash: ["زين كاش", "ZainCash"], qi_card: ["كي كارد", "Qi Card"], bank: ["تحويل بنكي", "Bank"] };
export function Withdrawals() {
  const [status, setStatus] = useState("requested");
  const { data, error, reload } = useLoad<any[]>(api, `/admin/withdrawals${status ? `?status=${status}` : ""}`, [status]);
  const toast = useToast();
  const confirm = useConfirm();
  const process = async (w: any, action: "paid" | "rejected") => {
    const note = await confirm.ask({ title: action === "paid" ? L(`تأكيد دفع ${money(w.amount)} لـ ${w.captain_name}؟`, `Confirm paying ${money(w.amount)} to ${w.captain_name}?`) : L("رفض طلب السحب؟", "Reject withdrawal?"),
      text: action === "paid" ? L("أكّد فقط بعد تحويل المبلغ فعلياً. سيُقيَّد السحب نهائياً.", "Confirm only after actually transferring the money.") : L("سيعود المبلغ إلى رصيد الكابتن المتاح.", "The amount returns to the captain's available balance."),
      reason: true, danger: action === "rejected", confirm: action === "paid" ? L("تم الدفع", "Mark paid") : L("رفض", "Reject") });
    if (!note) return;
    try { await api.post(`/admin/withdrawals/${w.id}/process`, { action, note }); toast.success(L("تم", "Done")); void reload(); } catch (e: any) { toast.error(e.message); }
  };
  return (
    <>
      <PageHead title={L("طلبات سحب الكباتن", "Captain withdrawals")} actions={<Segmented value={status} onChange={setStatus} options={[{ value: "requested", label: L("قيد المعالجة", "Open") }, { value: "paid", label: L("مدفوعة", "Paid") }, { value: "rejected", label: L("مرفوضة", "Rejected") }, { value: "", label: L("الكل", "All") }]} />} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={5} h={44} /> : (
        <Table head={[L("الكابتن", "Captain"), L("المبلغ", "Amount"), L("الطريقة", "Method"), L("التفاصيل", "Details"), L("الطلب", "Requested"), L("الحالة", "Status"), ""]} empty={!data.length}>
          {data.map((w) => <tr key={w.id}><td><Link className="link" to={`/captains/${w.captain_id}`}>{w.captain_name}</Link><div className="xs faint ltr" style={{ textAlign: "start" }}>{w.captain_phone}</div></td>
            <td className="num bold">{money(w.amount)}</td><td>{METHOD[w.method] ? L(METHOD[w.method][0], METHOD[w.method][1]) : w.method}</td><td className="xs ltr">{Object.values(w.details ?? {}).join(" ") || "—"}</td>
            <td className="xs">{dateTime(w.requested_at)}</td><td><Badge tone={w.status === "paid" ? "success" : w.status === "rejected" ? "danger" : "warning"}>{w.status}</Badge>{w.note && <div className="xs faint">{w.note}</div>}</td>
            <td style={{ whiteSpace: "nowrap" }}>{w.status === "requested" && <><Button size="sm" variant="primary" icon={<CheckCircle2 size={14} />} onClick={() => process(w, "paid")}>{L("دُفع", "Paid")}</Button> <Button size="sm" variant="soft-danger" onClick={() => process(w, "rejected")}>{L("رفض", "Reject")}</Button></>}</td></tr>)}
        </Table>
      )}
      {confirm.node}
    </>
  );
}

export function Gateways() {
  const { data, error, reload } = useLoad<any[]>(api, "/admin/gateways");
  const settings = useLoad<any>(api, "/admin/settings");
  const { can } = useAdmin();
  const toast = useToast();
  const o = settings.data?.orders;
  const setMethod = async (k: string, v: boolean) => {
    try { await api.put("/admin/settings/orders", { [k]: v }); void settings.reload(); toast.success(L("تم الحفظ", "Saved")); } catch (e: any) { toast.error(e.message); }
  };
  return (
    <div className="stack">
      <PageHead title={L("طرق وبوابات الدفع", "Payment methods & gateways")} />
      <div className="card">
        <div className="card-title"><h3>{L("طرق الدفع المتاحة للزبون", "Methods offered to customers")}</h3></div>
        {o && <div className="stack-sm">
          {([["allow_cash", "الدفع نقداً عند الاستلام", "Cash on delivery"], ["allow_wallet", "المحفظة", "Wallet"], ["allow_gateway", "الدفع الإلكتروني عبر البوابات", "Online payment (gateways)"]] as const).map(([k, ar, en]) => (
            <div key={k} className="row between"><span>{L(ar, en)}</span><Switch on={!!o[k]} disabled={!can("settings.manage")} onChange={(v) => setMethod(k, v)} /></div>))}
        </div>}
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={2} /> : data.map((g) => (
        <div key={g.key} className="card row">
          <div className="grow">
            <div className="bold">{pick(g, "name")} <span className="xs faint ltr">({g.key})</span></div>
            <div className="small" style={{ marginTop: 4 }}>{g.configured ? <Badge tone="success">{L("مُهيّأة بمفاتيح الخادم", "Configured on the server")}</Badge> : <Badge tone="warning">{L("غير مُهيّأة — أضف مفاتيح التاجر في متغيرات البيئة", "Not configured — add merchant keys to server env")}</Badge>}</div>
            {g.key === "sandbox" && <div className="xs muted" style={{ marginTop: 4 }}>{L("بوابة اختبار داخلية لا تنقل أموالاً حقيقية؛ معطّلة تلقائياً في بيئة الإنتاج.", "Internal test gateway — moves no real money; disabled automatically in production.")}</div>}
          </div>
          <Switch on={g.is_enabled} disabled={!can("payments.manage") || (!g.configured && !g.is_enabled)} onChange={async (v) => {
            try { await api.put(`/admin/gateways/${g.key}`, { is_enabled: v }); void reload(); toast.success(v ? L("فُعّلت البوابة", "Gateway enabled") : L("عُطّلت البوابة", "Gateway disabled")); } catch (e: any) { toast.error(e.message); }
          }} />
        </div>
      ))}
    </div>
  );
}


const CB_STATUS: Record<string, [string, string, string]> = {
  pending: ["الغسلة بعدها ما خلصت", "Wash not done yet", ""], ready: ["ينتظر تأكيدك", "Waiting for you", "warning"],
  approved: ["انضاف للمحفظة", "Added to wallet", "success"], rejected: ["مرفوض", "Rejected", "danger"], cancelled: ["الطلب انلغى", "Order cancelled", ""],
};
export function Cashbacks() {
  const [status, setStatus] = useState("ready");
  const { data, error, reload } = useLoad<{ rows: any[]; summary: any }>(api, `/admin/cashbacks${status ? `?status=${status}` : ""}`, [status]);
  const toast = useToast();
  const confirm = useConfirm();
  const decide = async (r: any, action: "approve" | "reject") => {
    const note = await confirm.ask(action === "approve"
      ? { title: L(`تضيف ${money(r.amount)} لمحفظة ${r.customer_name || r.customer_phone}؟`, `Add ${money(r.amount)} to ${r.customer_name || r.customer_phone}'s wallet?`),
          text: L(`أكّد بس إذا تأكدت إن غسلة الطلب ${r.order_no} تمت صح. المبلغ ينضاف مرة وحدة ويوصله إشعار.`, `Confirm only if order ${r.order_no} was really washed. It is added once and the customer is notified.`),
          confirm: L("أكّد وأضف للمحفظة", "Confirm & add") }
      : { title: L("رفض الكاش باك؟", "Reject this cashback?"), text: L("الزبون يوصله إشعار بالسبب، وما ينضاف شي لمحفظته.", "The customer is told the reason; nothing is added."), reason: true, danger: true, confirm: L("رفض", "Reject") });
    if (!note) return;
    try {
      await api.post(`/admin/cashbacks/${r.id}/${action}`, action === "reject" ? { note } : {});
      toast.success(action === "approve" ? L("انضاف للمحفظة", "Added to the wallet") : L("انرفض", "Rejected"));
      void reload();
    } catch (e: any) { toast.error(e.message); }
  };
  const k = data?.summary;
  return (
    <>
      <PageHead title={L("الكاش باك", "Cashback")} sub={L("أكواد الكاش باك: الزبون يدفع كامل، ومن تخلص الغسلة تأكدها هنا وينضاف المبلغ لمحفظته", "Cashback codes: full price now, confirm the wash here and the amount goes to the wallet")}
        actions={<Segmented value={status} onChange={setStatus} options={[{ value: "ready", label: L("ينتظر التأكيد", "To confirm") }, { value: "pending", label: L("غسلات جارية", "In progress") }, { value: "approved", label: L("انضافت", "Added") }, { value: "rejected", label: L("مرفوضة", "Rejected") }, { value: "", label: L("الكل", "All") }]} />} />
      {k && <div className="kpis" style={{ marginBottom: 14 }}>
        <div className="card"><div className="stat"><span className="label">{L("ينتظر تأكيدك", "Waiting for you")}</span><span className="value num">{num(k.ready)}</span><span className="xs muted">{money(k.ready_amount)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("غسلات جارية", "Washes in progress")}</span><span className="value num">{num(k.pending)}</span></div></div>
        <div className="card"><div className="stat"><span className="label">{L("كل اللي انضاف للمحافظ", "Paid to wallets")}</span><span className="value num">{money(k.paid_amount)}</span></div></div>
      </div>}
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={5} h={44} /> : (
        <Table head={[L("الزبون", "Customer"), L("الطلب", "Order"), L("الكود", "Code"), L("المبلغ المدفوع", "Paid"), L("الكاش باك", "Cashback"), L("الحالة", "Status"), ""]} empty={!data.rows.length}>
          {data.rows.map((r) => <tr key={r.id}>
            <td><Link className="link" to={`/customers/${r.user_id}`}>{r.customer_name || "—"}</Link><div className="xs faint ltr" style={{ textAlign: "start" }}>{r.customer_phone}</div></td>
            <td><Link className="link num" to={`/orders/${r.order_id}`}>{r.order_no}</Link><div className="xs faint">{dateTime(r.completed_at || r.created_at)}</div></td>
            <td className="ltr bold">{r.promo_code ?? "—"}</td>
            <td className="num">{money(r.total)}</td>
            <td className="num bold">{money(r.amount)}</td>
            <td><Badge tone={CB_STATUS[r.status]?.[2]}>{CB_STATUS[r.status] ? L(CB_STATUS[r.status][0], CB_STATUS[r.status][1]) : r.status}</Badge>
              {(r.note || r.decided_by_name) && <div className="xs faint">{[r.decided_by_name, r.note].filter(Boolean).join(" • ")}</div>}</td>
            <td style={{ whiteSpace: "nowrap" }}>{r.status === "ready" && <><Button size="sm" variant="primary" icon={<CheckCircle2 size={14} />} onClick={() => decide(r, "approve")}>{L("أكّد", "Confirm")}</Button> <Button size="sm" variant="soft-danger" onClick={() => decide(r, "reject")}>{L("رفض", "Reject")}</Button></>}</td>
          </tr>)}
        </Table>
      )}
      {confirm.node}
    </>
  );
}
