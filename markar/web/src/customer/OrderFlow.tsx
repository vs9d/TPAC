import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Banknote, Briefcase, Droplets, Building2, Car, Check, Clock, CreditCard, Crosshair, Crown, Gift, Home as HomeIcon, MapPin, Plus, Ticket, Users, Wallet as WalletIcon } from "lucide-react";
import { uid } from "../shared/api";
import { ServiceArt } from "../shared/art";
import { useLoad } from "../shared/hooks";
import { L, money, num, pick } from "../shared/i18n";
import { BAGHDAD, locate, MapView, type LatLng } from "../shared/map";
import { Badge, Button, Empty, ErrorBox, Field, Sheet, Skeleton, Switch, useToast } from "../shared/ui";
import { api, priceOf, useData } from "./ctx";
import { AreaWait, BranchSoon, canWait } from "./BranchSoon";
import { savedPromo, savePromo } from "./WelcomeOffer";
import { getPlace, setPlace } from "./Home";
import { Page } from "./Shell";
import { slotLabel, WhenStep } from "./Schedule";
import { CaptainsStep, FamilyPayment } from "./Family";
import { track } from "../shared/track";
import { SwipePreview } from "../shared/nav";

type Step = "vehicle" | "service" | "captains" | "location" | "when" | "payment";

const historyIdx = (): number => window.history.state?.idx ?? 0;
/** The choices so far, for the picture of the previous step under a swipe back. */
let draft: { vehicleId: string | null; serviceId: number | null; addons: number[]; spot: LatLng; addressText: string; notes: string; when: string | null; two: boolean; fleetIds: string[]; captains: number } | null = null;

/**
 * Ordering a wash, one step at a time. Every step is its own entry in the history (`?step=`), so the back button, the
 * swipe and Android's back key go to the previous step; the choices stay here while the steps change.
 */
export function OrderFlow() {
  const [params] = useSearchParams();
  useState(() => { const c = params.get("code"); if (c && /^[A-Z0-9_-]{3,30}$/i.test(c)) savePromo(c.toUpperCase()); }); // opened from a message that carries a discount code
  const nav = useNavigate();
  const preview = useContext(SwipePreview);
  const [was] = useState(preview ? draft : null);
  const here = useLocation().state as { flow?: number; from?: Step } | null;
  const [entered] = useState(historyIdx);
  const flow = here?.flow ?? entered; // where the flow began in the history
  const toast = useToast();
  const { catalog, config } = useData();
  const vehicles = useLoad<any[]>(api, "/customer/vehicles");
  const step = (params.get("step") as Step) || "vehicle";
  const [vehicleId, setVehicleId] = useState<string | null>(was?.vehicleId ?? params.get("vehicle"));
  const [serviceId, setServiceId] = useState<number | null>(was ? was.serviceId : params.get("service") ? Number(params.get("service")) : null);
  const [addons, setAddons] = useState<number[]>(was ? was.addons : params.get("addons") ? params.get("addons")!.split(",").filter(Boolean).map(Number) : []);
  const initial = getPlace();
  const [spot, setSpot] = useState<LatLng>(was?.spot ?? initial ?? BAGHDAD);
  const [addressText, setAddressText] = useState(was?.addressText ?? initial?.addressText ?? "");
  const [notes, setNotes] = useState(was?.notes ?? initial?.notes ?? "");
  const [clientKey] = useState(uid());
  const [when, setWhen] = useState<string | null>(was?.when ?? null);
  const [two, setTwo] = useState(was ? was.two : params.get("vip") === "1"); // VIP: a second captain
  // Fleet mode (from the company page): several company cars, one service, place and time.
  const fleet = params.get("fleet") === "1";
  const [fleetIds, setFleetIds] = useState<string[]>(was?.fleetIds ?? []);
  // Family order: several of the customer's own cars and the number of captains.
  const family = !fleet && params.get("family") === "1";
  const multi = fleet || family;
  const [captains, setCaptains] = useState(was?.captains ?? 1);
  useEffect(() => { if (!preview) draft = { vehicleId, serviceId, addons, spot, addressText, notes, when, two, fleetIds, captains }; });
  const setStep = (to: Step, replace = false) => {
    if (preview || to === step) return;
    const p = new URLSearchParams(params);
    p.set("step", to);
    // Kept in the address too, so a reload doesn't lose them.
    if (!multi && vehicleId) p.set("vehicle", vehicleId);
    if (serviceId) p.set("service", String(serviceId));
    if (addons.length) p.set("addons", addons.join(",")); else p.delete("addons");
    if (two) p.set("vip", "1"); else p.delete("vip");
    nav({ search: `?${p}` }, { replace, state: { flow, from: replace ? here?.from : step } });
  };
  /** The time just went to someone else: back to choosing one. */
  const slotGone = () => { setWhen(null); if (here?.from === "when") nav(-1); else setStep("when", true); };
  /** The order is placed: its page takes the place of all the steps, so going back from it doesn't reopen them. */
  const finish = (to: string) => {
    const n = historyIdx() - flow;
    if (n <= 0) return nav(to, { replace: true });
    window.addEventListener("popstate", () => nav(to, { replace: true }), { once: true });
    nav(-n);
  };
  const booking = !!config?.booking?.enabled;
  const STEPS: Step[] = ["vehicle", "service", ...(family ? ["captains" as Step] : []), "location", ...(booking ? ["when" as Step] : []), "payment"];

  const vehicle = vehicles.data?.find((v) => v.id === (multi ? fleetIds[0] : vehicleId)) ?? null;
  const familyCars = family ? (vehicles.data ?? []).filter((v) => fleetIds.includes(v.id)) : [];
  // Pick the default car automatically.
  useEffect(() => {
    if (!multi && !vehicleId && vehicles.data?.length) setVehicleId((vehicles.data.find((v) => v.is_default) ?? vehicles.data[0]).id);
  }, [vehicles.data]);
  // A prefilled step can only be honoured when the earlier choices exist.
  useEffect(() => {
    if (!vehicles.data) return;
    if (step !== "vehicle" && !vehicle) setStep("vehicle", true);
    else if (step !== "vehicle" && step !== "service" && !serviceId) setStep("service", true);
  }, [vehicles.data]);

  const idx = STEPS.indexOf(step);
  // «الإحصائيات»: how far each customer gets.
  useEffect(() => { if (preview) return; track("order_step", { step, family: !!family }); window.scrollTo(0, 0); }, [step]);
  const titles: Record<Step, string> = { vehicle: fleet ? L("سيارات الشركة", "Company cars") : family ? L("سيارات العائلة", "Family cars") : L("اختر السيارة", "Choose your car"), service: L("اختر الخدمة", "Choose the service"),
    captains: L("كم كابتن تريد؟", "How many captains?"),
    location: L("حدد الموقع", "Set the location"), when: L("متى نغسلها؟", "When should we wash it?"), payment: L("الدفع والتأكيد", "Pay & confirm") };

  return (
    <Page title={titles[step]}>
      <div className="steps" style={{ marginBottom: 18 }}>{STEPS.map((s, i) => <span key={s} className={i <= idx ? "on" : ""} />)}</div>
      {step === "vehicle" && <VehicleStep vehicles={vehicles} vehicleId={vehicleId} setVehicleId={setVehicleId} onNext={() => setStep("service")}
        fleet={fleet} family={family} maxCars={config?.family?.max_cars ?? 6} fleetIds={fleetIds} setFleetIds={setFleetIds} />}
      {step === "service" && vehicle && <ServiceStep vehicle={vehicle} fleetCount={multi ? fleetIds.length : 0} family={family} serviceId={serviceId} setServiceId={setServiceId} addons={addons} setAddons={setAddons}
        two={!multi && two} setTwo={multi ? undefined : setTwo} onNext={() => setStep(family ? "captains" : "location")} />}
      {step === "captains" && family && serviceId && <CaptainsStep cars={familyCars} serviceId={serviceId} captains={captains} setCaptains={setCaptains} onNext={() => setStep("location")} />}
      {step === "location" && <LocationStep spot={spot} setSpot={setSpot} addressText={addressText} setAddressText={setAddressText} notes={notes} setNotes={setNotes}
        onNext={() => { setPlace({ lat: spot.lat, lng: spot.lng, title: addressText || L("الموقع المحدد", "Pinned location"), addressText, notes }); setStep(booking ? "when" : "payment"); }} />}
      {step === "when" && serviceId && <WhenStep spot={spot} serviceId={serviceId} addonIds={addons} captains={family ? captains : two && !multi ? 2 : 1} when={when} setWhen={setWhen} preferLater={params.get("when") === "later"} preferDay={params.get("day")} onNext={() => setStep("payment")} />}
      {step === "payment" && fleet && vehicle && serviceId && <FleetPayment cars={(vehicles.data ?? []).filter((v) => fleetIds.includes(v.id))} serviceId={serviceId} addons={addons}
        spot={spot} addressText={addressText} notes={notes} clientKey={clientKey} when={when} booking={booking} catalog={catalog} onEdit={(s: Step) => setStep(s)}
        onDone={() => finish("/company")} />}
      {step === "payment" && family && vehicle && serviceId && <FamilyPayment cars={familyCars} serviceId={serviceId} addons={addons} captains={captains}
        spot={spot} addressText={addressText} notes={notes} clientKey={clientKey} when={when} booking={booking} onEdit={(s: Step) => setStep(s)}
        onDone={finish} onSlotGone={slotGone} />}
      {step === "payment" && !multi && vehicle && serviceId && <PaymentStep vehicle={vehicle} serviceId={serviceId} addons={addons} two={two && catalog?.services.find((x) => x.id === serviceId)?.extra_captain_fee != null} spot={spot} addressText={addressText} notes={notes}
        clientKey={clientKey} gateways={config?.gateways ?? []} allowed={config?.payment} catalog={catalog} when={when} booking={booking}
        onEdit={(s: Step) => setStep(s)}
        onPlaced={(r: any) => { if (r.checkoutUrl) location.href = r.checkoutUrl; else {
          toast.success(r.order.status === "scheduled" ? L("تم تأكيد موعدك ✅", "Your booking is confirmed ✅") : L("تم إرسال طلبك، نبحث الآن عن أقرب كابتن", "Order placed — finding the nearest captain"));
          finish(`/orders/${r.order.id}`); } }}
        onSlotGone={slotGone} />}
    </Page>
  );
}

// -------------------------------------------------------------- vehicle
function VehicleStep({ vehicles, vehicleId, setVehicleId, onNext, fleet, family = false, maxCars = 6, fleetIds, setFleetIds }: any) {
  const [adding, setAdding] = useState(false);
  if (vehicles.loading && !vehicles.data) return <div className="stack"><Skeleton h={76} r={20} /><Skeleton h={76} r={20} /></div>;
  const own = (vehicles.data ?? []).filter((v: any) => !v.company_id);
  const company = (vehicles.data ?? []).filter((v: any) => v.company_id);
  const card = (v: any) => {
    const on = fleet || family ? fleetIds.includes(v.id) : v.id === vehicleId;
    const full = family && !on && fleetIds.length >= maxCars;
    return (
      <button key={v.id} className={`tile ${on ? "on" : ""}`} disabled={full} style={full ? { opacity: .5 } : undefined} onClick={() => fleet || family ? setFleetIds(on ? fleetIds.filter((x: string) => x !== v.id) : [...fleetIds, v.id]) : setVehicleId(v.id)}>
        <div className="row">
          <div className={`dot-ic ${v.company_id ? "tone-lime" : "tone-sky"}`}>{v.company_id ? <Building2 size={22} /> : <Car size={22} />}</div>
          <div className="grow">
            <div className="bold">{v.nickname || `${v.make} ${v.model}`}</div>
            <div className="small muted">{pick(v, "type")} • {[v.year, v.color, v.plate].filter(Boolean).join(" • ")}</div>
          </div>
          <span className="tick">{on && <Check size={14} />}</span>
        </div>
      </button>
    );
  };
  if (family) return (
    <div className="stack">
      {vehicles.error && <ErrorBox message={vehicles.error} onRetry={vehicles.reload} />}
      <div className="card flat row" style={{ gap: 12, background: "var(--sky-50, #eef7fb)", borderColor: "transparent" }}>
        <div className="dot-ic tone-sky"><Users size={22} /></div>
        <span className="small">{L(`اختار سيارات البيت اللي تريد نغسلها (من 2 لحد ${maxCars}). بالخطوة الجاية تختار عدد الكباتن.`, `Pick the cars to wash (2 to ${maxCars}). Next you choose how many captains.`)}</span>
      </div>
      {own.length > 1 && <div className="row between"><span className="small muted">{L(`اخترت ${fleetIds.length} من ${own.length}`, `${fleetIds.length} of ${own.length} chosen`)}</span>
        <button className="link small" onClick={() => setFleetIds(fleetIds.length ? [] : own.slice(0, maxCars).map((v: any) => v.id))}>
          {fleetIds.length ? L("إلغاء الكل", "Clear all") : L("اختيار الكل", "Select all")}</button></div>}
      {own.map(card)}
      {own.length < 2 && <p className="small muted">{L("تحتاج سيارتين على الأقل. ضيف سيارات البيت وترجع هنا.", "You need at least two cars — add your household's cars.")}</p>}
      <Button variant="secondary" block icon={<Plus size={18} />} onClick={() => setAdding(true)}>{L("إضافة سيارة", "Add a car")}</Button>
      <Button variant="primary" size="lg" block disabled={fleetIds.length < 2} onClick={onNext}>
        {L("التالي", "Next")}{fleetIds.length ? <span style={{ opacity: .75 }}> • {L(`${fleetIds.length} سيارات`, `${fleetIds.length} cars`)}</span> : null}</Button>
      <VehicleForm open={adding} onClose={() => setAdding(false)} onSaved={(v) => { setAdding(false); void vehicles.reload(); if (fleetIds.length < maxCars) setFleetIds([...fleetIds, v.id]); }} />
    </div>
  );
  if (fleet) return (
    <div className="stack">
      {!company.length ? <Empty icon={<Building2 size={26} />} title={L("ماكو سيارات للشركة بعد", "No company cars yet")} text={L("يضيفها مدير الحساب من صفحة الشركة", "The account manager adds them on the company page")} /> : <>
        <div className="row between"><span className="small muted">{L(`اختر السيارات (${fleetIds.length} من ${company.length})`, `Choose cars (${fleetIds.length} of ${company.length})`)}</span>
          <button className="link small" onClick={() => setFleetIds(fleetIds.length === company.length ? [] : company.map((v: any) => v.id))}>
            {fleetIds.length === company.length ? L("إلغاء الكل", "Clear all") : L("اختيار الكل", "Select all")}</button></div>
        {company.map(card)}
      </>}
      <Button variant="primary" size="lg" block disabled={!fleetIds.length} onClick={onNext}>
        {L("التالي", "Next")}{fleetIds.length ? <span style={{ opacity: .75 }}> • {L(`${fleetIds.length} سيارات`, `${fleetIds.length} cars`)}</span> : null}</Button>
    </div>
  );
  return (
    <div className="stack">
      {vehicles.error && <ErrorBox message={vehicles.error} onRetry={vehicles.reload} />}
      {vehicles.data?.length === 0 && <Empty icon={<Car size={26} />} title={L("أضف سيارتك الأولى", "Add your first car")} text={L("نحفظها لك لتطلب بضغطة في المرات القادمة", "We'll save it so next time is one tap")} />}
      {own.map(card)}
      <Button variant="secondary" block icon={<Plus size={18} />} onClick={() => setAdding(true)}>{L("إضافة سيارة", "Add a car")}</Button>
      {company.length > 0 && <>
        <h3 className="row" style={{ gap: 8, marginTop: 6 }}><Building2 size={18} />{L("سيارات", "Cars of")} {company[0].company_name}</h3>
        {company.map(card)}
      </>}
      <Button variant="primary" size="lg" block disabled={!vehicleId} onClick={onNext}>{L("التالي", "Next")}</Button>
      <VehicleForm open={adding} onClose={() => setAdding(false)} onSaved={(v) => { setAdding(false); void vehicles.reload(); setVehicleId(v.id); }} />
    </div>
  );
}

export function VehicleForm({ open, onClose, onSaved, initial, base = "/customer/vehicles" }: { open: boolean; onClose: () => void; onSaved: (v: any) => void; initial?: any; base?: string }) {
  const { catalog, config, catalogFailed, refresh } = useData();
  // What the operator asks for (company cars always take the full details).
  const company = base.includes("/company/");
  const rule = (k: string): { show: boolean; required: boolean } => company ? { show: true, required: k === "make" || k === "model" }
    : (config as any)?.vehicle_fields?.[k] ?? { show: true, required: k === "make" || k === "model" };
  const opt = (k: string) => rule(k).required ? "" : L(" (اختياري)", " (optional)");
  const [f, setF] = useState<any>(initial ?? { vehicleTypeId: null, make: "", model: "", year: "", color: "", plate: "", nickname: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) setF(initial ?? { vehicleTypeId: catalog?.vehicleTypes[0]?.id ?? null, make: "", model: "", year: "", color: "", plate: "", nickname: "" }); }, [open]);
  // The car types can arrive after the sheet opens: pick the first one then.
  useEffect(() => { if (open && !f.vehicleTypeId && catalog?.vehicleTypes[0]) setF((x: any) => x.vehicleTypeId ? x : { ...x, vehicleTypeId: catalog.vehicleTypes[0].id }); }, [open, catalog]);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const body = { ...f, year: f.year ? Number(f.year) : null };
      const v = initial?.id ? await api.patch(`${base}/${initial.id}`, body) : await api.post(base, body);
      onSaved(v);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title={initial ? L("تعديل السيارة", "Edit car") : L("سيارة جديدة", "New car")}>
      <div className="stack">
        <Field label={L("فئة السيارة", "Category")}>
          {!catalog && (catalogFailed ? <ErrorBox message={L("ما گدرنا نحمّل فئات السيارات، دنحاول من جديد", "Couldn't load the car types, trying again")} onRetry={refresh} />
            : <div className="grid-2"><Skeleton h={56} r={18} /><Skeleton h={56} r={18} /></div>)}
          <div className="grid-2">{catalog?.vehicleTypes.map((t) => (
            <button key={t.id} type="button" className={`tile ${f.vehicleTypeId === t.id ? "on" : ""}`} onClick={() => setF({ ...f, vehicleTypeId: t.id })}>
              <div className="row"><Car size={20} /><b className="grow">{pick(t, "name")}</b><span className="tick">{f.vehicleTypeId === t.id && <Check size={14} />}</span></div>
            </button>))}</div>
        </Field>
        <div className="grid-2">
          {rule("make").show && <Field label={L("الشركة", "Make") + opt("make")}><input className="input" placeholder={L("تويوتا", "Toyota")} value={f.make} onChange={set("make")} /></Field>}
          {rule("model").show && <Field label={L("الموديل", "Model") + opt("model")}><input className="input" placeholder={L("كامري", "Camry")} value={f.model} onChange={set("model")} /></Field>}
          {rule("year").show && <Field label={L("السنة", "Year") + opt("year")}><input className="input ltr" inputMode="numeric" value={f.year ?? ""} onChange={set("year")} /></Field>}
          {rule("color").show && <Field label={L("اللون", "Colour") + opt("color")}><input className="input" value={f.color ?? ""} onChange={set("color")} /></Field>}
        </div>
        {rule("plate").show && <Field label={L("رقم اللوحة", "Plate") + opt("plate")}><input className="input" value={f.plate ?? ""} onChange={set("plate")} /></Field>}
        {rule("nickname").show && <Field label={L("اسم مختصر", "Nickname") + opt("nickname")}><input className="input" placeholder={L("سيارة العائلة", "Family car")} value={f.nickname ?? ""} onChange={set("nickname")} /></Field>}
        {err && <ErrorBox message={err} />}
        <Button variant="primary" size="lg" block loading={busy} disabled={!f.vehicleTypeId || ["make", "model", "year", "color", "plate", "nickname"].some((k) => rule(k).show && rule(k).required && !String(f[k] ?? "").trim())} onClick={save}>{L("حفظ السيارة", "Save car")}</Button>
      </div>
    </Sheet>
  );
}

// -------------------------------------------------------------- service
function ServiceStep({ vehicle, serviceId, setServiceId, addons, setAddons, onNext, fleetCount = 0, family = false, two = false, setTwo }: any) {
  const { catalog } = useData();
  if (!catalog) return <Skeleton h={200} r={20} />;
  const vt = vehicle.vehicle_type_id;
  const mains = catalog.services.filter((s) => s.kind === "main" && priceOf(s, vt) != null);
  const extras = catalog.services.filter((s) => s.kind === "addon" && priceOf(s, vt) != null);
  const chosen = catalog.services.find((s) => s.id === serviceId);
  const fee: number | null = setTwo && chosen?.extra_captain_fee != null ? Number(chosen.extra_captain_fee) : null;
  const total = (priceOf(chosen, vt) ?? 0) + addons.reduce((a: number, id: number) => a + (priceOf(catalog.services.find((s) => s.id === id), vt) ?? 0), 0) + (fee != null && two ? fee : 0);
  return (
    <div className="stack">
      <div className="small muted">{L("الأسعار لفئة", "Prices for")} <b>{pick(vehicle, "type")}</b>{fleetCount > 1 && <> — {family ? L("نفس الخدمة لكل السيارات، وكل سيارة سعرها حسب فئتها", "the same service for every car, each priced by its category")
        : L(`السعر النهائي لكل سيارة حسب فئتها، مع خصم الشركة`, "each car is priced by its category, with the company discount")}</>}</div>
      {mains.map((s, i) => (
        <button key={s.id} className={`tile ${s.id === serviceId ? "on" : ""}`} style={{ padding: 10, borderRadius: 26 }} onClick={() => setServiceId(s.id)}>
          <div className="row" style={{ alignItems: "stretch", gap: 12 }}>
            <div style={{ width: 96, minHeight: 96, borderRadius: 20, overflow: "hidden", flex: "none", position: "relative" }}><ServiceArt k={s.key} src={s.image_url} index={i} /></div>
            <div className="grow" style={{ padding: "4px 0" }}>
              <div className="row between"><b>{pick(s, "name")}</b><span className="tick">{s.id === serviceId && <Check size={14} />}</span></div>
              {s.badge_ar && <span className="chip-s tone-sky" style={{ padding: "2px 9px", fontSize: 11, marginTop: 4 }}>{pick(s, "badge")}</span>}
              <p className="small muted" style={{ marginTop: 4 }}>{pick(s, "description")}</p>
              <div className="row" style={{ marginTop: 8, gap: 8 }}><span className="chip-s tone-sky num" style={{ padding: "4px 10px" }}>{money(priceOf(s, vt))}</span><span className="chip-s tone-peach" style={{ padding: "4px 10px", fontSize: 12 }}><Clock size={12} />{s.duration_min} {L("دقيقة تقريباً", "min approx.")}</span></div>
            </div>
          </div>
        </button>
      ))}
      {fee != null && <TwoCaptains on={two} fee={fee} onChange={setTwo} />}
      {extras.length > 0 && <>
        <h3 style={{ marginTop: 10 }}>{L("خدمات إضافية", "Extras")}</h3>
        <div className="soft-list">
          {extras.map((s, i) => {
            const on = addons.includes(s.id);
            return (
              <label key={s.id} className="soft-row" style={{ cursor: "pointer", boxShadow: on ? "0 0 0 2px var(--sun-500), var(--sh-1)" : undefined, background: on ? "var(--sun-50)" : undefined }}>
                <div className="thumb"><ServiceArt k={s.key} src={s.image_url} index={i} /></div>
                <div className="grow"><div className="bold small">{pick(s, "name")}</div><div className="xs muted">{pick(s, "description")}</div></div>
                <span className="small num bold">+{money(priceOf(s, vt))}</span>
                <input type="checkbox" checked={on} style={{ width: 20, height: 20, accentColor: "var(--aqua-600)" }} onChange={() => setAddons(on ? addons.filter((a: number) => a !== s.id) : [...addons, s.id])} />
              </label>
            );
          })}
        </div>
      </>}
      <Button variant="primary" size="lg" block disabled={!serviceId} onClick={onNext}>
        {L("التالي", "Next")}{serviceId ? <span className="num" style={{ opacity: .75 }}> • {money(total)}</span> : null}
      </Button>
    </div>
  );
}

/** VIP: two captains wash together — faster, for an extra fee the business sets per service. */
function TwoCaptains({ on, fee, onChange }: { on: boolean; fee: number; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={`vip-two ${on ? "on" : ""}`} onClick={() => onChange(!on)} aria-pressed={on}>
      <span className="vip-faces"><span><Users size={18} /></span></span>
      <span className="grow" style={{ textAlign: "start" }}>
        <span className="row" style={{ gap: 6 }}><b>{L("غسيل VIP بكابتنين", "VIP wash with two captains")}</b><span className="vip-tag">VIP</span></span>
        <span className="xs muted" style={{ display: "block", marginTop: 2 }}>{L("كابتنين يشتغلون سوة، فتخلص غسلتك أسرع وبعناية أكثر", "Two captains work together: faster, with extra care")}</span>
      </span>
      <span className="stack-xs" style={{ alignItems: "flex-end" }}><span className="small num bold">+{money(fee)}</span><span className={`switch ${on ? "on" : ""}`} /></span>
    </button>
  );
}

// ------------------------------------------------------------- location
function LocationStep({ spot, setSpot, addressText, setAddressText, notes, setNotes, onNext }: any) {
  const saved = useLoad<any[]>(api, "/customer/addresses");
  const { setArea } = useData();
  const toast = useToast();
  const [coverage, setCoverage] = useState<any>(null);
  const [checking, setChecking] = useState(false);
  const [saveAs, setSaveAs] = useState<"" | "home" | "work" | "other">("");
  const [otherName, setOtherName] = useState("");
  const [mapKey, setMapKey] = useState("init");
  const t = useRef<any>(null);

  useEffect(() => {
    clearTimeout(t.current);
    setChecking(true);
    t.current = setTimeout(() => api.post("/coverage", spot).then((c) => { setCoverage(c); setArea(spot.lat, spot.lng, c); }).catch(() => {}).finally(() => setChecking(false)), 350);
  }, [spot.lat, spot.lng]);
  useEffect(() => { if (!getPlace()) void findMe(); }, []);

  async function findMe() {
    try { const p = await locate(); setSpot({ lat: p.lat, lng: p.lng }); setMapKey(String(Date.now())); }
    catch (e: any) { toast.error(e.message); }
  }
  const next = async () => {
    if (saveAs) {
      await api.post("/customer/addresses", { label: saveAs, title: saveAs === "home" ? L("البيت", "Home") : saveAs === "work" ? L("العمل", "Work") : (otherName.trim() || L("مكان آخر", "Other place")), lat: spot.lat, lng: spot.lng, addressText, notes })
        .catch((e) => toast.error(e.message));
    }
    onNext();
  };
  return (
    <div className="stack">
      <div style={{ position: "relative", height: 320, borderRadius: 22, overflow: "hidden", border: "1px solid var(--border)" }}>
        <MapView key={mapKey} center={spot} zoom={16} onMove={(c) => setSpot(c)} />
        <div className="map-center-pin"><svg width="38" height="50" viewBox="0 0 34 44"><path d="M17 1C8.2 1 1 8 1 16.7 1 28.5 17 43 17 43s16-14.5 16-26.3C33 8 25.8 1 17 1z" fill="#151517" stroke="white" strokeWidth="2" /><circle cx="17" cy="16.5" r="6" fill="#feca02" /></svg></div>
        <button className="btn secondary sm" style={{ position: "absolute", bottom: 12, insetInlineEnd: 12, zIndex: 600, boxShadow: "var(--sh-2)" }} onClick={findMe}><Crosshair size={16} />{L("موقعي", "My location")}</button>
      </div>
      <div className="small muted center">{L("حرّك الخريطة لوضع الدبوس فوق سيارتك تماماً", "Move the map so the pin sits on your car")}</div>
      {coverage && !coverage.ok && (coverage.code === "branch_soon" ? <BranchSoon coverage={coverage} /> : canWait(coverage) ? <AreaWait coverage={coverage} at={spot} /> : <ErrorBox message={coverage.message} />)}
      {(saved.data?.length ?? 0) > 0 && (
        <div className="chips">{saved.data!.map((a) => (
          <button key={a.id} className="chip" onClick={() => { setSpot({ lat: a.lat, lng: a.lng }); setAddressText(a.address_text ?? ""); setNotes(a.notes ?? ""); setMapKey(a.id); }}>
            {a.label === "home" ? <HomeIcon size={14} /> : a.label === "work" ? <Briefcase size={14} /> : <MapPin size={14} />}{a.title}
          </button>))}</div>
      )}
      <Field label={L("العنوان (اختياري)", "Address (optional)")}><input className="input" placeholder={L("مثال: الكرادة، قرب جامع…", "e.g. street, nearby landmark")} value={addressText} onChange={(e) => setAddressText(e.target.value)} /></Field>
      <Field label={L("ملاحظات للكابتن", "Notes for the captain")}><textarea className="input" placeholder={L("مثال: السيارة في الكراج، الباب الأزرق", "e.g. car is in the garage, blue gate")} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Field label={L("احفظ هذا الموقع باسم", "Save this place as")}>
        <div className="row wrap" style={{ gap: 8 }}>
          {([["home", L("البيت", "Home"), <HomeIcon size={16} />], ["work", L("العمل", "Work"), <Briefcase size={16} />], ["other", L("أخرى", "Other"), <MapPin size={16} />]] as const).map(([k, label, icon]) =>
            <button key={k} type="button" className={`chip ${saveAs === k ? "on" : ""}`} style={{ padding: "9px 15px" }} onClick={() => setSaveAs(saveAs === k ? "" : k)}>{icon}{label}</button>)}
        </div>
        {saveAs === "other" && <input className="input" style={{ marginTop: 8 }} maxLength={40} placeholder={L("مثال: بيت أهلي، النادي…", "e.g. parents' house, gym…")} value={otherName} onChange={(e) => setOtherName(e.target.value)} />}
      </Field>
      <Button variant="primary" size="lg" block loading={checking && !coverage} disabled={!coverage?.ok} onClick={next}>{L("تأكيد الموقع", "Confirm location")}</Button>
    </div>
  );
}

// -------------------------------------------------------------- payment
/** The business's note to customers before they confirm (e.g. "we bring everything, we only need water"). */
function OrderNote() {
  const note = useData().config?.order_note;
  const text = note ? pick(note, "text") : "";
  if (!text) return null;
  return <div className="card flat row order-note"><div className="icon-tile aqua" style={{ width: 38, height: 38 }}><Droplets size={19} /></div><span className="small bold grow">{text}</span></div>;
}

function PaymentStep({ vehicle, serviceId, addons, two = false, spot, addressText, notes, clientKey, gateways, allowed, catalog, when, booking, onEdit, onPlaced, onSlotGone }: any) {
  const home = useLoad<any>(api, "/customer/home");
  const credits = useLoad<any[]>(api, "/customer/credits");
  const [method, setMethod] = useState<string>("");
  const [gateway, setGateway] = useState<string>("");
  const [subscriptionId, setSub] = useState<string | null>(null);
  const [creditId, setCredit] = useState<string | null>(null);
  const [promo, setPromo] = useState(savedPromo() ?? ""); // «احجز بالخصم» on the welcome offer brings its code along
  const [promoApplied, setPromoApplied] = useState<string | null>(savedPromo());
  const [usePoints, setUsePoints] = useState(false);
  const [quote, setQuote] = useState<any>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const me = home.data?.me;
  const service = catalog?.services.find((s: any) => s.id === serviceId);
  const onAccount = !!vehicle.company_id; // a company car is always charged to the company

  /** Why a subscription can't pay for this wash, so it never just goes missing. null: it can. */
  const subBlocked = (s: any): string | null => {
    const extra = [serviceId, ...addons].filter((id: number) => !s.plan_snapshot.service_ids.includes(id));
    if (s.remaining <= 0) return L("خلصت غسلاته", "no washes left");
    if (two) return L("الكابتن الثاني ما يشتغل ويا الاشتراك", "not available with a second captain");
    if (extra.length) return L("ما يشمل: ", "doesn't cover: ") + extra.map((id: number) => pick(catalog?.services.find((x: any) => x.id === id) ?? {}, "name")).filter(Boolean).join("، ");
    if (s.vehicle_id && s.vehicle_id !== vehicle.id) return L("مربوط بسيارة ثانية", "tied to another car");
    if (s.plan_snapshot.vehicle_type_ids?.length && !s.plan_snapshot.vehicle_type_ids.includes(vehicle.vehicle_type_id)) return L("ما يشمل حجم هالسيارة", "doesn't cover this car size");
    return null;
  };
  const mySubs: any[] = home.data?.subscriptions ?? [];
  const eligibleSubs = useMemo(() => mySubs.filter((s) => !subBlocked(s)), [home.data, serviceId, addons, two, vehicle.id]);
  const eligibleCredits = two ? [] : (credits.data ?? []).filter((c: any) => c.service_id === serviceId && !addons.length && (!c.vehicle_type_id || c.vehicle_type_id === vehicle.vehicle_type_id));

  // Default payment method: subscription > free wash > wallet (if enough) > cash.
  useEffect(() => {
    if (method || !home.data || !credits.data) return;
    if (onAccount) setMethod("company");
    else if (eligibleSubs.length) { setMethod("subscription"); setSub(eligibleSubs[0].id); }
    else if (eligibleCredits.length) { setMethod("credit"); setCredit(eligibleCredits[0].id); }
    else setMethod(allowed?.cash !== false ? "cash" : "wallet");
  }, [home.data, credits.data]);

  const pointsToUse = usePoints && me ? me.points_balance : 0;
  useEffect(() => {
    if (!method) return;
    setQErr(null);
    api.post("/customer/quote", { vehicleId: vehicle.id, serviceId, addonIds: addons, paymentMethod: method === "gateway" ? "gateway" : method,
      promoCode: promoApplied, pointsToUse: pointsToUse || undefined, subscriptionId, creditId, secondCaptain: two || undefined, lat: spot.lat, lng: spot.lng })
      .then(setQuote).catch((e) => { setQErr(e.message); if (e.code?.startsWith("promo")) { toast.error(e.message); savePromo(null); setPromoApplied(null); } if (e.code?.startsWith("points")) setUsePoints(false); });
  }, [method, promoApplied, usePoints, subscriptionId, creditId]);

  const prepaid = method === "subscription" || method === "credit" || method === "company";
  const insufficient = method === "wallet" && quote && me && me.wallet_balance < quote.total;
  const place = async () => {
    setBusy(true);
    try {
      const r = await api.post("/customer/orders", { vehicleId: vehicle.id, serviceId, addonIds: addons, lat: spot.lat, lng: spot.lng, addressText: addressText || null, notes: notes || null,
        paymentMethod: method, gateway: method === "gateway" ? (gateway || gateways[0]?.key) : null, promoCode: prepaid ? null : promoApplied, pointsToUse: prepaid ? 0 : pointsToUse || 0,
        subscriptionId: method === "subscription" ? subscriptionId : null, creditId: method === "credit" ? creditId : null, scheduledAt: when ?? null,
        secondCaptain: two || undefined },
        { "Idempotency-Key": `${clientKey}${when ? `-${when}` : ""}` });
      savePromo(null);
      onPlaced(r);
    } catch (e: any) {
      toast.error(e.message);
      // Somebody took the last captain at that time: back to the time step to pick another.
      if (["slot_full", "slot_too_soon", "slot_closed", "slot_invalid"].includes(e.code)) onSlotGone();
    } finally { setBusy(false); }
  };

  const Opt = ({ id, icon, title, sub, disabled, right }: any) => (
    <button className={`tile ${method === id ? "on" : ""}`} disabled={disabled} style={disabled ? { opacity: .5 } : undefined} onClick={() => setMethod(id)}>
      <div className="row"><div className="icon-tile">{icon}</div><div className="grow"><div className="bold small">{title}</div>{sub && <div className="xs muted">{sub}</div>}</div>{right}<span className="tick">{method === id && <Check size={14} />}</span></div>
    </button>
  );

  return (
    <div className="stack">
      <div className="card">
        <div className="row between"><span className="small muted">{L("السيارة", "Car")}</span><button className="link" onClick={() => onEdit("vehicle")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{vehicle.make} {vehicle.model} <span className="muted small">• {pick(vehicle, "type")}</span></div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الخدمة", "Service")}</span><button className="link" onClick={() => onEdit("service")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{pick(service, "name")}{addons.length ? <span className="muted small"> + {addons.length} {L("إضافات", "extras")}</span> : null}{two && <span className="vip-tag" style={{ marginInlineStart: 6 }}>{L("كابتنين", "2 captains")}</span>}</div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الموقع", "Location")}</span><button className="link" onClick={() => onEdit("location")}>{L("تغيير", "Change")}</button></div>
        <div className="bold small">{addressText || L("الموقع المحدد على الخريطة", "Pinned on the map")}</div>
        {booking && <>
          <hr className="divider" />
          <div className="row between"><span className="small muted">{L("الموعد", "Time")}</span><button className="link" onClick={() => onEdit("when")}>{L("تغيير", "Change")}</button></div>
          <div className="bold small">{when ? slotLabel(when) : L("الآن — أقرب كابتن متاح", "Now — nearest available captain")}</div>
        </>}
      </div>

      <OrderNote />

      <h3>{L("طريقة الدفع", "Payment method")}</h3>
      {home.loading && !home.data ? <Skeleton h={160} r={20} /> : onAccount ? <div className="stack-sm">
        <Opt id="company" icon={<Building2 size={20} />} title={`${L("على حساب", "Charged to")} ${vehicle.company_name}`} sub={L("تنضاف لفاتورة الشركة الشهرية، وما تدفع شي للكابتن", "Added to the company's monthly invoice — nothing to pay the captain")} />
      </div> : <div className="stack-sm">
        {eligibleSubs.map((s: any) => (
          <button key={s.id} className={`tile ${method === "subscription" && subscriptionId === s.id ? "on" : ""}`} onClick={() => { setMethod("subscription"); setSub(s.id); }}>
            <div className="row"><div className="icon-tile aqua"><Ticket size={20} /></div><div className="grow"><div className="bold small">{L("الدفع بالاشتراك", "Use subscription")} — {pick(s.plan_snapshot, "name")}</div>
              <div className="xs muted">{L(`متبقي ${s.remaining} غسلات`, `${s.remaining} washes left`)}</div></div><span className="tick">{method === "subscription" && subscriptionId === s.id && <Check size={14} />}</span></div>
          </button>))}
        {!eligibleSubs.length && mySubs.map((s) => (
          <div key={s.id} className="tile" style={{ opacity: .75, cursor: "default" }}>
            <div className="row"><div className="icon-tile"><Ticket size={20} /></div><div className="grow"><div className="bold small">{L("اشتراكك", "Your subscription")} — {pick(s.plan_snapshot, "name")}</div>
              <div className="xs muted">{subBlocked(s)}</div></div></div>
          </div>))}
        {eligibleCredits.slice(0, 1).map((c: any) => (
          <button key={c.id} className={`tile ${method === "credit" ? "on" : ""}`} onClick={() => { setMethod("credit"); setCredit(c.id); }}>
            <div className="row"><div className="icon-tile gold"><Gift size={20} /></div><div className="grow"><div className="bold small">{L("غسلة مجانية", "Free wash")}</div>
              <div className="xs muted">{L(`لديك ${eligibleCredits.length} غسلة مجانية`, `You have ${eligibleCredits.length} free washes`)}</div></div><span className="tick">{method === "credit" && <Check size={14} />}</span></div>
          </button>))}
        {allowed?.wallet !== false && <Opt id="wallet" icon={<WalletIcon size={20} />} title={L("المحفظة", "Wallet")} sub={me ? `${L("الرصيد", "Balance")}: ${money(me.wallet_balance)}` : ""} />}
        {allowed?.cash !== false && <Opt id="cash" icon={<Banknote size={20} />} title={L("نقداً عند الاستلام", "Cash to the captain")} sub={L("ادفع للكابتن بعد انتهاء الغسيل", "Pay the captain after the wash")} />}
        {allowed?.gateway !== false && gateways.length > 0 && <Opt id="gateway" icon={<CreditCard size={20} />} title={L("دفع إلكتروني", "Pay online")}
          sub={gateways.map((g: any) => pick(g, "name")).join(" • ")} />}
        {method === "gateway" && gateways.length > 1 && <div className="chips">{gateways.map((g: any) => <button key={g.key} className={`chip ${gateway === g.key ? "on" : ""}`} onClick={() => setGateway(g.key)}>{pick(g, "name")}</button>)}</div>}
      </div>}
      {insufficient && <div className="card flat row" style={{ background: "var(--warning-bg)", borderColor: "transparent" }}>
        <span className="small grow">{L("رصيد المحفظة غير كافٍ لهذا الطلب", "Your wallet balance isn't enough")}</span>
        <Button size="sm" variant="dark" onClick={() => { sessionStorage.setItem("markar.afterTopup", location.pathname + location.search); location.href = "/wallet?topup=1"; }}>{L("اشحن الآن", "Top up")}</Button>
      </div>}

      {!prepaid && <div className="card stack-sm">
        <div className="row">
          <input className="input grow" placeholder={L("كود الخصم", "Promo code")} value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} style={{ minHeight: 42 }} />
          {promoApplied ? <Button size="sm" variant="soft-danger" onClick={() => { savePromo(null); setPromoApplied(null); setPromo(""); }}>{L("إزالة", "Remove")}</Button>
            : <Button size="sm" variant="secondary" disabled={promo.length < 3} onClick={() => setPromoApplied(promo)}>{L("تطبيق", "Apply")}</Button>}
        </div>
        {me?.points_balance > 0 && <div className="row">
          <div className="icon-tile gold" style={{ width: 34, height: 34 }}><Crown size={16} /></div>
          <span className="small grow">{L(`استخدم نقاطك (${num(me.points_balance)} نقطة)`, `Use your points (${num(me.points_balance)})`)}</span>
          <Switch on={usePoints} onChange={setUsePoints} />
        </div>}
      </div>}

      {qErr && <ErrorBox message={qErr} />}
      {quote && <div className="card">
        {quote.items.map((i: any) => <div key={`${i.kind}-${i.serviceId}`} className="price-row"><span>{pick(i, "name")}</span><span className="num">{money(i.price)}</span></div>)}
        {quote.companyDiscount > 0 && <div className="price-row discount"><span>{L(`خصم الشركة ${quote.company?.discount_percent}%`, `Company discount ${quote.company?.discount_percent}%`)}</span><span className="num">−{money(quote.companyDiscount)}</span></div>}
        {quote.tierDiscount > 0 && <div className="price-row discount"><span>{L(`خصم مستوى ${quote.tier?.name_ar}`, "Tier discount")}</span><span className="num">−{money(quote.tierDiscount)}</span></div>}
        {quote.promoDiscount > 0 && <div className="price-row discount"><span>{L("كود الخصم", "Promo")}</span><span className="num">−{money(quote.promoDiscount)}</span></div>}
        {quote.pointsDiscount > 0 && <div className="price-row discount"><span>{L(`${num(quote.pointsUsed)} نقطة`, `${num(quote.pointsUsed)} points`)}</span><span className="num">−{money(quote.pointsDiscount)}</span></div>}
        {quote.coveredBy && <div className="price-row discount"><span>{quote.coveredBy === "subscription" ? L("مشمول بالاشتراك", "Covered by subscription") : L("غسلة مجانية", "Free wash")}</span><span className="num">−{money(quote.subtotal)}</span></div>}
        <div className="price-row total"><span>{L("الإجمالي", "Total")}</span><span className="num">{money(quote.total)}</span></div>
        {quote.cashback > 0 && <div className="cashback-note">
          <span className="cb-ic">💸</span>
          <div className="grow"><b>{L(`كاش باك ${money(quote.cashback)}`, `${money(quote.cashback)} cashback`)}</b>
            <div className="xs">{method === "cash"
              ? L("ادفع المبلغ من تكمل الغسلة، ومن تخلص الغسلة وتأكدها الإدارة يرجعلك بالمحفظة، وتكدر تستخدمه بغسلتك الجاية", "Pay when the wash is done; once it's confirmed, it goes back to your wallet for your next wash")
              : L("تدفع هسه المبلغ كامل، ومن تخلص الغسلة وتأكدها الإدارة يرجعلك بالمحفظة، وتكدر تستخدمه بغسلتك الجاية", "Pay in full now; once the wash is done and confirmed, it goes back to your wallet for your next wash")}</div></div>
        </div>}
      </div>}

      <Button variant="primary" size="lg" block loading={busy} disabled={!quote || !!insufficient || !method || (method === "gateway" && !gateway && gateways.length > 1)}
        onClick={() => void place()}>
        {method === "gateway" ? L("المتابعة للدفع", "Continue to payment") : when ? L("تأكيد الحجز", "Confirm booking") : L("تأكيد الطلب", "Confirm order")}
      </Button>
      <p className="xs faint center">{onAccount ? L("الإلغاء قبل وصول الكابتن ما يكلف الشركة شي", "Cancelling before the captain arrives costs the company nothing") : when ? L("يمكنك تعديل الموعد أو إلغاؤه من صفحة الطلب حسب سياسة الحجز", "You can change or cancel the booking from the order page, per the booking policy")
        : L("يمكنك الإلغاء مجاناً قبل وصول الكابتن، ويعود المبلغ لمحفظتك فوراً", "Free cancellation before the captain arrives — refunds go straight to your wallet")}</p>
    </div>
  );
}

// ------------------------------------------------------- fleet payment
/** Several company cars on the company's account: one price per car, one tap books them all, and each car's result is shown. */
function FleetPayment({ cars, serviceId, addons, spot, addressText, notes, clientKey, when, booking, catalog, onEdit, onDone }: any) {
  const [qt, setQt] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<any[] | null>(null);
  const toast = useToast();
  const service = catalog?.services.find((s: any) => s.id === serviceId);
  const company = cars[0]?.company_name;
  useEffect(() => {
    api.post("/customer/company/batch-quote", { vehicleIds: cars.map((c: any) => c.id), serviceId, addonIds: addons }).then(setQt).catch((e) => setErr(e.message));
  }, []);
  const over = qt && qt.available != null && qt.total > qt.available;
  const place = async () => {
    setBusy(true);
    try {
      const r = await api.post("/customer/company/batch", { vehicleIds: cars.map((c: any) => c.id), serviceId, addonIds: addons, lat: spot.lat, lng: spot.lng,
        addressText: addressText || null, notes: notes || null, scheduledAt: when ?? null }, { "Idempotency-Key": `${clientKey}${when ? `-${when}` : ""}` });
      setResults(r.results);
      const ok = r.results.filter((x: any) => x.ok).length;
      if (ok) toast.success(L(`تم حجز ${ok} من ${r.results.length} سيارات ✅`, `${ok} of ${r.results.length} cars booked ✅`));
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const carName = (id: string) => { const v = cars.find((c: any) => c.id === id); return v ? (v.nickname || `${v.make} ${v.model}${v.plate ? ` • ${v.plate}` : ""}`) : ""; };

  if (results) return (
    <div className="stack">
      <div className="card stack-sm">
        <h3>{L("نتيجة الحجز", "Booking result")}</h3>
        {results.map((x) => (
          <div key={x.vehicleId} className="row">
            <span className={`dot-ic ${x.ok ? "tone-lime" : "tone-peach"}`} style={{ width: 34, height: 34 }}>{x.ok ? <Check size={16} /> : "!"}</span>
            <div className="grow"><div className="bold small">{carName(x.vehicleId)}</div>
              <div className="xs muted">{x.ok ? <span className="num">{x.order_no}</span> : x.message}</div></div>
          </div>))}
      </div>
      {results.some((x) => !x.ok) && <p className="small muted">{L("السيارات اللي ما انحجزت تكدر تحجزها بوقت ثاني من نفس الصفحة.", "Cars that weren't booked can be booked for another time.")}</p>}
      <Button variant="primary" size="lg" block onClick={onDone}>{L("تم", "Done")}</Button>
    </div>
  );

  return (
    <div className="stack">
      <div className="card">
        <div className="row between"><span className="small muted">{L("السيارات", "Cars")}</span><button className="link" onClick={() => onEdit("vehicle")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{L(`${cars.length} سيارات`, `${cars.length} cars`)} <span className="muted small">• {company}</span></div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الخدمة", "Service")}</span><button className="link" onClick={() => onEdit("service")}>{L("تغيير", "Change")}</button></div>
        <div className="bold">{pick(service, "name")}{addons.length ? <span className="muted small"> + {addons.length} {L("إضافات", "extras")}</span> : null}</div>
        <hr className="divider" />
        <div className="row between"><span className="small muted">{L("الموقع", "Location")}</span><button className="link" onClick={() => onEdit("location")}>{L("تغيير", "Change")}</button></div>
        <div className="bold small">{addressText || L("الموقع المحدد على الخريطة", "Pinned on the map")}</div>
        {booking && <>
          <hr className="divider" />
          <div className="row between"><span className="small muted">{L("الموعد", "Time")}</span><button className="link" onClick={() => onEdit("when")}>{L("تغيير", "Change")}</button></div>
          <div className="bold small">{when ? slotLabel(when) : L("الآن — أقرب الكباتن المتاحين", "Now — nearest available captains")}</div>
        </>}
      </div>

      <OrderNote />

      <div className="tile on" style={{ cursor: "default" }}>
        <div className="row"><div className="icon-tile"><Building2 size={20} /></div><div className="grow"><div className="bold small">{L("على حساب", "Charged to")} {company}</div>
          <div className="xs muted">{L("تنضاف لفاتورة الشركة الشهرية، وما تدفع شي للكباتن", "Added to the monthly invoice — nothing to pay the captains")}</div></div></div>
      </div>

      {err && <ErrorBox message={err} />}
      {!qt && !err && <Skeleton h={140} r={20} />}
      {qt && <div className="card">
        {qt.items.map((i: any) => <div key={i.vehicleId} className="price-row"><span>{carName(i.vehicleId)}</span><span className="num">{money(i.subtotal)}</span></div>)}
        {qt.discount > 0 && <div className="price-row discount"><span>{L("خصم الشركة", "Company discount")}</span><span className="num">−{money(qt.discount)}</span></div>}
        <div className="price-row total"><span>{L("الإجمالي", "Total")}</span><span className="num">{money(qt.total)}</span></div>
        {qt.available != null && <div className="price-row"><span className="muted small">{L("المتاح من حد الشركة", "Left on the company limit")}</span><span className="num small">{money(qt.available)}</span></div>}
      </div>}
      {over && <div className="card flat small" style={{ background: "var(--warning-bg)", borderColor: "transparent" }}>{L("المجموع أكثر من المتاح بحساب الشركة، فبعض السيارات ما راح تنحجز. قلل السيارات أو تواصل مع الإدارة.", "The total is over the company's limit, so some cars won't be booked.")}</div>}
      {when && cars.length > 1 && <p className="xs muted">{L("كل سيارة تحتاج كابتن فاضي بنفس الموعد. إذا ما كفّوا الكباتن، يطلعلك أي سيارة ما انحجزت.", "Each car needs a free captain at that time; any car that can't be booked is listed after.")}</p>}

      <Button variant="primary" size="lg" block loading={busy} disabled={!qt} onClick={() => void place()}>
        {when ? L(`تأكيد حجز ${cars.length} سيارات`, `Book ${cars.length} cars`) : L(`اطلب لـ ${cars.length} سيارات`, `Order for ${cars.length} cars`)}
      </Button>
    </div>
  );
}
