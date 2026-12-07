import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ReceiptText, RefreshCw } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, L, money, pick, time } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { Button, Empty, ErrorBox, SkeletonCards, Stars, Tabs } from "../shared/ui";
import { api, sock } from "./ctx";
import { setPlace } from "./Home";

export function Orders() {
  const [tab, setTab] = useState<"active" | "past">("active");
  const { data, loading, error, reload } = useLoad<any[]>(api, `/customer/orders?status=${tab}`, [tab]);
  const nav = useNavigate();
  useSocketEvent(sock, "order:update", () => void reload());

  return (
    <>
      <div className="topbar"><h1>{L("طلباتي", "My orders")}</h1></div>
      <main className="app-main">
        <Tabs value={tab} onChange={setTab} options={[{ value: "active", label: L("الجارية", "Active") }, { value: "past", label: L("السابقة", "Past") }]} />
        <div style={{ height: 14 }} />
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={4} /> : !data?.length ? (
          <Empty icon={<ReceiptText size={26} />} title={tab === "active" ? L("لا توجد طلبات جارية", "No active orders") : L("لا توجد طلبات سابقة", "No past orders")}
            action={<Button variant="primary" onClick={() => nav("/order")}>{L("اطلب غسلة", "Order a wash")}</Button>} />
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
