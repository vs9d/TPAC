import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Banknote, Car, Check, Clock, Users, Wallet as WalletIcon, XCircle } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { L, money, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { Badge, Button, ErrorBox, Skeleton, useConfirm, useToast } from "../shared/ui";
import { api, sock, useData } from "./ctx";
import { Page } from "./Shell";
import { slotLabel } from "./Schedule";

/** The family-order settings from /config. */
export function familyOf(config: any) {
  const f = config?.family;
  return f?.enabled ? f as { enabled: boolean; max_cars: number; max_captains: number; captain_fees: number[] } : null;
}

const ORDINAL_AR = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const carName = (v: any) => v ? (v.nickname || `${v.make} ${v.model}`) : "";

/** How many captains: each option shows what it adds to the price and about how long the cars take. */
export function CaptainsStep({ cars, serviceId, captains, setCaptains, onNext }: { cars: any[]; serviceId: number; captains: number; setCaptains: (n: number) => void; onNext: () => void }) {
  const { catalog, config } = useData();
  const f = familyOf(config);
  const service = catalog?.services.find((s) => s.id === serviceId);
  if (!f) return <ErrorBox message={L("طلب العائلة غير متاح حالياً", "Family orders are not available right now")} />;
  const most = Math.min(f.max_captains, cars.length);
  const per = service?.duration_min ?? 45;
  const options = Array.from({ length: most }, (_, i) => i + 1);
  const extra = (k: number) => f.captain_fees.slice(0, k).reduce((a, b) => a + b, 0);
  return (
    <div className="stack">
      <div className="card flat row" style={{ gap: 12, background: "var(--sky-50, #eef7fb)", borderColor: "transparent" }}>
        <div className="dot-ic tone-sky"><Users size={22} /></div>
        <span className="small">{L(`عندك ${cars.length} سيارات. اختار شكد كابتن يجون: كل كابتن يغسل سياراته وحدة ورا الثانية، فكل ما زادوا خلصت أسرع.`,
          `You have ${cars.length} cars. Each captain washes their cars one after another, so more captains finish sooner.`)}</span>
      </div>
      {options.map((k) => {
        const on = captains === k;
        const rounds = Math.ceil(cars.length / k);
        return (
          <button key={k} className={`tile ${on ? "on" : ""}`} onClick={() => setCaptains(k)}>
            <div className="row" style={{ gap: 12 }}>
              <span className="fam-faces" aria-hidden>{Array.from({ length: k }, (_, i) => <span key={i}><Users size={14} /></span>)}</span>
              <div className="grow">
                <div className="bold">{k === 1 ? L("كابتن واحد", "One captain") : L(`${k} كباتن`, `${k} captains`)}</div>
                <div className="xs muted row" style={{ gap: 4 }}><Clock size={12} />{L(`حوالي ${rounds * per} دقيقة لكل السيارات`, `About ${rounds * per} min for all the cars`)}</div>
              </div>
              <span className="small num bold">{extra(k) > 0 ? `+${money(extra(k))}` : L("بدون إضافة", "No extra")}</span>
              <span className="tick">{on && <Check size={14} />}</span>
            </div>
          </button>
        );
      })}
      {f.captain_fees.some((x) => x > 0) && <div className="card flat stack-xs">
        <span className="xs muted">{L("سعر كل كابتن", "Each captain's price")}</span>
        {f.captain_fees.slice(0, most).map((fee, i) => (
          <div key={i} className="price-row small"><span>{L(`الكابتن ${ORDINAL_AR[i]}`, `Captain #${i + 1}`)}</span><span className="num">{fee > 0 ? money(fee) : L("مشمول", "Included")}</span></div>))}
      </div>}
      <Button variant="primary" size="lg" block onClick={onNext}>{L("التالي", "Next")}</Button>
    </div>
  );
}

/** Pay & confirm: one price per car plus each captain, cash or wallet, one tap books every car. */
export function FamilyPayment({ cars, serviceId, addons, captains, spot, addressText, notes, clientKey, when, booking, onEdit, onSlotGone }: any) {
  const { catalog, config } = useData();
  const home = useLoad<any>(api, "/customer/home");
  const allowed = config?.payment;
  const [method, setMethod] = useState<"cash" | "wallet">(allowed?.cash !== false ? "cash" : "wallet");
  const [qt, setQt] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const nav = useNavigate();
  const service = catalog?.services.find((s: any) => s.id === serviceId);
  const me = home.data?.me;
  const body = { vehicleIds: cars.map((c: any) => c.id), serviceId, addonIds: addons, captains, lat: spot.lat, lng: spot.lng, paymentMethod: method,
    addressText: addressText || null, notes: notes || null, scheduledAt: when ?? null };
  useEffect(() => { setErr(null); api.post("/customer/family/quote", body).then(setQt).catch((e) => setErr(e.message)); }, [method]);
  const insufficient = method === "wallet" && qt && me && me.wallet_balance < qt.total;
  const place = async () => {
    setBusy(true);
    try {
      const r = await api.post("/customer/family", body, { "Idempotency-Key": `${clientKey}${when ? `-${when}` : ""}` });
      toast.success(when ? L("تم تأكيد موعد العائلة ✅", "Family booking confirmed ✅") : L("تم إرسال الطلب، نبحث عن الكباتن", "Order placed — finding the captains"));
      nav(`/family/${r.id}`, { replace: true });
    } catch (e: any) {
      toast.error(e.message);
      if (["slot_full", "slot_too_soon", "slot_closed", "slot_invalid"].includes(e.code)) onSlotGone();
    } finally { setBusy(false); }
  };
  const byId = (id: string) => cars.find((c: any) => c.id === id);
  const Opt = ({ id, icon, title, sub }: any) => (
    <button className={`tile ${method === id ? "on" : ""}`} onClick={() => setMethod(id)}>
      <div className="row"><div className="icon-tile">{icon}</div><div className="grow"><div className="bold small">{title}</div>{sub && <div className="xs muted">{sub}</div>}</div><span className="tick">{method === id && <Check size={14} />}</span></div>
    </button>
  );
  return (
    <div className="stack">
      <div className="card">
        <div className="row between"><span className="small muted">{L("السيارات", "Cars")}</span><button className="link" onClick={() => onEdit("vehicle")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{L(`${cars.length} سيارات`, `${cars.length} cars`)} <span className="muted small">• {cars.map(carName).join("، ")}</span></div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الخدمة", "Service")}</span><button className="link" onClick={() => onEdit("service")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{pick(service, "name")}{addons.length ? <span className="muted small"> + {addons.length} {L("إضافات", "extras")}</span> : null}</div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الكباتن", "Captains")}</span><button className="link" onClick={() => onEdit("captains")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{captains === 1 ? L("كابتن واحد", "One captain") : L(`${captains} كباتن`, `${captains} captains`)}</div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الموقع", "Location")}</span><button className="link" onClick={() => onEdit("location")}>{L("تغيير", "Change")}</button></div>
        <div className="bold small">{addressText || L("الموقع المحدد على الخريطة", "Pinned on the map")}</div>
        {booking && <>
          <hr className="divider" />
          <div className="row between"><span className="small muted">{L("الموعد", "Time")}</span><button className="link" onClick={() => onEdit("when")}>{L("تغيير", "Change")}</button></div>
          <div className="bold small">{when ? slotLabel(when) : L("الآن — أقرب الكباتن المتاحين", "Now — nearest available captains")}</div>
        </>}
      </div>

      <h3>{L("طريقة الدفع", "Payment method")}</h3>
      <div className="stack-sm">
        {allowed?.cash !== false && <Opt id="cash" icon={<Banknote size={20} />} title={L("نقداً للكباتن", "Cash to the captains")} sub={L("كل كابتن تدفعله سعر سياراته بعد ما يخلص", "Pay each captain for their cars when they finish")} />}
        {allowed?.wallet !== false && <Opt id="wallet" icon={<WalletIcon size={20} />} title={L("المحفظة", "Wallet")} sub={me ? `${L("الرصيد", "Balance")}: ${money(me.wallet_balance)}` : ""} />}
      </div>
      {insufficient && <div className="card flat row" style={{ background: "var(--warning-bg)", borderColor: "transparent" }}>
        <span className="small grow">{L("رصيد المحفظة ما يكفي لكل السيارات", "Your wallet balance isn't enough for all the cars")}</span>
        <Button size="sm" variant="dark" onClick={() => { location.href = "/wallet?topup=1"; }}>{L("اشحن الآن", "Top up")}</Button>
      </div>}

      {err && <ErrorBox message={err} />}
      {!qt && !err && <Skeleton h={160} r={20} />}
      {qt && <div className="card">
        {qt.items.map((i: any) => (
          <div key={i.vehicleId} className="price-row"><span>{carName(byId(i.vehicleId))} <span className="xs muted">• {L(`الكابتن ${ORDINAL_AR[i.lane - 1]}`, `captain #${i.lane}`)}</span></span><span className="num">{money(i.wash)}</span></div>))}
        {qt.captains.filter((x: any) => x.fee > 0).map((x: any) => (
          <div key={x.index} className="price-row"><span>{L(`الكابتن ${ORDINAL_AR[x.index - 1]}`, `Captain #${x.index}`)}</span><span className="num">{money(x.fee)}</span></div>))}
        {qt.discount > 0 && <div className="price-row discount"><span>{L("خصم المستوى", "Tier discount")}</span><span className="num">−{money(qt.discount)}</span></div>}
        <div className="price-row total"><span>{L("الإجمالي", "Total")}</span><span className="num">{money(qt.total)}</span></div>
        <div className="xs muted row" style={{ gap: 4, marginTop: 6 }}><Clock size={12} />{L(`حوالي ${qt.estimated_minutes} دقيقة لكل السيارات`, `About ${qt.estimated_minutes} min for all the cars`)}</div>
      </div>}

      <Button variant="primary" size="lg" block loading={busy} disabled={!qt || !!insufficient} onClick={() => void place()}>
        {when ? L(`تأكيد حجز ${cars.length} سيارات`, `Book ${cars.length} cars`) : L(`اطلب لـ ${cars.length} سيارات`, `Order for ${cars.length} cars`)}
      </Button>
      <p className="xs faint center">{L("تكدر تلغي أي سيارة قبل وصول كابتنها، أو تلغي الطلب كله من صفحته", "You can cancel any car before its captain arrives, or the whole order from its page")}</p>
    </div>
  );
}

/** The family order: every car, its captain and where it is; each car opens its own tracking page. */
export function FamilyPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad<any>(api, `/customer/family/${id}`, [id]);
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  useSocketEvent(sock, "order:update", (o: any) => { if (o?.group_id === id) void reload(); });
  useEffect(() => { const t = setInterval(() => void reload(), 15000); return () => clearInterval(t); }, [id]);
  if (error) return <Page title={L("طلب العائلة", "Family order")}><ErrorBox message={error} onRetry={reload} /></Page>;
  if (!data) return <Page title={L("طلب العائلة", "Family order")}><Skeleton h={220} r={20} /></Page>;
  const lanes = [...new Set<number>(data.orders.map((o: any) => o.group_lane))].sort();
  const done = data.orders.filter((o: any) => ["completed", "closed"].includes(o.status)).length;
  const open = data.orders.filter((o: any) => !["completed", "closed", "cancelled"].includes(o.status));
  return (
    <Page title={L("طلب العائلة", "Family order")}>
      <div className="stack">
        <div className="card row" style={{ gap: 12 }}>
          <div className="dot-ic tone-sky"><Users size={22} /></div>
          <div className="grow">
            <div className="bold">{L(`${data.cars} سيارات • ${data.captains} ${data.captains === 1 ? "كابتن" : "كباتن"}`, `${data.cars} cars • ${data.captains} captains`)}</div>
            <div className="small muted">{data.scheduled_at ? slotLabel(data.scheduled_at) : L(`خلصت ${done} من ${data.cars}`, `${done} of ${data.cars} done`)}</div>
          </div>
          <b className="num">{money(data.total)}</b>
        </div>
        <div className="fam-progress" aria-hidden><span style={{ width: `${(done / Math.max(1, data.cars)) * 100}%` }} /></div>
        {lanes.map((lane) => {
          const cars = data.orders.filter((o: any) => o.group_lane === lane);
          const cap = cars.find((o: any) => o.captain_name)?.captain_name;
          return (
            <div key={lane} className="card stack-sm">
              <div className="row between">
                <b className="row" style={{ gap: 6 }}><Users size={16} />{L(`الكابتن ${ORDINAL_AR[lane - 1]}`, `Captain #${lane}`)}</b>
                <span className="small muted">{cap ?? L("نبحث عن كابتن…", "Finding a captain…")}</span>
              </div>
              {cars.map((o: any, i: number) => (
                <Link key={o.id} to={`/orders/${o.id}`} className="row tap" style={{ gap: 10, padding: "8px 4px" }}>
                  <span className="dot-ic tone-sky" style={{ width: 34, height: 34 }}><Car size={16} /></span>
                  <div className="grow">
                    <div className="bold small">{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}{o.vehicle_snapshot?.plate ? ` • ${o.vehicle_snapshot.plate}` : ""}</div>
                    <div className="xs muted">{L(`السيارة ${i + 1}`, `Car ${i + 1}`)} • <span className="num">{o.order_no}</span>{o.scheduled_at ? ` • ${slotLabel(o.scheduled_at)}` : ""}</div>
                  </div>
                  {o.queued ? <Badge>{L("بالدور", "Next in line")}</Badge> : <StatusBadge status={o.status} />}
                </Link>))}
            </div>
          );
        })}
        {open.length > 0 && <Button variant="soft-danger" block loading={busy} icon={<XCircle size={18} />} onClick={async () => {
          const ok = await confirm.ask({ title: L("إلغاء طلب العائلة؟", "Cancel the family order?"), danger: true,
            text: L("تنلغي كل السيارات اللي ما وصلها كابتنها بعد، والمبلغ المدفوع يرجع لمحفظتك.", "Every car whose captain hasn't arrived is cancelled; any payment goes back to your wallet.") });
          if (!ok) return;
          setBusy(true);
          try {
            const r = await api.post(`/customer/family/${id}/cancel`, {});
            const fail = r.results.filter((x: any) => !x.ok).length;
            if (fail) toast.error(L(`${fail} سيارات ما تنلغي لأن كابتنها وصل`, `${fail} cars couldn't be cancelled`)); else toast.success(L("انلغى الطلب", "Cancelled"));
            void reload();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("إلغاء الطلب", "Cancel the order")}</Button>}
      </div>
    </Page>
  );
}
