import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, Car, CarFront, Check, CreditCard, Droplets, Gift, History, Plus, Repeat, ShieldCheck, Sparkles, Ticket, Truck, Wallet as WalletIcon, Zap } from "lucide-react";
import { uid } from "../shared/api";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, pick } from "../shared/i18n";
import { statusLabel } from "../shared/status";
import { Badge, Button, Empty, ErrorBox, Segmented, Sheet, SkeletonCards, Switch, Tabs, useToast } from "../shared/ui";
import { api, useData } from "./ctx";
import { VehicleForm } from "./OrderFlow";
import { Page } from "./Shell";

const SUB_STATUS: Record<string, [string, string, string]> = {
  active: ["فعّال", "Active", "success"], expired: ["منتهٍ", "Expired", ""], exhausted: ["استُنفد", "Used up", ""], cancelled: ["ملغى", "Cancelled", "danger"],
  suspended: ["موقوف", "Paused", "warning"],
};
const TIER: Record<string, [string, string]> = { silver: ["سيلفر", "SILVER"], gold: ["گولد", "GOLD"], platinum: ["بلاتينيوم", "PLATINUM"] };
const carName = (s: any) => [s.car_make, s.car_model].filter(Boolean).join(" ") + (s.car_plate ? ` • ${s.car_plate}` : "");
const SOURCE: Record<string, [string, string]> = { purchase: ["شراء", "Purchase"], gift: ["هدية", "Gift"], admin: ["من فريق مركار", "From mrcar"], renewal: ["تجديد", "Renewal"] };
const CREDIT_SOURCE: Record<string, [string, string]> = { gift: ["هدية", "Gift"], loyalty: ["مكافأة نقاط", "Points reward"], admin: ["من فريق مركار", "From mrcar"], package: ["باقة هدية", "Gift package"] };

export function Subscriptions() {
  const [tab, setTab] = useState<"mine" | "plans">("mine");
  const { data, loading, error, reload } = useLoad<{ subscriptions: any[] }>(api, "/customer/subscriptions");
  const credits = useLoad<any[]>(api, "/customer/credits");
  const { catalog } = useData();
  const [buy, setBuy] = useState<{ plan: any; vt: number | null; car?: string | null } | null>(null);
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [vt, setVt] = useState<number | null>(null);
  const [svcPick, setSvcPick] = useState<number | null>(null);
  const [log, setLog] = useState<any>(null);
  const toast = useToast();
  const nav = useNavigate();
  const types = useMemo(() => Object.fromEntries((catalog?.vehicleTypes ?? []).map((t) => [t.id, t])), [catalog]);
  const svc = useMemo(() => Object.fromEntries((catalog?.services ?? []).map((s) => [s.id, s])), [catalog]);
  const subs = data?.subscriptions ?? [];
  const active = subs.filter((s) => s.status === "active");
  const past = subs.filter((s) => s.status !== "active");
  // Nothing to show under "my plans": open on the plans instead.
  const picked = useRef(false);
  useEffect(() => {
    if (picked.current || !data || !credits.data) return;
    picked.current = true;
    if (!active.length && !credits.data.length) setTab("plans");
  }, [data, credits.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const carsOf = (ids: number[] | undefined) => (ids ?? []).length ? ids!.map((id) => pick(types[id], "name")).join("، ") : L("كل أنواع السيارات", "All car types");
  const svcOf = (ids: number[] | undefined) => (ids ?? []).map((id) => pick(svc[id], "name")).join("، ");
  /** What the washes would cost one by one, at the cheapest covered car type: the saving shown is never overstated. */
  const fullPrice = (p: any) => {
    const prices = svc[(p.service_ids ?? [])[0]]?.prices ?? {};
    const ids: number[] = (p.vehicle_type_ids ?? []).length ? p.vehicle_type_ids : Object.keys(prices).map(Number);
    const vals = ids.map((id) => Number(prices[id])).filter((n) => n > 0);
    return vals.length ? Math.min(...vals) * p.washes : 0;
  };
  // ---- plan filters: period, car size, service
  const plans: any[] = catalog?.plans ?? [];
  const yearly = (p: any) => p.duration_days >= 300;
  const perCar = (p: any) => Object.keys(p.prices ?? {}).length > 0;
  const fits = (p: any, id: number | null) => id == null ? true : perCar(p) ? Number(p.prices[id]) > 0 : !(p.vehicle_type_ids ?? []).length || p.vehicle_type_ids.includes(id);
  const priceFor = (p: any, id: number | null) => perCar(p) ? (id != null ? Number(p.prices[id]) || 0 : Math.min(...Object.values(p.prices).map(Number))) : p.price;
  const periods = { month: plans.some((p) => !yearly(p)), year: plans.some(yearly) };
  const inPeriod = plans.filter((p) => (period === "year") === yearly(p));
  const sizes = (catalog?.vehicleTypes ?? []).filter((t) => inPeriod.some((p) => perCar(p) ? Number(p.prices[t.id]) > 0 : true));
  const showSizes = inPeriod.some(perCar) || inPeriod.some((p) => (p.vehicle_type_ids ?? []).length);
  const mainSvc = (p: any) => (p.service_ids ?? [])[0];
  const svcIds = [...new Set(inPeriod.filter((p) => fits(p, vt)).map(mainSvc))].filter((x) => x != null);
  const shown = inPeriod.filter((p) => fits(p, showSizes ? vt : null) && (svcPick == null || svcIds.length < 2 || mainSvc(p) === svcPick));
  const myCars = useLoad<any[]>(api, "/customer/vehicles");
  useEffect(() => { if (!periods.month && periods.year) setPeriod("year"); }, [plans.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Start on the customer's own car size, else the first size.
  useEffect(() => {
    if (vt != null && sizes.some((t) => t.id === vt)) return;
    const mine = (myCars.data ?? []).map((c) => c.vehicle_type_id).find((id) => sizes.some((t) => t.id === id));
    setVt(mine ?? sizes[0]?.id ?? null);
  }, [sizes.map((t) => t.id).join(), myCars.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (svcIds.length && (svcPick == null || !svcIds.includes(svcPick))) setSvcPick(svcIds[0]); }, [svcIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps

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
                <div className="card-title"><h3>{L("غسلات مجانية عندك", "Your free washes")}</h3><Badge tone="aqua">{credits.data!.length}</Badge></div>
                <div className="wp-tickets">{credits.data!.map((c) => (
                  <div key={c.id} className="wp-ticket">
                    <span className="ic"><Gift size={20} /></span>
                    <div className="grow"><b>{pick(c, "service_name")}{c.vehicle_type_ar ? ` • ${c.vehicle_type_ar}` : ""}</b>
                      <div className="xs">{L(CREDIT_SOURCE[c.source]?.[0] ?? c.source, CREDIT_SOURCE[c.source]?.[1] ?? c.source)}{c.expires_at ? ` • ${L("تنتهي", "expires")} ${date(c.expires_at)}` : ""}</div></div>
                  </div>))}</div>
                <p className="xs muted" style={{ margin: "10px 0 0" }}>{L("اختار «غسلة مجانية» بطريقة الدفع من تطلب.", "Pick “Free wash” as the payment method when ordering.")}</p>
              </div>
            )}
            {active.map((s) => {
              const days = Math.max(0, Math.ceil((new Date(s.expires_at).getTime() - Date.now()) / 86400000));
              const left = s.remaining / Math.max(1, s.washes_total);
              const R = 46, CIRC = 2 * Math.PI * R;
              const tier = s.plan_snapshot.tier as string | undefined;
              const done = s.washes_done ?? s.washes_total - s.remaining, held = s.washes_held ?? 0;
              return (
                <div key={s.id} className={`member ${tier ? `tier-${tier}` : ""}`}>
                  <div className="member-card">
                    <div className="row between">
                      <span className="member-logo">mrcar<small>{tier ? TIER[tier][1] : L("عضوية", "member")}</small></span>
                      <span className="member-badge">{L("فعّال", "Active")}</span>
                    </div>
                    <div className="member-main">
                      <svg viewBox="0 0 110 110" className="member-ring" aria-hidden>
                        <circle cx="55" cy="55" r={R} className="trk" />
                        <circle cx="55" cy="55" r={R} className="val" strokeDasharray={`${CIRC * left} ${CIRC}`} transform="rotate(-90 55 55)" />
                      </svg>
                      <div className="member-count"><b className="num">{s.remaining}</b><small>{L(`من ${s.washes_total}`, `of ${s.washes_total}`)}</small></div>
                      <div className="grow">
                        <h3>{pick(s.plan_snapshot, "name")}</h3>
                        <div className="member-sub">{L("غسلات متبقية", "washes left")}</div>
                        <div className={`member-days ${days <= 5 ? "warn" : ""}`}><CalendarDays size={14} /> {days > 0 ? L(`ينتهي بعد ${days} يوم`, `Ends in ${days} days`) : L("ينتهي اليوم", "Ends today")}</div>
                      </div>
                    </div>
                    <div className="member-bar" role="progressbar" aria-valuemin={0} aria-valuemax={s.washes_total} aria-valuenow={done} aria-label={L("الغسلات المستخدمة", "Washes used")}>
                      <i style={{ width: `${(done / Math.max(1, s.washes_total)) * 100}%` }} />
                      {held > 0 && <i className="held" style={{ width: `${(held / Math.max(1, s.washes_total)) * 100}%` }} />}
                    </div>
                    {s.code && <div className="member-code num">{s.code}</div>}
                  </div>
                  <div className="member-stats">
                    <div><b className="num">{s.washes_total}</b><small>{L("كل الغسلات", "Total")}</small></div>
                    <div><b className="num">{done}</b><small>{L("مستخدمة", "Used")}</small></div>
                    {held > 0 && <div><b className="num">{held}</b><small>{L("محجوزة", "Booked")}</small></div>}
                    <div className="hl"><b className="num">{s.remaining}</b><small>{L("متبقية", "Left")}</small></div>
                  </div>
                  <div className="member-body">
                    {s.vehicle_id && <div className="member-info"><Car size={16} /><span className="muted">{L("السيارة", "Car")}</span><b>{carName(s) || pick(types[s.plan_snapshot.vehicle_type_id], "name")}</b></div>}
                    {!s.vehicle_id && <div className="member-info"><CarFront size={16} /><span className="muted">{L("السيارات", "Cars")}</span><b>{carsOf(s.plan_snapshot.vehicle_type_ids)}</b></div>}
                    <div className="member-info"><Droplets size={16} /><span className="muted">{L("الخدمة", "Service")}</span><b>{svcOf(s.plan_snapshot.service_ids)}</b></div>
                    {(s.plan_snapshot.features ?? []).length > 0 && <div className="member-feats">{s.plan_snapshot.features.map((f: [string, string], i: number) => <span key={i}><Check size={13} />{L(f[0], f[1] || f[0])}</span>)}</div>}
                    <div className="member-info"><Ticket size={16} /><span className="muted">{L("تاريخ الشراء", "Bought")}</span><b>{date(s.created_at)}</b></div>
                    <div className="member-info"><CalendarDays size={16} /><span className="muted">{L("ينتهي", "Expires")}</span><b>{date(s.expires_at)}</b></div>
                    {s.source !== "purchase" && <div className="member-info"><Gift size={16} /><span className="muted">{L("المصدر", "Source")}</span><b>{L(SOURCE[s.source]?.[0] ?? s.source, SOURCE[s.source]?.[1] ?? s.source)}</b></div>}
                    {s.plan_snapshot.is_renewable !== false && (
                      <div className="member-renew">
                        <Repeat size={18} />
                        <div className="grow"><div className="small bold">{L("تجديد تلقائي", "Auto-renew")}</div><div className="xs muted">{L("يتجدد من المحفظة من يخلص", "Renews from your wallet when it ends")}</div></div>
                        <Switch on={s.auto_renew} onChange={async (on) => {
                          try { await api.patch(`/customer/subscriptions/${s.id}/auto-renew`, { on }); void reload(); } catch (e: any) { toast.error(e.message); } }} />
                      </div>
                    )}
                    <div className="member-actions">
                      <Button variant="primary" onClick={() => nav("/order")} disabled={s.remaining < 1}>{L("اطلب غسلة", "Book a wash")}</Button>
                      <Button variant="secondary" icon={<History size={15} />} onClick={() => setLog(s)}>{L(`السجل (${s.usages.length})`, `History (${s.usages.length})`)}</Button>
                    </div>
                  </div>
                </div>
              );
            })}
            {active.length > 0 && <p className="xs muted center" style={{ margin: 0 }}>{L("الاشتراك ينخصم وحده من تطلب غسلة مشمولة بيه.", "Your plan is applied automatically when you book a covered wash.")}</p>}
            {past.length > 0 && (
              <div className="card">
                <h3 style={{ margin: "0 0 6px" }}>{L("اشتراكات سابقة", "Past plans")}</h3>
                <div className="list">{past.map((s) => { const st = SUB_STATUS[s.status] ?? [s.status, s.status, ""]; return (
                  <div key={s.id} className="list-row">
                    <div className="icon-tile"><Ticket size={18} /></div>
                    <div className="grow"><div className="small bold">{pick(s.plan_snapshot, "name")}</div>
                      <div className="xs muted">{L(`استخدمت ${s.washes_done ?? s.washes_total - s.remaining} من ${s.washes_total}`, `Used ${s.washes_done ?? s.washes_total - s.remaining} of ${s.washes_total}`)} • {date(s.expires_at)}{s.code ? ` • ${s.code}` : ""}</div></div>
                    <Badge tone={st[2]}>{L(st[0], st[1])}</Badge>
                    <Button size="sm" variant="secondary" onClick={() => { const p = catalog?.plans.find((x) => x.id === s.plan_id); if (p) setBuy({ plan: p, vt: s.plan_snapshot.vehicle_type_id ?? null, car: s.vehicle_id ?? null }); else toast.error(L("الباقة لم تعد متاحة", "Plan no longer available")); }}>{L("تجديد", "Renew")}</Button>
                  </div>); })}</div>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="stack">
          <div className="plans-hero">
            <Sparkles size={22} />
            <div className="grow"><b>{L("اشترك ووفّر على كل غسلة", "Subscribe and save on every wash")}</b>
              <small>{L("ادفع مرة وحدة، والغسلات تنخصم وحدها من تطلب.", "Pay once; washes are applied automatically when you book.")}</small></div>
          </div>
          {periods.month && periods.year && (
            <div className="plans-period">
              <Segmented value={period} onChange={setPeriod} options={[{ value: "month", label: L("شهري", "Monthly") }, { value: "year", label: <>{L("سنوي", "Yearly")} <span className="plans-off">{L("أوفر", "Best value")}</span></> }]} />
            </div>
          )}
          {showSizes && sizes.length > 0 && (
            <section>
              <h3 className="plans-h">{L("اختار سيارتك", "Choose your car")}</h3>
              <div className="car-sizes">
                {sizes.map((t, i) => { const Icon = [Car, CarFront, Truck][Math.min(i, 2)]; return (
                  <button key={t.id} className={`car-size ${vt === t.id ? "on" : ""}`} onClick={() => setVt(t.id)} aria-pressed={vt === t.id}>
                    <span className="ic"><Icon size={i === 0 ? 22 : i === 1 ? 26 : 30} /></span>
                    <b>{pick(t, "name")}</b>
                    {t.examples_ar && <small>{pick(t, "examples")}</small>}
                  </button>); })}
              </div>
            </section>
          )}
          {svcIds.length > 1 && (
            <div className="svc-pick">
              {svcIds.map((id) => <button key={id} className={svcPick === id ? "on" : ""} onClick={() => setSvcPick(id)}><Droplets size={16} />{pick(svc[id], "name")}</button>)}
            </div>
          )}
          {shown.length === 0 && <Empty icon={<Ticket size={26} />} title={L("ماكو باقة بهالاختيار", "No plan for this choice")} text={L("جرّب حجم سيارة أو نوع غسيل ثاني.", "Try another car size or wash type.")} />}
          {shown.map((p) => {
            const car = showSizes ? vt : null;
            const price = priceFor(p, car);
            const one = car != null ? Number(svc[mainSvc(p)]?.prices?.[car]) || 0 : 0;
            const full = car != null && one ? one * p.washes : fullPrice(p);
            const save = full > price ? Math.round((1 - price / full) * 100) : 0;
            const tone = p.tier ? `tier-${p.tier}` : p.is_featured ? "ink" : ["sun", "aqua"][shown.filter((x) => !x.is_featured).indexOf(p) % 2];
            const months = Math.max(1, Math.round(p.duration_days / 30));
            return (
              <div key={p.id} className={`plan2 ${tone}`}>
                <div className="plan2-head">
                  {p.is_featured && <span className="plan2-ribbon">⭐ {L("الأكثر طلباً", "Most popular")}</span>}
                  {p.tier && <span className="plan2-tier">{TIER[p.tier][1]}</span>}
                  <div className="plan2-washes"><b className="num">{p.washes}</b><small>{L("غسلات", "washes")}</small></div>
                  <div className="grow">
                    <h3>{pick(p, "name")}</h3>
                    {p.description_ar && <p>{pick(p, "description")}</p>}
                  </div>
                </div>
                <div className="plan2-body">
                  <div className="plan2-price">
                    <b className="num">{money(price)}</b><span>/ {yearly(p) ? L("سنة", "year") : p.duration_days >= 28 && p.duration_days <= 31 ? L("شهر", "month") : `${p.duration_days} ${L("يوم", "days")}`}</span>
                    {save >= 3 && <span className="plan2-save">{L(`وفّر ${save}%`, `Save ${save}%`)}</span>}
                  </div>
                  <div className="plan2-per">
                    {yearly(p) && <><span>{L("يعني", "That's")}</span><b className="num">{money(Math.round(price / months))}</b><span>{L("بالشهر •", "a month •")}</span></>}
                    <b className="num">{money(Math.round(price / Math.max(1, p.washes)))}</b><span>{L("للغسلة", "per wash")}</span>
                    {save >= 3 && <span className="was">{L("بدل", "instead of")} <s className="num">{money(Math.round(full / p.washes))}</s></span>}
                  </div>
                  <div className="plan2-perks">
                    {(p.features ?? []).length > 0
                      ? <div className="plan2-feats">{p.features.map((f: [string, string], i: number) => <span key={i}><Check size={14} />{L(f[0], f[1] || f[0])}</span>)}</div>
                      : <Perk icon={<Droplets size={16} />}>{svcOf(p.service_ids)}</Perk>}
                    <Perk icon={<CarFront size={16} />}>{perCar(p) && car != null ? pick((catalog?.vehicleTypes ?? []).find((t) => t.id === car), "name") : carsOf(p.vehicle_type_ids)}</Perk>
                    <Perk icon={<CalendarDays size={16} />}>{L(`صالح ${p.duration_days} يوم من يوم الشراء`, `Valid ${p.duration_days} days from purchase`)}</Perk>
                    {p.is_renewable !== false && <Perk icon={<Repeat size={16} />}>{L("تكدر تخليه يتجدد وحده", "Can renew automatically")}</Perk>}
                    {p.terms_ar && <Perk icon={<Zap size={16} />}>{pick(p, "terms")}</Perk>}
                  </div>
                  <button className="plan2-cta" disabled={!price} onClick={() => setBuy({ plan: p, vt: perCar(p) ? car : null, car: null })}>{L("اشترك الآن", "Subscribe")}</button>
                </div>
              </div>
            );
          })}
          <div className="card plans-how">
            <h3>{L("شلون يشتغل؟", "How it works")}</h3>
            <div className="how-steps">
              {[[L("اختار باقتك وادفع", "Pick a plan and pay"), <Ticket size={20} key="a" />],
                [L("اطلب غسلة مثل العادة", "Book a wash as usual"), <Droplets size={20} key="b" />],
                [L("تنخصم من باقتك وحدها", "It comes off your plan"), <Sparkles size={20} key="c" />]].map(([t, ic], i) => (
                <div key={i} className="how-step"><span className="ic">{ic}</span><span className="n num">{i + 1}</span><span>{t}</span></div>))}
            </div>
          </div>
        </div>
      )}

      <BuySheet plan={buy?.plan} vt={buy?.vt ?? null} car={buy?.car ?? null} onClose={() => setBuy(null)} onDone={() => { setBuy(null); setTab("mine"); void reload(); }} nav={nav} />
      <Sheet open={!!log} onClose={() => setLog(null)} title={L("سجل الاستخدام", "Usage log")}>
        {!log?.usages.length ? <Empty icon={<History size={26} />} title={L("لم تُستخدم أي غسلة بعد", "No washes used yet")} /> : (
          <div className="list">{log.usages.map((u: any, i: number) => (
            <div key={i} className="list-row tap" onClick={() => nav(`/orders/${u.order_id ?? ""}`)}>
              <div className={`icon-tile ${u.reversed_at ? "" : "aqua"}`}><Ticket size={18} /></div>
              <div className="grow"><div className="small bold num">{u.order_no}</div><div className="xs muted">{dateTime(u.used_at)} • {statusLabel(u.status)}</div></div>
              {u.reversed_at ? <Badge>{L("رجعت للاشتراك", "Returned")}</Badge> : u.completed_at ? <Badge tone="success">{L("انحسبت", "Used")}</Badge> : <Badge tone="warning">{L("محجوزة", "Booked")}</Badge>}
            </div>))}</div>
        )}
      </Sheet>
    </Page>
  );
}

const Perk = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => <div className="plan2-perk"><span className="ic">{icon}</span><span>{children}</span></div>;

function BuySheet({ plan, vt, car: carIn, onClose, onDone, nav }: { plan: any; vt: number | null; car: string | null; onClose: () => void; onDone: () => void; nav: (p: string) => void }) {
  const { config, catalog } = useData();
  const price: number = plan ? (Object.keys(plan.prices ?? {}).length ? Number(plan.prices[vt ?? ""]) || 0 : plan.price) : 0;
  const car = (catalog?.vehicleTypes ?? []).find((t) => t.id === vt);
  // The plan belongs to one of the customer's cars of this size.
  const cars = useLoad<any[]>(api, plan ? "/customer/vehicles" : null, [plan?.id]);
  const fitsCar = (v: any) => !v.company_id && (vt != null ? v.vehicle_type_id === vt : !(plan?.vehicle_type_ids ?? []).length || plan.vehicle_type_ids.includes(v.vehicle_type_id));
  const myCars = (cars.data ?? []).filter(fitsCar);
  const [carId, setCarId] = useState<string | null>(null);
  const [addCar, setAddCar] = useState(false);
  useEffect(() => { if (plan) setCarId(carIn && myCars.some((v) => v.id === carIn) ? carIn : myCars[0]?.id ?? null); }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setCarId((cur) => cur && myCars.some((v) => v.id === cur) ? cur : myCars[0]?.id ?? null); }, [cars.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const toast = useToast();
  const wallet = useLoad<any>(api, plan ? "/customer/me" : null, [plan?.id]);
  const [method, setMethod] = useState<"wallet" | "gateway">("wallet");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(uid);
  useEffect(() => { if (plan) setKey(uid()); }, [plan]);
  const gws = config?.gateways ?? [];
  const balance = wallet.data?.wallet_balance ?? 0;
  const short = method === "wallet" && plan && balance < price;

  return (
    <Sheet open={!!plan} onClose={onClose} title={plan ? pick(plan, "name") : ""}>
      {plan && <div className="stack">
        <div>
          <div className="small bold" style={{ marginBottom: 8 }}>{L("الاشتراك لأي سيارة؟", "Which car is it for?")}{car ? <span className="muted"> — {pick(car, "name")}</span> : null}</div>
          {cars.data && !myCars.length && <div className="card flat small muted">{L("ما عندك سيارة بهالحجم بعد. ضيفها حتى نربط الاشتراك بيها.", "You have no car of this size yet. Add it to link the plan.")}</div>}
          <div className="sub-cars">
            {myCars.map((v) => (
              <button key={v.id} className={`tile ${carId === v.id ? "on" : ""}`} onClick={() => setCarId(v.id)}>
                <Car size={18} /><span className="grow" style={{ textAlign: "start" }}><b className="small">{[v.make, v.model].filter(Boolean).join(" ")}</b>
                  {(v.plate || v.color) && <div className="xs muted">{[v.color, v.plate].filter(Boolean).join(" • ")}</div>}</span><span className="tick" />
              </button>))}
            <button className="tile dashed" onClick={() => setAddCar(true)}><Plus size={18} /><span className="grow" style={{ textAlign: "start" }}>{L("ضيف سيارة", "Add a car")}</span></button>
          </div>
        </div>
        <div className="sub-summary">
          <div className="price-row" style={{ borderTop: 0, paddingTop: 0 }}><span className="muted">{L("الغسلات", "Washes")}</span><span className="num">{plan.washes}</span></div>
          <div className="price-row"><span className="muted">{L("المدة", "Valid for")}</span><span>{L(`${plan.duration_days} يوم من اليوم`, `${plan.duration_days} days from today`)}</span></div>
          {(plan.features ?? []).length > 0 && <div className="plan2-feats" style={{ padding: "8px 0" }}>{plan.features.map((f: [string, string], i: number) => <span key={i}><Check size={14} />{L(f[0], f[1] || f[0])}</span>)}</div>}
          <div className="price-row total"><span>{L("المبلغ (دفعة وحدة)", "Total (paid once)")}</span><span className="num">{money(price)}</span></div>
        </div>
        <p className="xs muted" style={{ margin: 0, display: "flex", gap: 6 }}><ShieldCheck size={14} style={{ flex: "none" }} />{L("الغسلة تنحسب بس بعد ما تخلص، وإذا لغيت الحجز ترجع للاشتراك. الاشتراك لهذي السيارة ولحسابك بس، والغسلات اللي ما تستخدمها تنتهي ويا الاشتراك. ما يتجدد وحده إلا إذا فعّلت التجديد.", "A wash counts only once it's done; a cancelled booking returns it. The plan is for this car and your account only, unused washes end with it, and it renews only if you turn auto-renew on.")}</p>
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
        <Button variant="primary" size="lg" block loading={busy} disabled={!!short || !carId} onClick={async () => {
          setBusy(true);
          try {
            const r = await api.post("/customer/subscriptions/buy", { planId: plan.id, method, gateway: method === "gateway" ? gws[0]?.key : undefined, requestKey: key, vehicleTypeId: vt ?? undefined, vehicleId: carId ?? undefined });
            if (r.checkoutUrl) { location.href = r.checkoutUrl; return; }
            toast.success(L("تم تفعيل اشتراكك 🎉", "Subscription activated 🎉")); onDone();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L(`ادفع ${money(price)}`, `Pay ${money(price)}`)}</Button>
      </div>}
      <VehicleForm open={addCar} onClose={() => setAddCar(false)} initial={vt != null ? { vehicleTypeId: vt, make: "", model: "", year: "", color: "", plate: "", nickname: "" } : undefined}
        onSaved={(v) => { setAddCar(false); void cars.reload().then(() => setCarId(v?.id ?? null)); }} />
    </Sheet>
  );
}
