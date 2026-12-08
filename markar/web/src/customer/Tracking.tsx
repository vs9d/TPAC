import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, Car, Check, CheckCircle2, ChevronLeft, ChevronRight, Home as HomeIcon, MapPin, Phone, Radio, RefreshCw, Search, Sparkles, Star, WifiOff, X } from "lucide-react";
import { useNow } from "../shared/hooks";
import { ago, isRtl, km, L, mins, money, pick, time } from "../shared/i18n";
import { MapView, type MapMarker } from "../shared/map";
import { useConnected, useSocketEvent } from "../shared/socket";
import { CUSTOMER_STEPS, paymentLabel, statusLabel, StatusBadge } from "../shared/status";
import { Avatar, Button, ErrorBox, Field, Ring, Sheet, Skeleton, StarInput, Stars, useConfirm, useToast } from "../shared/ui";
import { api, sock } from "./ctx";
import { Page } from "./Shell";

const LIVE_STALE_MS = 30_000;
const TRACKING = ["accepted", "en_route", "arrived", "washing"];

export function Tracking() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const connected = useConnected(sock);
  const now = useNow(3000);
  const [order, setOrder] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [trail, setTrail] = useState<[number, number][]>([]);
  const [live, setLive] = useState<{ lat: number; lng: number; heading?: number | null; at: string; eta_seconds?: number; distance_m?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rateOpen, setRateOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);

  const load = async () => {
    try {
      const r = await api.get(`/customer/orders/${id}`);
      setOrder(r.order); setEvents(r.events); setTrail(r.trail.map((p: any) => [p.lat, p.lng]));
      if (r.order.captain_lat != null) setLive({ lat: r.order.captain_lat, lng: r.order.captain_lng, heading: r.order.captain_heading, at: r.order.captain_location_at,
        eta_seconds: r.order.eta_seconds, distance_m: r.order.distance_m });
      if (r.order.status === "closed" && !r.order.rated_at) setRateOpen(true);
      setErr(null);
    } catch (e: any) { setErr(e.message); }
  };
  useEffect(() => { void load(); }, [id]);
  // Subscribe to the order's live channel (and again after every reconnect).
  useEffect(() => {
    const s = sock.get();
    if (!s || !connected) return;
    s.emit("order:watch", id);
    void load();
    return () => { s.emit("order:unwatch", id); };
  }, [connected, id]);

  useSocketEvent(sock, "order:update", (o: any) => {
    if (o.id !== id) return;
    setOrder((prev: any) => {
      if (prev && prev.status !== o.status) void api.get(`/customer/orders/${id}`).then((r) => setEvents(r.events));
      return o;
    });
    if (o.status === "closed" && !o.rated_at) setRateOpen(true);
  });
  useSocketEvent(sock, "captain:location", (p: any) => {
    if (p.order_id !== id) return;
    setLive(p);
    setTrail((t) => [...t.slice(-400), [p.lat, p.lng]]);
  });

  const tracking = order && TRACKING.includes(order.status);
  const stale = !live || now - new Date(live.at).getTime() > LIVE_STALE_MS;
  const markers = useMemo<MapMarker[]>(() => {
    if (!order) return [];
    const m: MapMarker[] = [{ id: "me", kind: "customer", lat: order.lat, lng: order.lng }];
    if (tracking && live) m.push({ id: "captain", kind: "captain", lat: live.lat, lng: live.lng, heading: live.heading, state: stale ? "stale" : "busy" });
    return m;
  }, [order?.lat, order?.status, live?.lat, live?.lng, live?.heading, stale]);

  if (err && !order) return <Page title={L("الطلب", "Order")}><ErrorBox message={err} onRetry={load} /></Page>;
  if (!order) return <Page title={L("الطلب", "Order")}><Skeleton h={300} r={22} /><div style={{ height: 14 }} /><Skeleton h={120} r={20} /></Page>;

  const stepIdx = CUSTOMER_STEPS.indexOf(order.status === "no_captain" ? "searching" : order.status);
  const eventAt = (s: string) => events.filter((e) => e.status === s).at(-1)?.created_at;
  const movingLive = !!live && ["accepted", "en_route"].includes(order.status);
  const trip = movingLive && order.distance_m ? 1 - (live!.distance_m ?? order.distance_m) / order.distance_m : 0;
  const ringValue = order.status === "closed" ? 1 : order.status === "cancelled" ? 1 : movingLive ? Math.max(0.04, Math.min(0.98, trip)) : Math.max(0.04, (stepIdx + 1) / CUSTOMER_STEPS.length);
  const cancellable = ["awaiting_payment", "received", "searching", "no_captain", "accepted", "en_route"].includes(order.status);

  return (
    <div className="app">
      <div className="track-map" style={{ height: tracking ? undefined : 300, minHeight: tracking ? undefined : 300 }}>
        <MapView center={{ lat: order.lat, lng: order.lng }} zoom={15} markers={markers}
          lines={tracking && trail.length > 1 ? [{ id: "trail", points: trail, color: "#05a4b5" }] : []}
          fit fitKey={`${order.status}-${!!live}`} />
        <div className="map-top">
          <button className="btn round glass" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} aria-label={L("رجوع", "Back")}>{isRtl() ? <ChevronRight size={22} /> : <ChevronLeft size={22} />}</button>
          <div className="map-title glass">{L("طلب", "Order")} <span className="num">{order.order_no}</span></div>
          {tracking ? (!connected ? <span className="btn round glass" title={L("جاري إعادة الاتصال…", "Reconnecting…")}><WifiOff size={18} color="var(--warning)" /></span>
            : <span className="btn round glass" title={stale ? L("آخر موقع معروف", "Last known location") : L("مباشر", "Live")}><Radio size={18} color={stale ? "var(--warning)" : "var(--success)"} className={stale ? "" : "pulse"} /></span>)
            : <span style={{ width: 46 }} />}
        </div>
      </div>

      <div className="track-sheet stack">
        <div className="grab" />
        <div className="status-card rise">
          <Ring value={ringValue} size={92} stroke={9} color={order.status === "cancelled" ? "var(--danger)" : "var(--sun-500)"}>
            {movingLive ? <><b className="num" style={{ fontSize: 17 }}>{mins(live!.eta_seconds ?? order.eta_seconds)}</b><small>{L("للوصول", "to arrive")}</small></>
              : <b className="num" style={{ fontSize: 18 }}>{Math.round(ringValue * 100)}%</b>}
          </Ring>
          <div className="grow">
            <div className="xs muted ellipsis">{pick(order, "service_name")} • {order.vehicle_snapshot?.make} {order.vehicle_snapshot?.model}</div>
            <h2 style={{ marginTop: 4, fontSize: 21 }}>{statusLabel(order.status)}</h2>
            {movingLive && <div className="row" style={{ marginTop: 6, gap: 8 }}><span className="chip-s tone-sky num" style={{ padding: "3px 10px", fontSize: 12 }}>{km(live!.distance_m ?? order.distance_m)}</span>
              {stale && <span className="stale-note">{L(`آخر موقع ${ago(live!.at, now)}`, `Last seen ${ago(live!.at, now)}`)}</span>}</div>}
            {tracking && !live && <p className="xs muted" style={{ marginTop: 4 }}>{L("بانتظار موقع الكابتن", "Waiting for captain GPS")}</p>}
            {order.status === "searching" && <p className="muted small" style={{ marginTop: 4 }}><Search size={14} style={{ verticalAlign: -2 }} /> {L("نرسل طلبك لأقرب كابتن متاح الآن…", "Offering your order to the nearest available captain…")}</p>}
            {order.status === "no_captain" && <p className="muted small" style={{ marginTop: 4 }}>{L("جميع الكباتن القريبين مشغولون حالياً. أعد المحاولة بعد قليل أو ألغِ الطلب واسترد المبلغ فوراً.", "All nearby captains are busy. Try again shortly or cancel for an instant refund.")}</p>}
          </div>
        </div>
        {order.status === "awaiting_payment" && <Button variant="primary" size="lg" block onClick={async () => {
          try { const r = await api.post(`/customer/orders/${id}/pay`, {}); location.href = r.checkoutUrl; } catch (e: any) { toast.error(e.message); } }}>{L("إكمال الدفع", "Complete payment")}</Button>}
        {order.status === "no_captain" && <Button variant="primary" size="lg" block icon={<RefreshCw size={18} />} onClick={async () => {
          try { setOrder(await api.post(`/customer/orders/${id}/retry`)); } catch (e: any) { toast.error(e.message); } }}>{L("إعادة البحث", "Search again")}</Button>}

        {order.captain_id && (
          <div className="card row">
            <Avatar src={order.captain_photo} name={order.captain_name || L("كابتن", "Captain")} size="lg" />
            <div className="grow">
              <div className="bold">{order.captain_name || L("كابتن مركار", "Markar captain")}</div>
              <div className="row small muted" style={{ gap: 6 }}>{Number(order.captain_rating_count) > 0 ? <><Stars value={Number(order.captain_rating)} size={13} /><span className="num">{Number(order.captain_rating).toFixed(1)}</span></> : <span className="badge info">{L("كابتن جديد", "New captain")}</span>}</div>
              {order.captain_vehicle?.plate && <div className="xs faint">{[order.captain_vehicle.make, order.captain_vehicle.model, order.captain_vehicle.plate].filter(Boolean).join(" • ")}</div>}
            </div>
            {order.captain_phone && tracking && <a className="btn primary icon" href={`tel:${order.captain_phone}`} aria-label={L("اتصال", "Call")}><Phone size={18} /></a>}
          </div>
        )}

        <div className="card">
          <div className="car-strip">
            <div className="grow">
              <div className="bold">{order.vehicle_snapshot?.make} {order.vehicle_snapshot?.model}</div>
              <div className="xs muted">{[order.vehicle_snapshot?.color, order.vehicle_snapshot?.plate].filter(Boolean).join(" • ") || pick(order, "service_name")}</div>
            </div>
            <Car size={30} color="var(--ink-900)" />
          </div>
          {order.status === "cancelled" ? <div className="row" style={{ marginTop: 14 }}><X size={18} color="var(--danger)" /><span>{L("أُلغي الطلب", "Cancelled")}{order.cancel_reason ? ` — ${order.cancel_reason}` : ""}</span></div> : (
            <HSteps status={order.status} near={movingLive && order.status === "en_route" && ((live!.eta_seconds ?? Infinity) <= 300 || (live!.distance_m ?? Infinity) <= 800)} />
          )}
          {order.status !== "cancelled" && (
            <details style={{ marginTop: 10 }}>
              <summary className="small link" style={{ cursor: "pointer", listStyle: "none" }}>{L("تفاصيل المراحل والأوقات", "Step details & times")}</summary>
              <div className="timeline" style={{ marginTop: 12 }}>
                {CUSTOMER_STEPS.map((s, i) => (
                  <div key={s} className={`tl-step ${i < stepIdx || order.status === "closed" ? "done" : i === stepIdx ? "now" : ""}`}>
                    <div className="tl-dot">{(i < stepIdx || order.status === "closed") && <Check size={12} strokeWidth={3} />}</div>
                    <div className="tl-text grow row between"><span className="small">{statusLabel(s)}</span><span className="xs faint">{eventAt(s) ? time(eventAt(s)) : ""}</span></div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        <div className="card">
          <div className="price-row"><span className="muted">{L("الخدمة", "Service")}</span><b>{pick(order, "service_name")}</b></div>
          <div className="price-row"><span className="muted">{L("السيارة", "Car")}</span><span>{order.vehicle_snapshot.make} {order.vehicle_snapshot.model}</span></div>
          <div className="price-row"><span className="muted">{L("طريقة الدفع", "Payment")}</span><span>{paymentLabel(order.payment_method)}</span></div>
          {order.items.map((i: any) => <div key={i.serviceId} className="price-row"><span className="muted">{pick(i, "name")}</span><span className="num">{money(i.price)}</span></div>)}
          {order.subtotal - order.total > 0 && <div className="price-row discount"><span>{L("الخصومات", "Discounts")}</span><span className="num">−{money(order.subtotal - order.total)}</span></div>}
          <div className="price-row total"><span>{L("الإجمالي", "Total")}</span><span className="num">{money(order.total)}</span></div>
          {order.refunded_amount > 0 && <div className="price-row discount"><span>{L("مسترد إلى المحفظة", "Refunded to wallet")}</span><span className="num">{money(order.refunded_amount)}</span></div>}
        </div>

        {order.status === "closed" && (order.rated_at ? (
          <div className="card row"><Star size={18} color="var(--gold)" /><span className="small grow">{L("قيّمت هذا الطلب", "You rated this order")}</span><Stars value={order.rating} /></div>
        ) : <Button variant="primary" block icon={<Star size={18} />} onClick={() => setRateOpen(true)}>{L("قيّم الخدمة", "Rate the service")}</Button>)}

        <div className="row">
          {cancellable && <Button className="grow" variant="soft-danger" onClick={async () => {
            const ok = await confirm.ask({ title: L("إلغاء الطلب؟", "Cancel order?"), danger: true, confirm: L("نعم، ألغِ الطلب", "Yes, cancel"),
              text: order.payment_status === "paid" && order.total > 0 ? L("سيعود المبلغ المدفوع إلى محفظتك فوراً.", "The amount paid returns to your wallet instantly.") : undefined });
            if (!ok) return;
            try { setOrder(await api.post(`/customer/orders/${id}/cancel`, { reason: L("ألغاه الزبون", "Cancelled by customer") })); toast.success(L("تم إلغاء الطلب", "Order cancelled")); } catch (e: any) { toast.error(e.message); }
          }}>{L("إلغاء الطلب", "Cancel order")}</Button>}
          {!["cancelled"].includes(order.status) && <Button className="grow" variant="secondary" icon={<AlertTriangle size={16} />} onClick={() => setIssueOpen(true)}>{L("الإبلاغ عن مشكلة", "Report a problem")}</Button>}
        </div>
        <Button variant="ghost" block onClick={() => nav("/")}>{L("العودة للرئيسية", "Back to home")}</Button>
      </div>

      <RateSheet open={rateOpen} onClose={() => setRateOpen(false)} order={order} onDone={() => { setRateOpen(false); void load(); }} />
      <IssueSheet open={issueOpen} onClose={() => setIssueOpen(false)} orderId={order.id} />
      {confirm.node}
    </div>
  );
}

const ORDER_RANK: Record<string, number> = { awaiting_payment: 0, received: 0, searching: 0, no_captain: 0, accepted: 1, en_route: 2, arrived: 3, washing: 4, completed: 5, closed: 5 };

/** Horizontal tracker: confirmed → on the way → almost there → arrived → washed. "Almost there" lights up from live GPS (≤5 min or ≤800 m). */
function HSteps({ status, near }: { status: string; near: boolean }) {
  const r = ORDER_RANK[status] ?? 0;
  const steps: { label: string; icon: React.ReactNode; done: boolean; now: boolean }[] = [
    { label: L("تم تأكيد الطلب", "Confirmed"), icon: <CheckCircle2 size={19} />, done: r >= 1, now: r === 0 },
    { label: L("في الطريق", "On the way"), icon: <Car size={19} />, done: r >= 3 || (r === 2 && near), now: r === 2 && !near },
    { label: L("قريباً عندك", "Almost there"), icon: <MapPin size={19} />, done: r >= 3, now: r === 2 && near },
    { label: L("وصل", "Arrived"), icon: <HomeIcon size={19} />, done: r >= 4, now: r === 3 },
    { label: L("تم الغسيل", "Washed"), icon: <Sparkles size={19} />, done: r >= 5, now: r === 4 },
  ];
  return (
    <div className="hsteps" role="list">
      {steps.map((s, i) => <div key={i} role="listitem" className={`hstep ${s.done ? "done" : s.now ? "now" : ""}`}><span className="b">{s.done ? <Check size={18} strokeWidth={3} /> : s.icon}</span><span>{s.label}</span></div>)}
    </div>
  );
}

function RateSheet({ open, onClose, order, onDone }: any) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Sheet open={open} onClose={onClose} title={L("كيف كانت غسلتك؟", "How was your wash?")}>
      <div className="stack center">
        <div style={{ display: "flex", justifyContent: "center" }}><Avatar src={order?.captain_photo} name={order?.captain_name || L("كابتن", "Captain")} size="lg" /></div>
        <div className="muted small" style={{ marginTop: -6 }}>{L(`قيّم الكابتن ${order?.captain_name ?? ""}`, `Rate captain ${order?.captain_name ?? ""}`)}</div>
        <div style={{ display: "flex", justifyContent: "center" }}><StarInput value={rating} onChange={setRating} /></div>
        <Field><textarea className="input" placeholder={L("أخبرنا بالمزيد (اختياري)", "Tell us more (optional)")} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
        <Button variant="primary" size="lg" block loading={busy} onClick={async () => {
          setBusy(true);
          try { await api.post(`/customer/orders/${order.id}/rate`, { rating, comment: comment || null }); toast.success(L("شكراً لتقييمك 💚", "Thanks for your rating 💚")); onDone(); }
          catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("إرسال التقييم", "Submit")}</Button>
      </div>
    </Sheet>
  );
}

function IssueSheet({ open, onClose, orderId }: any) {
  const [text, setText] = useState("");
  const toast = useToast();
  return (
    <Sheet open={open} onClose={onClose} title={L("الإبلاغ عن مشكلة", "Report a problem")}>
      <div className="stack">
        <textarea className="input" placeholder={L("صف المشكلة وسيتواصل معك فريق خدمة العملاء", "Describe the problem — our team will contact you")} value={text} onChange={(e) => setText(e.target.value)} />
        <Button variant="primary" block disabled={text.trim().length < 3} onClick={async () => {
          try { await api.post(`/customer/orders/${orderId}/issue`, { text }); toast.success(L("وصلنا بلاغك، سنتواصل معك قريباً", "We got it — we'll be in touch")); setText(""); onClose(); }
          catch (e: any) { toast.error(e.message); }
        }}>{L("إرسال", "Send")}</Button>
      </div>
    </Sheet>
  );
}
