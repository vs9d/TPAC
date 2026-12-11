import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CalendarClock, Camera, Car, CheckCircle2, Clock, FileWarning, ImagePlus, MapPin, Navigation, Phone, Power, ShieldAlert, Sparkles, Users, Wallet, WifiOff, X } from "lucide-react";
import { useLoad, useNow } from "../shared/hooks";
import { ago, km, L, mins, money, num, pick } from "../shared/i18n";
import { MapView, navUrl, wazeUrl, type MapMarker } from "../shared/map";
import { NotificationsSheet } from "../shared/notifications";
import { useConnected } from "../shared/socket";
import { OrderChat } from "../shared/chat";
import { paymentLabel, statusLabel, StatusBadge } from "../shared/status";
import { Avatar, Badge, Button, ErrorBox, Logo, Ring, Sheet, Skeleton, Switch, useConfirm, useToast } from "../shared/ui";
import { api, sock } from "./ctx";
import { useCaptain, type PoolItem } from "./state";
import { Onboarding } from "./Onboarding";
import { NextBooking } from "./Schedule";
import { clock, slotLabel } from "../shared/when";
import { useDocs } from "./docs";
import { backgroundCapable, currentFix, openLocationSettings, useTracker } from "./tracker";

export function Work() {
  const { me, order, offer, loading, error, refresh } = useCaptain();
  const [notif, setNotif] = useState(false);
  if (loading) return <main className="app-main"><Skeleton h={160} r={26} /><div style={{ height: 14 }} /><Skeleton h={90} r={20} /></main>;
  if (error && !me) return <main className="app-main"><ErrorBox message={error} onRetry={refresh} /></main>;
  return (
    <>
      <div className="topbar">
        <Logo size={30} />
        <div className="grow" />
        <button className="btn round" onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}><Bell size={20} /></button>
      </div>
      <main className="app-main stack">
        {me.status === "pending_review" ? <Onboarding /> : me.status !== "active" ? <AccountGate me={me} /> : order ? <Job /> : <>
          <OnlineCard />
          <HelperList />
          <PoolList />
          <NextBooking />
          <Today />
        </>}
      </main>
      {offer && <OfferSheet />}
      <NotificationsSheet api={api} base="/captain" open={notif} onClose={() => setNotif(false)} />
    </>
  );
}

function AccountGate({ me }: { me: any }) {
  const pending = me.status === "pending_review";
  const docs = useDocs();
  return (
    <div className="card pad-lg center stack">
      <div className={`icon-tile ${pending ? "gold" : "danger"}`} style={{ margin: "0 auto", width: 64, height: 64, borderRadius: 20 }}>{pending ? <Clock size={28} /> : <ShieldAlert size={28} />}</div>
      <h2>{pending ? L("حسابك قيد المراجعة", "Your account is under review") : L("حسابك موقوف", "Your account is suspended")}</h2>
      <p className="muted small">{pending
        ? L(`أكمل بياناتك وارفع مستنداتك (${docs.required.map((d) => d.ar).join("، ") || "المطلوبة"}) لتتم مراجعتها. سنرسل لك إشعاراً عند التفعيل.`, "Complete your profile and upload your documents (ID, licence, vehicle registration). We'll notify you once approved.")
        : (me.status_reason || L("تواصل مع الدعم لمعرفة التفاصيل.", "Contact operations for details."))}</p>
      {pending && <div className="stack-sm" style={{ textAlign: "start" }}>
        {docs.list.map(({ key: k, ar, en }) => { const label = L(ar, en);
          const d = me.documents.find((x: any) => x.kind === k);
          return <div key={k} className="row"><span className="grow small">{label}</span>{d ? <Badge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status === "approved" ? L("مقبول", "Approved") : d.status === "rejected" ? L("مرفوض", "Rejected") : L("قيد المراجعة", "In review")}</Badge> : <Badge>{L("غير مرفوع", "Missing")}</Badge>}</div>;
        })}
      </div>}
      {pending && <Link to="/profile" className="btn primary block"><FileWarning size={18} />{L("أكمل ملفي", "Complete my profile")}</Link>}
    </div>
  );
}

function OnlineCard() {
  const { me, setMe } = useCaptain();
  const t = useTracker();
  const toast = useToast();
  const connected = useConnected(sock);
  const now = useNow(5000);
  const [busy, setBusy] = useState(false);
  const on = !!me.is_online;

  const toggle = async (want: boolean) => {
    setBusy(true);
    try {
      let location;
      if (want) {
        try { location = await currentFix(); }
        catch { toast.error(L("فعّل خدمة الموقع (GPS) واسمح للتطبيق باستخدامها — لا يمكن استقبال الطلبات بدون موقعك الحقيقي", "Enable GPS and allow location access — you can't receive orders without your real location")); return; }
      }
      const r = await api.post("/captain/availability", { online: want, location: location ? { lat: location.lat, lng: location.lng, heading: location.heading, speed: location.speed, accuracy: location.accuracy, at: location.at } : undefined });
      setMe({ ...me, is_online: r.online, online_since: r.online ? new Date().toISOString() : null });
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <div className={`online-hero ${on ? "on" : "off"}`}>
      <div className="row between">
        <div className="row"><Avatar src={me.photo_url} name={me.name} /><div><div className="bold">{me.name}</div><div className="xs" style={{ opacity: .75 }}>⭐ {Number(me.rating_avg).toFixed(1)} • {num(me.rating_count)} {L("تقييم", "ratings")}</div></div></div>
        {busy ? <span className="spin" /> : <Switch on={on} onChange={toggle} />}
      </div>
      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 24, fontWeight: 700 }}>{on ? L("أنت متاح لاستقبال الطلبات", "You're online") : L("أنت غير متاح", "You're offline")}</div>
        <div className="small" style={{ opacity: .8, marginTop: 4 }}>{on ? (backgroundCapable() ? L("سنرسل لك أقرب الطلبات إليك فوراً. موقعك يتحدث حتى لو طلعت من التطبيق.", "We'll send you the nearest orders. Your location keeps updating even outside the app.") : L("سنرسل لك أقرب الطلبات إليك فوراً. أبقِ التطبيق مفتوحاً.", "We'll send you the nearest orders. Keep the app open.")) : L("فعّل الزر لبدء استقبال الطلبات القريبة منك", "Switch on to start receiving nearby orders")}</div>
      </div>
      {on && (
        <div className="row wrap" style={{ marginTop: 14, gap: 8 }}>
          {!connected ? <span className="stale-note"><WifiOff size={13} />{L("لا يوجد اتصال — لن تصلك الطلبات", "Offline — no orders will arrive")}</span>
            : t.error === "denied" ? <span className="stale-note" onClick={backgroundCapable() ? openLocationSettings : undefined} style={backgroundCapable() ? { cursor: "pointer" } : undefined}><MapPin size={13} />{L("إذن الموقع مرفوض", "Location permission denied")}{backgroundCapable() && <u>{L(" — افتح الإعدادات", " — open settings")}</u>}</span>
            : t.last ? <span className="live-note"><MapPin size={13} />GPS ±{t.last.accuracy}{L("م", "m")} • {ago(new Date(t.last.at), now)}</span>
            : <span className="stale-note"><MapPin size={13} />{L("بانتظار إشارة GPS…", "Waiting for GPS…")}</span>}
          {t.queued > 0 && <span className="stale-note">{L(`${t.queued} مواقع بانتظار الإرسال`, `${t.queued} fixes queued`)}</span>}
          {t.lowBattery && <span className="stale-note">{L("بطارية منخفضة — تحديث أبطأ للموقع", "Low battery — slower updates")}</span>}
        </div>
      )}
    </div>
  );
}

function Today() {
  const { me } = useCaptain();
  const { data } = useLoad<any>(api, "/captain/stats");
  const d = data?.today;
  // Last 7 days in Baghdad time, filled from the real per-day counts.
  const days = Array.from({ length: 7 }).map((_, i) => {
    const dt = new Date(Date.now() - (6 - i) * 86_400_000);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(dt);
    const row = (data?.week ?? []).find((w: any) => w.day === key);
    return { key, label: new Intl.DateTimeFormat(L("ar-IQ", "en"), { weekday: L("narrow", "short") as "narrow" | "short", timeZone: "Asia/Baghdad" }).format(dt), orders: row?.orders ?? 0 };
  });
  const maxDay = Math.max(1, ...days.map((x) => x.orders));
  const rating = Number(me.rating_avg ?? 0);
  return (
    <>
      <div className="grid-2">
        <Link to="/stats" className="card tap row" style={{ borderRadius: 26 }}>
          <div className="dot-ic tone-sky"><CheckCircle2 size={22} /></div>
          <div className="stat"><span className="label">{L("غسلات اليوم", "Washes today")}</span><span className="value num" style={{ fontSize: 24 }}>{d ? num(d.completed) : "—"}</span></div>
        </Link>
        <Link to="/wallet" className="card tap row" style={{ borderRadius: 26 }}>
          <div className="dot-ic tone-gold"><Wallet size={22} /></div>
          <div className="stat" style={{ minWidth: 0 }}><span className="label">{L("أرباح اليوم", "Earned today")}</span><span className="value num fit">{d ? money(d.earnings) : "—"}</span></div>
        </Link>
      </div>

      <div className="card" style={{ borderRadius: 28 }}>
        <div className="row between" style={{ marginBottom: 12 }}><b>{L("أسبوعك", "Your week")}</b><Link to="/stats" className="link">{L("الإحصاءات", "Stats")}</Link></div>
        <div className="week">
          {days.map((x, i) => (
            <div key={x.key}>
              <div className={`d ${i === 6 ? "today" : ""}`}>{x.label}</div>
              <div className="n"><Ring value={x.orders / maxDay} size={38} stroke={4} color={i === 6 ? "var(--sun-500)" : "var(--aqua-500)"}><b className="num" style={{ fontSize: 13 }}>{x.orders}</b></Ring></div>
            </div>
          ))}
        </div>
      </div>

      {data && <div className="ring-tiles">
        <Link to="/stats" className="ring-tile tone-lime">
          <Ring value={(d.acceptance_rate ?? 0) / 100} size={76} stroke={7} color="var(--lime)" track="rgba(255,255,255,.7)">
            <b className="num" style={{ fontSize: 16 }}>{d.acceptance_rate == null ? "—" : `${d.acceptance_rate}%`}</b></Ring>
          <span className="t">{L("نسبة القبول", "Acceptance")}</span>
        </Link>
        <Link to="/profile" className="ring-tile tone-peach">
          <Ring value={rating / 5} size={76} stroke={7} color="var(--peach)" track="rgba(255,255,255,.7)">
            {me.rating_count > 0 ? <><b className="num" style={{ fontSize: 16 }}>{rating.toFixed(1)}</b><small>/5</small></> : <b style={{ fontSize: 13 }}>{L("جديد", "New")}</b>}</Ring>
          <span className="t">{L("التقييم", "Rating")}</span>
        </Link>
        <Link to="/stats" className="ring-tile tone-lav">
          <Ring value={data.rank_total ? 1 - (data.rank - 1) / data.rank_total : 0} size={76} stroke={7} color="var(--lav)" track="rgba(255,255,255,.7)">
            <b className="num" style={{ fontSize: 16 }}>#{data.rank}</b><small className="num">{L(`من ${data.rank_total}`, `of ${data.rank_total}`)}</small></Ring>
          <span className="t">{L("الترتيب", "Rank")}</span>
        </Link>
      </div>}
      {data && <div className="xs faint center">{L("ساعات العمل اليوم", "Online today")} <b className="num">{d.online_hours}</b></div>}
    </>
  );
}

// ------------------------------------------------------------------ offer
function OfferSheet() {
  const { offer, setOffer, setOrder, me } = useCaptain();
  const t = useTracker();
  const toast = useToast();
  const now = useNow(250);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  if (!offer) return null;
  const o = offer.order;
  const fix = t.last;
  const left = Math.max(0, Math.ceil((new Date(offer.offer.expires_at).getTime() - now) / 1000));
  const pct = (left / (offer.offer.timeout_sec || 30)) * 100;
  const c = me?.commission;
  const est = c ? (c.type === "percent" ? Math.round(o.gross_value * (1 - c.value / 100)) : Math.max(0, o.gross_value - c.value)) : null;

  const accept = async () => {
    setBusy("accept");
    try { const r = await api.post(`/captain/offers/${offer.offer.id}/accept`); setOffer(null); setOrder(r); toast.success(L("تم قبول الطلب — انطلق إلى الزبون", "Accepted — head to the customer")); }
    catch (e: any) { toast.error(e.message); setOffer(null); } finally { setBusy(null); }
  };
  const decline = async () => {
    setBusy("decline");
    try { await api.post(`/captain/offers/${offer.offer.id}/decline`, {}); } catch { /* expired already */ } finally { setOffer(null); setBusy(null); }
  };

  return (
    <div className="overlay" style={{ alignItems: "flex-end" }}>
      <div className="offer-card" style={{ width: "min(560px, 100%)", margin: 12 }}>
        <div className="row between">
          <div><Badge tone="aqua"><Sparkles size={12} />{L("طلب جديد", "New order")}</Badge><h2 style={{ marginTop: 10 }}>{pick(o, "service_name")}</h2>
            <div className="small" style={{ opacity: .75 }}>{pick(o, "vehicle_type")} • {o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}</div></div>
          <div className="offer-ring" style={{ ["--p" as any]: pct }}><span className="num">{left}</span></div>
        </div>
        <div className="offer-map">
          <MapView center={{ lat: o.lat, lng: o.lng }} zoom={14} fit fitKey={offer.offer.id}
            markers={[{ id: "dest", kind: "customer", lat: o.lat, lng: o.lng }, ...(fix ? [{ id: "me", kind: "captain" as const, lat: fix.lat, lng: fix.lng, heading: fix.heading, state: "available" as const }] : [])]}
            lines={fix ? [{ id: "l", points: [[fix.lat, fix.lng], [o.lat, o.lng]], dashed: true, color: "#feca02" }] : []} />
        </div>
        {o.scheduled_at && <div className="row small offer-when"><CalendarClock size={15} />{L("موعد محجوز", "Booked for")}: <b>{slotLabel(o.scheduled_at)}</b></div>}
        <div className="grid-3" style={{ marginTop: 14 }}>
          <div><div className="xs" style={{ opacity: .6 }}>{L("المسافة", "Distance")}</div><b className="num">{km(offer.offer.distance_m)}</b></div>
          <div><div className="xs" style={{ opacity: .6 }}>{L("الوصول", "ETA")}</div><b className="num">{mins(offer.offer.eta_seconds)}</b></div>
          <div><div className="xs" style={{ opacity: .6 }}>{L("ربحك التقديري", "Est. earning")}</div><b className="num" style={{ color: "var(--sun-500)" }}>{est == null ? "—" : money(est)}</b></div>
        </div>
        {o.items?.length > 1 && <div className="xs" style={{ marginTop: 10, opacity: .8 }}>{L("إضافات", "Add-ons")}: {o.items.filter((i: any) => i.kind === "addon").map((i: any) => pick(i, "name")).join("، ")}</div>}
        <div className="row small" style={{ marginTop: 10, opacity: .85 }}><MapPin size={14} />{o.address_text || o.zone_name_ar || L("موقع على الخريطة", "Pinned location")}</div>
        <div className="row small" style={{ marginTop: 6, opacity: .85 }}><Wallet size={14} />{paymentLabel(o.payment_method)}{o.payment_method === "cash" ? ` — ${L("تحصيل", "collect")} ${money(o.total)}` : ""}{o.payment_method === "company" ? ` — ${o.company_name ?? ""} • ${L("لا تستلم نقد", "collect nothing")}` : ""}</div>
        <div className="row" style={{ marginTop: 18 }}>
          <Button className="grow" variant="primary" size="lg" loading={busy === "accept"} disabled={!!busy || left === 0} onClick={accept}>{L("قبول الطلب", "Accept")}</Button>
          <Button variant="secondary" size="lg" loading={busy === "decline"} disabled={!!busy} onClick={decline} style={{ background: "rgba(255,255,255,.08)", color: "#fff", border: 0 }}><X size={18} />{L("رفض", "Decline")}</Button>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- job
const NEXT: Record<string, { path: string; ar: string; en: string }> = {
  accepted: { path: "en-route", ar: "انطلقت إلى الزبون", en: "I'm on my way" },
  en_route: { path: "arrive", ar: "وصلت إلى الموقع", en: "I've arrived" },
  arrived: { path: "start", ar: "بدء الغسيل", en: "Start washing" },
  washing: { path: "complete", ar: "إنهاء الغسيل", en: "Finish wash" },
};

function Job() {
  const { order, setOrder } = useCaptain();
  const t = useTracker();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [routeLine, setRouteLine] = useState<[number, number][] | null>(null);
  const [info, setInfo] = useState<{ distanceM: number; durationS: number; source: string } | null>(null);
  const [issue, setIssue] = useState(false);
  const me = t.last;
  const moving = order.status === "accepted" || order.status === "en_route";

  // Road route from the captain's last stored position; refreshed every minute while driving.
  useEffect(() => {
    if (!moving) { setRouteLine(null); return; }
    let stop = false;
    const load = () => api.get(`/captain/orders/${order.id}/route`).then((r) => { if (!stop && r) { setRouteLine(r.geometry ?? null); setInfo(r); } }).catch(() => {});
    void load();
    const i = setInterval(load, 60000);
    return () => { stop = true; clearInterval(i); };
  }, [order.id, moving]);

  const markers = useMemo<MapMarker[]>(() => {
    const m: MapMarker[] = [{ id: "dest", kind: "customer", lat: order.lat, lng: order.lng }];
    if (me) m.push({ id: "me", kind: "captain", lat: me.lat, lng: me.lng, heading: me.heading, state: "busy" });
    return m;
  }, [order.lat, order.lng, me?.lat, me?.lng, me?.heading]);
  const straight = me ? [[me.lat, me.lng], [order.lat, order.lng]] as [number, number][] : null;

  const helperRole = order.role === "helper";
  const waitingHelper = !helperRole && order.captains_needed === 2 && !order.helper_joined_at;
  const next = helperRole ? undefined : NEXT[order.status];
  const solo = async () => {
    const ok = await confirm.ask({ title: L("تكمل بدون كابتن ثاني؟", "Go ahead without a second captain?"), danger: true,
      text: L(`ينشال مبلغ الكابتن الثاني (${money(order.extra_captain_fee)}) من حساب الزبون، ويوصله إشعار.`, `The second-captain fee (${money(order.extra_captain_fee)}) comes off the customer's bill.`),
      confirm: L("إكمال لوحدي", "Go ahead alone") });
    if (!ok) return;
    try { setOrder(await api.post(`/captain/orders/${order.id}/solo`)); toast.success(L("صار الطلب بكابتن واحد", "Now a one-captain job")); } catch (e: any) { toast.error(e.message); }
  };
  const act = async () => {
    if (order.status === "washing") {
      const ok = await confirm.ask({ title: L("تأكيد إنهاء الغسيل", "Confirm finished wash"),
        text: order.payment_method === "cash" ? L(`تأكد من استلام ${money(order.total)} نقداً من الزبون قبل الإنهاء.`, `Make sure you collected ${money(order.total)} in cash first.`) : L("سيتم إشعار الزبون وإضافة أرباحك إلى محفظتك.", "The customer is notified and your earnings are added."),
        confirm: order.payment_method === "cash" ? L("استلمت المبلغ — إنهاء", "Cash collected — finish") : L("إنهاء", "Finish") });
      if (!ok) return;
    }
    if (!next) return;
    setBusy(true);
    try {
      const r = await api.post(`/captain/orders/${order.id}/${next.path}`);
      if (["completed", "closed"].includes(r.status)) { setOrder(null); toast.success(L(`أحسنت! أُضيف ${money(r.captain_earning)} إلى أرباحك`, `Well done! ${money(r.captain_earning)} added to your earnings`)); }
      else setOrder(r);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ height: 300, position: "relative" }}>
          <MapView center={{ lat: order.lat, lng: order.lng }} zoom={15} markers={markers} fit fitKey={`${order.status}-${!!me}`}
            lines={routeLine ? [{ id: "route", points: routeLine, color: "#05a4b5", weight: 5 }] : straight && moving ? [{ id: "line", points: straight, dashed: true, color: "#151517" }] : []} />
          <div style={{ position: "absolute", top: 10, insetInlineStart: 10, zIndex: 600 }}><StatusBadge status={order.status} /></div>
        </div>
        {moving && <div className="row between" style={{ padding: "12px 16px" }}>
          <div className="small"><b className="num">{info ? mins(info.durationS) : mins(order.eta_seconds)}</b> • <span className="num">{info ? km(info.distanceM) : km(order.distance_m)}</span>
            {info?.source === "estimate" && <span className="xs faint"> ({L("تقديري", "estimated")})</span>}</div>
          <div className="row" style={{ gap: 6 }}>
            <a className="btn sm primary" href={navUrl(order.lat, order.lng)} target="_blank" rel="noreferrer"><Navigation size={14} />Google</a>
            <a className="btn sm secondary" href={wazeUrl(order.lat, order.lng)} target="_blank" rel="noreferrer">Waze</a>
          </div>
        </div>}
      </div>

      <div className="card">
        <div className="row between"><span className="xs faint num">{order.order_no}</span><span className="small bold">{statusLabel(order.status)}</span></div>
        <div className="row" style={{ marginTop: 10 }}>
          <Avatar name={order.customer_name} />
          <div className="grow"><div className="bold">{order.customer_name || L("زبون", "Customer")}</div>
            <div className="xs muted">{order.address_text || L("موقع على الخريطة", "Pinned location")}</div></div>
          {!helperRole && <OrderChat api={api} sock={sock} base="/captain" orderId={order.id} side="captain" peer={order.customer_name || L("الزبون", "Customer")}
            autoOpen={new URLSearchParams(location.search).has("chat")} />}
          {order.customer_phone && <a className="btn primary icon" href={`tel:${order.customer_phone}`} aria-label={L("اتصال", "Call")}><Phone size={18} /></a>}
        </div>
        {order.notes && <div className="card flat small" style={{ marginTop: 10, background: "var(--warning-bg)" }}>📝 {order.notes}</div>}
      </div>

      {order.group_id && <div className="card row" style={{ gap: 10, background: "var(--sky-50, #eef7fb)", borderColor: "transparent" }}>
        <span className="fam-faces" aria-hidden><span><Users size={14} /></span></span>
        <div className="grow"><div className="bold small">{L(`طلب عائلة — سيارة ${order.group_seq} من ${order.group_lane_cars ?? order.group_seq}`, `Family order — car ${order.group_seq} of ${order.group_lane_cars ?? order.group_seq}`)}</div>
          <div className="xs muted">{(order.group_lane_cars ?? 1) > order.group_seq ? L("لما تخلص هاي، السيارة الجاية تطلعلك هنا مباشرة", "When you finish, your next car appears here straight away")
            : L("هاي آخر سيارة إلك بهذا الطلب", "This is your last car in this order")}</div></div>
      </div>}
      {helperRole && <div className="card helper-card">
        <Avatar name={order.captain_name} />
        <div className="grow"><div className="xs muted">{L("أنت الكابتن الثاني — الكابتن الأساسي", "You're the second captain — main captain")} <span className="vip-tag">VIP</span></div>
          <div className="bold">{order.captain_name}</div><div className="xs muted">{L("هو يحدّث حالة الطلب، وانت تساعده بالغسيل", "They update the order; you help with the wash")}</div></div>
        {order.captain_phone && <a className="btn secondary icon" href={`tel:${order.captain_phone}`} aria-label={L("اتصال", "Call")}><Phone size={18} /></a>}
      </div>}
      {!helperRole && order.captains_needed === 2 && (order.helper_joined_at ? <div className="card helper-card">
        <Avatar name={order.helper_name} />
        <div className="grow"><div className="xs muted">{L("الكابتن الثاني", "Second captain")} <span className="vip-tag">VIP</span></div><div className="bold">{order.helper_name}</div></div>
        {order.helper_phone && <a className="btn secondary icon" href={`tel:${order.helper_phone}`} aria-label={L("اتصال", "Call")}><Phone size={18} /></a>}
      </div> : <div className="card stack-sm">
        <div className="helper-wait small"><Users size={18} /><span>{order.helper_name ? L(`الكابتن الثاني ${order.helper_name} محجوز — بانتظاره`, `Second captain ${order.helper_name} is booked — waiting`) : L("غسلة VIP: نبحث عن كابتن ثاني يساعدك. ما تبدأ الغسيل إلا وياه.", "VIP wash: finding a second captain. Washing starts once they join.")}</span></div>
        {waitingHelper && <Button size="sm" variant="ghost" onClick={solo}>{L("إكمال بدون كابتن ثاني", "Go ahead without a second captain")}</Button>}
      </div>)}

      <div className="card">
        <div className="row"><div className="icon-tile"><Car size={18} /></div><div className="grow"><div className="bold small">{order.vehicle_snapshot?.make} {order.vehicle_snapshot?.model} {order.vehicle_snapshot?.year ?? ""}</div>
          <div className="xs muted">{pick(order, "vehicle_type")}{order.vehicle_snapshot?.color ? ` • ${order.vehicle_snapshot.color}` : ""}{order.vehicle_snapshot?.plate ? ` • ${order.vehicle_snapshot.plate}` : ""}</div></div></div>
        <div style={{ marginTop: 10 }}>
          {order.items?.map((i: any) => <div key={`${i.kind}-${i.serviceId}`} className="price-row"><span>{pick(i, "name")}</span><span className="num">{money(i.price)}</span></div>)}
          <div className="price-row total"><span>{order.payment_method === "cash" ? L("المطلوب تحصيله نقداً", "Collect in cash") : order.payment_method === "company" ? L("لا تستلم شي — يُدفع بفاتورة الشركة", "Collect nothing — billed to the company") : L("مدفوع", "Paid")} — {paymentLabel(order.payment_method)}</span><span className="num">{money(order.payment_method === "cash" ? order.total : order.total)}</span></div>
        </div>
      </div>

      {!helperRole && <PhotosCard order={order} />}
      {next && <div className="job-action"><Button variant="primary" size="lg" block loading={busy} onClick={act}>{L(next.ar, next.en)}</Button></div>}
      <Button variant="ghost" block icon={<AlertTriangle size={16} />} onClick={() => setIssue(true)}>{L("الإبلاغ عن مشكلة", "Report a problem")}</Button>
      <IssueSheet open={issue} onClose={() => setIssue(false)} orderId={order.id} />
      {confirm.node}
    </>
  );
}

function IssueSheet({ open, onClose, orderId }: { open: boolean; onClose: () => void; orderId: string }) {
  const [text, setText] = useState("");
  const toast = useToast();
  const quick = [L("لا أستطيع الوصول للموقع", "Can't reach the location"), L("الزبون لا يرد", "Customer not answering"), L("السيارة غير موجودة", "Car not there"), L("عطل في المعدات", "Equipment problem")];
  return (
    <Sheet open={open} onClose={onClose} title={L("الإبلاغ عن مشكلة", "Report a problem")}>
      <div className="stack">
        <div className="row wrap">{quick.map((q) => <button key={q} className={`chip ${text === q ? "on" : ""}`} onClick={() => setText(q)}>{q}</button>)}</div>
        <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={L("تفاصيل إضافية", "More details")} />
        <Button variant="primary" block disabled={text.trim().length < 3} onClick={async () => {
          try { await api.post(`/captain/orders/${orderId}/issue`, { text }); toast.success(L("وصل البلاغ لغرفة العمليات", "Operations has been notified")); setText(""); onClose(); }
          catch (e: any) { toast.error(e.message); }
        }}>{L("إرسال للعمليات", "Send to operations")}</Button>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------- VIP helper requests
/** VIP jobs nearby that need a second captain; the first to join gets it. */
function HelperList() {
  const { helpers, setHelpers, setOrder, me } = useCaptain();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  if (!me?.is_online || !helpers.length) return null;
  const join = async (orderId: string) => {
    setBusy(orderId);
    try { const r = await api.post(`/captain/orders/${orderId}/help`); setHelpers(() => []); setOrder(r); toast.success(L("انضممت ككابتن ثاني — توجّه للموقع", "You joined as second captain — head over")); }
    catch (e: any) { toast.error(e.message); setHelpers((cur) => cur.filter((x) => x.order.id !== orderId)); }
    finally { setBusy(null); }
  };
  return (
    <div className="card pool-card rise">
      <div className="row between"><div className="row"><div className="vip-faces" style={{ width: 38, height: 38, borderRadius: 13 }}><Users size={18} /></div><div><b>{L("مطلوب كابتن ثاني", "Second captain needed")} <span className="vip-tag">VIP</span></b>
        <div className="xs muted">{L("ساعد كابتن بغسلة VIP وخذ نصيبك من الأجرة", "Help on a VIP wash and earn your share")}</div></div></div><Badge tone="aqua">{num(helpers.length)}</Badge></div>
      <div className="stack-sm" style={{ marginTop: 12 }}>
        {helpers.map((p) => (
          <div key={p.order.id} className="pool-row">
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="bold small">{pick(p.order, "service_name")} <span className="xs muted">• {pick(p.order, "vehicle_type")}</span></div>
              <div className="xs muted ellipsis"><MapPin size={11} /> {p.order.address_text || p.order.zone_name_ar || L("موقع على الخريطة", "Pinned location")}</div>
              <div className="xs" style={{ marginTop: 2 }}>{p.distance_m != null && <><b className="num">{km(p.distance_m)}</b> • </>}{L("الكابتن الأساسي", "Main captain")}: {p.order.captain_name}</div>
            </div>
            <Button size="sm" variant="primary" loading={busy === p.order.id} disabled={!!busy} onClick={() => join(p.order.id)}>{L("انضم", "Join")}</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- zone pool
/** Zone dispatch: open orders in the captain's area; the first captain to accept takes it. */
function PoolList() {
  const { pool, setPool, setOrder, me } = useCaptain();
  const toast = useToast();
  const now = useNow(1000);
  const [busy, setBusy] = useState<string | null>(null);
  const live = pool.filter((p) => new Date(p.expires_at).getTime() > now);
  if (!me?.is_online || !live.length) return null;
  const take = async (p: PoolItem) => {
    setBusy(p.order.id);
    try { const r = await api.post(`/captain/pool/${p.order.id}/accept`); setPool(() => []); setOrder(r); toast.success(L("الطلب صار إلك — انطلق إلى الزبون", "The order is yours — head to the customer")); }
    catch (e: any) { toast.error(e.message); setPool((cur) => cur.filter((x) => x.order.id !== p.order.id)); }
    finally { setBusy(null); }
  };
  return (
    <div className="card pool-card rise">
      <div className="row between"><div className="row"><div className="dot-ic tone-sun"><Users size={18} /></div><div><b>{L("طلبات منطقتك", "Orders in your zone")}</b>
        <div className="xs muted">{L("أول كابتن يقبل ياخذ الطلب", "First captain to accept takes it")}</div></div></div><Badge tone="aqua">{num(live.length)}</Badge></div>
      <div className="stack-sm" style={{ marginTop: 12 }}>
        {live.map((p) => {
          const left = Math.max(0, Math.ceil((new Date(p.expires_at).getTime() - now) / 1000));
          return (
            <div key={p.order.id} className="pool-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="bold small">{pick(p.order, "service_name")} <span className="xs muted">• {pick(p.order, "vehicle_type")}</span></div>
                <div className="xs muted ellipsis"><MapPin size={11} /> {p.order.address_text || p.order.zone_name_ar || L("موقع على الخريطة", "Pinned location")}</div>
                <div className="xs" style={{ marginTop: 2 }}><b className="num">{km(p.distance_m)}</b> • <span className="num">{mins(p.eta_seconds)}</span> • {paymentLabel(p.order.payment_method)}{p.order.scheduled_at ? ` • ${clock(p.order.scheduled_at)}` : ""}</div>
              </div>
              <div className="stack-sm" style={{ alignItems: "center" }}>
                <Button size="sm" variant="primary" loading={busy === p.order.id} disabled={!!busy} onClick={() => take(p)}>{L("قبول", "Accept")}</Button>
                <span className="xs faint num">{left}{L("ث", "s")}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------- car photos
/** Optional before/after photos (the operator can switch them off; the captain can always skip). */
function PhotosCard({ order }: { order: any }) {
  const { config } = useCaptain();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<"before" | "after">("before");
  const [photos, setPhotos] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [skipped, setSkipped] = useState<Record<string, boolean>>(() => JSON.parse(sessionStorage.getItem(`ph-skip-${order.id}`) || "{}"));
  useEffect(() => { api.get(`/captain/orders/${order.id}`).then((r) => setPhotos(r.photos ?? [])).catch(() => {}); }, [order.id]);
  if (!config?.photos?.enabled || !["arrived", "washing"].includes(order.status)) return null;
  const stage: "before" | "after" = order.status === "arrived" ? "before" : "after";
  if (skipped[stage]) return null;
  const mine = (k: string) => photos.filter((p) => p.kind === k);
  const skip = () => { const n = { ...skipped, [stage]: true }; setSkipped(n); sessionStorage.setItem(`ph-skip-${order.id}`, JSON.stringify(n)); };
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append("kind", kind); fd.append("file", f);
    setBusy(true);
    try { setPhotos(await api.upload(`/captain/orders/${order.id}/photos`, fd)); toast.success(L("تم حفظ الصورة", "Photo saved")); }
    catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const shoot = (k: "before" | "after") => { setKind(k); setTimeout(() => input.current?.click(), 0); };
  return (
    <div className="card photo-card rise">
      <div className="row between">
        <div className="row"><div className="dot-ic tone-sky"><Camera size={18} /></div><div><b>{stage === "before" ? L("صوّر السيارة قبل الغسيل", "Photo the car before washing") : L("صوّر السيارة بعد الغسيل", "Photo the car after washing")}</b>
          <div className="xs muted">{L("اختياري — يوثّق حالة السيارة ويحميك ويحمي الزبون", "Optional — documents the car's condition for you and the customer")}</div></div></div>
        <button className="link small" onClick={skip}>{L("تخطي", "Skip")}</button>
      </div>
      <div className="photo-strip">
        {(stage === "after" ? ["before", "after"] : ["before"]).flatMap((k) => mine(k).map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="ph"><img src={p.url} alt="" /><span>{k === "before" ? L("قبل", "Before") : L("بعد", "After")}</span></a>))}
        <button className="ph add" disabled={busy} onClick={() => shoot(stage)}>{busy ? <span className="spin" /> : <><ImagePlus size={22} /><span>{L("التقاط", "Take")}</span></>}</button>
        {stage === "after" && !mine("before").length && <button className="ph add ghost" disabled={busy} onClick={() => shoot("before")}><Camera size={18} /><span>{L("قبل", "Before")}</span></button>}
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
    </div>
  );
}
