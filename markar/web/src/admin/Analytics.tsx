import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Eye, MapPinOff, Percent, ReceiptText, Smartphone, UserPlus, XCircle } from "lucide-react";
import { api } from "./ctx";
import { useInterval, useLoad } from "../shared/hooks";
import { ago, dateTime, L, num, pick } from "../shared/i18n";
import { BarChart } from "../shared/charts";
import { zoneShapes, MapView, type MapMarker } from "../shared/map";
import { Button, Empty, ErrorBox, Segmented, Sheet, Skeleton } from "../shared/ui";
import { PageHead, Table } from "./kit";

type Range = "today" | "7" | "30" | "90";
// Validated categorical slots (light surface): visitors, orders, outside the service area.
const S1 = "#257de0", S2 = "#f47230", S3 = "#00b894";

const STEP: Record<string, string> = { vehicle: "اختيار السيارة", service: "الخدمة", captains: "عدد الكباتن", location: "الموقع", when: "الموعد", payment: "الدفع" };
const SCREEN: Record<string, string> = { "/": "الرئيسية", "/order": "خطوات الطلب", "/orders": "طلباتي", "/orders/:id": "متابعة الطلب", "/support": "مراسلة الإدارة", "/subscriptions": "الاشتراكات",
  "/gifts": "الهدايا", "/profile": "حسابي", "/wallet": "المحفظة", "/service/:id": "تفاصيل خدمة", "/signin": "تسجيل الدخول", "/wheel": "عجلة الحظ",
  "/loyalty": "النقاط", "/pay/return": "الرجوع من الدفع", "/rebook/:id": "إعادة الطلب", "/family/:id": "طلب العائلة", "/company": "حساب الشركة" };
const REASON: Record<string, string> = { no_zone: "خارج مناطق الخدمة", blocked: "منطقة محظورة", hours: "خارج أوقات العمل", not_accepting: "الطلبات متوقفة",
  branch_soon: "فرع قريباً", branch_paused: "فرع متوقف", out_of_coverage: "خارج مناطق الخدمة", zone_closed: "المنطقة مسدودة" };
const PLATFORM: Record<string, string> = { ios: "آيفون", android: "أندرويد", web: "المتصفح" };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** «الإحصائيات»: where customers stop on the way to an order, and why. */
export function Analytics() {
  const [range, setRange] = useState<Range>("7");
  const { data: d, error, reload } = useLoad<any>(api, `/admin/analytics?range=${range}`, [range]);
  const [open, setOpen] = useState<any>(null);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const k = (icon: React.ReactNode, label: string, value: React.ReactNode, sub?: React.ReactNode, tone = "") => (
    <div className="card" style={{ height: "100%" }}><div className="stat">
      <span className="label"><span className={`icon-tile ${tone}`} style={{ width: 30, height: 30, borderRadius: 9 }}>{icon}</span>{label}</span>
      <span className="value num">{d ? value : <Skeleton h={30} w={90} />}</span>
      {d && sub && <span className="xs muted">{sub}</span>}
    </div></div>
  );
  return (
    <div className="stack-lg">
      <PageHead title={L("الإحصائيات", "Analytics")} sub={L("شكد واحد فتح التطبيق، وين وصل، وليش ما كمل طلبه.", "Who opened the app, how far they got, and why they stopped.")}
        actions={<Segmented value={range} onChange={setRange} options={[{ value: "today", label: L("اليوم", "Today") }, { value: "7", label: L("7 أيام", "7 days") },
          { value: "30", label: L("30 يوم", "30 days") }, { value: "90", label: L("90 يوم", "90 days") }]} />} />

      {d && (!d.since || new Date(d.since) > new Date(Date.now() - (range === "today" ? 0 : (Number(range) - 1) * 86400_000) - 86400_000)) && (
        <div className="card" style={{ background: "var(--sun-50)", borderColor: "var(--sun-200)" }}>
          <p className="sm" style={{ margin: 0 }}>{d.since
            ? L(`التسجيل بدأ ${dateTime(d.since)}. الطلبات والتسجيلات محسوبة من قبل، بس فتح التطبيق وخطوات الطلب وأسباب التوقف تنحسب من هالوقت، فأرقام الأيام القديمة ناقصة.`,
              `Tracking started ${dateTime(d.since)}. Orders and sign-ups go back further; app opens, order steps and reasons count from then.`)
            : L("التسجيل يبدي من أول ما يفتح زبون التطبيق بعد هالتحديث.", "Tracking starts when the first customer opens the app after this update.")}</p>
        </div>)}
      <div className="kpis">
        {k(<Eye size={16} />, L("فتحوا التطبيق", "Opened the app"), num(d?.kpi.visitors), L("شخص", "people"), "aqua")}
        {k(<UserPlus size={16} />, L("زبائن جدد سجلوا", "New sign-ups"), num(d?.kpi.signups))}
        {k(<ReceiptText size={16} />, L("طلبات", "Orders"), num(d?.kpi.orders), d && L(`${num(d.kpi.completed)} اكتملت`, `${num(d.kpi.completed)} completed`), "success")}
        {k(<Percent size={16} />, L("نسبة اللي طلبوا", "Conversion"), d?.kpi.conversion == null ? "—" : `${d.kpi.conversion}%`, L("من اللي فتحوا التطبيق", "of people who opened the app"), "gold")}
        {k(<MapPinOff size={16} />, L("من منطقة غير مدعومة", "Outside service areas"), num(d?.kpi.outside), L("شخص حاول يطلب", "people tried"), "danger")}
        {k(<XCircle size={16} />, L("طلبات انلغت", "Cancelled orders"), num(d?.kpi.cancelled))}
      </div>

      <div className="card">
        <div className="card-title"><h3>{L("رحلة الزبون", "Customer journey")}</h3><span className="xs muted">{L("كل رقم = عدد الأشخاص اللي وصلوا لهالخطوة", "Each number is people who reached the step")}</span></div>
        {!d ? <Skeleton h={260} /> : <Funnel steps={d.funnel} />}
      </div>

      <div className="card">
        <div className="card-title"><h3>{L("ليش ما كملوا؟", "Why they stopped")}</h3><span className="xs muted">{L("دوس على أي سبب حتى تشوف الأشخاص", "Tap a reason to see the people")}</span></div>
        {!d ? <Skeleton h={220} /> : d.reasons.length === 0 ? <Empty title={L("ماكو شي بهالفترة", "Nothing in this period")} text={L("ما وقف أي زبون بسبب مشكلة.", "No customer was stopped by a problem.")} />
          : <Reasons rows={d.reasons} onOpen={setOpen} />}
      </div>

      <OutsideMap range={range} />

      <div className="card">
        <div className="card-title"><h3>{L("يومياً", "Day by day")}</h3></div>
        {!d ? <Skeleton h={230} /> : <>
          <BarChart data={d.days.map((r: any) => ({ ...r, label: r.day }))} x="label" height={230}
            series={[{ key: "visitors", label: L("فتحوا التطبيق", "Opened the app"), color: S1 }, { key: "orders", label: L("طلبات", "Orders"), color: S2 },
              { key: "outside", label: L("من منطقة غير مدعومة", "Outside areas"), color: S3 }]} />
          <details style={{ marginTop: 10 }}><summary className="xs muted" style={{ cursor: "pointer" }}>{L("عرض كجدول", "Show as a table")}</summary>
            <Table head={[L("اليوم", "Day"), L("فتحوا التطبيق", "Opened"), L("طلبات", "Orders"), L("منطقة غير مدعومة", "Outside")]}>
              {d.days.map((r: any) => <tr key={r.day}><td className="num">{r.day}</td><td className="num">{num(r.visitors)}</td><td className="num">{num(r.orders)}</td><td className="num">{num(r.outside)}</td></tr>)}
            </Table>
          </details>
        </>}
      </div>

      <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        <div className="card">
          <div className="card-title"><h3><Smartphone size={16} style={{ verticalAlign: -3 }} /> {L("الأجهزة", "Devices")}</h3></div>
          {!d ? <Skeleton h={120} /> : d.platforms.length === 0 ? <p className="muted sm">{L("ماكو بيانات بعد.", "No data yet.")}</p> : (() => {
            const total = d.platforms.reduce((a: number, p: any) => a + p.people, 0);
            return <div className="stack">{d.platforms.map((p: any) => (
              <div key={p.platform} className="row between"><b>{PLATFORM[p.platform] ?? p.platform}</b><span className="num">{num(p.people)} <span className="muted xs">({pct(p.people, total)}%)</span></span></div>))}</div>;
          })()}
        </div>
        <div className="card">
          <div className="card-title"><h3>{L("أكثر الصفحات", "Top screens")}</h3></div>
          {!d ? <Skeleton h={120} /> : d.screens.length === 0 ? <p className="muted sm">{L("ماكو بيانات بعد.", "No data yet.")}</p>
            : <Table head={[L("الصفحة", "Screen"), L("أشخاص", "People"), L("مرات", "Views")]}>
              {d.screens.map((s: any) => <tr key={s.path}><td>{SCREEN[s.path] ?? <span dir="ltr">{s.path}</span>}</td><td className="num">{num(s.people)}</td><td className="num">{num(s.views)}</td></tr>)}
            </Table>}
        </div>
      </div>

      <LiveFeed />

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.ar} wide>{open && <ReasonPeople reason={open} range={range} />}</Sheet>
    </div>
  );
}

function Funnel({ steps }: { steps: any[] }) {
  const top = Math.max(1, steps[0]?.people ?? 0);
  return (
    <div className="stack" role="list">
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].people : null;
        const lost = prev != null && prev > s.people ? prev - s.people : 0;
        return (
          <div key={s.key} role="listitem" style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 12px", alignItems: "end" }}>
            <span className="sm bold">{L(s.ar, s.en)}</span>
            <span className="num sm" style={{ textAlign: "end" }}>
              <b>{num(s.people)}</b> <span className="muted xs">{i ? `(${pct(s.people, top)}%)` : ""}</span>
              {lost > 0 && <span className="xs" style={{ color: "var(--ink-500)" }}> · {L(`راح ${num(lost)}`, `${num(lost)} dropped`)}</span>}
            </span>
            <div style={{ gridColumn: "1 / -1", background: "var(--ink-50)", borderRadius: 6, height: 18, overflow: "hidden" }}>
              <div style={{ width: `${Math.max(s.people ? 2 : 0, Math.min(100, (s.people / top) * 100))}%`, height: "100%", background: S1, borderStartEndRadius: 4, borderEndEndRadius: 4, transition: "width .4s" }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Reasons({ rows, onOpen }: { rows: any[]; onOpen: (r: any) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.people));
  return (
    <div className="stack">
      {rows.map((r) => (
        <button key={r.key} type="button" className="tap" onClick={() => onOpen(r)}
          style={{ all: "unset", boxSizing: "border-box", width: "100%", cursor: "pointer", display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 12px", padding: "10px 4px", borderBottom: "1px solid var(--ink-100)" }}>
          <span><b className="sm">{r.ar}</b><span className="xs muted" style={{ display: "block" }}>{r.hint_ar}</span></span>
          <span className="num sm" style={{ textAlign: "end" }}><b>{num(r.people)}</b> {L("شخص", "people")}<span className="xs muted" style={{ display: "block" }}>{L(`${num(r.count)} مرة`, `${num(r.count)} times`)}</span></span>
          <span style={{ gridColumn: "1 / -1", background: "var(--ink-50)", borderRadius: 4, height: 8, overflow: "hidden" }}>
            <span style={{ display: "block", width: `${(r.people / max) * 100}%`, height: "100%", background: S1, borderStartEndRadius: 4, borderEndEndRadius: 4 }} />
          </span>
        </button>
      ))}
    </div>
  );
}

const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
function Who({ r }: { r: any }) {
  if (!r.customer_name && !r.customer_phone) return <span className="muted">{L("زائر بدون حساب", "Guest")}</span>;
  return <span>{r.customer_name || "—"}{r.customer_phone && r.customer_phone !== "•••" && !String(r.customer_phone).startsWith("deleted")
    ? <a className="xs" dir="ltr" href={`tel:${r.customer_phone}`} style={{ display: "block" }}>{r.customer_phone}</a> : null}</span>;
}

function ReasonPeople({ reason, range }: { reason: any; range: Range }) {
  const [extra, setExtra] = useState<any[]>([]);
  const [more, setMore] = useState(true);
  const { data, error } = useLoad<any[]>(api, `/admin/analytics/reasons/${reason.key}?range=${range}`, [reason.key, range]);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Skeleton h={200} />;
  const rows = [...data, ...extra];
  const loadMore = async () => {
    const next = await api.get(`/admin/analytics/reasons/${reason.key}?range=${range}&offset=${rows.length}`);
    setExtra((e) => [...e, ...next]);
    if (next.length < 50) setMore(false);
  };
  return (
    <div className="stack">
      <p className="sm muted" style={{ margin: 0 }}>{reason.hint_ar}</p>
      {rows.length === 0 ? <Empty title={L("ماكو أحد", "No one")} /> : (
        <Table head={[L("الوقت", "Time"), L("الزبون", "Customer"), L("التفاصيل", "Details"), ""]}>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="xs">{dateTime(r.at)}</td>
              <td><Who r={r} /></td>
              <td className="xs">{r.message || REASON[r.reason] || REASON[r.code] || (r.code ? <span dir="ltr">{r.code}</span> : null)}
                {r.order_no && <div>{r.order_id ? <Link to={`/orders/${r.order_id}`}>{r.order_no}</Link> : r.order_no}</div>}
                {reason.key === "otp_unfinished" && r.detail != null && <div className="muted">{L(`طلب الرمز ${num(r.detail)} مرة`, `${num(r.detail)} code(s)`)}</div>}
                {(reason.key === "payment_failed" || reason.key === "payment_abandoned") && r.amount != null && <div className="muted num">{num(r.amount)} {L("د.ع", "IQD")} · {r.gateway}</div>}
              </td>
              <td>{r.lat != null && r.lng != null && <a className="xs" href={mapsUrl(r.lat, r.lng)} target="_blank" rel="noreferrer">{L("الموقع", "Map")}</a>}</td>
            </tr>
          ))}
        </Table>
      )}
      {more && data.length >= 50 && <Button variant="secondary" onClick={loadMore}>{L("عرض المزيد", "Load more")}</Button>}
    </div>
  );
}

function OutsideMap({ range }: { range: Range }) {
  const { data } = useLoad<any[]>(api, `/admin/analytics/outside?range=${range}`, [range]);
  const zones = useLoad<any>(api, "/admin/map");
  const [sel, setSel] = useState<any>(null);
  const markers: MapMarker[] = useMemo(() => (data ?? []).map((p, i) => ({ id: `o${i}`, lat: p.lat, lng: p.lng, kind: "customer" as const,
    title: `${REASON[p.reason] ?? p.reason} — ${p.customer_name ?? L("زائر", "Guest")}`, onClick: () => setSel(p) })), [data]);
  const polygons = useMemo(() => (zones.data?.zones ?? []).flatMap((z: any) => zoneShapes(z, { color: z.color, blocked: z.kind === "blocked", label: pick(z, "name") })), [zones.data]);
  return (
    <div className="card">
      <div className="card-title"><h3>{L("وين يطلبون من برا مناطق الخدمة؟", "Where people try from outside the service areas")}</h3>
        <span className="xs muted">{data ? L(`${num(data.length)} محاولة`, `${num(data.length)} attempts`) : ""}</span></div>
      <p className="xs muted" style={{ marginTop: 0 }}>{L("كل نقطة زبون حاول يطلب من مكان ما نغطيه، أو بوقت المنطقة مسدودة. هالخريطة تفيدك تقرر وين توسع.", "Each point is someone who tried to order from a place or time we don't serve: useful for deciding where to expand.")}</p>
      {!data ? <Skeleton h={380} r={16} /> : (
        <div style={{ height: 380, borderRadius: 16, overflow: "hidden" }}>
          <MapView markers={markers} polygons={polygons} fit={markers.length > 0} fitKey={`${range}:${markers.length}`} zoom={6} style={{ height: "100%" }} />
        </div>
      )}
      {sel && <div className="row between" style={{ marginTop: 10, gap: 10, flexWrap: "wrap" }}>
        <span className="sm"><b>{REASON[sel.reason] ?? sel.reason}</b> · {dateTime(sel.at)} · <Who r={sel} /></span>
        <a className="sm" href={mapsUrl(sel.lat, sel.lng)} target="_blank" rel="noreferrer">{L("افتح بخرائط Google", "Open in Google Maps")}</a>
      </div>}
    </div>
  );
}

function feedText(e: any): string {
  const p = e.props ?? {};
  switch (e.name) {
    case "app_open": return "فتح التطبيق";
    case "order_step": return `وصل لخطوة «${STEP[p.step] ?? p.step}»${p.family ? " (طلب عائلة)" : ""}`;
    case "coverage_fail": return `حدد موقع: ${REASON[p.reason] ?? REASON[p.code] ?? p.code}${p.zone ? ` (${p.zone})` : ""}`;
    case "signin_prompt": return "طلعتله صفحة تسجيل الدخول";
    case "error": return `انرفض: ${p.message ?? p.code}`;
    default: return e.name;
  }
}

function LiveFeed() {
  const { data: all, reload } = useLoad<any[]>(api, "/admin/analytics/live");
  const [many, setMany] = useState(false);
  useInterval(() => void reload(), 30_000);
  const data = all && !many ? all.slice(0, 15) : all;
  return (
    <div className="card">
      <div className="card-title"><h3><Activity size={16} style={{ verticalAlign: -3 }} /> {L("آخر الحركات", "Latest activity")}</h3><span className="xs muted">{L("تتحدث كل 30 ثانية", "Refreshes every 30 s")}</span></div>
      {!data ? <Skeleton h={200} /> : data.length === 0 ? <p className="muted sm">{L("ماكو حركات بعد.", "Nothing yet.")}</p> : (
        <Table head={[L("متى", "When"), L("منو", "Who"), L("شنو سوى", "What"), L("الجهاز", "Device")]}>
          {data.map((e, i) => (
            <tr key={i}>
              <td className="xs" title={dateTime(e.at)}>{ago(e.at)}</td>
              <td className="sm"><Who r={e} /></td>
              <td className="sm" style={{ color: e.name === "error" || e.name === "coverage_fail" ? "var(--danger)" : undefined }}>{feedText(e)}</td>
              <td className="xs muted">{PLATFORM[e.platform] ?? "—"}</td>
            </tr>
          ))}
        </Table>
      )}
      {all && all.length > 15 && !many && <Button variant="secondary" style={{ marginTop: 10 }} onClick={() => setMany(true)}>{L("عرض المزيد", "Show more")}</Button>}
    </div>
  );
}
