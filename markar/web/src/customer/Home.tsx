import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, ChevronLeft, ChevronRight, Clock, Crown, Droplet, Droplets, Gift, LayoutGrid, MapPin, RefreshCw, Sparkles, Ticket, Wallet as WalletIcon } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { isRtl, L, money, num, pick, date } from "../shared/i18n";
import { locate } from "../shared/map";
import { NotificationsSheet } from "../shared/notifications";
import { useSocketEvent } from "../shared/socket";
import { CUSTOMER_STEPS, StatusBadge } from "../shared/status";
import { ServiceArt } from "../shared/art";
import { Button, ErrorBox, Gauge, Ring, Skeleton } from "../shared/ui";
import { api, priceOf, sock, useData } from "./ctx";

export type PickedPlace = { lat: number; lng: number; title: string; addressText?: string | null; notes?: string | null };
export const PLACE_KEY = "markar.place";
export const getPlace = (): PickedPlace | null => { try { return JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? "null"); } catch { return null; } };
export const setPlace = (p: PickedPlace) => sessionStorage.setItem(PLACE_KEY, JSON.stringify(p));

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en", { hour: "numeric", hour12: false, timeZone: "Asia/Baghdad" }).format(new Date()));
  return h < 12 ? L("صباح الخير", "Good morning") : h < 18 ? L("نهارك سعيد", "Good afternoon") : L("مساء الخير", "Good evening");
}

export function Home() {
  const { data, loading, error, reload } = useLoad<any>(api, "/customer/home");
  const { catalog } = useData();
  const nav = useNavigate();
  const [place, setP] = useState<PickedPlace | null>(getPlace());
  const [coverage, setCoverage] = useState<{ ok: boolean; message?: string; zone?: any } | null>(null);
  const [notif, setNotif] = useState(false);
  const [cat, setCat] = useState<string>("all");
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;

  useSocketEvent(sock, "order:update", () => void reload());
  useSocketEvent(sock, "notification", () => void reload());

  useEffect(() => {
    if (place) return;
    locate().then((p) => { const pl = { lat: p.lat, lng: p.lng, title: L("موقعي الحالي", "Current location") }; setPlace(pl); setP(pl); }).catch(() => {});
  }, []);
  useEffect(() => { if (place) api.post("/coverage", { lat: place.lat, lng: place.lng }).then(setCoverage).catch(() => {}); }, [place?.lat, place?.lng]);

  const me = data?.me;
  const services = catalog?.services ?? [];
  const mains = services.filter((s) => s.kind === "main");
  const addons = services.filter((s) => s.kind === "addon");
  const shown = cat === "all" ? services : cat === "addons" ? addons : services.filter((s) => String(s.id) === cat);
  const sedan = catalog?.vehicleTypes[0]?.id;
  const subs: any[] = data?.subscriptions ?? [];
  const sub = subs[0];
  const washesLeft = subs.reduce((a, x) => a + (x.remaining ?? 0), 0) + (data?.credits ?? 0);
  // Shine gauge: derived only from the date of the customer's last finished wash (full right after a wash, empty after 14 days).
  const days = data?.lastWashAt ? Math.max(0, (Date.now() - new Date(data.lastWashAt).getTime()) / 86_400_000) : null;
  const shine = days == null ? 0 : Math.max(0, 1 - days / 14);
  const firstName = (me?.name || "").split(" ")[0];

  return (
    <>
      <section className="soft-hero">
        <div className="row between">
          <div className="greet">
            <div className="avatar">{(firstName || "م").slice(0, 1)}</div>
            <div>
              <div className="small muted">{greeting()} 👋</div>
              {me ? <h1>{firstName || L("أهلاً بك", "Welcome")}</h1> : <Skeleton h={26} w={130} />}
            </div>
          </div>
          <button className="btn round" onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
            <Bell size={20} />{data?.unread > 0 && <span className="dot-badge" />}
          </button>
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

        <div className="card rise" style={{ marginTop: 16, borderRadius: 30, padding: "18px 16px 16px", textAlign: "center" }}>
          <div className="row between" style={{ marginBottom: 6 }}>
            <span className="chip-s tone-sky"><Droplets size={14} />{L("لمعان سيارتك", "Your car's shine")}</span>
            <span className="xs faint">{data?.washesDone ? L(`${num(data.washesDone)} غسلة مكتملة`, `${num(data.washesDone)} washes done`) : ""}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <Gauge value={shine} width={248}>
              {loading && !data ? <Skeleton h={34} w={80} style={{ margin: "0 auto" }} /> : <>
                <b className="num">{days == null ? "—" : `${Math.round(shine * 100)}%`}</b>
                <span className="small muted">{days == null ? L("لم تغسل سيارتك معنا بعد", "No wash with us yet")
                  : days < 1 ? L("غُسلت اليوم ✨", "Washed today ✨") : L(`آخر غسلة قبل ${Math.floor(days)} يوم`, `Last wash ${Math.floor(days)} days ago`)}</span>
              </>}
            </Gauge>
          </div>
          <Button variant="dark" size="lg" block style={{ marginTop: 14 }} icon={<Sparkles size={20} />} onClick={() => nav("/order")}>{L("اطلب غسلة الآن", "Order a wash now")}</Button>
        </div>
      </section>

      <main className="app-main v2">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <div className="stat-tiles rise d1">
          <Link to="/wallet" className="stat-tile"><div className="dot-ic tone-sky"><WalletIcon size={22} /></div><span className="k">{L("المحفظة", "Wallet")}</span>
            <span className="v num">{me ? money(me.wallet_balance) : <Skeleton h={18} w={70} />}</span></Link>
          <Link to="/loyalty" className="stat-tile"><div className="dot-ic tone-gold"><Crown size={22} /></div><span className="k">{me?.tier_name_ar ? pick(me, "tier_name") : L("النقاط", "Points")}</span>
            <span className="v num">{me ? num(me.points_balance) : <Skeleton h={18} w={50} />}</span></Link>
          <Link to="/subscriptions" className="stat-tile"><div className="dot-ic tone-lav"><Ticket size={22} /></div><span className="k">{L("غسلات متاحة", "Washes left")}</span>
            <span className="v num">{data ? num(washesLeft) : <Skeleton h={18} w={30} />}</span></Link>
        </div>

        {data?.activeOrders?.map((o: any) => {
          const idx = Math.max(0, CUSTOMER_STEPS.indexOf(o.status));
          return (
            <Link key={o.id} to={`/orders/${o.id}`} className="card tap ink rise" style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 14, borderRadius: 28 }}>
              <Ring value={(idx + 1) / CUSTOMER_STEPS.length} size={66} stroke={7} color="var(--aqua-400)" track="rgba(255,255,255,.12)">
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

        <div className="section-title"><h2>{L("خدماتنا", "Our services")}</h2><span className="xs faint">{L("الأسعار حسب فئة سيارتك", "Prices by car type")}</span></div>
        <div className="cat-row">
          <CatChip on={cat === "all"} onClick={() => setCat("all")} label={L("الكل", "All")} icon={<LayoutGrid size={24} />} />
          {mains.map((s, i) => <CatChip key={s.id} on={cat === String(s.id)} onClick={() => setCat(String(s.id))} label={pick(s, "name")} art={<ServiceArt k={s.key} index={i} />} />)}
          {addons.length > 0 && <CatChip on={cat === "addons"} onClick={() => setCat("addons")} label={L("الإضافات", "Extras")} icon={<Sparkles size={24} />} />}
        </div>
        <div className="art-grid" style={{ marginTop: 14 }}>
          {services.length === 0 ? [1, 2, 3, 4].map((i) => <Skeleton key={i} h={196} r={26} />) : shown.map((s, i) => {
            const from = Math.min(...Object.values<number>(s.prices ?? {}));
            return (
              <button key={s.id} className="art-card" onClick={() => nav(`/service/${s.id}`)}>
                <div className="art">
                  <ServiceArt k={s.key} index={i} />
                  <div className="top">
                    <span className="chip-g"><Clock size={12} />{s.duration_min} {L("د", "min")}</span>
                    {s.badge_ar && <span className="chip-w" style={{ fontSize: 11 }}>{pick(s, "badge")}</span>}
                  </div>
                </div>
                <div className="body">
                  <h3>{pick(s, "name")}</h3>
                  {Number.isFinite(from) && <span className="price"><Droplet size={13} fill="currentColor" />{s.kind === "addon" ? "+" : L("من ", "from ")}<span className="num">{money(from)}</span></span>}
                </div>
              </button>
            );
          })}
        </div>

        <div className="section-title"><h2>{L("الاشتراكات الشهرية", "Monthly plans")}</h2><Link to="/subscriptions" className="link">{L("عرض الكل", "See all")}</Link></div>
        {sub ? (
          <Link to="/subscriptions" className="card tap" style={{ display: "flex", alignItems: "center", gap: 16, borderRadius: 28 }}>
            <Ring value={sub.remaining / sub.washes_total} size={84} stroke={9} color="var(--lav)">
              <b className="num" style={{ fontSize: 22 }}>{sub.remaining}</b><small>{L(`من ${sub.washes_total}`, `of ${sub.washes_total}`)}</small>
            </Ring>
            <div className="grow">
              <div className="bold">{pick(sub.plan_snapshot, "name")}</div>
              <div className="small muted">{L("غسلات متبقية في اشتراكك", "washes left on your plan")}</div>
              <div className="chip-s tone-lav" style={{ marginTop: 8, padding: "4px 10px", fontSize: 12 }}>{L("حتى", "until")} {date(sub.expires_at)}</div>
            </div>
          </Link>
        ) : (
          <div className="hscroll">
            {(catalog?.plans ?? []).slice(0, 4).map((p, i) => {
              const base = sedan ? priceOf(catalog?.services.find((s) => s.id === p.service_ids[0]), sedan) : undefined;
              const save = base ? Math.max(0, Math.round(100 - (p.price / p.washes / base) * 100)) : 0;
              const tone = (["tone-lav", "tone-peach", "tone-lime", "tone-sky"] as const)[i % 4];
              return (
                <Link key={p.id} to="/subscriptions" className={`card tap ${tone}`} style={{ width: 220, borderRadius: 28, border: 0, color: "var(--text)" }}>
                  <div className="row between">
                    <Ring value={1} size={58} stroke={6} color="currentColor" track="rgba(255,255,255,.6)"><b className="num">{p.washes}</b></Ring>
                    {p.is_featured ? <span className="chip-w">{L("الأوفر", "Best value")}</span> : save > 0 ? <span className="chip-w">−{save}%</span> : null}
                  </div>
                  <h3 style={{ marginTop: 12, color: "var(--text)" }}>{pick(p, "name")}</h3>
                  <div className="small" style={{ color: "var(--text-2)" }}>{L(`${p.washes} غسلات • ${p.duration_days} يوم`, `${p.washes} washes • ${p.duration_days} days`)}</div>
                  <div className="num" style={{ fontSize: 20, fontWeight: 750, marginTop: 8, color: "var(--text)" }}>{money(p.price)}</div>
                </Link>
              );
            })}
          </div>
        )}

        {(catalog?.banners?.length ?? 0) > 0 && <>
          <div className="section-title"><h2>{L("العروض", "Offers")}</h2></div>
          <div className="hscroll">
            {catalog!.banners.map((b) => (
              <button key={b.id} className={`banner ${b.theme}`} style={{ width: 300, border: 0, textAlign: "start", cursor: "pointer", borderRadius: 28, backgroundImage: b.image_url ? `linear-gradient(0deg, rgba(0,0,0,.55), transparent), url(${b.image_url})` : undefined }}
                onClick={() => b.link && nav(b.link)}>
                <b style={{ fontSize: 18 }}>{pick(b, "title")}</b>
                {b.subtitle_ar && <span className="small" style={{ opacity: .85 }}>{pick(b, "subtitle")}</span>}
                {b.promo_code && <span className="badge" style={{ alignSelf: "flex-start", background: "rgba(255,255,255,.2)", color: "inherit" }}><Ticket size={12} /> <span className="ltr">{b.promo_code}</span></span>}
              </button>
            ))}
          </div>
        </>}

        <div className="grid-3" style={{ marginTop: 20 }}>
          <QuickLink to="/gifts" tone="tone-pink" icon={<Gift size={22} />} label={L("الهدايا", "Gifts")} badge={data?.pendingGifts} />
          <QuickLink to="/loyalty" tone="tone-gold" icon={<Crown size={22} />} label={L("المكافآت", "Rewards")} />
          <QuickLink to="/subscriptions" tone="tone-lime" icon={<Ticket size={22} />} label={L("اشتراكاتي", "Plans")} badge={data?.credits} />
        </div>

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

function CatChip({ on, onClick, label, icon, art }: { on: boolean; onClick: () => void; label: string; icon?: React.ReactNode; art?: React.ReactNode }) {
  return <button className={`cat ${on ? "on" : ""}`} onClick={onClick}>
    <span className="tile-ic" style={art && on ? { boxShadow: "0 0 0 3px var(--ink-900)" } : undefined}>{art ?? icon}</span>
    <span style={{ maxWidth: 76 }} className="ellipsis">{label}</span>
  </button>;
}

function QuickLink({ to, icon, label, badge, tone }: { to: string; icon: React.ReactNode; label: string; badge?: number; tone: string }) {
  return <Link to={to} className="stat-tile" style={{ position: "relative" }}>
    <div className={`dot-ic ${tone}`}>{icon}</div><div className="small bold">{label}</div>
    {badge ? <span className="badge ink" style={{ position: "absolute", top: 8, insetInlineEnd: 8 }}>{badge}</span> : null}
  </Link>;
}
