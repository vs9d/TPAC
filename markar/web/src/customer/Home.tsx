import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Bell, CalendarCheck, Check, CalendarClock, ChevronLeft, ChevronRight, Clock, CreditCard, Crown, Droplet, Droplets, Gift, MapPin, RefreshCw, Ticket, Users, Zap } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { isRtl, L, money, num, pick, date } from "../shared/i18n";
import { locate } from "../shared/map";
import { NotificationsSheet } from "../shared/notifications";
import { useSocketEvent } from "../shared/socket";
import { CUSTOMER_STEPS, StatusBadge } from "../shared/status";
import { PHOTOS, ServiceArt } from "../shared/art";
import { Button, ErrorBox, Ring, Skeleton } from "../shared/ui";
import { api, instantMessage, instantOff, priceOf, sock, useData } from "./ctx";
import { clock, countdown, dayName, dayNum, monthName } from "./Schedule";
import { StampCard } from "./Stamps";
import { AreaWait, BranchSoon, canWait } from "./BranchSoon";
import { CustomerAvatar } from "./Avatar";
import { WelcomeOffer } from "./WelcomeOffer";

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
  const [size, setSize] = useState<number | null>(null);
  const [pickId, setPickId] = useState<number | null>(null);
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;
  const Arrow = isRtl() ? ArrowLeft : ArrowRight;

  useSocketEvent(sock, "order:update", () => void reload());
  useSocketEvent(sock, "notification", () => void reload());
  useSocketEvent(sock, "stamps:update", () => void reload());

  useEffect(() => {
    if (place) return;
    locate().then((p) => { const pl = { lat: p.lat, lng: p.lng, title: L("موقعي الحالي", "Current location") }; setPlace(pl); setP(pl); }).catch(() => {});
  }, []);
  // The status-bar backdrop only appears once the yellow header has scrolled away, so it never sits on top of it.
  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    const check = () => { const h = document.querySelector(".soft-hero"); setPastHero(!!h && h.getBoundingClientRect().bottom < 90); };
    check(); addEventListener("scroll", check, { passive: true });
    return () => removeEventListener("scroll", check);
  }, []);
  useEffect(() => { if (place) api.post("/coverage", { lat: place.lat, lng: place.lng }).then((c) => { setCoverage(c); setArea(place.lat, place.lng, c); }).catch(() => {}); }, [place?.lat, place?.lng]);

  const me = data?.me;
  const services = catalog?.services ?? [];
  const mains = services.filter((s) => s.kind === "main");
  const addons = services.filter((s) => s.kind === "addon");
  const sedan = catalog?.vehicleTypes[0]?.id;
  // Car size for the price list: the customer's default car, else the first type (they can switch).
  const myType = (vehicles.data?.find((v) => v.is_default) ?? vehicles.data?.[0])?.vehicle_type_id;
  const vt = size ?? myType ?? sedan;
  const sizeMains = mains.filter((s) => vt == null || priceOf(s, vt) != null);
  const chosen = pickId ?? sizeMains[0]?.id;
  const chosenSvc = sizeMains.find((x) => x.id === chosen);
  const chosenPrice = chosenSvc && vt != null ? priceOf(chosenSvc, vt) : null;
  const subs: any[] = data?.subscriptions ?? [];
  const sub = subs[0];
  const washesLeft = subs.reduce((a, x) => a + (x.remaining ?? 0), 0) + (data?.credits ?? 0);
  // Shine gauge: derived only from the date of the customer's last finished wash (full right after a wash, empty after 14 days).
  const days = data?.lastWashAt ? Math.max(0, (Date.now() - new Date(data.lastWashAt).getTime()) / 86_400_000) : null;
  const shine = days == null ? 0 : Math.max(0, 1 - days / 14);
  const firstName = (me?.name || "").split(" ")[0];
  const guest = !api.loggedIn;

  return (
    <>
      <WelcomeOffer offer={config?.welcome_offer} first={guest || data?.ordersPlaced === 0} />
      <div className={`home-mini ${pastHero ? "on" : ""}`} aria-hidden={!pastHero}>
        <Link to="/profile" className="avatar-link" tabIndex={pastHero ? 0 : -1} aria-label={L("حسابي", "Account")}><CustomerAvatar me={me ?? { name: firstName }} /></Link>
        <button className="home-mini-logo" tabIndex={pastHero ? 0 : -1} onClick={() => scrollTo({ top: 0, behavior: "smooth" })} aria-label={L("للأعلى", "Back to top")}><img src="/img/wordmark.png" alt="mrcar" /></button>
        {guest ? <span style={{ width: 36 }} /> : <button className="btn round" tabIndex={pastHero ? 0 : -1} onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
          <Bell size={18} />{data?.unread > 0 && <span className="dot-badge" />}</button>}
      </div>
      <section className="soft-hero">
        <div className="row between">
          <div className="greet">
            <Link to="/profile" className="avatar-link" aria-label={L("حسابي", "Account")}><CustomerAvatar me={me ?? { name: firstName }} /></Link>
            <div>
              <div className="small muted">{greeting()}</div>
              {guest ? <h1>{L("أهلاً بك في مركار", "Welcome to mrcar")}</h1> : me ? <h1>{firstName || L("أهلاً بك", "Welcome")}</h1> : <Skeleton h={26} w={130} />}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <img className="home-wordmark" src="/img/wordmark.png" alt="mrcar" />
            {guest ? <button className="btn sm dark" style={{ borderRadius: 999 }} onClick={() => nav("/signin?mode=login")}>{L("دخول", "Sign in")}</button> : (
            <button className="btn round" onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
              <Bell size={20} />{data?.unread > 0 && <span className="dot-badge" />}
            </button>)}
          </div>
        </div>
        <button className="loc-pill glass" onClick={() => nav("/order?step=location")}>
          <span className="ic"><MapPin size={17} /></span>
          <span className="grow">
            <span className="small bold" style={{ display: "block" }}>{place?.title ?? L("حدد موقعك", "Set your location")}</span>
            {coverage && <span className="xs" style={{ display: "block", color: coverage.ok ? "var(--aqua-700)" : "var(--danger)" }}>
              {coverage.ok ? L(`ضمن نطاق الخدمة${coverage.zone ? ` — ${coverage.zone.name_ar}` : ""}`, "Inside our service area") : coverage.message}</span>}
          </span>
          <span className="xs muted" style={{ paddingInlineEnd: 6 }}>{L("تغيير", "Change")}</span>
        </button>
        {coverage?.code === "branch_soon" && <div style={{ marginTop: 10 }}><BranchSoon coverage={coverage} /></div>}
        {canWait(coverage) && place && <div style={{ marginTop: 10 }}><AreaWait coverage={coverage} at={place} /></div>}

        <button className="book-hero rise" style={{ marginTop: 14 }} onClick={() => nav(chosen ? `/order?service=${chosen}` : "/order")}>
          <img className="photo" src={hero?.image_url || PHOTOS.book} alt="" />
          <span className="copy">
            <b>{(hero && pick(hero, "title")) || L("احجز غسلة بمكانك", "Book a wash where you are")}</b>
            <span className="small" style={{ opacity: .9 }}>{(hero && pick(hero, "subtitle")) || L("كابتن مركار يوصلك وين ما تكون", "An mrcar captain comes to you")}</span>
            <span className="go"><Arrow size={22} /></span>
          </span>
        </button>
        {instantOff(config) && <div className="card row rise" style={{ gap: 10, background: "#fff4e5", borderColor: "transparent" }}>
          <Clock size={18} color="#b26a00" /><span className="small grow">{instantMessage(config, L)}</span></div>}
        {config?.booking?.enabled && <div className="quick-when rise">
          <button disabled={instantOff(config)} style={instantOff(config) ? { opacity: 0.55 } : undefined}
            onClick={() => nav(chosen ? `/order?service=${chosen}` : "/order")}><Zap size={17} /><span><b>{L("الآن", "Now")}</b>
            <small>{instantOff(config) ? L("متوقف حالياً", "Paused for now") : L("أقرب كابتن خلال دقائق", "Nearest captain in minutes")}</small></span></button>
          <button onClick={() => nav(chosen ? `/order?service=${chosen}&when=later` : "/order?when=later")}><CalendarClock size={17} /><span><b>{L("حجز مسبق", "Book ahead")}</b><small>{L(`حتى ${config.booking.days_ahead} أيام قادمة`, `Up to ${config.booking.days_ahead} days ahead`)}</small></span></button>
        </div>}
        {config?.family?.enabled && <button className="family-banner rise" onClick={() => nav("/order?family=1")}>
          <span className="family-banner-icon" aria-hidden><Users size={22} /></span>
          <span className="grow"><b>{L("طلب للعائلة", "Family order")}</b><small>{L("كل سيارات البيت بطلب واحد، وتختار عدد الكباتن", "All the cars at home in one order — you choose how many captains")}</small></span>
          <Chevron size={18} />
        </button>}
        {config?.wheel?.enabled && <button className="wheel-banner rise" onClick={() => nav("/wheel")}>
          <span className="wheel-banner-icon" aria-hidden>🎡</span>
          <span className="grow"><b>{L("جرّب حظك اليوم", "Try your luck today")}</b><small>{L("دورة مجانية كل يوم: غسلة مجانية، خصومات، ورصيد", "A free spin every day: free washes, discounts and credit")}</small></span>
          <Chevron size={18} />
        </button>}
      </section>

      <main className="app-main v2">
        {error && <ErrorBox message={error} onRetry={reload} />}

        {data?.activeOrders?.map((o: any) => {
          if (o.scheduled_at && ["scheduled", "awaiting_payment"].includes(o.status)) {
            const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(new Date(o.scheduled_at));
            return (
              <Link key={o.id} to={`/orders/${o.id}`} className="card tap ink rise" style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 14, borderRadius: 28 }}>
                <div className="date-tile" style={{ background: "rgba(255,255,255,.1)" }}><span className="xs">{dayName(day)}</span><b className="num">{dayNum(day)}</b><span className="xs">{monthName(day)}</span></div>
                <div className="grow">
                  <div className="row between"><span className="xs muted">{L("موعدك القادم", "Your next booking")}</span><StatusBadge status={o.status} /></div>
                  <div className="bold" style={{ marginTop: 4 }}>{pick(o, "service_name")} • <span className="num">{clock(o.scheduled_at)}</span></div>
                  <div className="small muted">{o.captain_name ? L(`الكابتن ${o.captain_name}`, `Captain ${o.captain_name}`) : ""} {countdown(o.scheduled_at)}</div>
                </div>
                <span className="btn round dark-glass" aria-hidden><Chevron size={18} /></span>
              </Link>
            );
          }
          const idx = Math.max(0, CUSTOMER_STEPS.indexOf(o.status));
          return (
            <Link key={o.id} to={`/orders/${o.id}`} className="card tap ink rise" style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 14, borderRadius: 28 }}>
              <Ring value={(idx + 1) / CUSTOMER_STEPS.length} size={66} stroke={7} color="var(--sun-500)" track="rgba(255,255,255,.12)">
                <b style={{ fontSize: 15 }} className="num">{idx + 1}/{CUSTOMER_STEPS.length}</b>
              </Ring>
              <div className="grow">
                <div className="row between"><span className="xs muted num">{o.order_no}</span><StatusBadge status={o.status} /></div>
                <div className="bold" style={{ marginTop: 4 }}>{pick(o, "service_name")}</div>
                <div className="small muted">{o.captain_name ? L(`الكابتن ${o.captain_name}`, `Captain ${o.captain_name}`) : L("نبحث عن أقرب كابتن…", "Finding the nearest captain…")}</div>
              </div>
              <span className="btn round dark-glass" aria-hidden><Chevron size={18} /></span>
            </Link>
          );
        })}

        {data?.reminder && !data?.activeOrders?.length && (
          <Link to={`/rebook/${data.reminder.orderId}`} className="card tap rebook-card rise">
            <div className="rebook-days sm"><b className="num">{data.reminder.days}</b><span>{L("يوم", "days")}</span></div>
            <div className="grow">
              <div className="bold">{L(`صارلها ${data.reminder.days} يوم من آخر غسلة`, `${data.reminder.days} days since the last wash`)}</div>
              <div className="small muted">{L("نغسلها باچر؟ نفس الطلب بضغطة وحدة", "Wash it tomorrow? Same order in one tap")}</div>
            </div>
            <span className="btn round rebook-go" aria-hidden><Chevron size={18} /></span>
          </Link>
        )}

        <StampCard s={data?.stamps} />

        <div className="section-title" style={{ marginTop: 6 }}><h2>{L("حجم سيارتك", "Your car size")}</h2><span className="xs faint">{L("الأسعار حسب الحجم", "Prices by size")}</span></div>
        <div className="size-row">
          {!catalog ? [1, 2, 3, 4].map((i) => <Skeleton key={i} h={70} r={18} />) : catalog.vehicleTypes.map((t) => (
            <button key={t.id} className={`size ${vt === t.id ? "on" : ""}`} onClick={() => { setSize(t.id); setPickId(null); }}>
              <SizeCar k={t.key} />{pick(t, "name")}
            </button>
          ))}
        </div>

        <div className="section-title"><h2>{L("اختر الغسلة", "Choose your wash")}</h2></div>
        <div className="svc-rows">
          {services.length === 0 ? [1, 2].map((i) => <Skeleton key={i} h={78} r={22} />) : sizeMains.map((s, i) => {
            const on = s.id === chosen;
            return (
              <div key={s.id} className={`svc-row ${on ? "on" : ""}`} role="radio" aria-checked={on} tabIndex={0}
                onClick={() => setPickId(s.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setPickId(s.id); }}>
                <div className="thumb"><ServiceArt k={s.key} src={s.image_url} index={i} /></div>
                <div className="grow">
                  <div className="bold">{pick(s, "name")}</div>
                  <div className="xs muted ellipsis">{pick(s, "description")}</div>
                  <div className="row" style={{ gap: 10, marginTop: 4 }}>
                    <span className="p num">{vt != null ? money(priceOf(s, vt)) : ""}</span>
                    <span className="xs muted row" style={{ gap: 3 }}><Clock size={12} />{s.duration_min} {L("د", "min")}</span>
                  </div>
                </div>
                <button className="btn round" style={{ width: 36, minHeight: 36 }} aria-label={L("التفاصيل", "Details")} onClick={(e) => { e.stopPropagation(); nav(`/service/${s.id}`); }}><Chevron size={16} /></button>
                <span className="radio">{on && <Check size={15} strokeWidth={3} />}</span>
              </div>
            );
          })}
        </div>
        <div className="book-bar">
          <Button variant="primary" size="lg" block icon={<CalendarCheck size={20} />} disabled={!chosen} onClick={() => nav(`/order?service=${chosen}`)}>
            {L("احجز الآن", "Book now")}{chosenPrice != null && <span className="book-price num">{money(chosenPrice)}</span>}
          </Button>
        </div>

        <div className="quick-grid">
          <Feature to="/gifts" icon={<Gift size={22} />} label={L("إهداء", "Gift")} badge={data?.pendingGifts} />
          <Feature to="/subscriptions" icon={<CalendarCheck size={22} />} label={L("الاشتراكات", "Plans")} badge={data?.credits} />
          <Feature to="/loyalty" icon={<Crown size={22} />} label={L("الولاء", "Loyalty")} />
          <Feature to="/wallet" icon={<CreditCard size={22} />} label={L("المحفظة", "Wallet")} />
        </div>

        {!guest && <div className="car-status rise">
          <div className="car-status-main">
            <Ring value={shine} size={74} stroke={8} color={shine > 0.5 ? "var(--aqua-500)" : "var(--sun-500)"}>
              {loading && !data ? <Skeleton h={18} w={34} /> : days == null ? <Droplets size={22} color="var(--aqua-600)" /> : <b className="num" style={{ fontSize: 17 }}>{Math.round(shine * 100)}%</b>}
            </Ring>
            <div className="grow">
              <div className="xs muted">{L("لمعان سيارتك", "Your car's shine")}</div>
              <div className="bold">{days == null ? L("ما غسلت ويانا بعد", "No wash with us yet")
                : days < 1 ? L("غُسلت اليوم ✨", "Washed today ✨") : L(`آخر غسلة قبل ${Math.floor(days)} يوم`, `Last wash ${Math.floor(days)} days ago`)}</div>
              <div className="xs faint">{data?.washesDone ? L(`${num(data.washesDone)} غسلة مكتملة`, `${num(data.washesDone)} washes done`) : L("كل غسلة ترجّع اللمعان 100%", "Every wash brings it back to 100%")}</div>
            </div>
          </div>
          <div className="car-status-stats">
            <Link to="/wallet"><CreditCard size={16} /><span className="grow">{L("المحفظة", "Wallet")}</span><b className="num">{me ? money(me.wallet_balance) : "—"}</b></Link>
            <Link to="/subscriptions"><CalendarCheck size={16} /><span className="grow">{L("غسلات متاحة", "Washes left")}</span><b className="num">{data ? num(washesLeft) : "—"}</b></Link>
          </div>
        </div>}

        {addons.length > 0 && <>
          <div className="section-title"><h2>{L("خدمات إضافية", "Extras")}</h2><span className="xs faint">{L("تُضاف مع غسلتك", "Add to your wash")}</span></div>
          <div className="hscroll">
            {addons.map((s, i) => (
              <button key={s.id} className="art-card" style={{ width: 150 }} onClick={() => nav(`/service/${s.id}`)}>
                <div className="art" style={{ height: 96 }}>
                  <ServiceArt k={s.key} src={s.image_url} index={i} />
                  <div className="top"><span className="chip-g"><Clock size={12} />{s.duration_min} {L("د", "min")}</span></div>
                </div>
                <div className="body">
                  <h3 style={{ fontSize: 14.5 }}>{pick(s, "name")}</h3>
                  {vt != null && priceOf(s, vt) != null && <span className="price"><Droplet size={13} fill="currentColor" />+<span className="num">{money(priceOf(s, vt))}</span></span>}
                </div>
              </button>
            ))}
          </div>
        </>}

        <div className="section-title"><h2>{L("الاشتراكات الشهرية", "Monthly plans")}</h2><Link to="/subscriptions" className="link">{L("عرض الكل", "See all")}</Link></div>
        {sub ? (
          <Link to="/subscriptions" className="card tap" style={{ display: "flex", alignItems: "center", gap: 16, borderRadius: 28 }}>
            <Ring value={sub.remaining / sub.washes_total} size={84} stroke={9} color="var(--sun-500)">
              <b className="num" style={{ fontSize: 22 }}>{sub.remaining}</b><small>{L(`من ${sub.washes_total}`, `of ${sub.washes_total}`)}</small>
            </Ring>
            <div className="grow">
              <div className="bold">{pick(sub.plan_snapshot, "name")}</div>
              <div className="small muted">{L("غسلات متبقية في اشتراكك", "washes left on your plan")}</div>
              <div className="badge sun" style={{ marginTop: 8 }}>{L("حتى", "until")} {date(sub.expires_at)}</div>
            </div>
          </Link>
        ) : (
          <div className="hscroll">
            {(catalog?.plans ?? []).slice(0, 4).map((p, i) => {
              const base = sedan ? priceOf(catalog?.services.find((s) => s.id === p.service_ids[0]), sedan) : undefined;
              const save = base ? Math.max(0, Math.round(100 - (p.price / p.washes / base) * 100)) : 0;
              const dark = i % 2 === 1;
              return (
                <Link key={p.id} to="/subscriptions" className="card tap" style={{ width: 220, borderRadius: 28, border: 0, background: dark ? "var(--ink-950)" : "var(--sun-500)", color: dark ? "#fff" : "var(--ink-950)" }}>
                  <div className="row between">
                    <Ring value={1} size={58} stroke={6} color={dark ? "var(--sun-500)" : "var(--ink-950)"} track="rgba(255,255,255,.25)"><b className="num">{p.washes}</b></Ring>
                    {p.is_featured ? <span className="chip-w">{L("الأوفر", "Best value")}</span> : save > 0 ? <span className="chip-w">−{save}%</span> : null}
                  </div>
                  <h3 style={{ marginTop: 12 }}>{pick(p, "name")}</h3>
                  <div className="small" style={{ opacity: .75 }}>{L(`${p.washes} غسلات • ${p.duration_days} يوم`, `${p.washes} washes • ${p.duration_days} days`)}</div>
                  <div className="num display" style={{ fontSize: 20, fontWeight: 750, marginTop: 8 }}>{money(p.price)}</div>
                </Link>
              );
            })}
          </div>
        )}

        {(catalog?.banners?.length ?? 0) > 0 && <>
          <div className="section-title"><h2>{L("العروض", "Offers")}</h2></div>
          <div className="hscroll">
            {catalog!.banners.map((b, i) => (
              <button key={b.id} className="promo-photo" style={{ width: 300 }} onClick={() => b.link && nav(b.link)}>
                <img className="photo" src={b.image_url || [PHOTOS.foam, PHOTOS.wheel, PHOTOS.hero][i % 3]} alt="" loading="lazy" />
                <b className="display" style={{ fontSize: 18 }}>{pick(b, "title")}</b>
                {b.subtitle_ar && <span className="small" style={{ opacity: .9 }}>{pick(b, "subtitle")}</span>}
                {b.promo_code && <span className="badge sun" style={{ alignSelf: "flex-start" }}><Ticket size={12} /> <span className="ltr">{b.promo_code}</span></span>}
              </button>
            ))}
          </div>
        </>}

        <div className="section-title"><h2>{L("آخر الطلبات", "Recent orders")}</h2><Link to="/orders" className="link">{L("الكل", "All")}</Link></div>
        {loading && !data ? <Skeleton h={70} r={22} /> : !data?.recent?.length ? (
          <div className="card flat center muted small" style={{ borderRadius: 24 }}>{L("لم تطلب أي غسلة بعد — أول غسلة على بُعد ضغطة واحدة", "No washes yet — your first is one tap away")}</div>
        ) : (
          <div className="soft-list">
            {data.recent.map((o: any) => (
              <div key={o.id} className="soft-row">
                <div className="thumb"><ServiceArt k={o.service_key} /></div>
                <div className="grow" onClick={() => nav(`/orders/${o.id}`)} style={{ cursor: "pointer" }}>
                  <div className="bold small ellipsis">{pick(o, "service_name")} • {o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}</div>
                  <div className="xs muted">{date(o.created_at)} • <span className="num">{money(o.total)}</span></div>
                </div>
                {["closed", "cancelled"].includes(o.status) ? (
                  <Button size="sm" variant="secondary" icon={<RefreshCw size={14} />} style={{ borderRadius: 999 }}
                    onClick={() => { setPlace({ lat: o.lat, lng: o.lng, title: o.address_text || L("موقع الطلب السابق", "Previous location"), addressText: o.address_text });
                      nav(`/order?vehicle=${o.vehicle_id}&service=${o.service_id}&addons=${o.addon_ids.join(",")}&step=payment`); }}>
                    {L("أعد الطلب", "Reorder")}</Button>
                ) : <StatusBadge status={o.status} />}
              </div>
            ))}
          </div>
        )}
      </main>
      <NotificationsSheet api={api} base="/customer" open={notif} onClose={() => { setNotif(false); void reload(); }}
        onOpenItem={(n) => { setNotif(false); if (n.data?.order_id) nav(`/orders/${n.data.order_id}`); else if (n.data?.gift_id) nav("/gifts"); else if (typeof n.data?.link === "string" && n.data.link.startsWith("/")) nav(n.data.link); }} />
    </>
  );
}

function Feature({ to, icon, label, badge }: { to: string; icon: React.ReactNode; label: string; badge?: number }) {
  return <Link to={to} className="quick"><span className="ic">{icon}{badge ? <span className="badge ink">{badge}</span> : null}</span><span className="lbl">{label}</span></Link>;
}

/** Side-view car silhouettes sized by vehicle class (small → large). */
function SizeCar({ k }: { k?: string }) {
  const big = /suv|jeep|large|big|pickup|van/i.test(k ?? ""), small = /small|compact|hatch|mini/i.test(k ?? "");
  const body = big ? "M3 20v-6l3-6h14l3 6h4l2 2v4z" : small ? "M5 20v-4l4-6h10l4 6h2v4z" : "M2 20v-4l5-6h12l5 6h4v4z";
  return <svg viewBox="0 0 32 26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d={body} fill="currentColor" fillOpacity=".12" /><circle cx="9" cy="20" r="2.6" fill="#fff" /><circle cx="23" cy="20" r="2.6" fill="#fff" /></svg>;
}
