import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Award, Banknote, Gift, Info, TrendingUp, Trophy } from "lucide-react";
import { BarChart, Ring } from "../shared/charts";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { ledgerKind } from "../shared/status";
import { Badge, Button, Empty, ErrorBox, Field, Segmented, Sheet, Skeleton, SkeletonCards, Tabs, useToast } from "../shared/ui";
import { api, sock } from "./ctx";

const BUCKET: Record<string, [string, string]> = { available: ["متاح", "Available"], pending: ["معلّق", "Pending"], withdrawal_hold: ["محجوز للسحب", "On hold"] };
const W_STATUS: Record<string, [string, string, string]> = { requested: ["قيد المعالجة", "Processing", "warning"], paid: ["مدفوع", "Paid", "success"], rejected: ["مرفوض", "Rejected", "danger"] };
const METHODS: { value: string; ar: string; en: string; field?: [string, string, string] }[] = [
  { value: "cash_office", ar: "استلام نقدي من المكتب", en: "Cash at office" },
  { value: "zaincash", ar: "زين كاش", en: "ZainCash", field: ["wallet", "رقم محفظة زين كاش", "ZainCash number"] },
  { value: "qi_card", ar: "كي كارد", en: "Qi Card", field: ["card", "رقم البطاقة / الحساب", "Card / account number"] },
  { value: "bank", ar: "تحويل بنكي", en: "Bank transfer", field: ["iban", "رقم الحساب IBAN", "IBAN"] },
];

export function CaptainWallet() {
  const { data, loading, error, reload } = useLoad<any>(api, "/captain/wallet");
  const [tab, setTab] = useState<"entries" | "withdrawals">("entries");
  const [withdraw, setWithdraw] = useState(false);
  useSocketEvent(sock, "wallet:update", () => void reload());
  useSocketEvent(sock, "notification", (n: any) => { if (["settlement", "withdrawal", "reward"].includes(n.kind)) void reload(); });
  const b = data?.balances;

  return (
    <>
      <div className="topbar"><h1>{L("أرباحي", "Earnings")}</h1></div>
      <main className="app-main stack">
        {error && <ErrorBox message={error} onRetry={reload} />}
        <div className="card ink pad-lg">
          <div className="muted small">{L("الرصيد القابل للسحب", "Withdrawable balance")}</div>
          <div className="num" style={{ fontSize: 32, fontWeight: 700, marginTop: 6, color: b && b.available < 0 ? "#ffb4b4" : undefined }}>{b ? money(b.available) : <Skeleton h={34} w={160} style={{ opacity: .2 }} />}</div>
          {b && b.available < 0 && <div className="small" style={{ color: "#ffb4b4", marginTop: 4 }}>{L("عليك مبالغ نقدية محصّلة للشركة — تُسوّى من الأرباح القادمة أو بالتسليم للمكتب", "You owe collected cash — settled from upcoming earnings or at the office")}</div>}
          <div className="grid-2" style={{ marginTop: 16 }}>
            <div><div className="xs muted">{L("أرباح معلّقة", "Pending")}</div><b className="num">{b ? money(b.pending) : "—"}</b></div>
            <div><div className="xs muted">{L("محجوز لطلبات السحب", "On hold")}</div><b className="num">{b ? money(b.withdrawal_hold) : "—"}</b></div>
          </div>
          <Button variant="primary" style={{ marginTop: 16 }} icon={<Banknote size={18} />} disabled={!b || b.available < (data?.min_withdrawal ?? 0)} onClick={() => setWithdraw(true)}>{L("طلب سحب", "Withdraw")}</Button>
          {b && b.available < (data?.min_withdrawal ?? 0) && <div className="xs muted" style={{ marginTop: 6 }}>{L(`الحد الأدنى للسحب ${num(data.min_withdrawal)} د.ع`, `Minimum withdrawal ${num(data.min_withdrawal)} IQD`)}</div>}
        </div>
        <div className="card flat row small"><Info size={16} className="faint" /><span className="muted">{L("أرباح الطلبات المدفوعة إلكترونياً تبقى «معلّقة» لفترة قصيرة ثم تصبح متاحة للسحب تلقائياً. في الطلبات النقدية تحتفظ بالمبلغ وتُخصم عمولة الشركة من رصيدك.", "Online-paid earnings stay pending briefly, then become withdrawable automatically. For cash orders you keep the cash and the company commission is deducted from your balance.")}</span></div>

        {data && <div className="grid-3">
          <div className="card center" style={{ padding: 12 }}><TrendingUp size={18} color="var(--aqua-500)" /><div className="bold num small">{money(data.totals.total_earnings)}</div><div className="xs muted">{L("إجمالي الأرباح", "Total earned")}</div></div>
          <div className="card center" style={{ padding: 12 }}><Banknote size={18} color="var(--aqua-500)" /><div className="bold num small">{money(data.totals.total_commission)}</div><div className="xs muted">{L("عمولات الشركة", "Commission")}</div></div>
          <div className="card center" style={{ padding: 12 }}><Gift size={18} color="var(--aqua-500)" /><div className="bold num small">{money(data.totals.total_rewards)}</div><div className="xs muted">{L("المكافآت", "Bonuses")}</div></div>
        </div>}

        <Tabs value={tab} onChange={setTab} options={[{ value: "entries", label: L("الحركات", "Activity") }, { value: "withdrawals", label: L("طلبات السحب", "Withdrawals") }]} />
        {loading && !data ? <SkeletonCards n={4} h={60} /> : tab === "entries" ? (
          !data?.entries.length ? <Empty icon={<Banknote size={26} />} title={L("لا توجد حركات بعد", "No activity yet")} /> : (
            <div className="card" style={{ padding: "4px 16px" }}><div className="list">{data.entries.map((e: any) => (
              <div key={`${e.bucket}-${e.id}`} className="list-row">
                <div className={`icon-tile ${e.amount > 0 ? "success" : ""}`}>{e.amount > 0 ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</div>
                <div className="grow"><div className="small bold">{ledgerKind(e.kind)}{e.order_no ? <span className="faint num">{" • "}<bdi>{e.order_no}</bdi></span> : null}</div>
                  <div className="xs muted">{L(BUCKET[e.bucket][0], BUCKET[e.bucket][1])} • {dateTime(e.created_at)}</div>
                  {e.reason && <div className="xs faint">{e.reason}</div>}</div>
                <b className="num" style={{ color: e.amount > 0 ? "var(--success)" : undefined }}>{e.amount > 0 ? "+" : "−"}{num(Math.abs(e.amount))}</b>
              </div>))}</div></div>
          )
        ) : !data?.withdrawals.length ? <Empty icon={<Banknote size={26} />} title={L("لا توجد طلبات سحب", "No withdrawals")} /> : (
          <div className="stack-sm">{data.withdrawals.map((w: any) => {
            const st = W_STATUS[w.status];
            const m = METHODS.find((x) => x.value === w.method);
            return <div key={w.id} className="card">
              <div className="row between"><b className="num">{money(w.amount)}</b><Badge tone={st[2]}>{L(st[0], st[1])}</Badge></div>
              <div className="xs muted" style={{ marginTop: 4 }}>{m ? L(m.ar, m.en) : w.method} • {dateTime(w.requested_at)}</div>
              {w.note && <div className="small" style={{ marginTop: 6 }}>{w.note}</div>}
            </div>;
          })}</div>
        )}
      </main>
      <WithdrawSheet open={withdraw} onClose={() => setWithdraw(false)} max={b?.available ?? 0} min={data?.min_withdrawal ?? 0} onDone={() => { setWithdraw(false); void reload(); }} />
    </>
  );
}

function WithdrawSheet({ open, onClose, max, min, onDone }: { open: boolean; onClose: () => void; max: number; min: number; onDone: () => void }) {
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState("cash_office");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const m = METHODS.find((x) => x.value === method)!;
  const valid = amount >= min && amount <= max && (!m.field || detail.trim().length >= 4);
  return (
    <Sheet open={open} onClose={onClose} title={L("طلب سحب", "Withdrawal request")}>
      <div className="stack">
        <Field label={L("المبلغ", "Amount")} hint={L(`من ${num(min)} إلى ${num(max)} د.ع`, `${num(min)}–${num(max)} IQD`)}>
          <div className="row"><input className="input ltr num grow" inputMode="numeric" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} />
            <Button variant="secondary" onClick={() => setAmount(max)}>{L("الكل", "All")}</Button></div>
        </Field>
        <Field label={L("طريقة الاستلام", "Payout method")}>
          <div className="stack-sm">{METHODS.map((x) => <button key={x.value} className={`tile ${method === x.value ? "on" : ""}`} style={{ width: "100%" }} onClick={() => setMethod(x.value)}><span className="grow" style={{ textAlign: "start" }}>{L(x.ar, x.en)}</span><span className="tick" /></button>)}</div>
        </Field>
        {m.field && <Field label={L(m.field[1], m.field[2])}><input className="input ltr" value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>}
        <p className="xs muted">{L("يُحجز المبلغ من رصيدك فوراً، وتعالجه المحاسبة. عند الرفض يعود المبلغ لرصيدك.", "The amount is held immediately and processed by accounting. If rejected, it returns to your balance.")}</p>
        <Button variant="primary" size="lg" block loading={busy} disabled={!valid} onClick={async () => {
          setBusy(true);
          try { await api.post("/captain/withdrawals", { amount, method, details: m.field ? { [m.field[0]]: detail.trim() } : {} }); toast.success(L("أُرسل طلب السحب", "Withdrawal requested")); onDone(); }
          catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("إرسال الطلب", "Submit")}</Button>
      </div>
    </Sheet>
  );
}

export function Stats() {
  const { data, error, reload } = useLoad<any>(api, "/captain/stats");
  const [period, setPeriod] = useState<"today" | "month" | "prev_month">("today");
  const p = data?.[period];
  const days = data?.daily ?? [];
  return (
    <>
      <div className="topbar"><h1>{L("إحصائياتي", "My stats")}</h1></div>
      <main className="app-main stack">
        {error && <ErrorBox message={error} onRetry={reload} />}
        <Segmented value={period} onChange={setPeriod} options={[{ value: "today", label: L("اليوم", "Today") }, { value: "month", label: L("هذا الشهر", "This month") }, { value: "prev_month", label: L("الشهر الماضي", "Last month") }]} />
        {!p ? <SkeletonCards n={2} h={120} /> : <>
          <div className="grid-2">
            <Stat label={L("الطلبات المكتملة", "Completed")} value={num(p.completed)} />
            <Stat label={L("الأرباح", "Earnings")} value={money(p.earnings)} small />
            <Stat label={L("الطلبات المستلمة", "Offers received")} value={num(p.offers_received)} />
            <Stat label={L("المقبولة / المرفوضة", "Accepted / declined")} value={`${num(p.accepted)} / ${num(p.declined)}`} />
            <Stat label={L("ساعات العمل", "Online hours")} value={num(p.online_hours)} />
            <Stat label={L("المكافآت", "Bonuses")} value={money(p.rewards)} small />
          </div>
          <div className="card row" style={{ justifyContent: "space-around" }}>
            <div className="center"><Ring value={p.acceptance_rate ?? 0} label={p.acceptance_rate == null ? "—" : `${p.acceptance_rate}%`} /><div className="xs muted" style={{ marginTop: 6 }}>{L("نسبة القبول", "Acceptance")}</div></div>
            <div className="center"><Ring value={p.completion_rate ?? 0} color="var(--success)" label={p.completion_rate == null ? "—" : `${p.completion_rate}%`} /><div className="xs muted" style={{ marginTop: 6 }}>{L("نسبة الإنجاز", "Completion")}</div></div>
            <div className="center"><Ring value={((p.rating ?? 0) / 5) * 100} color="var(--gold)" label={p.rating == null ? "—" : Number(p.rating).toFixed(1)} /><div className="xs muted" style={{ marginTop: 6 }}>{L("التقييم", "Rating")}</div></div>
          </div>
        </>}
        {data && <div className="card ink row">
          <Trophy size={28} color="var(--gold)" />
          <div className="grow"><div className="bold">{L(`ترتيبك هذا الشهر: #${data.rank}`, `This month's rank: #${data.rank}`)}</div><div className="xs muted">{L(`من بين ${data.rank_total} كابتن • متوسط ${data.month_avg_per_day} غسلة يومياً`, `of ${data.rank_total} captains • ${data.month_avg_per_day} washes/day avg`)}</div></div>
        </div>}
        <div className="card">
          <div className="card-title"><h3>{L("أرباح هذا الشهر يومياً", "Daily earnings this month")}</h3></div>
          {!data ? <Skeleton h={200} /> : days.length === 0 ? <Empty title={L("لا توجد غسلات مكتملة هذا الشهر بعد", "No completed washes this month yet")} /> :
            <BarChart data={days.map((d: any) => ({ ...d, label: d.day.slice(8) }))} x="label" series={[{ key: "earnings", label: L("الأرباح", "Earnings"), color: "var(--aqua-500)" }]} format={(n) => num(n)} />}
        </div>
      </main>
    </>
  );
}
const Stat = ({ label, value, small }: { label: string; value: string; small?: boolean }) =>
  <div className="card"><div className="stat"><span className="label">{label}</span><span className="value num" style={small ? { fontSize: 19 } : undefined}>{value}</span></div></div>;

const RULE_KIND: Record<string, [string, string]> = { orders_count: ["عدد الطلبات", "Orders"], rating: ["التقييم", "Rating"], online_hours: ["ساعات العمل", "Online hours"], campaign: ["حملة", "Campaign"] };
const PERIOD: Record<string, [string, string]> = { daily: ["يومي", "Daily"], weekly: ["أسبوعي", "Weekly"], monthly: ["شهري", "Monthly"], campaign: ["حملة", "Campaign"] };

export function Rewards() {
  const { data, error, reload } = useLoad<any>(api, "/captain/rewards");
  return (
    <>
      <div className="topbar"><h1>{L("المكافآت", "Rewards")}</h1></div>
      <main className="app-main stack">
        {error && <ErrorBox message={error} onRetry={reload} />}
        <div className="section-title" style={{ marginTop: 0 }}><h2>{L("المكافآت المتاحة", "Available bonuses")}</h2></div>
        {!data ? <SkeletonCards n={2} /> : !data.rules.length ? <Empty icon={<Award size={26} />} title={L("لا توجد مكافآت فعّالة حالياً", "No active bonuses right now")} text={L("ستصلك إشعارات عند إطلاق مكافآت جديدة", "You'll be notified when new bonuses launch")} /> : data.rules.map((r: any) => (
          <div key={r.id} className="card row">
            <div className="icon-tile gold"><Award size={20} /></div>
            <div className="grow"><div className="bold small">{pick(r, "name")}</div>
              <div className="xs muted">{L(PERIOD[r.period][0], PERIOD[r.period][1])} • {L(RULE_KIND[r.kind][0], RULE_KIND[r.kind][1])}
                {r.kind === "orders_count" ? ` ≥ ${num(r.threshold)}` : r.kind === "rating" ? ` ≥ ${Number(r.threshold).toFixed(1)} (${L("بحد أدنى", "min")} ${r.min_orders} ${L("طلبات", "orders")})` : r.kind === "online_hours" ? ` ≥ ${num(r.threshold)}` : ""}
                {r.ends_at ? ` • ${L("حتى", "until")} ${date(r.ends_at)}` : ""}</div></div>
            <b className="num" style={{ color: "var(--success)" }}>{money(r.amount)}</b>
          </div>
        ))}
        <div className="section-title"><h2>{L("مكافآتي", "My bonuses")}</h2></div>
        {data && (!data.grants.length ? <div className="card flat center small muted">{L("لم تحصل على مكافآت بعد", "No bonuses yet")}</div> : (
          <div className="card" style={{ padding: "4px 16px" }}><div className="list">{data.grants.map((g: any) => (
            <div key={g.id} className="list-row"><Gift size={18} color="var(--aqua-500)" /><div className="grow"><div className="small bold">{pick(g, "name") || g.note || L("مكافأة", "Bonus")}</div><div className="xs muted">{dateTime(g.created_at)}</div></div><b className="num">+{num(g.amount)}</b></div>
          ))}</div></div>
        ))}
      </main>
    </>
  );
}
