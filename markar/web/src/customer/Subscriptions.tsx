import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, CreditCard, Gift, History, Ticket, Wallet as WalletIcon } from "lucide-react";
import { uid } from "../shared/api";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, pick } from "../shared/i18n";
import { statusLabel } from "../shared/status";
import { Badge, Button, Empty, ErrorBox, Progress, Sheet, SkeletonCards, Switch, Tabs, useToast } from "../shared/ui";
import { api, useData } from "./ctx";
import { Page } from "./Shell";

const SUB_STATUS: Record<string, [string, string, string]> = {
  active: ["فعّال", "Active", "success"], expired: ["منتهٍ", "Expired", ""], exhausted: ["استُنفد", "Used up", ""], cancelled: ["ملغى", "Cancelled", "danger"],
};
const SOURCE: Record<string, [string, string]> = { purchase: ["شراء", "Purchase"], gift: ["هدية", "Gift"], admin: ["من فريق مركار", "From mrcar"], renewal: ["تجديد", "Renewal"] };
const CREDIT_SOURCE: Record<string, [string, string]> = { gift: ["هدية", "Gift"], loyalty: ["مكافأة نقاط", "Points reward"], admin: ["من فريق مركار", "From mrcar"], package: ["باقة هدية", "Gift package"] };

export function Subscriptions() {
  const [tab, setTab] = useState<"mine" | "plans">("mine");
  const { data, loading, error, reload } = useLoad<{ subscriptions: any[] }>(api, "/customer/subscriptions");
  const credits = useLoad<any[]>(api, "/customer/credits");
  const { catalog } = useData();
  const [buy, setBuy] = useState<any>(null);
  const [log, setLog] = useState<any>(null);
  const toast = useToast();
  const nav = useNavigate();
  const types = useMemo(() => Object.fromEntries((catalog?.vehicleTypes ?? []).map((t) => [t.id, t])), [catalog]);
  const svc = useMemo(() => Object.fromEntries((catalog?.services ?? []).map((s) => [s.id, s])), [catalog]);
  const subs = data?.subscriptions ?? [];
  const active = subs.filter((s) => s.status === "active");

  return (
    <Page title={L("الاشتراكات", "Subscriptions")}>
      <Tabs value={tab} onChange={setTab} options={[{ value: "mine", label: L("اشتراكاتي", "My plans") }, { value: "plans", label: L("الباقات", "Plans") }]} />
      <div style={{ height: 14 }} />

      {tab === "mine" ? (
        error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={2} h={150} /> : (
          <div className="stack">
            {active.length === 0 && (credits.data?.length ?? 0) === 0 && (
              <Empty icon={<Ticket size={26} />} title={L("لا يوجد اشتراك فعّال", "No active subscription")}
                text={L("اشترك ووفّر على كل غسلة — الاشتراك يُستخدم تلقائياً عند الطلب.", "Subscribe and save on every wash — it's applied automatically at checkout.")}
                action={<Button variant="primary" onClick={() => setTab("plans")}>{L("تصفح الباقات", "Browse plans")}</Button>} />
            )}
            {(credits.data?.length ?? 0) > 0 && (
              <div className="card">
                <div className="card-title"><h3>{L("غسلات مجانية متاحة", "Free washes available")}</h3><Badge tone="aqua">{credits.data!.length}</Badge></div>
                <div className="list">{credits.data!.map((c) => (
                  <div key={c.id} className="list-row">
                    <div className="icon-tile aqua"><Gift size={18} /></div>
                    <div className="grow"><div className="small bold">{pick(c, "service_name")}{c.vehicle_type_ar ? ` • ${c.vehicle_type_ar}` : ""}</div>
                      <div className="xs muted">{L(CREDIT_SOURCE[c.source]?.[0] ?? c.source, CREDIT_SOURCE[c.source]?.[1] ?? c.source)}{c.expires_at ? ` • ${L("تنتهي", "expires")} ${date(c.expires_at)}` : ""}</div></div>
                  </div>))}</div>
                <p className="xs muted" style={{ marginTop: 8 }}>{L("اختر «غسلة مجانية» كطريقة دفع عند الطلب.", "Pick “Free wash” as the payment method when ordering.")}</p>
              </div>
            )}
            {subs.map((s) => {
              const st = SUB_STATUS[s.status] ?? [s.status, s.status, ""];
              const days = Math.ceil((new Date(s.expires_at).getTime() - Date.now()) / 86400000);
              return (
                <div key={s.id} className={`card ${s.status === "active" ? "" : "flat"}`} style={{ opacity: s.status === "active" ? 1 : 0.75 }}>
                  <div className="row between"><b>{pick(s.plan_snapshot, "name")}</b><Badge tone={st[2]}>{L(st[0], st[1])}</Badge></div>
                  <div className="row" style={{ alignItems: "baseline", marginTop: 10 }}>
                    <span className="num" style={{ fontSize: 30, fontWeight: 700 }}>{s.remaining}</span>
                    <span className="muted">{L(`من ${s.washes_total} غسلات متبقية`, `of ${s.washes_total} washes left`)}</span>
                  </div>
                  <div style={{ margin: "8px 0 12px" }}><Progress value={(s.remaining / s.washes_total) * 100} /></div>
                  <div className="price-row"><span className="muted">{L("ينتهي في", "Expires")}</span><span>{date(s.expires_at)}{s.status === "active" && days <= 5 ? <b style={{ color: "var(--warning)" }}> • {L(`بعد ${days} يوم`, `in ${days}d`)}</b> : null}</span></div>
                  <div className="price-row"><span className="muted">{L("السيارات المشمولة", "Covered cars")}</span>
                    <span>{(s.plan_snapshot.vehicle_type_ids ?? []).length ? s.plan_snapshot.vehicle_type_ids.map((id: number) => pick(types[id], "name")).join("، ") : L("جميع الأنواع", "All types")}</span></div>
                  <div className="price-row"><span className="muted">{L("الخدمات", "Services")}</span>
                    <span>{(s.plan_snapshot.service_ids ?? []).map((id: number) => pick(svc[id], "name")).join("، ")}</span></div>
                  <div className="price-row"><span className="muted">{L("المصدر", "Source")}</span><span>{L(SOURCE[s.source]?.[0] ?? s.source, SOURCE[s.source]?.[1] ?? s.source)}</span></div>
                  {s.status === "active" && s.plan_snapshot.is_renewable !== false && (
                    <div className="row between" style={{ marginTop: 8 }}>
                      <div><div className="small bold">{L("تجديد تلقائي", "Auto-renew")}</div><div className="xs muted">{L("يُجدَّد من رصيد المحفظة عند الانتهاء", "Renews from your wallet at expiry")}</div></div>
                      <Switch on={s.auto_renew} onChange={async (on) => {
                        try { await api.patch(`/customer/subscriptions/${s.id}/auto-renew`, { on }); void reload(); } catch (e: any) { toast.error(e.message); } }} />
                    </div>
                  )}
                  <div className="row" style={{ marginTop: 12 }}>
                    <Button size="sm" variant="secondary" icon={<History size={14} />} onClick={() => setLog(s)}>{L(`سجل الاستخدام (${s.usages.length})`, `Usage (${s.usages.length})`)}</Button>
                    {s.status !== "active" && <Button size="sm" variant="primary" onClick={() => { const p = catalog?.plans.find((x) => x.id === s.plan_id); if (p) setBuy(p); else toast.error(L("الباقة لم تعد متاحة", "Plan no longer available")); }}>{L("تجديد", "Renew")}</Button>}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="stack">
          {(catalog?.plans ?? []).map((p) => (
            <div key={p.id} className={`card ${p.is_featured ? "ink" : ""} pad-lg`}>
              <div className="row between"><h3>{pick(p, "name")}</h3>{p.is_featured && <Badge tone="aqua">{L("الأكثر طلباً", "Most popular")}</Badge>}</div>
              {p.description_ar && <p className="small muted" style={{ marginTop: 6 }}>{pick(p, "description")}</p>}
              <div className="row" style={{ alignItems: "baseline", marginTop: 12 }}>
                <span className="num" style={{ fontSize: 28, fontWeight: 700 }}>{money(p.price)}</span>
                <span className="muted small">/ {p.duration_days} {L("يوم", "days")}</span>
              </div>
              <div className="stack-sm" style={{ marginTop: 12 }}>
                <Perk>{L(`${p.washes} غسلات`, `${p.washes} washes`)} — {(p.service_ids ?? []).map((id: number) => pick(svc[id], "name")).join("، ")}</Perk>
                <Perk>{(p.vehicle_type_ids ?? []).length ? p.vehicle_type_ids.map((id: number) => pick(types[id], "name")).join("، ") : L("لجميع أنواع السيارات", "All vehicle types")}</Perk>
                <Perk>{L(`صالح لمدة ${p.duration_days} يوماً من تاريخ الشراء`, `Valid ${p.duration_days} days from purchase`)}</Perk>
                {p.terms_ar && <Perk>{pick(p, "terms")}</Perk>}
              </div>
              <Button variant="primary" block style={{ marginTop: 16 }} onClick={() => setBuy(p)}>{L("اشترك الآن", "Subscribe")}</Button>
            </div>
          ))}
        </div>
      )}

      <BuySheet plan={buy} onClose={() => setBuy(null)} onDone={() => { setBuy(null); setTab("mine"); void reload(); }} nav={nav} />
      <Sheet open={!!log} onClose={() => setLog(null)} title={L("سجل الاستخدام", "Usage log")}>
        {!log?.usages.length ? <Empty icon={<History size={26} />} title={L("لم تُستخدم أي غسلة بعد", "No washes used yet")} /> : (
          <div className="list">{log.usages.map((u: any, i: number) => (
            <div key={i} className="list-row tap" onClick={() => nav(`/orders/${u.order_id ?? ""}`)}>
              <div className={`icon-tile ${u.reversed_at ? "" : "aqua"}`}><Ticket size={18} /></div>
              <div className="grow"><div className="small bold num">{u.order_no}</div><div className="xs muted">{dateTime(u.used_at)} • {statusLabel(u.status)}</div></div>
              {u.reversed_at && <Badge>{L("أُعيدت", "Returned")}</Badge>}
            </div>))}</div>
        )}
      </Sheet>
    </Page>
  );
}

const Perk = ({ children }: { children: React.ReactNode }) => <div className="row small"><Check size={16} color="var(--aqua-500)" /><span>{children}</span></div>;

function BuySheet({ plan, onClose, onDone, nav }: { plan: any; onClose: () => void; onDone: () => void; nav: (p: string) => void }) {
  const { config } = useData();
  const toast = useToast();
  const wallet = useLoad<any>(api, plan ? "/customer/me" : null, [plan?.id]);
  const [method, setMethod] = useState<"wallet" | "gateway">("wallet");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(uid);
  useEffect(() => { if (plan) setKey(uid()); }, [plan]);
  const gws = config?.gateways ?? [];
  const balance = wallet.data?.wallet_balance ?? 0;
  const short = method === "wallet" && plan && balance < plan.price;

  return (
    <Sheet open={!!plan} onClose={onClose} title={plan ? pick(plan, "name") : ""}>
      {plan && <div className="stack">
        <div className="price-row total" style={{ borderTop: 0, paddingTop: 0 }}><span>{L("السعر", "Price")}</span><span className="num">{money(plan.price)}</span></div>
        <button className={`tile ${method === "wallet" ? "on" : ""}`} style={{ width: "100%" }} onClick={() => setMethod("wallet")}>
          <WalletIcon size={18} /><span className="grow" style={{ textAlign: "start" }}>{L("المحفظة", "Wallet")}<div className="xs muted num">{L("الرصيد", "Balance")}: {money(balance)}</div></span><span className="tick" />
        </button>
        {config?.payment.gateway && gws.map((g) => (
          <button key={g.key} className={`tile ${method === "gateway" ? "on" : ""}`} style={{ width: "100%" }} onClick={() => setMethod("gateway")}>
            <CreditCard size={18} /><span className="grow" style={{ textAlign: "start" }}>{pick(g, "name")}</span><span className="tick" />
          </button>
        ))}
        {short && <div className="card flat row" style={{ background: "var(--warning-bg)" }}>
          <span className="small grow">{L("رصيد المحفظة غير كافٍ", "Wallet balance is too low")}</span>
          <Button size="sm" onClick={() => { sessionStorage.setItem("markar.afterTopup", "/subscriptions"); nav("/wallet?topup=1"); }}>{L("اشحن", "Top up")}</Button>
        </div>}
        <Button variant="primary" size="lg" block loading={busy} disabled={!!short} onClick={async () => {
          setBusy(true);
          try {
            const r = await api.post("/customer/subscriptions/buy", { planId: plan.id, method, gateway: method === "gateway" ? gws[0]?.key : undefined, requestKey: key });
            if (r.checkoutUrl) { location.href = r.checkoutUrl; return; }
            toast.success(L("تم تفعيل اشتراكك 🎉", "Subscription activated 🎉")); onDone();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L(`ادفع ${money(plan.price)}`, `Pay ${money(plan.price)}`)}</Button>
      </div>}
    </Sheet>
  );
}
