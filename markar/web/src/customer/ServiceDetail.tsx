import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Car, Check, ChevronLeft, ChevronRight, Clock, Droplet, Layers, Sparkles } from "lucide-react";
import { ServiceArt } from "../shared/art";
import { useLoad } from "../shared/hooks";
import { isRtl, L, money, pick } from "../shared/i18n";
import { Button, Empty, Skeleton, Tabs } from "../shared/ui";
import { api, useData } from "./ctx";

/** Service page: hero art, key facts, real prices per car category, what's included and extras. */
export function ServiceDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { catalog } = useData();
  const { data: vehicles } = useLoad<any[]>(api, api.loggedIn ? "/customer/vehicles" : null);
  const [tab, setTab] = useState<"about" | "includes" | "extras">("about");
  const Back = isRtl() ? ChevronRight : ChevronLeft;

  const index = catalog?.services.findIndex((s) => String(s.id) === id) ?? -1;
  const s = index >= 0 ? catalog!.services[index] : null;
  const myType: number | undefined = vehicles?.find((v) => v.is_default)?.vehicle_type_id ?? vehicles?.[0]?.vehicle_type_id;
  const [picked, setPicked] = useState<number | null>(null);
  const typeId = picked ?? myType ?? catalog?.vehicleTypes[0]?.id;
  const includes = useMemo(() => (s ? String(pick(s, "description") ?? "").split(/[،,.؛:]+| و(?=\S)/).map((x) => x.trim()).filter((x) => x.length > 2) : []), [s]);
  const addons = (catalog?.services ?? []).filter((x) => x.kind === "addon");

  if (!catalog) return <div className="app"><Skeleton h={330} r={0} /><div style={{ padding: 16 }}><Skeleton h={30} w={200} /></div></div>;
  if (!s) return <div className="app"><div style={{ padding: 16 }}><Empty title={L("الخدمة غير متاحة", "Service unavailable")} /><Button block onClick={() => nav("/")}>{L("الرئيسية", "Home")}</Button></div></div>;

  const prices: Record<string, number> = s.prices ?? {};
  const price = typeId ? prices[typeId] : undefined;
  const order = () => nav(s.kind === "main" ? `/order?service=${s.id}` : `/order?addons=${s.id}`);

  return (
    <div className="app">
      <div className="detail-hero">
        <ServiceArt k={s.key} src={s.image_url} index={index} eager />
        <div className="float-ctl">
          <button className="btn round glass" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} aria-label={L("رجوع", "Back")} data-back><Back size={22} /></button>
          {s.badge_ar && <span className="chip-w" style={{ alignSelf: "center" }}><Sparkles size={13} />{pick(s, "badge")}</span>}
        </div>
      </div>

      <main style={{ padding: "20px 18px 0", flex: 1 }}>
        <div className="center rise">
          <h1 style={{ fontSize: 28, fontWeight: 750 }}>{pick(s, "name")}</h1>
          <div className="row wrap" style={{ justifyContent: "center", marginTop: 12, gap: 8 }}>
            <span className="chip-s tone-peach"><Clock size={14} />{s.duration_min} {L("دقيقة", "min")}</span>
            {price != null && <span className="chip-s tone-sky"><Droplet size={14} /><span className="num">{money(price)}</span></span>}
            <span className="chip-s tone-lav"><Layers size={14} />{s.kind === "main" ? L("خدمة أساسية", "Main service") : L("خدمة إضافية", "Extra")}</span>
          </div>
        </div>

        <div className="section-title"><h2>{L("السعر حسب فئة السيارة", "Price by car type")}</h2></div>
        <div className="grid-2">
          {catalog.vehicleTypes.filter((t) => prices[t.id] != null).map((t) => (
            <button key={t.id} className={`price-tile ${t.id === typeId ? "on" : ""}`} style={{ border: 0, cursor: "pointer", textAlign: "start" }} onClick={() => setPicked(t.id)}>
              <span className={`dot-ic ${t.id === typeId ? "tone-sky" : ""}`} style={{ width: 40, height: 40, background: t.id === typeId ? undefined : "var(--ink-50)" }}><Car size={19} /></span>
              <span className="grow">
                <span className="small bold" style={{ display: "block" }}>{pick(t, "name")}{t.id === myType ? <span className="xs" style={{ color: "var(--aqua-700)" }}> • {L("سيارتك", "yours")}</span> : null}</span>
                <span className="num small muted">{money(prices[t.id])}</span>
              </span>
            </button>
          ))}
        </div>

        <div style={{ marginTop: 20 }}>
          <Tabs value={tab} onChange={setTab} options={[
            { value: "about", label: L("الوصف", "Description") },
            { value: "includes", label: L("يشمل", "Includes") },
            ...(s.kind === "main" && addons.length ? [{ value: "extras" as const, label: L("إضافات مقترحة", "Suggested extras") }] : []),
          ]} />
        </div>
        <div style={{ padding: "16px 2px 10px" }}>
          {tab === "about" && <p className="muted" style={{ lineHeight: 1.9 }}>{pick(s, "description")}</p>}
          {tab === "includes" && (
            <div className="stack-sm">
              {includes.map((x, i) => <div key={i} className="row"><span className="dot-ic tone-lime" style={{ width: 28, height: 28 }}><Check size={15} strokeWidth={3} /></span><span>{x}</span></div>)}
              <div className="row"><span className="dot-ic tone-lime" style={{ width: 28, height: 28 }}><Check size={15} strokeWidth={3} /></span><span>{L("يصلك الكابتن بكل المعدات والمواد", "The captain brings all equipment and products")}</span></div>
            </div>
          )}
          {tab === "extras" && (
            <div className="soft-list">
              {addons.map((a, i) => (
                <div key={a.id} className="soft-row">
                  <div className="thumb"><ServiceArt k={a.key} src={a.image_url} index={i} /></div>
                  <div className="grow"><div className="small bold">{pick(a, "name")}</div><div className="xs muted ellipsis">{pick(a, "description")}</div></div>
                  {typeId && a.prices?.[typeId] != null && <span className="chip-s tone-sky num" style={{ fontSize: 12 }}>+{money(a.prices[typeId])}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <div className="sticky-cta">
        <Button variant="dark" size="lg" block icon={<Sparkles size={20} />} onClick={order}>
          {L("اطلب هذه الخدمة", "Order this service")}{price != null ? <span className="num" style={{ opacity: .7, fontWeight: 500 }}> • {money(price)}</span> : null}
        </Button>
      </div>
    </div>
  );
}
