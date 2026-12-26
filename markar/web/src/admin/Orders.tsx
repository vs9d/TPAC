import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarClock, RefreshCw, Search, UserCheck, Users } from "lucide-react";
import { localDay, slotLabel } from "../shared/when";
import { useLoad, useNow } from "../shared/hooks";
import { ago, dateTime, km, L, mins, money, num, pick, time } from "../shared/i18n";
import { MapView, type MapMarker } from "../shared/map";
import { useConnected, useSocketEvent } from "../shared/socket";
import { ledgerKind, paymentLabel, payStatusLabel, STATUS, statusLabel, StatusBadge } from "../shared/status";
import { Badge, Button, ErrorBox, Field, Sheet, Skeleton, SkeletonCards, Stars, useConfirm, useToast } from "../shared/ui";
import { api, sock, useAdmin } from "./ctx";
import { PageHead, Pager, Table } from "./kit";
import { AlertRow, alertReason } from "./alertLog";
import { ASSIGNABLE, AssignSheet } from "./AssignSheet";

const LIMIT = 30;
const CREDIT_SOURCE: Record<string, [string, string]> = { gift: ["هدية", "gift"], loyalty: ["نقاط الولاء", "loyalty points"], stamps: ["بطاقة الغسلات", "stamp card"],
  wheel: ["عجلة الحظ", "wheel"], package: ["باقة", "package"], admin: ["من الإدارة", "from staff"] };
const CASHBACK: Record<string, [string, string]> = { pending: ["بعد الغسلة", "after the wash"], ready: ["ينتظر تأكيدك", "awaiting your approval"], approved: ["انضاف", "paid"], rejected: ["مرفوض", "rejected"], cancelled: ["ملغي", "cancelled"] };
const offOf = (o: any) => o.promo_discount + o.tier_discount + o.points_discount + (o.company_discount ?? 0);
const hasPerk = (o: any) => offOf(o) > 0 || o.cashback_amount > 0 || ["wallet", "credit", "subscription"].includes(o.payment_method);
/** Discount, cashback, balance or a free wash: seen at a glance on the order. */
function Perks({ o }: { o: any }) {
  const src = CREDIT_SOURCE[o.credit_source];
  return <div className="row wrap" style={{ gap: 4 }}>
    {offOf(o) > 0 && <Badge tone="danger">🏷️ {L("خصم", "Discount")} <span className="num">{money(offOf(o))}</span>{o.promo_discount > 0 && o.promo_code ? <span className="ltr">{o.promo_code}</span> : null}</Badge>}
    {o.cashback_amount > 0 && <Badge tone="success">💸 {L("كاش باك", "Cashback")} <span className="num">{money(o.cashback_amount)}</span></Badge>}
    {o.payment_method === "wallet" && <Badge tone="info">👛 {L("من الرصيد", "Wallet balance")}</Badge>}
    {o.payment_method === "credit" && <Badge tone="gold">🎁 {L("غسلة مجانية", "Free wash")}{src ? ` (${L(src[0], src[1])})` : ""}</Badge>}
    {o.payment_method === "subscription" && <Badge tone="gold">🎫 {L("من الاشتراك", "Subscription")}</Badge>}
  </div>;
}
export function Orders() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const status = params.get("status") ?? "";
  const method = params.get("method") ?? "";
  const issue = params.get("issue") ?? "";
  const perk = params.get("perk") ?? "";
  const from = params.get("from") ?? "", to = params.get("to") ?? "";
  const offset = Number(params.get("offset") ?? 0);
  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset), ...(params.get("q") ? { q: params.get("q")! } : {}), ...(status ? { status } : {}),
    ...(method ? { method } : {}), ...(issue ? { issue } : {}), ...(perk ? { perk } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const { data, error, loading, reload } = useLoad<{ items: any[]; total: number }>(api, `/admin/orders?${qs}`, [qs]);
  const nav = useNavigate();
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); p.delete("offset"); setParams(p); };
  const [stale, setStale] = useState(false);
  const { can } = useAdmin();
  const [assign, setAssign] = useState<string | null>(null);
  useSocketEvent(sock, "admin:order", () => setStale(true));
  useEffect(() => { if (!stale) return; const t = setTimeout(() => { setStale(false); void reload(); }, 1500); return () => clearTimeout(t); }, [stale]);

  return (
    <>
      <PageHead title={L("الطلبات", "Orders")} sub={data ? L(`${num(data.total)} طلب`, `${num(data.total)} orders`) : undefined} />
      <div className="toolbar">
        <form onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }} className="input-group" style={{ minWidth: 260, flex: 1 }}>
          <span className="addon"><Search size={16} /></span><input className="input" placeholder={L("رقم الطلب، اسم أو هاتف الزبون أو الكابتن", "Order no, customer or captain name/phone")} value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <select className="input" value={status} onChange={(e) => set("status", e.target.value)}>
          <option value="">{L("كل الحالات", "All statuses")}</option>
          <option value="received,searching,no_captain,awaiting_payment">{L("بانتظار كابتن", "Waiting")}</option>
          <option value="accepted,en_route,arrived,washing">{L("قيد التنفيذ", "In progress")}</option>
          {Object.keys(STATUS).map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <select className="input" value={method} onChange={(e) => set("method", e.target.value)}>
          <option value="">{L("كل طرق الدفع", "All payments")}</option>
          {["cash", "wallet", "gateway", "subscription", "credit"].map((m) => <option key={m} value={m}>{paymentLabel(m)}</option>)}
        </select>
        <select className="input" value={perk} onChange={(e) => set("perk", e.target.value)}>
          <option value="">{L("الخصم والرصيد", "Discounts & balance")}</option>
          <option value="any">{L("كل المميزة", "All of these")}</option>
          <option value="discount">🏷️ {L("بخصم", "Discount")}</option>
          <option value="cashback">💸 {L("كاش باك", "Cashback")}</option>
          <option value="balance">👛 {L("من الرصيد", "Wallet balance")}</option>
          <option value="free">🎁 {L("مجانية أو اشتراك", "Free or subscription")}</option>
        </select>
        <input className="input ltr" type="date" value={from} onChange={(e) => set("from", e.target.value)} title={L("من", "From")} />
        <input className="input ltr" type="date" value={to} onChange={(e) => set("to", e.target.value)} title={L("إلى", "To")} />
        <button className={`chip ${issue ? "on" : ""}`} onClick={() => set("issue", issue ? "" : "1")}><AlertTriangle size={14} /> {L("بلاغات", "Issues")}</button>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={6} h={44} /> : (
        <>
          <Table head={[L("الطلب", "Order"), L("الحالة", "Status"), L("الزبون", "Customer"), L("الكابتن", "Captain"), L("الخدمة", "Service"), L("الدفع", "Payment"), L("المبلغ", "Total"), L("الوقت", "Time")]} empty={!data?.items.length}>
            {data?.items.map((o) => (
              <tr key={o.id} className="tap" onClick={() => nav(`/orders/${o.id}`)}>
                <td className="num bold">{o.order_no} {o.issue_flag && <AlertTriangle size={14} color="var(--danger)" style={{ verticalAlign: -2 }} />}</td>
                <td><StatusBadge status={o.status} /></td>
                <td>{o.customer_name || "—"}<div className="xs faint ltr" style={{ textAlign: "start" }}>{o.customer_phone}</div></td>
                <td>{o.captain_name || (can("orders.manage") && ASSIGNABLE.includes(o.status) ? null : "—")}
                  {can("orders.manage") && ASSIGNABLE.includes(o.status) && <div style={o.captain_name ? { marginTop: 4 } : undefined}>
                    <Button size="sm" variant={o.captain_id ? "secondary" : "primary"} icon={<UserCheck size={14} />} onClick={(e: any) => { e.stopPropagation(); setAssign(o.id); }}>{o.captain_id ? L("تغيير", "Change") : L("توجيه لكابتن", "Assign")}</Button></div>}</td>
                <td>{o.service_name_ar}<div className="xs faint">{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}</div></td>
                <td>{paymentLabel(o.payment_method)}<div className="xs faint">{payStatusLabel(o.payment_status)}</div></td>
                <td><span className="num">{money(o.total)}</span>{offOf(o) > 0 && <> <s className="xs faint num">{money(o.subtotal)}</s></>}
                  {hasPerk(o) && <div style={{ marginTop: 4 }}><Perks o={o} /></div>}</td>
                <td className="xs">{dateTime(o.created_at)}</td>
              </tr>
            ))}
          </Table>
          {data && <Pager offset={offset} limit={LIMIT} total={data.total} onChange={(o) => { const p = new URLSearchParams(params); p.set("offset", String(o)); setParams(p); }} />}
        </>
      )}
      <AssignSheet orderId={assign} onClose={() => setAssign(null)} onDone={() => { setAssign(null); void reload(); }} />
    </>
  );
}

const ACTIVE = ["accepted", "en_route", "arrived", "washing"];
const OFFER_STATUS: Record<string, [string, string, string]> = { pending: ["بانتظار الرد", "Pending", "warning"], accepted: ["قبِل", "Accepted", "success"], declined: ["رفض", "Declined", "danger"],
  expired: ["لم يرد", "No response", ""], cancelled: ["أُلغي", "Cancelled", ""] };

/** Staff can move a booking right up to the captain's arrival. */
const MOVABLE = ["awaiting_payment", "scheduled", "searching", "no_captain", "accepted", "en_route"];
const clock = (d: Date) => ({ date: localDay(d), time: new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d) });
const instant = (r: { date: string; time: string }) => new Date(`${r.date}T${r.time}:00+03:00`);

export function OrderDetail() {
  const { id } = useParams();
  const { can } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const connected = useConnected(sock);
  const now = useNow(5000);
  const { data, error, reload, setData } = useLoad<any>(api, `/admin/orders/${id}`, [id]);
  const [live, setLive] = useState<any>(null);
  const [refund, setRefund] = useState(false);
  const [reassign, setReassign] = useState(false);
  const [helperPick, setHelperPick] = useState(false);
  const [resched, setResched] = useState<{ date: string; time: string } | null>(null);

  useEffect(() => { if (!connected) return; const s = sock.get(); s?.emit("order:watch", id); return () => { s?.emit("order:unwatch", id); }; }, [connected, id]);
  useSocketEvent(sock, "admin:order", (o: any) => { if (o.id === id) void reload(); });
  useSocketEvent(sock, "captain:location", (p: any) => { if (p.order_id === id) { setLive(p); setData((d: any) => d ? { ...d, trail: [...d.trail, { lat: p.lat, lng: p.lng }] } : d); } });

  const o = data?.order;
  const capPos = live ?? (o?.captain_lat != null ? { lat: o.captain_lat, lng: o.captain_lng, heading: o.captain_heading, at: o.captain_location_at, eta_seconds: o.eta_seconds, distance_m: o.distance_m } : null);
  const stale = capPos && now - new Date(capPos.at).getTime() > 60000;
  const markers = useMemo<MapMarker[]>(() => {
    if (!o) return [];
    const m: MapMarker[] = [{ id: "c", kind: "customer", lat: o.lat, lng: o.lng }];
    if (capPos && ACTIVE.includes(o.status)) m.push({ id: "k", kind: "captain", lat: capPos.lat, lng: capPos.lng, heading: capPos.heading, state: stale ? "stale" : "busy" });
    return m;
  }, [o?.lat, o?.status, capPos?.lat, capPos?.lng, stale]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!o) return <SkeletonCards n={3} h={140} />;
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); void reload(); } catch (e: any) { toast.error(e.message); } };
  const cancellable = !["closed", "cancelled", "completed"].includes(o.status);
  const refundable = o.total - o.refunded_amount > 0 && ["closed", "cancelled", "completed"].includes(o.status) && o.payment_status === "paid";

  return (
    <div className="stack">
      <PageHead title={`${L("طلب", "Order")} ${o.order_no}`} sub={<><StatusBadge status={o.status} /> <span className="muted">• {dateTime(o.created_at)}</span>{hasPerk(o) && <div style={{ marginTop: 6 }}><Perks o={o} /></div>}</>}
        actions={<>
          {can("orders.manage") && ["searching", "no_captain", "received"].includes(o.status) && <Button size="sm" variant="secondary" icon={<RefreshCw size={14} />} onClick={() => act(() => api.post(`/admin/orders/${id}/retry`), L("أُعيد البحث", "Search restarted"))}>{L("إعادة البحث", "Retry search")}</Button>}
          {can("orders.manage") && ASSIGNABLE.includes(o.status) && <Button size="sm" variant={o.captain_id ? "secondary" : "primary"} icon={<UserCheck size={14} />} onClick={() => setReassign(true)}>{o.captain_id ? L("تغيير الكابتن", "Change captain") : L("توجيه لكابتن", "Send to a captain")}</Button>}
          {can("orders.manage") && o.scheduled_at && MOVABLE.includes(o.status) && <Button size="sm" variant="secondary" icon={<CalendarClock size={14} />}
            onClick={() => setResched(clock(new Date(o.scheduled_at)))}>{L("تغيير الموعد", "Reschedule")}</Button>}
          {can("orders.manage") && o.issue_flag && <Button size="sm" variant="secondary" onClick={() => act(() => api.post(`/admin/orders/${id}/resolve-issue`, { note: "resolved" }), L("أُغلق البلاغ", "Issue resolved"))}>{L("إغلاق البلاغ", "Resolve issue")}</Button>}
          {can("orders.refund") && refundable && <Button size="sm" variant="secondary" onClick={() => setRefund(true)}>{L("استرداد", "Refund")}</Button>}
          {can("orders.manage") && cancellable && <Button size="sm" variant="soft-danger" onClick={async () => {
            const r = await confirm.ask({ title: L("إلغاء الطلب؟", "Cancel order?"), reason: true, danger: true, text: L("سيُعاد أي مبلغ مدفوع للزبون تلقائياً ويُبلَّغ الكابتن.", "Any paid amount is refunded automatically and the captain is notified.") });
            if (r) await act(() => api.post(`/admin/orders/${id}/cancel`, { reason: r }), L("أُلغي الطلب", "Order cancelled"));
          }}>{L("إلغاء الطلب", "Cancel")}</Button>}
        </>} />
      {o.scheduled_at && <div className="card row" style={{ background: "var(--sun-50, #fff8d6)" }}><CalendarClock size={18} /><span className="small"><b>{L("موعد محجوز", "Booked for")}:</b> {slotLabel(o.scheduled_at)}{o.duration_min ? ` • ${L(`${o.duration_min} دقيقة`, `${o.duration_min} min`)}` : ""}</span></div>}
      {data.photos?.length > 0 && <div className="card">
        <h3 style={{ marginBottom: 10 }}>{L("صور السيارة", "Car photos")}</h3>
        <div className="photo-strip">{data.photos.map((p: any) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="ph" style={{ width: 120, height: 120 }}><img src={p.url} alt="" /><span>{p.kind === "before" ? L("قبل", "Before") : L("بعد", "After")}</span></a>)}</div>
      </div>}
      {data.messages?.length > 0 && <div className="card">
        <h3 style={{ marginBottom: 10 }}>{L("المحادثة بين الزبون والكابتن", "Customer ↔ captain chat")} <span className="xs muted num">({num(data.messages.length)})</span></h3>
        <div className="chat-list" style={{ maxHeight: 420 }}>
          {data.messages.map((m: any) => (
            <div key={m.id} className={`bubble ${m.sender_type === "captain" ? "theirs" : "mine"} k-${m.kind}`}>
              <div className="xs bold" style={{ opacity: .7 }}>{m.sender_type === "captain" ? L("الكابتن", "Captain") : L("الزبون", "Customer")}
                {m.reported_at && <span className="admin-reported">{L("مُبلّغ عنها", "Reported")}{m.report_reason ? ` · ${({ abuse: L("إساءة", "abuse"), inappropriate: L("غير لائق", "inappropriate"), spam: L("مزعجة", "spam"), other: L("أخرى", "other") } as Record<string, string>)[m.report_reason] ?? m.report_reason}` : ""}</span>}
              </div>
              {m.kind === "photo" && m.url && <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt="" /></a>}
              {m.kind === "location" && <a className="chat-loc" href={`https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lng}`} target="_blank" rel="noreferrer">📍 {L("موقع", "Location")}</a>}
              {(m.kind === "text" || m.kind === "quick") && <div className="chat-text">{m.body}</div>}
              <div className="chat-meta xs">{dateTime(m.created_at)}{m.read_at ? ` • ${L("مقروءة", "read")}` : ""}</div>
            </div>
          ))}
        </div>
      </div>}
      <Sheet open={!!resched} onClose={() => setResched(null)} title={L("تغيير موعد الحجز", "Reschedule booking")}>
        {resched && <div className="stack">
          <div className="xs muted">{L("الموعد الحالي", "Now booked for")}: <b>{slotLabel(o.scheduled_at)}</b></div>
          <div className="chips" style={{ flexWrap: "wrap" }}>
            {([[-30, "تقديم 30 دقيقة", "30 min earlier"], [15, "تأخير 15 دقيقة", "15 min later"], [30, "تأخير 30 دقيقة", "30 min later"], [60, "تأخير ساعة", "1 hour later"]] as const).map(([m, ar, en]) => {
              const to = new Date(new Date(o.scheduled_at).getTime() + m * 60000);
              return <button key={m} type="button" className={`chip ${instant(resched).getTime() === to.getTime() ? "on" : ""}`} disabled={to.getTime() < now} onClick={() => setResched(clock(to))}>{L(ar, en)}</button>;
            })}
          </div>
          <div className="grid-2">
            <Field label={L("اليوم", "Day")}><input className="input ltr" type="date" value={resched.date} onChange={(e) => setResched({ ...resched, date: e.target.value })} /></Field>
            <Field label={L("الساعة", "Time")}><input className="input ltr" type="time" value={resched.time} onChange={(e) => setResched({ ...resched, time: e.target.value })} /></Field>
          </div>
          <div className="xs muted">{L("تگدر تغيّره لأي وقت جاي، حتى قبل الموعد بدقايق ولحد ما يوصل الكابتن. يبقى نفس الكابتن إذا فارغ، وإلا نختار كابتن فارغ. يوصل إشعار للزبون والكابتن.", "Any coming time works, even minutes before the booking and until the captain arrives. The same captain is kept if free, otherwise a free one is chosen. Customer and captain are notified.")}</div>
          <Button variant="primary" disabled={!resched.date || !resched.time || instant(resched).getTime() === new Date(o.scheduled_at).getTime()} onClick={async () => {
            try {
              const r: any = await api.post(`/admin/orders/${id}/reschedule`, { scheduledAt: `${resched.date}T${resched.time}:00+03:00` });
              toast.success(r.captain_id !== o.captain_id && r.captain_name ? L(`تغيّر الموعد، والكابتن صار ${r.captain_name}`, `Rescheduled, now with ${r.captain_name}`) : L("تغيّر الموعد", "Rescheduled"));
              setResched(null); void reload();
            } catch (e: any) { toast.error(e.message); }
          }}>{L("حفظ الموعد", "Save")}</Button>
        </div>}
      </Sheet>
      {o.issue_flag && <div className="card row" style={{ background: "var(--danger-bg)", color: "var(--danger)" }}><AlertTriangle size={18} /><span className="small bold">{o.issue_flag}</span></div>}

      <div className="grid-2" style={{ alignItems: "start" }}>
        <div className="stack">
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ height: 320 }}>
              <MapView center={{ lat: o.lat, lng: o.lng }} zoom={14} markers={markers} fit fitKey={`${o.status}`}
                lines={data.trail.length > 1 ? [{ id: "t", points: data.trail.map((p: any) => [p.lat, p.lng]), color: "#05a4b5", weight: 4 }] : []} />
            </div>
            {ACTIVE.includes(o.status) && <div className="row between small" style={{ padding: "10px 14px" }}>
              {capPos ? (stale ? <span className="stale-note">{L(`آخر موقع معروف ${ago(capPos.at, now)}`, `Last known ${ago(capPos.at, now)}`)}</span> : <span className="live-note"><span className="pulse">●</span>{L("مباشر", "Live")}</span>) : <span className="stale-note">{L("لا يوجد موقع للكابتن", "No captain position")}</span>}
              {["accepted", "en_route"].includes(o.status) && capPos && <span><b className="num">{mins(capPos.eta_seconds)}</b> • <span className="num">{km(capPos.distance_m)}</span></span>}
            </div>}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>{L("سجل الأحداث", "Event log")}</h3>
            <div className="list">{data.events.map((e: any) => (
              <div key={e.id} className="list-row" style={{ padding: "8px 0" }}>
                <span className="xs faint num" style={{ width: 54 }}>{time(e.created_at)}</span>
                <div className="grow"><div className="small bold">{STATUS[e.status] ? statusLabel(e.status) : eventLabel(e.status)}</div>{e.note && <div className="xs muted">{e.note}</div>}
                  {e.status === "rescheduled" && e.data?.to && <div className="xs muted">{slotLabel(e.data.from)} ← {slotLabel(e.data.to)}</div>}</div>
                <Badge>{actorLabel(e.actor_type)}</Badge>
              </div>))}</div>
          </div>
          {data.alerts && <div className="card">
            <h3 style={{ marginBottom: 10 }}>{L("إشعارات الإدارة", "Staff alerts")}</h3>
            {data.alerts.items.length ? <div className="list">{data.alerts.items.map((a: any) => <AlertRow key={a.id} a={a} />)}</div>
              : <p className="small muted">{data.alerts.now
                ? L(`ماكو سجل لهذا الطلب. وحسب الإعدادات هسه، إشعاره ما يروح لتيليكرام: ${alertReason(data.alerts.now)}`, `No record for this order. With today's settings its alert wouldn't go to Telegram: ${alertReason(data.alerts.now)}`)
                : L("ماكو سجل لهذا الطلب (انطلب قبل ما يبدي السجل). الإعدادات هسه صحيحة، وإشعار الطلبات الجديدة يروح لتيليكرام.", "No record for this order (placed before the log started). Settings are fine now: new orders go to Telegram.")}</p>}
          </div>}
        </div>
        <div className="stack">
          <div className="card">
            <dl className="kv">
              <dt>{L("الزبون", "Customer")}</dt><dd><Link className="link" to={`/customers/${o.user_id}`}>{o.customer_name || "—"}</Link> <span className="ltr xs muted">{o.customer_phone}</span></dd>
              <dt>{L("الكابتن", "Captain")}</dt><dd>{o.captain_id ? <><Link className="link" to={`/captains/${o.captain_id}`}>{o.captain_name}</Link> <span className="ltr xs muted">{o.captain_phone}</span></> : "—"}</dd>
              {o.captains_needed === 2 && <><dt>{L("الكابتن الثاني", "Second captain")}</dt><dd>
                {o.helper_id ? <><Link className="link" to={`/captains/${o.helper_id}`}>{o.helper_name}</Link> <span className="ltr xs muted">{o.helper_phone}</span>
                  {!o.helper_joined_at && <Badge>{L("محجوز للموعد", "Booked")}</Badge>}</> : <Badge tone="warning">{L("بانتظار كابتن ثاني", "Waiting for a second captain")}</Badge>}
                {can("orders.manage") && ["scheduled", "accepted", "en_route", "arrived"].includes(o.status) && <div className="row wrap" style={{ marginTop: 6, gap: 6 }}>
                  <Button size="sm" variant="secondary" onClick={() => setHelperPick(true)}>{o.helper_id ? L("تغيير الكابتن الثاني", "Change") : L("تعيين كابتن ثاني", "Assign")}</Button>
                  <Button size="sm" variant="soft-danger" onClick={async () => {
                    const ok = await confirm.ask({ title: L("إكمال بكابتن واحد؟", "Go ahead with one captain?"), danger: true,
                      text: L(`ينشال مبلغ الكابتن الثاني (${money(o.extra_captain_fee)}) من الطلب، وإذا كان مدفوع يرجع لمحفظة الزبون.`, `The second-captain fee (${money(o.extra_captain_fee)}) comes off the order and is refunded if paid.`) });
                    if (ok) await act(() => api.post(`/admin/orders/${id}/solo`), L("صار الطلب بكابتن واحد", "Now one captain"));
                  }}>{L("بدون كابتن ثاني", "No second captain")}</Button>
                </div>}
              </dd></>}
              {o.helper_earning > 0 && <><dt>{L("حصة الكابتن الثاني", "Second captain's share")}</dt><dd className="num">{money(o.helper_earning)}</dd></>}
              <dt>{L("السيارة", "Car")}</dt><dd>{o.vehicle_snapshot.make} {o.vehicle_snapshot.model} {o.vehicle_snapshot.year ?? ""} • {o.vehicle_type_ar}{o.vehicle_snapshot.plate ? ` • ${o.vehicle_snapshot.plate}` : ""}</dd>
              <dt>{L("العنوان", "Address")}</dt><dd>{o.address_text || "—"}{o.zone_name_ar ? ` • ${o.zone_name_ar}` : ""}</dd>
              <dt>{L("ملاحظات", "Notes")}</dt><dd>{o.notes || "—"}</dd>
              <dt>{L("الدفع", "Payment")}</dt><dd>{paymentLabel(o.payment_method)} • {payStatusLabel(o.payment_status)}{o.gateway ? ` • ${o.gateway}` : ""}</dd>
              <dt>{L("محاولات الإسناد", "Dispatch")}</dt><dd className="num">{o.dispatch_attempts} ({L("جولة", "round")} {o.dispatch_round})</dd>
              {o.rating && <><dt>{L("التقييم", "Rating")}</dt><dd><Stars value={o.rating} /> {o.rating_comment}</dd></>}
              {o.cancel_reason && <><dt>{L("سبب الإلغاء", "Cancel reason")}</dt><dd>{o.cancel_reason}</dd></>}
            </dl>
          </div>
          {data.family && <div className="card stack-sm">
            <div className="row between"><h3 className="row" style={{ gap: 6 }}><Users size={18} />{L("طلب عائلة", "Family order")}</h3>
              <span className="xs muted">{L(`${data.family.length} سيارات • ${new Set(data.family.map((f: any) => f.group_lane)).size} كباتن`, `${data.family.length} cars • ${new Set(data.family.map((f: any) => f.group_lane)).size} captains`)}</span></div>
            {data.family.map((f: any) => (
              <Link key={f.id} to={`/orders/${f.id}`} className="row" style={{ gap: 8, padding: "6px 8px", borderRadius: 12, background: f.id === o.id ? "var(--sky-50, #eef7fb)" : undefined }}>
                <span className="chip-s tone-sky xs" style={{ padding: "2px 8px" }}>{L(`كابتن ${f.group_lane} • ${f.group_seq}`, `Captain ${f.group_lane} • ${f.group_seq}`)}</span>
                <span className="grow small">{f.vehicle_snapshot?.make} {f.vehicle_snapshot?.model} <span className="xs muted num">{f.order_no}</span>
                  {f.captain_name && <span className="xs muted"> • {f.captain_name}</span>}</span>
                {f.status === "received" ? <Badge>{L("بالدور", "Queued")}</Badge> : <StatusBadge status={f.status} />}
              </Link>))}
          </div>}
          <div className="card">
            {o.items.map((i: any) => <div key={`${i.kind}-${i.serviceId}`} className="price-row"><span>{pick(i, "name")}</span><span className="num">{money(i.price)}</span></div>)}
            {o.promo_discount > 0 && <div className="price-row discount"><span>{L("كود خصم", "Promo")}{o.promo_code ? <> <b className="ltr">{o.promo_code}</b></> : null}</span><span className="num">−{money(o.promo_discount)}</span></div>}
            {o.tier_discount > 0 && <div className="price-row discount"><span>{L("خصم المستوى", "Tier discount")}</span><span className="num">−{money(o.tier_discount)}</span></div>}
            {o.points_discount > 0 && <div className="price-row discount"><span>{L("نقاط", "Points")}</span><span className="num">−{money(o.points_discount)}</span></div>}
            {o.company_discount > 0 && <div className="price-row discount"><span>{L("خصم الشركة", "Company discount")}</span><span className="num">−{money(o.company_discount)}</span></div>}
            <div className="price-row total"><span>{L("الإجمالي", "Total")}</span><span className="num">{money(o.total)}</span></div>
            {o.cashback_amount > 0 && <div className="price-row"><span>💸 {L("كاش باك", "Cashback")}{o.promo_code ? <> <b className="ltr">{o.promo_code}</b></> : null} <span className="xs muted">({L(...(CASHBACK[o.cashback_status] ?? [o.cashback_status, o.cashback_status]))})</span></span><span className="num">{money(o.cashback_amount)}</span></div>}
            {o.refunded_amount > 0 && <div className="price-row discount"><span>{L("مسترد", "Refunded")}</span><span className="num">{money(o.refunded_amount)}</span></div>}
            {o.commission != null && <><div className="price-row"><span className="muted">{L("عمولة الشركة", "Commission")}</span><span className="num">{money(o.commission)}</span></div>
              <div className="price-row"><span className="muted">{L("ربح الكابتن", "Captain earning")}</span><span className="num">{money(o.captain_earning)}</span></div></>}
          </div>
          <div className="card">
            <h3 style={{ marginBottom: 8 }}>{L("عروض الإسناد", "Dispatch offers")}</h3>
            {!data.offers.length ? <div className="small muted">—</div> : <div className="list">{data.offers.map((f: any) => {
              const st = OFFER_STATUS[f.status] ?? [f.status, f.status, ""];
              return <div key={f.id} className="list-row" style={{ padding: "8px 0" }}><span className="grow small">{f.captain_name}<span className="xs faint"> • {L("جولة", "round")} {f.round} • {km(f.distance_m)} • {mins(f.eta_seconds)}</span></span>
                <Badge tone={st[2]}>{L(st[0], st[1])}</Badge><span className="xs faint">{time(f.created_at)}</span></div>;
            })}</div>}
          </div>
          {data.ledger.length > 0 && <div className="card">
            <h3 style={{ marginBottom: 8 }}>{L("القيود المالية", "Ledger entries")}</h3>
            {data.ledger.map((t: any) => <div key={t.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
              <div className="row between small"><b>{ledgerKind(t.kind)}</b><span className="xs faint">{dateTime(t.created_at)}</span></div>
              {t.entries.map((e: any, i: number) => <div key={i} className="row between xs"><span className="muted">{e.owner_type} • {e.kind}</span><span className="num" style={{ color: e.amount > 0 ? "var(--success)" : "var(--danger)" }}>{e.amount > 0 ? "+" : ""}{num(e.amount)}</span></div>)}
            </div>)}
          </div>}
        </div>
      </div>
      <RefundSheet open={refund} onClose={() => setRefund(false)} order={o} onDone={() => { setRefund(false); void reload(); }} />
      <AssignSheet orderId={reassign ? o.id : null} onClose={() => setReassign(false)} onDone={() => { setReassign(false); void reload(); }} />
      <HelperSheet open={helperPick} onClose={() => setHelperPick(false)} order={o} onDone={() => { setHelperPick(false); void reload(); }} />
      {confirm.node}
    </div>
  );
}

const EVENT: Record<string, [string, string]> = { offer_sent: ["أُرسل عرض لكابتن", "Offer sent"], offer_declined: ["رفض الكابتن", "Captain declined"], offer_expired: ["لم يرد الكابتن", "No response"],
  rescheduled: ["تغيّر الموعد", "Rescheduled"], rated: ["قيّم الزبون", "Rated"], issue: ["بلاغ مشكلة", "Issue reported"], refund: ["استرداد", "Refund"], reassigned: ["أُعيد الإسناد", "Reassigned"], paid: ["تم الدفع", "Paid"],
  payment_failed: ["فشل الدفع", "Payment failed"], search_restarted: ["إعادة البحث", "Search restarted"],
  helper_joined: ["انضم الكابتن الثاني", "Second captain joined"], helper_dropped: ["صار بكابتن واحد", "Went ahead with one captain"] };
const eventLabel = (s: string) => (EVENT[s] ? L(EVENT[s][0], EVENT[s][1]) : s);
const actorLabel = (a: string) => ({ customer: L("زبون", "Customer"), captain: L("كابتن", "Captain"), admin: L("إدارة", "Admin"), system: L("النظام", "System") } as Record<string, string>)[a] ?? a;

function RefundSheet({ open, onClose, order, onDone }: any) {
  const max = order.total - order.refunded_amount;
  const [amount, setAmount] = useState(max);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (open) { setAmount(max); setReason(""); } }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={L("استرداد مبلغ للزبون", "Refund customer")}>
      <div className="stack">
        <p className="small muted">{L("يُضاف المبلغ إلى محفظة الزبون بقيد محاسبي موثّق ولا يمكن تكراره.", "The amount goes to the customer's wallet as a recorded ledger entry.")}</p>
        <Field label={L("المبلغ", "Amount")} hint={L(`الحد الأقصى ${money(max)}`, `Max ${money(max)}`)}><input className="input ltr num" inputMode="numeric" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} /></Field>
        <Field label={L("السبب (إلزامي)", "Reason (required)")}><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Button variant="primary" loading={busy} disabled={amount <= 0 || amount > max || reason.trim().length < 3} onClick={async () => {
          setBusy(true);
          try { await api.post(`/admin/orders/${order.id}/refund`, { amount, reason }); toast.success(L("تم الاسترداد", "Refunded")); onDone(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("تنفيذ الاسترداد", "Refund")}</Button>
      </div>
    </Sheet>
  );
}

/** Pick the second captain of a VIP order (or put it back to inviting free captains). */
function HelperSheet({ open, onClose, order, onDone }: any) {
  const { data } = useLoad<any>(api, open ? "/admin/map" : null, [open]);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const free = (data?.captains ?? []).filter((c: any) => c.status === "active" && (order.status === "scheduled" || (c.is_online && !c.order_id)) && c.id !== order.captain_id && c.id !== order.helper_id);
  const pickIt = async (captainId: string | null) => {
    setBusy(captainId ?? "auto");
    try { await api.post(`/admin/orders/${order.id}/helper`, { captainId }); toast.success(L("تم", "Done")); onDone(); } catch (e: any) { toast.error(e.message); } finally { setBusy(null); }
  };
  return (
    <Sheet open={open} onClose={onClose} title={L("الكابتن الثاني", "Second captain")}>
      <div className="stack-sm" style={{ maxHeight: 380, overflowY: "auto" }}>
        <button className="tile" style={{ width: "100%" }} disabled={!!busy} onClick={() => pickIt(null)}><span className="grow" style={{ textAlign: "start" }}>
          <b>{L("تلقائي: إرسال طلب لكل الكباتن الفارغين", "Automatic: invite every free captain")}</b><div className="xs muted">{L("أول واحد يقبل يصير الكابتن الثاني", "The first to accept joins")}</div></span></button>
        {free.map((c: any) => (
          <button key={c.id} className="tile" style={{ width: "100%" }} disabled={!!busy} onClick={() => pickIt(c.id)}>
            <span className="grow" style={{ textAlign: "start" }}><b>{c.name}</b><div className="xs muted">{c.is_online ? L("متصل", "Online") : L("غير متصل", "Offline")}</div></span>
            {busy === c.id && <span className="spin" />}
          </button>))}
        {data && !free.length && <div className="small muted">{L("ماكو كباتن فارغين الآن", "No free captains right now")}</div>}
      </div>
    </Sheet>
  );
}
