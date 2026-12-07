import { useState } from "react";
import { Link } from "react-router-dom";
import { useLoad } from "../shared/hooks";
import { date, dateTime, L, money, num, pick } from "../shared/i18n";
import { Badge, ErrorBox, Segmented, SkeletonCards } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { CrudPage, OnOff, PageHead, Table } from "./kit";

export function Plans() {
  const { catalog } = useAdmin();
  const types = (catalog?.vehicleTypes ?? []).map((t: any) => ({ value: t.id, label: pick(t, "name") }));
  const services = (catalog?.services ?? []).filter((s: any) => s.kind === "main").map((s: any) => ({ value: s.id, label: pick(s, "name") }));
  return <CrudPage path="plans" perm="subscriptions.manage" title={L("باقات الاشتراك", "Subscription plans")} sub={L("الحذف يوقف الباقة للبيع فقط؛ الاشتراكات المباعة تبقى سارية", "Deleting stops sales only; sold subscriptions stay valid")}
    fields={[{ name: "name_ar", label: L("الاسم بالعربية", "Arabic name"), required: true, half: true }, { name: "name_en", label: L("الاسم بالإنجليزية", "English name"), required: true, half: true },
      { name: "description_ar", label: L("الوصف بالعربية", "Description (AR)"), type: "textarea", nullable: true }, { name: "description_en", label: L("الوصف بالإنجليزية", "Description (EN)"), type: "textarea", nullable: true },
      { name: "price", label: L("السعر (د.ع)", "Price (IQD)"), type: "number", required: true }, { name: "washes", label: L("عدد الغسلات", "Washes"), type: "number", default: 4 },
      { name: "duration_days", label: L("المدة (يوم)", "Duration (days)"), type: "number", default: 30 }, { name: "sort", label: L("الترتيب", "Sort"), type: "number" },
      { name: "vehicle_type_ids", label: L("أنواع السيارات المشمولة (فارغ = الكل)", "Covered vehicle types (empty = all)"), type: "multi", options: types },
      { name: "service_ids", label: L("الخدمات المشمولة", "Covered services"), type: "multi", options: services },
      { name: "terms_ar", label: L("الشروط بالعربية", "Terms (AR)"), type: "textarea", nullable: true }, { name: "terms_en", label: L("الشروط بالإنجليزية", "Terms (EN)"), type: "textarea", nullable: true },
      { name: "is_featured", label: L("مميزة", "Featured"), type: "bool", default: false }, { name: "is_renewable", label: L("قابلة للتجديد", "Renewable"), type: "bool" },
      { name: "is_giftable", label: L("قابلة للإهداء", "Giftable"), type: "bool" }, { name: "is_active", label: L("متاحة للبيع", "On sale"), type: "bool" }]}
    columns={[{ label: L("الباقة", "Plan"), render: (r) => <b>{pick(r, "name")} {r.is_featured && <Badge tone="aqua">★</Badge>}</b> }, { label: L("السعر", "Price"), render: (r) => <span className="num">{money(r.price)}</span> },
      { label: L("الغسلات", "Washes"), render: (r) => r.washes }, { label: L("المدة", "Duration"), render: (r) => `${r.duration_days} ${L("يوم", "d")}` },
      { label: L("سعر الغسلة", "Per wash"), render: (r) => <span className="num">{money(r.price / r.washes)}</span> }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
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
