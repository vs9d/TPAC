import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CalendarClock, Car, ChevronDown, ChevronLeft, ChevronRight, Crown, Droplets, Gift, MapPin, RefreshCw, Sparkles, Ticket, Wallet as WalletIcon } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { isRtl, L, mins, money, num, pick, date } from "../shared/i18n";
import { locate } from "../shared/map";
import { NotificationsSheet } from "../shared/notifications";
import { useSocketEvent } from "../shared/socket";
import { CUSTOMER_STEPS, statusLabel } from "../shared/status";
import { PHOTOS, ServiceArt } from "../shared/art";
import { Button, ErrorBox, Skeleton } from "../shared/ui";
import { api, priceOf, sock, useData } from "./ctx";
import { clock, countdown, dayName, dayNum, monthName } from "./Schedule";
import { BranchSoon } from "./BranchSoon";

export type PickedPlace = { lat: number; lng: number; title: string; addressText?: string | null; notes?: string | null };
export const PLACE_KEY = "markar.place";
export const getPlace = (): PickedPlace | null => { try { return JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? "null"); } catch { return null; } };
export const setPlace = (p: PickedPlace) => sessionStorage.setItem(PLACE_KEY, JSON.stringify(p));

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en", { hour: "numeric", hour12: false, timeZone: "Asia/Baghdad" }).format(new Date()));
  return h < 12 ? L("صباح الخير", "Good morning") : h < 18 ? L("نهارك سعيد", "Good afternoon") : L("مساء الخير", "Good evening");
}

export function Home() {
  const { data, loading, error, reload } = useLoad<any>(api, api.loggedIn ? "/customer/home" : null);
  const { catalog, config, setArea } = useData();
  const hero = config?.home_hero;
  const nav = useNavigate();
  const [place, setP] = useState<PickedPlace | null>(getPlace());
  const [coverage, setCoverage] = useState<{ ok: boolean; message?: string; zone?: any; code?: string; branch?: any } | null>(null);
  const [notif, setNotif] = useState(false);
  const vehicles = useLoad<any[]>(api, api.loggedIn ? "/customer/vehicles" : null);
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;

  useSocketEvent(sock, "order:update", () => void reload());
  useSocketEvent(sock, "notification", () => void reload());
  useSocketEvent(sock, "stamps:update", () => void reload());

  useEffect(() => {
    if (place) return;
    locate().then((p) => { const pl = { lat: p.lat, lng: p.lng, title: L("موقعي الحالي", "Current location") }; setPlace(pl); setP(pl); }).catch(() => {});
  }, []);
  useEffect(() => { if (place) api.post("/coverage", { lat: place.lat, lng: place.lng }).then((c) => { setCoverage(c); setArea(place.lat, place.lng, c); }).catch(() => {}); }, [place?.lat, place?.lng]);

  const me = data?.me;
  const services = catalog?.services ?? [];
  const mains = services.filter((s) => s.kind === "main");
  const addons = services.filter((s) => s.kind === "addon");
  const sedan = catalog?.vehicleTypes[0]?.id;
  // Prices shown for the customer's default car type, else the first type.
  const myType = (vehicles.data?.find((v) => v.is_default) ?? vehicles.data?.[0])?.vehicle_type_id;
  const vt = myType ?? sedan;
  const sizeMains = mains.filter((s) => vt == null || priceOf(s, vt) != null);
  const subs: any[] = data?.subscriptions ?? [];
  const sub = subs[0];
  const washesLeft = subs.reduce((a, x) => a + (x.remaining ?? 0), 0) + (data?.credits ?? 0);
  const firstName = (me?.name || "").split(" ")[0];
  const guest = !api.loggedIn;

  const live = data?.activeOrders ?? [];
  const lastDone = (data?.recent ?? []).find((o: any) => ["closed", "cancelled"].includes(o.status));
  const stamps = data?.stamps;
  const book = (extra = "") => nav(`/order${extra ? `?${extra}` : ""}`);
  const vtName = catalog?.vehicleTypes.find((t) => t.id === vt);

  return (
    <>
      <section className="h-top">
        <div className="h-row">
          <button className="h-loc" onClick={() => nav("/order?step=location")}>
            <span className="pin"><MapPin size={17} /></span>
            <span className="grow">
              <b>{place?.title ?? L("حدد موقعك", "Set your location")}<ChevronDown size={15} /></b>
              {coverage && <small style={{ color: coverage.ok ? undefined : "var(--danger)" }}>
                {coverage.ok ? (coverage.zone ? pick(coverage.zone, "name") : L("ضمن نطاق الخدمة", "Inside our service area")) : coverage.message}</small>}
            </span>
          </button>
          {guest ? <button className="btn sm primary" onClick={() => nav("/signin?mode=login")}>{L("دخول", "Sign in")}</button> : (
            <button className="sq" onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
              <Bell size={19} />{data?.unread > 0 && <span className="dot-badge" />}
            </button>)}
        </div>
        <div className="h-hello">
          <div>
            <div className="hi">{greeting()}{firstName ? `، ${firstName}` : ""}</div>
            {!guest && !me && loading ? <Skeleton h={30} w={180} /> : <h1>{(hero && pick(hero, "title")) || L("سيارتك نظيفة وانت بمكانك", "A clean car, right where you are")}</h1>}
          </div>
          <img src="/img/wordmark.png" alt="mrcar" />
        </div>
        <div className="where">
          <button className="go" onClick={() => book()}>
            <span className="ic"><Droplets size={19} /></span>
            <span className="grow"><b>{L("احجز غسلة", "Book a wash")}</b><small>{L("أقرب كابتن يوصلك خلال دقائق", "The nearest captain, in minutes")}</small></span>
          </button>
          {config?.booking?.enabled && <button className="later" onClick={() => book("when=later")}><CalendarClock size={17} />{L("لاحقاً", "Later")}</button>}
        </div>
        {coverage?.code === "branch_soon" && <div style={{ marginTop: 12 }}><BranchSoon coverage={coverage} /></div>}
      </section>

      <main className="app-main v2" style={{ paddingTop: 0 }}>
        {error && <div style={{ marginTop: 16 }}><ErrorBox message={error} onRetry={reload} /></div>}

        {live.map((o: any) => {
          if (o.scheduled_at && ["scheduled", "awaiting_payment"].includes(o.status)) {
            const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(new Date(o.scheduled_at));
            return (
              <Link key={o.id} to={`/orders/${o.id}`} className="live booked">
                <div className="date"><span>{dayName(day)}</span><b className="num">{dayNum(day)}</b><span>{monthName(day)}</span></div>
                <div className="grow">
                  <b className="display">{L("موعدك القادم", "Your next booking")} • <span className="num">{clock(o.scheduled_at)}</span></b>
                  <div className="ls">{pick(o, "service_name")} • {countdown(o.scheduled_at)}</div>
                </div>
                <Chevron size={18} />
              </Link>
            );
          }
          const idx = Math.max(0, CUSTOMER_STEPS.indexOf(o.status));
          const moving = ["accepted", "en_route"].includes(o.status) && o.eta_seconds != null;
          const pct = Math.max(6, Math.min(94, ((idx + 1) / CUSTOMER_STEPS.length) * 100));
          return (
            <Link key={o.id} to={`/orders/${o.id}`} className="live">
              <div className="lt">
                <b>{moving ? L(`يوصلك خلال ${mins(o.eta_seconds)}`, `Arrives in ${mins(o.eta_seconds)}`) : statusLabel(o.status)}</b>
                <Chevron size={18} />
              </div>
              <div className="ls">
                <span className="ellipsis">{o.captain_name ? L(`الكابتن ${o.captain_name}`, `Captain ${o.captain_name}`) : L("نبحث عن أقرب كابتن…", "Finding the nearest captain…")} • {pick(o, "service_name")}</span>
                {o.captain_vehicle?.plate && <span className="plate">{o.captain_vehicle.plate}</span>}
              </div>
              <div className="track-line"><i style={{ width: `${pct}%` }} /><span className="car" style={{ insetInlineStart: `${pct}%` }}><Car size={15} /></span><span className="end"><MapPin size={12} /></span></div>
            </Link>
          );
        })}

        {stamps?.ready > 0 && <button className="free-ready" onClick={() => nav("/order")}>
          <span className="ic"><Gift size={20} /></span>
          <span className="grow"><b className="display">{L("غسلتك المجانية جاهزة", "Your free wash is ready")}</b><span className="xs" style={{ display: "block", opacity: .75 }}>{L("جمعت الأختام، احجزها هسه", "You collected the stamps — book it now")}</span></span>
          <Chevron size={18} />
        </button>}

        <div className="section-title"><h2>{L("الغسلات", "Washes")}</h2>{vtName && <span className="xs muted">{L("الأسعار لسيارة", "Prices for")} {pick(vtName, "name")}</span>}</div>
        <div className="svc-grid">
          {services.length === 0 ? [1, 2].map((i) => <Skeleton key={i} h={170} r={16} />) : sizeMains.map((s, i) => (
            <button key={s.id} className="svc-tile" onClick={() => nav(`/order?service=${s.id}`)}>
              <div className="ph"><ServiceArt k={s.key} src={s.image_url} index={i} />{s.badge_ar && <span className="tag">{pick(s, "badge")}</span>}</div>
              <div className="bd">
                <b>{pick(s, "name")}</b>
                <div className="meta"><span className="p num">{vt != null ? money(priceOf(s, vt)) : ""}</span><span className="num">{s.duration_min} {L("د", "min")}</span></div>
              </div>
            </button>
          ))}
        </div>
        {addons.length > 0 && <div className="mini-grid">
          {addons.slice(0, 4).map((s, i) => (
            <button key={s.id} className="mini" onClick={() => nav(`/service/${s.id}`)}>
              <div className="ph"><ServiceArt k={s.key} src={s.image_url} index={i} /></div>
              <span>{pick(s, "name")}</span>
              {vt != null && priceOf(s, vt) != null && <small className="num">+{money(priceOf(s, vt))}</small>}
            </button>
          ))}
        </div>}

        {!guest && <div className="facts">
          <Link to="/wallet" className="fact"><span className="k"><WalletIcon size={14} />{L("المحفظة", "Wallet")}</span><span className="v num">{me ? money(me.wallet_balance) : "—"}</span></Link>
          <Link to="/subscriptions" className="fact"><span className="k"><Ticket size={14} />{L("غسلات متاحة", "Washes left")}</span><span className="v num">{data ? num(washesLeft) : "—"}</span></Link>
          {stamps ? <Link to="/loyalty" className="fact"><span className="k"><Sparkles size={14} />{L("الأختام", "Stamps")} <span className="num">{num(Math.min(stamps.have, stamps.needed))}/{num(stamps.needed)}</span></span>
            <span className="dots">{Array.from({ length: stamps.needed }, (_, i) => <i key={i} className={i < stamps.have ? "on" : ""} />)}</span></Link>
            : <Link to="/loyalty" className="fact"><span className="k"><Crown size={14} />{L("النقاط", "Points")}</span><span className="v num">{me ? num(me.points_balance ?? 0) : "—"}</span></Link>}
        </div>}

        {config?.wheel?.enabled && <div className="rows" style={{ marginTop: 10 }}>
          <button className="r" onClick={() => nav("/wheel")}><span className="ib dark"><Gift size={18} /></span>
            <span className="grow"><b className="small">{L("جرّب حظك اليوم", "Try your luck today")}</b><span className="xs muted" style={{ display: "block" }}>{L("دورة مجانية كل يوم", "A free spin every day")}</span></span><Chevron size={18} /></button>
        </div>}

        {(sub || (catalog?.plans?.length ?? 0) > 0) && <>
          <div className="section-title"><h2>{L("وفّر بالاشتراك", "Save with a plan")}</h2><Link to="/subscriptions" className="link">{L("الكل", "All")}</Link></div>
          {sub ? (
            <Link to="/subscriptions" className="my-plan">
              <span className="n num">{sub.remaining}</span>
              <div className="grow">
                <b>{pick(sub.plan_snapshot, "name")}</b>
                <div className="xs muted">{L(`باقي ${sub.remaining} من ${sub.washes_total} غسلات • حتى ${date(sub.expires_at)}`, `${sub.remaining} of ${sub.washes_total} left • until ${date(sub.expires_at)}`)}</div>
              </div>
              <Chevron size={18} />
            </Link>
          ) : (
            <div className="hscroll">
              {catalog!.plans.slice(0, 4).map((p) => {
                const base = sedan ? priceOf(catalog?.services.find((s) => s.id === p.service_ids[0]), sedan) : undefined;
                const save = base ? Math.max(0, Math.round(100 - (p.price / p.washes / base) * 100)) : 0;
                return (
                  <Link key={p.id} to="/subscriptions" className="plan">
                    {p.is_featured ? <span className="save">{L("الأوفر", "Best value")}</span> : save > 0 ? <span className="save num">{L(`وفّر ${save}%`, `Save ${save}%`)}</span> : <span className="save muted">{L("شهري", "Monthly")}</span>}
                    <b>{pick(p, "name")}</b>
                    <span className="xs muted">{L(`${p.washes} غسلات • ${p.duration_days} يوم`, `${p.washes} washes • ${p.duration_days} days`)}</span>
                    <span className="pr num">{money(p.price)}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </>}

        {(catalog?.banners?.length ?? 0) > 0 && <>
          <div className="section-title"><h2>{L("عروض لك", "Offers for you")}</h2></div>
          <div className="hscroll">
            {catalog!.banners.map((b, i) => (
              <button key={b.id} className="offer" onClick={() => b.link && nav(b.link)}>
                <img src={b.image_url || [PHOTOS.foam, PHOTOS.wheel, PHOTOS.hero][i % 3]} alt="" loading="lazy" />
                {b.promo_code && <span className="code ltr">{b.promo_code}</span>}
                <b className="display" style={{ fontSize: 17 }}>{pick(b, "title")}</b>
                {b.subtitle_ar && <span className="xs" style={{ opacity: .9 }}>{pick(b, "subtitle")}</span>}
              </button>
            ))}
          </div>
        </>}

        {lastDone && <>
          <div className="section-title"><h2>{L("اطلبها مرة ثانية", "Order again")}</h2><Link to="/orders" className="link">{L("طلباتي", "My orders")}</Link></div>
          <div className="rows">
            <div className="r">
              <div className="th"><ServiceArt k={lastDone.service_key} /></div>
              <div className="grow" onClick={() => nav(`/orders/${lastDone.id}`)} style={{ cursor: "pointer" }}>
                <div className="bold small ellipsis">{pick(lastDone, "service_name")}</div>
                <div className="xs muted">{lastDone.vehicle_snapshot?.make} {lastDone.vehicle_snapshot?.model} • {date(lastDone.created_at)}</div>
              </div>
              <Button size="sm" variant="secondary" icon={<RefreshCw size={14} />}
                onClick={() => { setPlace({ lat: lastDone.lat, lng: lastDone.lng, title: lastDone.address_text || L("موقع الطلب السابق", "Previous location"), addressText: lastDone.address_text });
                  nav(`/order?vehicle=${lastDone.vehicle_id}&service=${lastDone.service_id}&addons=${lastDone.addon_ids.join(",")}&step=payment`); }}>
                {L("أعد الطلب", "Reorder")}</Button>
            </div>
          </div>
        </>}
      </main>
      <NotificationsSheet api={api} base="/customer" open={notif} onClose={() => { setNotif(false); void reload(); }}
        onOpenItem={(n) => { setNotif(false); if (n.data?.order_id) nav(`/orders/${n.data.order_id}`); else if (n.data?.gift_id) nav("/gifts"); else if (typeof n.data?.link === "string" && n.data.link.startsWith("/")) nav(n.data.link); }} />
    </>
  );
}
