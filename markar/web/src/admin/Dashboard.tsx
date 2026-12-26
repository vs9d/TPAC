import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Car, PauseCircle, PlayCircle, CheckCircle2, ClipboardList, Coins, Landmark, Ticket, Users, Wallet, XCircle } from "lucide-react";
import { BarChart } from "../shared/charts";
import { useInterval, useLoad } from "../shared/hooks";
import { L, money, num } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { Button, ErrorBox, Segmented, Skeleton, Switch, useToast } from "../shared/ui";
import { api, sock, useAdmin } from "./ctx";

export function Dashboard() {
  const { data: d, error, reload } = useLoad<any>(api, "/admin/dashboard");
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("daily");
  const series = useLoad<any[]>(api, `/admin/dashboard/series?period=${period}`, [period]);
  // Live: refresh on any order change (debounced by the interval) and every 30s.
  const [dirty, setDirty] = useState(false);
  useSocketEvent(sock, "admin:order", () => setDirty(true));
  useSocketEvent(sock, "map:captain", () => setDirty(true));
  useInterval(() => { if (dirty) { setDirty(false); void reload(); } }, 2000);
  useInterval(() => void reload(), 30000);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const k = (icon: React.ReactNode, label: string, value: React.ReactNode, to?: string, tone = "") => {
    const body = <div className="card" style={{ height: "100%" }}><div className="stat"><span className="label"><span className={`icon-tile ${tone}`} style={{ width: 30, height: 30, borderRadius: 9 }}>{icon}</span>{label}</span><span className="value num">{d ? value : <Skeleton h={30} w={90} />}</span></div></div>;
    return to ? <Link to={to} className="tap" style={{ display: "block" }}>{body}</Link> : body;
  };
  return (
    <div className="stack-lg">
      <InstantSwitch />
      <div className="kpis">
        {k(<ClipboardList size={16} />, L("طلبات جديدة / قيد البحث", "New / searching"), num(d?.orders_new), "/orders?status=received,searching,no_captain,awaiting_payment", "gold")}
        {k(<Activity size={16} />, L("طلبات قيد التنفيذ", "In progress"), num(d?.orders_active), "/orders?status=accepted,en_route,arrived,washing", "aqua")}
        {k(<CheckCircle2 size={16} />, L("غسلات اليوم", "Washes today"), num(d?.washes_today), "/orders?status=closed", "success")}
        {k(<Coins size={16} />, L("مبيعات اليوم", "Sales today"), money(d?.sales_today), undefined, "success")}
      </div>
      <div className="kpis">
        {k(<Car size={16} />, L("كباتن متاحون", "Captains available"), num(d?.captains_available), "/map", "success")}
        {k(<Car size={16} />, L("كباتن مشغولون", "Captains busy"), num(d?.captains_busy), "/map", "aqua")}
        {k(<Car size={16} />, L("كباتن غير متصلين", "Captains offline"), num(d?.captains_offline), "/captains")}
        {k(<Users size={16} />, L("إجمالي الزبائن", "Customers"), num(d?.customers), "/customers")}
      </div>
      <div className="kpis">
        {k(<CheckCircle2 size={16} />, L("الطلبات المكتملة", "Completed orders"), num(d?.orders_completed))}
        {k(<XCircle size={16} />, L("الطلبات الملغاة", "Cancelled orders"), num(d?.orders_cancelled), "/orders?status=cancelled", "danger")}
        {k(<Coins size={16} />, L("إجمالي المبيعات", "Total sales"), money(d?.sales))}
        {k(<Landmark size={16} />, L("أرباح الشركة (عمولات)", "Company revenue"), money(d?.company_revenue), "/finance", "aqua")}
      </div>
      <div className="kpis">
        {k(<Wallet size={16} />, L("أرصدة محافظ الزبائن", "Customer wallets"), money(d?.wallets_total), "/finance")}
        {k(<Wallet size={16} />, L("أرصدة الكباتن", "Captain balances"), money(d?.captain_balances), "/finance")}
        {k(<Ticket size={16} />, L("اشتراكات فعّالة", "Active subscriptions"), num(d?.subscriptions_active), "/subscriptions")}
        {k(<Wallet size={16} />, L("طلبات سحب معلّقة", "Pending withdrawals"), num(d?.withdrawals_pending), "/withdrawals", "gold")}
      </div>
      <div className="card">
        <div className="card-title"><h3>{L("المبيعات والطلبات", "Sales & orders")}</h3>
          <Segmented value={period} onChange={setPeriod} options={[{ value: "daily", label: L("يومي", "Daily") }, { value: "weekly", label: L("أسبوعي", "Weekly") }, { value: "monthly", label: L("شهري", "Monthly") }]} />
        </div>
        {!series.data ? <Skeleton h={220} /> : <>
          <BarChart data={series.data.map((r) => ({ ...r, label: period === "monthly" ? r.bucket.slice(0, 7) : r.bucket.slice(5) }))} x="label" height={230}
            series={[{ key: "sales", label: L("المبيعات", "Sales"), color: "var(--aqua-500)" }, { key: "commission", label: L("العمولة", "Commission"), color: "var(--ink-700)" }]} format={(n) => num(n)} />
          <div style={{ height: 18 }} />
          <BarChart data={series.data.map((r) => ({ ...r, label: period === "monthly" ? r.bucket.slice(0, 7) : r.bucket.slice(5) }))} x="label" height={150}
            series={[{ key: "orders", label: L("مكتملة", "Completed"), color: "var(--success)" }, { key: "cancelled", label: L("ملغاة", "Cancelled"), color: "var(--danger)" }]} />
        </>}
      </div>
    </div>
  );
}

/** «وقف الطلب الآن»: one switch to stop on-demand orders (booking a later time keeps working). */
function InstantSwitch() {
  const { can, me } = useAdmin();
  const [o, setO] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const allowed = can("settings.manage") && !me?.branch_id;
  useEffect(() => { if (allowed) api.get("/admin/settings").then((s) => { setO(s.orders); setMsg(s.orders?.instant_off_ar ?? ""); }).catch(() => {}); }, [allowed]);
  if (!allowed || !o) return null;
  const on = o.instant_enabled !== false;
  const save = async (patch: any, ok: string) => {
    setBusy(true);
    try { setO(await api.put("/admin/settings/orders", patch)); toast.success(ok); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card stack" style={on ? undefined : { background: "#fff4e5", borderColor: "#f5c26b" }}>
      <div className="row" style={{ gap: 12 }}>
        <span className="icon-tile" style={{ width: 40, height: 40, borderRadius: 12, background: on ? "var(--sky-bg)" : "#ffe3b8" }}>
          {on ? <PlayCircle size={20} color="var(--aqua-700)" /> : <PauseCircle size={20} color="#b26a00" />}</span>
        <div className="grow">
          <b>{on ? L("الطلب الآن شغّال", "Orders for right now: on") : L("الطلب الآن متوقف", "Orders for right now: paused")}</b>
          <div className="xs muted">{on ? L("الزبائن يگدرون يطلبون كابتن هسه، ويحجزون مواعيد لاحقة.", "Customers can order now and book later times.")
            : L("الزبائن ما يگدرون يطلبون «الآن». الحجز بموعد لاحق شغّال، والطلبات الحالية تكمل عادي.", "Customers can't order for right now; booking later and current orders carry on.")}</div>
        </div>
        <Switch on={on} disabled={busy} onChange={(v) => save({ instant_enabled: v }, v ? L("رجع الطلب الآن", "Orders for now are back on") : L("توقف الطلب الآن", "Orders for now paused"))} />
      </div>
      {!on && <div className="row wrap" style={{ gap: 8, alignItems: "flex-end" }}>
        <label className="grow small" style={{ minWidth: 220 }}>{L("الرسالة اللي يشوفها الزبون", "What customers see")}
          <input className="input" style={{ marginTop: 6 }} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
        <Button size="sm" variant="secondary" loading={busy} disabled={msg.trim() === (o.instant_off_ar ?? "") || msg.trim().length < 3}
          onClick={() => save({ instant_off_ar: msg.trim() }, L("انحفظت الرسالة", "Message saved"))}>{L("حفظ الرسالة", "Save message")}</Button>
      </div>}
    </div>
  );
}
