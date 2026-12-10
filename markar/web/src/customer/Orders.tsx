import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, ReceiptText, RefreshCw } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, L, money, pick, time } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { Button, Empty, ErrorBox, SkeletonCards, Stars, Tabs } from "../shared/ui";
import { api, sock } from "./ctx";
import { setPlace } from "./Home";
import { clock, countdown, dayName, dayNum, monthName } from "./Schedule";

export function Orders() {
  const [params, setParams] = useSearchParams();
  const initial = params.get("tab");
  const [tab, setTabState] = useState<"upcoming" | "active" | "past">(initial === "upcoming" || initial === "past" ? initial : "active");
  const setTab = (t: "upcoming" | "active" | "past") => { setTabState(t); setParams(t === "active" ? {} : { tab: t }, { replace: true }); };
  const { data, loading, error, reload } = useLoad<any[]>(api, `/customer/orders?status=${tab}`, [tab]);
  const nav = useNavigate();
  useSocketEvent(sock, "order:update", () => void reload());

  return (
    <>
      <div className="topbar"><h1>{L("طلباتي", "My orders")}</h1></div>
      <main className="app-main">
        <Tabs value={tab} onChange={setTab} options={[{ value: "upcoming", label: L("الحجوزات", "Bookings") }, { value: "active", label: L("الجارية", "Active") }, { value: "past", label: L("السابقة", "Past") }]} />
        <div style={{ height: 14 }} />
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={4} /> : !data?.length ? (
          <Empty icon={tab === "upcoming" ? <CalendarClock size={26} /> : <ReceiptText size={26} />}
            title={tab === "upcoming" ? L("لا توجد حجوزات قادمة", "No upcoming bookings") : tab === "active" ? L("لا توجد طلبات جارية", "No active orders") : L("لا توجد طلبات سابقة", "No past orders")}
            text={tab === "upcoming" ? L("احجز غسلتك مسبقاً في الوقت الذي يناسبك", "Book your wash ahead at a time that suits you") : undefined}
            action={<Button variant="primary" onClick={() => nav(tab === "upcoming" ? "/order?when=later" : "/order")}>{tab === "upcoming" ? L("احجز موعداً", "Book a time") : L("اطلب غسلة", "Order a wash")}</Button>} />
        ) : tab === "upcoming" ? (
          <div className="stack-sm">
            {data.map((o) => {
              const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(new Date(o.scheduled_at));
              return (
                <div key={o.id} className="card tap booking-card rise" onClick={() => nav(`/orders/${o.id}`)}>
                  <div className="date-tile"><span className="xs">{dayName(day)}</span><b className="num">{dayNum(day)}</b><span className="xs">{monthName(day)}</span></div>
                  <div className="grow">
                    <div className="row between"><b className="num" style={{ fontSize: 18 }}>{clock(o.scheduled_at)}</b><StatusBadge status={o.status} /></div>
                    <div className="bold small" style={{ marginTop: 2 }}>{pick(o, "service_name")}</div>
                    <div className="xs muted">{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}{o.captain_name ? ` • ${L("الكابتن", "Captain")} ${o.captain_name}` : ""}</div>
                    <div className="xs" style={{ color: "var(--aqua-600)", marginTop: 4 }}>{countdown(o.scheduled_at)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="stack-sm">
            {data.map((o) => (
              <div key={o.id} className="card tap" onClick={() => nav(`/orders/${o.id}`)}>
                <div className="row between"><span className="xs faint num">{o.order_no}</span><StatusBadge status={o.status} /></div>
                <div className="row between" style={{ marginTop: 8 }}>
                  <div className="grow">
                    <div className="bold">{pick(o, "service_name")}</div>
                    <div className="small muted">{o.vehicle_snapshot?.make} {o.vehicle_snapshot?.model}{o.captain_name ? ` • ${o.captain_name}` : ""}</div>
                    <div className="xs faint">{date(o.created_at)} • {time(o.created_at)}</div>
                  </div>
                  <div style={{ textAlign: "end" }}>
                    <div className="bold num">{money(o.total)}</div>
                    {o.rating ? <Stars value={o.rating} size={12} /> : null}
                  </div>
                </div>
                {tab === "past" && (
                  <div className="row" style={{ marginTop: 10, justifyContent: "flex-end" }}>
                    <Button size="sm" variant="secondary" icon={<RefreshCw size={14} />} onClick={(e) => {
                      e.stopPropagation();
                      setPlace({ lat: o.lat, lng: o.lng, title: o.address_text || L("موقع الطلب السابق", "Previous location"), addressText: o.address_text });
                      nav(`/order?vehicle=${o.vehicle_id}&service=${o.service_id}&addons=${o.addon_ids.join(",")}&step=payment`);
                    }}>{L("أعد الطلب", "Reorder")}</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
