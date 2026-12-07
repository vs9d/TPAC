import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, ChevronLeft, ChevronRight, Crown, Gift, MapPin, RefreshCw, Sparkles, Ticket, Wallet as WalletIcon } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { isRtl, L, money, num, pick, date } from "../shared/i18n";
import { locate } from "../shared/map";
import { NotificationsSheet } from "../shared/notifications";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { Badge, Button, ErrorBox, Logo, Progress, Skeleton } from "../shared/ui";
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
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;

  useSocketEvent(sock, "order:update", () => void reload());
  useSocketEvent(sock, "notification", () => void reload());

  useEffect(() => {
    if (place) return;
    locate().then((p) => { const pl = { lat: p.lat, lng: p.lng, title: L("موقعي الحالي", "Current location") }; setPlace(pl); setP(pl); }).catch(() => {});
  }, []);
  useEffect(() => { if (place) api.post("/coverage", { lat: place.lat, lng: place.lng }).then(setCoverage).catch(() => {}); }, [place?.lat, place?.lng]);

  const me = data?.me;
  const mains = catalog?.services.filter((s) => s.kind === "main") ?? [];
  const sedan = catalog?.vehicleTypes[0]?.id;
  const sub = data?.subscriptions?.[0];

  return (
    <>
      <section className="hero">
        <div className="row between">
          <Logo light size={32} />
          <button className="btn icon" style={{ background: "rgba(255,255,255,.08)", color: "#fff", position: "relative" }} onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
            <Bell size={20} />{data?.unread > 0 && <span style={{ position: "absolute", top: 8, insetInlineEnd: 9, width: 9, height: 9, borderRadius: 9, background: "var(--aqua-400)" }} />}
          </button>
        </div>
        <div style={{ marginTop: 22 }}>
          <div className="muted small">{greeting()}</div>
          {me ? <h1 style={{ fontSize: 28 }}>{me.name || L("أهلاً بك", "Welcome")} 👋</h1> : <Skeleton h={32} w={180} style={{ opacity: .2 }} />}
        </div>
        <button className="row" style={{ marginTop: 14, background: "rgba(255,255,255,.07)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 14, padding: "10px 12px", width: "100%", color: "#fff", cursor: "pointer" }}
          onClick={() => nav("/order?step=location")}>
          <MapPin size={18} color="var(--aqua-400)" />
          <span className="grow" style={{ textAlign: "start" }}>
            <span className="small bold">{place?.title ?? L("حدد موقعك", "Set your location")}</span>
            {coverage && <span className="xs" style={{ display: "block", color: coverage.ok ? "var(--aqua-400)" : "#ffb4b4" }}>
              {coverage.ok ? L(`ضمن نطاق الخدمة${coverage.zone ? ` — ${coverage.zone.name_ar}` : ""}`, "Inside our service area") : coverage.message}</span>}
          </span>
          <span className="xs muted">{L("تغيير", "Change")}</span>
        </button>
        <Button variant="primary" size="lg" block style={{ marginTop: 14 }} icon={<Sparkles size={20} />} onClick={() => nav("/order")}>{L("اطلب غسلة الآن", "Order a wash now")}</Button>
      </section>

      <main className="app-main">
        {error && <ErrorBox message={error} onRetry={reload} />}

        <div className="grid-2">
          <Link to="/wallet" className="card tap">
            <div className="row"><div className="icon-tile aqua"><WalletIcon size={20} /></div><span className="muted small">{L("رصيد المحفظة", "Wallet")}</span></div>
            <div className="bold num" style={{ fontSize: 20, marginTop: 10 }}>{me ? money(me.wallet_balance) : <Skeleton h={22} w={100} />}</div>
          </Link>
          <Link to="/loyalty" className="card tap">
            <div className="row"><div className="icon-tile gold"><Crown size={20} /></div><span className="muted small">{L("نقاط الولاء", "Points")}</span></div>
            <div className="row" style={{ marginTop: 10 }}>
              <span className="bold num" style={{ fontSize: 20 }}>{me ? num(me.points_balance) : <Skeleton h={22} w={60} />}</span>
              {me?.tier_name_ar && <span className="badge" style={{ background: `${me.tier_color}22`, color: me.tier_color }}>{pick(me, "tier_name")}</span>}
            </div>
          </Link>
        </div>

        {data?.activeOrders?.map((o: any) => (
          <Link key={o.id} to={`/orders/${o.id}`} className="card tap ink" style={{ display: "block", marginTop: 14 }}>
            <div className="row between"><span className="small muted">{L("طلب جارٍ", "Active order")} • <span className="num">{o.order_no}</span></span><StatusBadge status={o.status} /></div>
            <div className="row" style={{ marginTop: 10 }}>
              <div className="grow"><div className="bold">{pick(o, "service_name")}</div>
                <div className="small muted">{o.captain_name ? L(`الكابتن ${o.captain_name}`, `Captain ${o.captain_name}`) : L("نبحث عن أقرب كابتن…", "Finding the nearest captain…")}</div></div>
              <span className="link" style={{ color: "var(--aqua-400)" }}>{L("تتبّع", "Track")} <Chevron size={14} style={{ verticalAlign: -2 }} /></span>
            </div>
          </Link>
        ))}

        <div className="section-title"><h2>{L("أنواع الغسيل", "Wash types")}</h2></div>
        <div className="hscroll">
          {mains.length === 0 ? [1, 2].map((i) => <Skeleton key={i} h={150} w={230} r={20} />) : mains.map((s) => (
            <button key={s.id} className="card tap" style={{ width: 236, textAlign: "start" }} onClick={() => nav(`/order?service=${s.id}`)}>
              <div className="row between"><div className="icon-tile ink"><Sparkles size={20} /></div>{s.badge_ar && <Badge tone="aqua">{pick(s, "badge")}</Badge>}</div>
              <h3 style={{ marginTop: 12 }}>{pick(s, "name")}</h3>
              <p className="small muted" style={{ marginTop: 4, minHeight: 42 }}>{pick(s, "description")}</p>
              <div className="row between" style={{ marginTop: 10 }}>
                <span className="small muted">{L("يبدأ من", "From")} <b className="num" style={{ color: "var(--text)" }}>{money(Math.min(...Object.values<number>(s.prices)))}</b></span>
                <span className="xs faint">{s.duration_min} {L("د", "min")}</span>
              </div>
            </button>
          ))}
        </div>

        <div className="section-title"><h2>{L("الاشتراكات الشهرية", "Monthly plans")}</h2><Link to="/subscriptions" className="link">{L("عرض الكل", "See all")}</Link></div>
        {sub ? (
          <Link to="/subscriptions" className="card tap aqua" style={{ display: "block" }}>
            <div className="row between"><b>{pick(sub.plan_snapshot, "name")}</b><span className="small">{L("حتى", "until")} {date(sub.expires_at)}</span></div>
            <div className="row" style={{ marginTop: 12, alignItems: "baseline" }}><span style={{ fontSize: 30, fontWeight: 700 }} className="num">{sub.remaining}</span><span>{L(`من ${sub.washes_total} غسلات متبقية`, `of ${sub.washes_total} washes left`)}</span></div>
            <div style={{ marginTop: 10 }}><div className="progress" style={{ background: "rgba(0,0,0,.12)" }}><span style={{ width: `${(sub.remaining / sub.washes_total) * 100}%`, background: "var(--ink-900)" }} /></div></div>
          </Link>
        ) : (
          <div className="hscroll">
            {(catalog?.plans ?? []).slice(0, 4).map((p) => (
              <Link key={p.id} to="/subscriptions" className={`card tap ${p.is_featured ? "ink" : ""}`} style={{ width: 210 }}>
                {p.is_featured && <Badge tone="aqua">{L("الأوفر", "Best value")}</Badge>}
                <h3 style={{ marginTop: p.is_featured ? 10 : 0 }}>{pick(p, "name")}</h3>
                <div className="num" style={{ fontSize: 22, fontWeight: 700, marginTop: 8 }}>{money(p.price)}</div>
                <div className="small muted">{L(`${p.washes} غسلات • ${p.duration_days} يوم`, `${p.washes} washes • ${p.duration_days} days`)}</div>
                {sedan && priceOf(catalog?.services.find((s) => s.id === p.service_ids[0]), sedan) && (
                  <div className="xs" style={{ marginTop: 6, color: p.is_featured ? "var(--aqua-400)" : "var(--success)" }}>
                    {L("توفير", "Save")} {Math.max(0, Math.round(100 - (p.price / p.washes / priceOf(catalog?.services.find((s) => s.id === p.service_ids[0]), sedan)!) * 100))}%</div>
                )}
              </Link>
            ))}
          </div>
        )}

        {(catalog?.banners?.length ?? 0) > 0 && <>
          <div className="section-title"><h2>{L("العروض", "Offers")}</h2></div>
          <div className="hscroll">
            {catalog!.banners.map((b) => (
              <button key={b.id} className={`banner ${b.theme}`} style={{ width: 300, border: 0, textAlign: "start", cursor: "pointer", backgroundImage: b.image_url ? `linear-gradient(0deg, rgba(0,0,0,.55), transparent), url(${b.image_url})` : undefined }}
                onClick={() => b.link && nav(b.link)}>
                <b style={{ fontSize: 18 }}>{pick(b, "title")}</b>
                {b.subtitle_ar && <span className="small" style={{ opacity: .85 }}>{pick(b, "subtitle")}</span>}
                {b.promo_code && <span className="badge" style={{ alignSelf: "flex-start", background: "rgba(255,255,255,.2)", color: "inherit" }}><Ticket size={12} /> <span className="ltr">{b.promo_code}</span></span>}
              </button>
            ))}
          </div>
        </>}

        <div className="grid-3" style={{ marginTop: 18 }}>
          <QuickLink to="/gifts" icon={<Gift size={20} />} label={L("الهدايا", "Gifts")} badge={data?.pendingGifts} />
          <QuickLink to="/loyalty" icon={<Crown size={20} />} label={L("المكافآت", "Rewards")} />
          <QuickLink to="/subscriptions" icon={<Ticket size={20} />} label={L("اشتراكاتي", "Plans")} badge={data?.credits} />
        </div>

        <div className="section-title"><h2>{L("آخر الطلبات", "Recent orders")}</h2><Link to="/orders" className="link">{L("الكل", "All")}</Link></div>
        {loading && !data ? <Skeleton h={70} r={20} /> : !data?.recent?.length ? (
          <div className="card flat center muted small">{L("لم تطلب أي غسلة بعد — أول غسلة على بُعد ضغطة واحدة", "No washes yet — your first is one tap away")}</div>
        ) : (
          <div className="card" style={{ padding: "4px 16px" }}>
            <div className="list">
              {data.recent.map((o: any) => (
                <div key={o.id} className="list-row">
                  <div className="grow tap" onClick={() => nav(`/orders/${o.id}`)} style={{ cursor: "pointer" }}>
                    <div className="bold small">{pick(o, "service_name")} • {o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}</div>
                    <div className="xs muted">{date(o.created_at)} • <span className="num">{money(o.total)}</span></div>
                  </div>
                  {["closed", "cancelled"].includes(o.status) ? (
                    <Button size="sm" variant="secondary" icon={<RefreshCw size={14} />}
                      onClick={() => { setPlace({ lat: o.lat, lng: o.lng, title: o.address_text || L("موقع الطلب السابق", "Previous location"), addressText: o.address_text });
                        nav(`/order?vehicle=${o.vehicle_id}&service=${o.service_id}&addons=${o.addon_ids.join(",")}&step=payment`); }}>
                      {L("أعد الطلب", "Reorder")}</Button>
                  ) : <StatusBadge status={o.status} />}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
      <NotificationsSheet api={api} base="/customer" open={notif} onClose={() => { setNotif(false); void reload(); }}
        onOpenItem={(n) => { setNotif(false); if (n.data?.order_id) nav(`/orders/${n.data.order_id}`); else if (n.data?.gift_id) nav("/gifts"); else if (typeof n.data?.link === "string" && n.data.link.startsWith("/")) nav(n.data.link); }} />
    </>
  );
}

function QuickLink({ to, icon, label, badge }: { to: string; icon: React.ReactNode; label: string; badge?: number }) {
  return <Link to={to} className="card tap center" style={{ padding: "14px 8px", position: "relative" }}>
    <div className="icon-tile aqua" style={{ margin: "0 auto" }}>{icon}</div><div className="small bold" style={{ marginTop: 8 }}>{label}</div>
    {badge ? <span className="badge ink" style={{ position: "absolute", top: 8, insetInlineEnd: 8 }}>{badge}</span> : null}
  </Link>;
}
