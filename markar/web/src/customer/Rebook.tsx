import { useNavigate, useParams } from "react-router-dom";
import { CalendarClock, Car, MapPin, Sparkles, Zap } from "lucide-react";
import { ServiceArt } from "../shared/art";
import { useLoad } from "../shared/hooks";
import { L, pick } from "../shared/i18n";
import { Button, ErrorBox, Skeleton } from "../shared/ui";
import { api, instantOff, useData } from "./ctx";
import { setPlace } from "./Home";
import { Page } from "./Shell";

/** One-tap rebook of a past wash (from the smart reminder or the home card): same car, service and place. */
export function Rebook() {
  const { id } = useParams();
  const nav = useNavigate();
  const { config } = useData();
  const { data, error, reload } = useLoad<any>(api, `/customer/rebook/${id}`);
  const booking = !!config?.booking?.enabled;
  const nowOff = instantOff(config);

  const go = (later: boolean) => {
    if (!data) return;
    const p = data.place;
    if (Number.isFinite(p.lat) && Number.isFinite(p.lng))
      setPlace({ lat: p.lat, lng: p.lng, title: p.addressText || L("مكان آخر غسلة", "Last wash's place"), addressText: p.addressText, notes: p.notes });
    const q = new URLSearchParams();
    if (data.vehicle) q.set("vehicle", data.vehicle.id);
    if (data.service) q.set("service", String(data.service.id));
    if (data.addonIds?.length) q.set("addons", data.addonIds.join(","));
    q.set("step", !data.vehicle ? "vehicle" : !data.service ? "service" : booking ? "when" : "payment");
    if (later) { q.set("when", "later"); q.set("day", new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(new Date(Date.now() + 86_400_000))); }
    nav(`/order?${q.toString()}`);
  };

  const car = data?.vehicle;
  return (
    <Page title={L("نغسلها مرة ثانية؟", "Wash it again?")}>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && !error ? <Skeleton h={320} r={28} /> : data && (
        <div className="stack">
          <div className="card rebook-hero rise">
            <div className="rebook-days"><b className="num">{data.daysSince}</b><span>{L("يوم", "days")}</span></div>
            <div className="grow">
              <div className="bold" style={{ fontSize: 18 }}>{data.daysSince >= 1 ? L(`صارلها ${data.daysSince} يوم من آخر غسلة`, `${data.daysSince} days since its last wash`) : L("نفس غسلتك الأخيرة", "Same as your last wash")}</div>
              <div className="small muted" style={{ marginTop: 4 }}>{L("جهزنالك نفس الطلب، بس اختار الوقت.", "We've set up the same order, just pick a time.")}</div>
            </div>
          </div>

          <div className="card">
            {data.service && <div className="row" style={{ gap: 12, alignItems: "center" }}>
              <div className="rebook-art"><ServiceArt k={data.service.key} /></div>
              <div className="grow"><div className="xs muted">{L("الخدمة", "Service")}</div><div className="bold">{pick(data.service, "name")}</div></div>
              <Sparkles size={18} className="faint" />
            </div>}
            <div className="list" style={{ marginTop: 8 }}>
              <div className="list-row"><div className="icon-tile aqua"><Car size={18} /></div>
                <div className="grow"><div className="xs muted">{L("السيارة", "Car")}</div>
                  <div className="bold small">{car ? `${car.make ?? ""} ${car.model ?? ""} ${car.year ?? ""}`.trim() || L("سيارتك", "Your car") : L("السيارة محذوفة — اختر سيارة", "Car removed — pick one")}</div></div></div>
              <div className="list-row"><div className="icon-tile"><MapPin size={18} /></div>
                <div className="grow"><div className="xs muted">{L("المكان", "Place")}</div><div className="bold small">{data.place.addressText || L("نفس مكان آخر غسلة", "Same place as last time")}</div></div></div>
            </div>
          </div>

          {booking && <Button variant="primary" size="lg" block icon={<CalendarClock size={20} />} onClick={() => go(true)}>{L("احجزها باچر", "Book it for tomorrow")}</Button>}
          <Button variant={booking ? "secondary" : "primary"} size="lg" block icon={<Zap size={20} />} disabled={nowOff && !booking} onClick={() => go(false)}>
            {booking ? L("اختر وقت ثاني أو هسه", "Pick another time or now") : L("اغسلها هسه", "Wash it now")}</Button>
          <div className="xs muted" style={{ textAlign: "center" }}>{L("تكدر تغير أي شي بالخطوات الجاية قبل التأكيد.", "You can change anything in the next steps before confirming.")}</div>
        </div>
      )}
    </Page>
  );
}
