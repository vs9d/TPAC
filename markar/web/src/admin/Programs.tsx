import { useState } from "react";
import { Link } from "react-router-dom";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { Badge, Button, ErrorBox, Segmented, SkeletonCards, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { CrudPage, OnOff, PageHead, Table } from "./kit";

export function Plans() {
  const { catalog } = useAdmin();
  const types = (catalog?.vehicleTypes ?? []).map((t: any) => ({ value: t.id, label: pick(t, "name") }));
  const services = (catalog?.services ?? []).filter((s: any) => s.kind === "main").map((s: any) => ({ value: s.id, label: pick(s, "name") }));
  return <CrudPage path="plans" perm="subscriptions.manage" title={L("باقات الاشتراك", "Subscription plans")} sub={L("الحذف يوقف الباقة للبيع فقط؛ الاشتراكات المباعة تبقى سارية", "Deleting stops sales only; sold subscriptions stay valid")}
    fields={[{ name: "name_ar", label: L("الاسم بالعربية", "Arabic name"), required: true, half: true }, { name: "name_en", label: L("الاسم بالإنجليزية", "English name"), required: true, half: true },
      { name: "description_ar", label: L("الوصف بالعربية", "Description (AR)"), type: "textarea", nullable: true }, { name: "description_en", label: L("الوصف بالإنجليزية", "Description (EN)"), type: "textarea", nullable: true },
      { name: "price", label: L("السعر (د.ع)", "Price (IQD)"), type: "number", required: true, hint: L("إذا حطيت سعر لكل حجم سيارة تحت، هذا السعر ما ينستخدم", "Not used when prices per car size are set below") }, { name: "washes", label: L("عدد الغسلات", "Washes"), type: "number", default: 4 },
      { name: "duration_days", label: L("المدة (يوم)", "Duration (days)"), type: "number", default: 30, hint: L("30 = شهري، 365 = سنوي", "30 = monthly, 365 = yearly") }, { name: "sort", label: L("الترتيب", "Sort"), type: "number" },
      { name: "prices", label: L("السعر حسب حجم السيارة (د.ع)", "Price per car size (IQD)"), type: "map", options: types,
        hint: L("الزبون يختار حجم سيارته ويدفع سعرها، والباقة تشمل هالحجم بس. اتركها فارغة حتى تستخدم السعر الواحد فوك.", "The customer picks a car size and pays its price; the plan then covers that size only. Leave empty to use the single price above.") },
      { name: "vehicle_type_ids", label: L("أنواع السيارات المشمولة (فارغ = الكل)", "Covered vehicle types (empty = all)"), type: "multi", options: types, hint: L("للسعر الواحد بس", "Only for the single price") },
      { name: "service_ids", label: L("الخدمات المشمولة", "Covered services"), type: "multi", options: services },
      { name: "terms_ar", label: L("الشروط بالعربية", "Terms (AR)"), type: "textarea", nullable: true }, { name: "terms_en", label: L("الشروط بالإنجليزية", "Terms (EN)"), type: "textarea", nullable: true },
      { name: "is_featured", label: L("مميزة", "Featured"), type: "bool", default: false }, { name: "is_renewable", label: L("قابلة للتجديد", "Renewable"), type: "bool" },
      { name: "is_giftable", label: L("قابلة للإهداء", "Giftable"), type: "bool" }, { name: "is_active", label: L("متاحة للبيع", "On sale"), type: "bool" }]}
    columns={[{ label: L("الباقة", "Plan"), render: (r) => <b>{pick(r, "name")} {r.is_featured && <Badge tone="aqua">★</Badge>}</b> }, { label: L("السعر", "Price"), render: (r) => { const ps = Object.values(r.prices ?? {}).map(Number); return <span className="num">{ps.length ? `${money(Math.min(...ps))} – ${money(Math.max(...ps))}` : money(r.price)}</span>; } },
      { label: L("الغسلات", "Washes"), render: (r) => r.washes }, { label: L("المدة", "Duration"), render: (r) => r.duration_days >= 300 ? L("سنوي", "Yearly") : r.duration_days >= 28 && r.duration_days <= 31 ? L("شهري", "Monthly") : `${r.duration_days} ${L("يوم", "d")}` },
      { label: L("سعر الغسلة", "Per wash"), render: (r) => { const ps = Object.values(r.prices ?? {}).map(Number); return <span className="num">{money((ps.length ? Math.min(...ps) : r.price) / r.washes)}</span>; } }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

export function SoldSubscriptions() {
  const [status, setStatus] = useState("active");
  const { data, error, reload } = useLoad<any[]>(api, `/admin/subscriptions${status ? `?status=${status}` : ""}`, [status]);
  return (
    <>
      <PageHead title={L("الاشتراكات المباعة", "Subscriptions sold")} actions={<Segmented value={status} onChange={setStatus} options={[{ value: "active", label: L("فعّالة", "Active") }, { value: "expired", label: L("منتهية", "Expired") }, { value: "exhausted", label: L("مستنفدة", "Used up") }, { value: "", label: L("الكل", "All") }]} />} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={5} h={44} /> : (
        <Table head={[L("الزبون", "Customer"), L("الباقة", "Plan"), L("المتبقي", "Left"), L("يبدأ", "Starts"), L("ينتهي", "Expires"), L("المصدر", "Source"), L("تجديد", "Renew"), L("الحالة", "Status")]} empty={!data.length}>
          {data.map((s) => <tr key={s.id}><td><Link className="link" to={`/customers/${s.user_id}`}>{s.customer_name || s.customer_phone}</Link></td><td>{s.plan_snapshot.name_ar}</td><td className="num">{s.remaining} / {s.washes_total}</td>
            <td className="xs">{date(s.starts_at)}</td><td className="xs">{date(s.expires_at)}</td><td>{s.source}</td><td>{s.auto_renew ? "✓" : "—"}</td><td><Badge tone={s.status === "active" ? "success" : ""}>{s.status}</Badge></td></tr>)}
        </Table>
      )}
    </>
  );
}

export function Gifts() {
  const { data, error, reload } = useLoad<any[]>(api, "/admin/gifts");
  return (
    <>
      <PageHead title={L("الهدايا", "Gifts")} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={5} h={44} /> : (
        <Table head={[L("المرسل", "Sender"), L("المستلم", "Recipient"), L("النوع", "Kind"), L("العدد", "Qty"), L("القيمة", "Value"), L("الحالة", "Status"), L("أُرسلت", "Sent"), L("تنتهي", "Expires")]} empty={!data.length}>
          {data.map((g) => <tr key={g.id}><td>{g.sender_name || "—"}</td><td className="ltr" style={{ textAlign: "start" }}>{g.recipient_phone}</td><td>{g.kind}</td><td className="num">{g.quantity}</td><td className="num">{money(g.amount)}</td>
            <td><Badge tone={g.status === "claimed" ? "success" : g.status === "pending" ? "warning" : ""}>{g.status}</Badge></td><td className="xs">{dateTime(g.created_at)}</td><td className="xs">{date(g.expires_at)}</td></tr>)}
        </Table>
      )}
    </>
  );
}

export function LoyaltyTiers() {
  return <CrudPage path="loyalty-tiers" perm="loyalty.manage" title={L("مستويات الولاء", "Loyalty tiers")} sub={L("يُحدَّد المستوى من مجموع النقاط المكتسبة مدى الحياة. إعدادات النقاط في صفحة الإعدادات.", "Tier = lifetime points earned. Points rules are in Settings.")}
    fields={[{ name: "key", label: L("المعرّف", "Key"), required: true, half: true }, { name: "name_ar", label: L("الاسم بالعربية", "Arabic name"), required: true, half: true }, { name: "name_en", label: L("الاسم بالإنجليزية", "English name"), required: true, half: true },
      { name: "min_points", label: L("الحد الأدنى للنقاط", "Min points"), type: "number" }, { name: "discount_percent", label: L("خصم %", "Discount %"), type: "number" }, { name: "points_multiplier", label: L("مضاعف النقاط", "Points multiplier"), type: "number", default: 1 },
      { name: "color", label: L("اللون", "Color"), type: "color", default: "#12B5CB" }, { name: "sort", label: L("الترتيب", "Sort"), type: "number" },
      { name: "perks_ar", label: L("المزايا بالعربية", "Perks (AR)"), type: "textarea", nullable: true }, { name: "perks_en", label: L("المزايا بالإنجليزية", "Perks (EN)"), type: "textarea", nullable: true }]}
    columns={[{ label: L("المستوى", "Tier"), render: (r) => <span className="badge" style={{ background: `${r.color}22`, color: r.color }}>{pick(r, "name")}</span> }, { label: L("من", "From"), render: (r) => <span className="num">{num(r.min_points)}</span> },
      { label: L("الخصم", "Discount"), render: (r) => `${Number(r.discount_percent)}%` }, { label: L("المضاعف", "Multiplier"), render: (r) => `×${Number(r.points_multiplier)}` }]} />;
}

export function LoyaltyRewards() {
  const { catalog } = useAdmin();
  const services = (catalog?.services ?? []).filter((s: any) => s.kind === "main").map((s: any) => ({ value: s.id, label: pick(s, "name") }));
  const types = (catalog?.vehicleTypes ?? []).map((t: any) => ({ value: t.id, label: pick(t, "name") }));
  const tiers = (catalog?.tiers ?? []).map((t: any) => ({ value: t.id, label: pick(t, "name") }));
  return <CrudPage path="loyalty-rewards" perm="loyalty.manage" title={L("مكافآت استبدال النقاط", "Points rewards")}
    fields={[{ name: "name_ar", label: L("الاسم بالعربية", "Arabic name"), required: true, half: true }, { name: "name_en", label: L("الاسم بالإنجليزية", "English name"), required: true, half: true },
      { name: "kind", label: L("النوع", "Kind"), type: "select", default: "wash", options: [{ value: "wash", label: L("غسلة مجانية", "Free wash") }, { value: "wallet", label: L("رصيد محفظة", "Wallet credit") }] },
      { name: "points_cost", label: L("تكلفة النقاط", "Points cost"), type: "number", required: true }, { name: "service_id", label: L("الخدمة (للغسلة)", "Service (wash)"), type: "select", nullable: true, options: services },
      { name: "vehicle_type_id", label: L("نوع السيارة (فارغ = أي)", "Vehicle type (empty = any)"), type: "select", nullable: true, options: types }, { name: "amount", label: L("المبلغ (للرصيد)", "Amount (wallet)"), type: "number" },
      { name: "min_tier_id", label: L("حصرية لمستوى", "Exclusive to tier"), type: "select", nullable: true, options: tiers }, { name: "sort", label: L("الترتيب", "Sort"), type: "number" }, { name: "is_active", label: L("مفعّلة", "Active"), type: "bool" }]}
    columns={[{ label: L("المكافأة", "Reward"), render: (r) => <b>{pick(r, "name")}</b> }, { label: L("النقاط", "Points"), render: (r) => <span className="num">{num(r.points_cost)}</span> },
      { label: L("النوع", "Kind"), render: (r) => r.kind === "wash" ? L("غسلة", "Wash") : money(r.amount) }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

export function RewardRules() {
  return <CrudPage path="reward-rules" perm="rewards.manage" title={L("مكافآت الكباتن", "Captain bonus rules")} sub={L("تُحتسب تلقائياً وتُصرف مرة واحدة لكل كابتن في كل فترة، وتظهر في محفظته.", "Evaluated automatically, paid once per captain per period into their wallet.")}
    fields={[{ name: "name_ar", label: L("الاسم بالعربية", "Arabic name"), required: true, half: true }, { name: "name_en", label: L("الاسم بالإنجليزية", "English name"), required: true, half: true },
      { name: "kind", label: L("المعيار", "Metric"), type: "select", default: "orders_count", options: [{ value: "orders_count", label: L("عدد الطلبات المكتملة", "Completed orders") }, { value: "rating", label: L("متوسط التقييم", "Average rating") }, { value: "online_hours", label: L("ساعات العمل", "Online hours") }, { value: "campaign", label: L("حملة (طلبات خلال فترة)", "Campaign (orders in window)") }] },
      { name: "period", label: L("الفترة", "Period"), type: "select", default: "daily", options: [{ value: "daily", label: L("يومي", "Daily") }, { value: "weekly", label: L("أسبوعي", "Weekly") }, { value: "monthly", label: L("شهري", "Monthly") }, { value: "campaign", label: L("حملة", "Campaign") }] },
      { name: "threshold", label: L("الحد المطلوب", "Threshold"), type: "number" }, { name: "min_orders", label: L("أقل عدد طلبات (للتقييم)", "Min orders (rating)"), type: "number" },
      { name: "amount", label: L("مبلغ المكافأة", "Bonus amount"), type: "number", required: true }, { name: "starts_at", label: L("يبدأ", "Starts"), type: "date", nullable: true }, { name: "ends_at", label: L("ينتهي", "Ends"), type: "date", nullable: true },
      { name: "is_active", label: L("مفعّلة", "Active"), type: "bool" }]}
    columns={[{ label: L("المكافأة", "Bonus"), render: (r) => <b>{pick(r, "name")}</b> }, { label: L("المعيار", "Metric"), render: (r) => `${r.kind} ≥ ${Number(r.threshold)}` }, { label: L("الفترة", "Period"), render: (r) => r.period },
      { label: L("المبلغ", "Amount"), render: (r) => <span className="num">{money(r.amount)}</span> }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

const WHEEL_KINDS = () => [
  { value: "wash", label: L("غسلة مجانية", "Free wash") }, { value: "percent", label: L("خصم بالنسبة %", "Percent off") },
  { value: "wallet", label: L("رصيد محفظة (د.ع)", "Wallet credit (IQD)") }, { value: "points", label: L("نقاط ولاء", "Loyalty points") },
  { value: "none", label: L("حظ أوفر (بدون جائزة)", "Better luck (no prize)") }];

/** Wheel of fortune: switch it on, set how long prizes last, and manage the slices and their odds. */
export function WheelAdmin() {
  const { catalog, can } = useAdmin();
  const toast = useToast();
  const settings = useLoad<any>(api, "/admin/settings");
  const stats = useLoad<any>(api, "/admin/wheel/stats");
  const prizes = useLoad<any[]>(api, "/admin/wheel-prizes");
  const w = settings.data?.wheel ?? { enabled: false, expiry_days: 7 };
  const [days, setDays] = useState<string>("");
  const services = (catalog?.services ?? []).filter((s: any) => s.kind === "main").map((s: any) => ({ value: s.id, label: pick(s, "name") }));
  const total = (prizes.data ?? []).filter((p) => p.is_active).reduce((n, p) => n + Number(p.weight), 0) || 1;
  const save = async (v: any) => {
    try { await api.put("/admin/settings/wheel", { ...w, ...v }); await settings.reload(); toast.success(L("تم الحفظ", "Saved")); }
    catch (e: any) { toast.error(e.message); }
  };
  const allowed = can("loyalty.manage");
  return (
    <>
      <div className="card pad" style={{ marginBottom: 16 }}>
        <div className="row between wrap" style={{ gap: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>{L("عجلة الحظ", "Wheel of fortune")} <OnOff on={!!w.enabled} /></h3>
            <div className="small muted">{L("دورة مجانية وحدة يومياً لكل زبون. السيرفر يختار الجائزة حسب الاحتمالات.", "One free spin per customer per day. The server picks the prize by its odds.")}</div>
          </div>
          {allowed && <Button variant={w.enabled ? "secondary" : "primary"} onClick={() => void save({ enabled: !w.enabled })}>{w.enabled ? L("إيقاف العجلة", "Turn off") : L("تشغيل العجلة", "Turn on")}</Button>}
        </div>
        <div className="row wrap" style={{ gap: 10, marginTop: 12, alignItems: "end" }}>
          <label className="field" style={{ margin: 0 }}><span className="small">{L("صلاحية الجوائز (أيام)", "Prizes valid for (days)")}</span>
            <input className="input num" type="number" min={1} max={90} style={{ width: 110 }} value={days || String(w.expiry_days ?? 7)} onChange={(e) => setDays(e.target.value)} disabled={!allowed} /></label>
          {allowed && days && <Button variant="secondary" onClick={() => { void save({ expiry_days: Number(days) }); setDays(""); }}>{L("حفظ", "Save")}</Button>}
          {stats.data && <span className="small muted">{L("دورات اليوم", "Spins today")}: <b className="num">{num(stats.data.spins_today)}</b></span>}
        </div>
        {stats.data && <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
          {stats.data.today.filter((r: any) => r.kind !== "none").map((r: any) => <Badge key={r.id}>{r.label_ar}: <span className="num">{num(r.given)}{r.daily_limit != null ? ` / ${num(r.daily_limit)}` : ""}</span></Badge>)}
        </div>}
      </div>
      <CrudPage path="wheel-prizes" perm="loyalty.manage" title={L("خانات العجلة", "Wheel slices")}
        sub={L("الوزن = فرصة الظهور (وزن 10 من مجموع 100 = 10%). الحد اليومي يوقف الجائزة بعد ما تنطى هذا العدد باليوم. وزن 0 = تظهر بالعجلة بس ما تطلع.", "Weight = chance (10 out of a total of 100 = 10%). The daily limit stops a prize after that many are given in a day. Weight 0 = shown but never drawn.")}
        fields={[{ name: "label_ar", label: L("النص بالعربية", "Arabic label"), required: true, half: true }, { name: "label_en", label: L("النص بالإنجليزية", "English label"), required: true, half: true },
          { name: "kind", label: L("النوع", "Kind"), type: "select", default: "none", options: WHEEL_KINDS() },
          { name: "value", label: L("القيمة (النسبة % أو المبلغ أو النقاط)", "Value (% or IQD or points)"), type: "number", default: 0 },
          { name: "max_discount", label: L("أقصى خصم (د.ع) للنسبة", "Max discount (IQD) for %"), type: "number", nullable: true },
          { name: "service_id", label: L("الخدمة (للغسلة المجانية)", "Service (free wash)"), type: "select", nullable: true, options: services },
          { name: "weight", label: L("الوزن (فرصة الظهور)", "Weight (odds)"), type: "number", default: 10, half: true },
          { name: "daily_limit", label: L("الحد اليومي (فارغ = بلا حد)", "Daily limit (empty = none)"), type: "number", nullable: true, half: true },
          { name: "color", label: L("اللون", "Color"), type: "color", default: "#FECA02", half: true }, { name: "sort", label: L("الترتيب", "Order"), type: "number", half: true },
          { name: "is_active", label: L("مفعّلة", "Active"), type: "bool", default: true }]}
        columns={[{ label: L("الخانة", "Slice"), render: (r) => <span className="row" style={{ gap: 8 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: r.color, display: "inline-block" }} /><b>{r.label_ar}</b></span> },
          { label: L("النوع", "Kind"), render: (r) => WHEEL_KINDS().find((k) => k.value === r.kind)?.label ?? r.kind },
          { label: L("الفرصة", "Chance"), render: (r) => <span className="num">{r.is_active ? `${((Number(r.weight) / total) * 100).toFixed(1)}%` : "—"}</span> },
          { label: L("الحد اليومي", "Daily limit"), render: (r) => <span className="num">{r.daily_limit ?? "∞"}</span> },
          { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />
    </>
  );
}
