import { useEffect, useState } from "react";
import { useLoad } from "../shared/hooks";
import { date, L, money, num, pick } from "../shared/i18n";
import { Badge, Button, ErrorBox, SkeletonCards, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { CrudPage, OnOff, PageHead, Table, type FieldDef } from "./kit";

const nameFields = (): FieldDef[] => [{ name: "name_ar", label: L("الاسم بالعربية", "Arabic name"), required: true, half: true }, { name: "name_en", label: L("الاسم بالإنجليزية", "English name"), required: true, half: true }];

export function VehicleTypes() {
  return <CrudPage path="vehicle-types" perm="catalog.manage" title={L("أنواع السيارات", "Vehicle types")} sub={L("تُستخدم لتسعير كل خدمة حسب فئة السيارة", "Each service is priced per vehicle type")}
    fields={[{ name: "key", label: L("المعرّف (إنجليزي)", "Key"), required: true, half: true }, ...nameFields(), { name: "icon", label: L("الأيقونة", "Icon"), default: "car", half: true },
      { name: "examples_ar", label: L("أمثلة سيارات بالعربية", "Example cars (AR)"), nullable: true, half: true, hint: L("مثلاً: كورولا، K5، سوناتا", "e.g. Corolla, K5, Sonata") },
      { name: "examples_en", label: L("أمثلة سيارات بالإنجليزية", "Example cars (EN)"), nullable: true, half: true },
      { name: "sort", label: L("الترتيب", "Sort"), type: "number" }, { name: "is_active", label: L("مفعّل", "Active"), type: "bool" }]}
    columns={[{ label: L("الاسم", "Name"), render: (r) => <><b>{pick(r, "name")}</b>{r.examples_ar && <div className="xs muted">{pick(r, "examples")}</div>}</> }, { label: L("المعرّف", "Key"), render: (r) => <code>{r.key}</code> }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

export function Services() {
  return <CrudPage path="services" perm="catalog.manage" title={L("الخدمات والإضافات", "Services & add-ons")} sub={L("الأسعار تُحدَّد من صفحة الأسعار لكل نوع سيارة", "Prices are set per vehicle type on the Prices page")}
    fields={[{ name: "key", label: L("المعرّف", "Key"), required: true, half: true }, { name: "kind", label: L("النوع", "Kind"), type: "select", default: "main", options: [{ value: "main", label: L("خدمة رئيسية", "Main service") }, { value: "addon", label: L("إضافة", "Add-on") }] },
      ...nameFields(), { name: "description_ar", label: L("الوصف بالعربية", "Arabic description"), type: "textarea", nullable: true }, { name: "description_en", label: L("الوصف بالإنجليزية", "English description"), type: "textarea", nullable: true },
      { name: "duration_min", label: L("المدة (دقيقة)", "Duration (min)"), type: "number", default: 30 }, { name: "badge_ar", label: L("شارة بالعربية", "Badge (AR)"), nullable: true, half: true }, { name: "badge_en", label: L("شارة بالإنجليزية", "Badge (EN)"), nullable: true, half: true },
      { name: "extra_captain_fee", label: L("مبلغ الكابتن الثاني (VIP)", "Second captain fee (VIP)"), type: "number", nullable: true,
        hint: L("فارغ = ما يطلع خيار كابتن ثاني لهاي الخدمة. مثال: 10000", "Empty = no second-captain option for this service") },
      { name: "image_url", label: L("رابط صورة", "Image URL"), nullable: true }, { name: "sort", label: L("الترتيب", "Sort"), type: "number" }, { name: "is_active", label: L("مفعّلة", "Active"), type: "bool" }]}
    columns={[{ label: L("الاسم", "Name"), render: (r) => <b>{pick(r, "name")}{r.extra_captain_fee != null && <Badge tone="aqua">{L("كابتنين", "2 captains")}</Badge>}</b> }, { label: L("النوع", "Kind"), render: (r) => <Badge tone={r.kind === "main" ? "aqua" : ""}>{r.kind === "main" ? L("رئيسية", "Main") : L("إضافة", "Add-on")}</Badge> },
      { label: L("المدة", "Duration"), render: (r) => `${r.duration_min} ${L("د", "min")}` }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

export function PromoCodes() {
  return <CrudPage path="promo-codes" perm="catalog.manage" title={L("أكواد الخصم", "Promo codes")}
    fields={[{ name: "code", label: L("الكود", "Code"), required: true, half: true },
      { name: "reward", label: L("شلون ينحسب", "Reward"), type: "select", default: "discount", options: [{ value: "discount", label: L("خصم مباشر من السعر", "Discount now") }, { value: "cashback", label: L("كاش باك للمحفظة بعد الغسلة", "Cashback to wallet after the wash") }],
        hint: L("كاش باك: الزبون يدفع السعر كامل، ومن تخلص الغسلة وتأكدها من صفحة «الكاش باك» ينضاف المبلغ لمحفظته. كاش باك 100% = نسبة % والقيمة 100", "Cashback: full price now, the amount goes to the wallet after the wash once you confirm it. 100% cashback = Percent, value 100") },
      { name: "kind", label: L("نوع الخصم", "Type"), type: "select", default: "percent", options: [{ value: "percent", label: L("نسبة %", "Percent") }, { value: "fixed", label: L("مبلغ ثابت", "Fixed") }],
        hint: L("نسبة %: القيمة من 1 إلى 100 (100 = الغسلة كاملة). مبلغ ثابت: القيمة بالدينار، مثلاً 15000", "Percent: 1–100 (100 = the whole wash). Fixed: the amount in IQD, e.g. 15000") },
      { name: "title_ar", label: L("العنوان بالعربية", "Title (AR)"), nullable: true, half: true }, { name: "title_en", label: L("العنوان بالإنجليزية", "Title (EN)"), nullable: true, half: true },
      { name: "value", label: L("القيمة", "Value"), type: "number", required: true }, { name: "max_discount", label: L("أقصى خصم (د.ع)", "Max discount"), type: "number", nullable: true },
      { name: "min_order", label: L("أقل مبلغ طلب", "Min order"), type: "number" }, { name: "max_uses", label: L("الحد الأقصى للاستخدام", "Max uses"), type: "number", nullable: true },
      { name: "per_user_limit", label: L("لكل زبون", "Per customer"), type: "number", default: 1 }, { name: "starts_at", label: L("يبدأ", "Starts"), type: "date", nullable: true }, { name: "ends_at", label: L("ينتهي", "Ends"), type: "date", nullable: true },
      { name: "first_order_only", label: L("لأول غسلة بس (زبون ما طلب قبل)", "First wash only (never ordered before)"), type: "bool" },
      { name: "is_active", label: L("مفعّل", "Active"), type: "bool" }]}
    columns={[{ label: L("الكود", "Code"), render: (r) => <><b className="ltr">{r.code}</b> {r.first_order_only && <Badge tone="gold">{L("أول غسلة", "First wash")}</Badge>}</> }, { label: L("الخصم", "Discount"), render: (r) => <>{r.kind === "percent" ? `${Number(r.value)}%` : money(r.value)} {r.reward === "cashback" && <Badge tone="aqua">{L("كاش باك", "Cashback")}</Badge>}</> },
      { label: L("الاستخدام", "Used"), render: (r) => <span className="num">{r.used_count ?? 0}{r.max_uses ? ` / ${r.max_uses}` : ""}</span> },
      { label: L("الفترة", "Period"), render: (r) => <span className="xs">{r.starts_at ? date(r.starts_at) : "—"} → {r.ends_at ? date(r.ends_at) : "∞"}</span> }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

export function Banners() {
  return <CrudPage path="banners" perm="content.manage" title={L("البنرات والعروض", "Banners & offers")}
    fields={[...[{ name: "title_ar", label: L("العنوان بالعربية", "Title (AR)"), required: true, half: true }, { name: "title_en", label: L("العنوان بالإنجليزية", "Title (EN)"), required: true, half: true }] as FieldDef[],
      { name: "subtitle_ar", label: L("نص فرعي بالعربية", "Subtitle (AR)"), nullable: true, half: true }, { name: "subtitle_en", label: L("نص فرعي بالإنجليزية", "Subtitle (EN)"), nullable: true, half: true },
      { name: "placement", label: L("المكان", "Placement"), type: "select", default: "home", options: [{ value: "home", label: L("الرئيسية", "Home") }, { value: "offers", label: L("العروض", "Offers") }] },
      { name: "theme", label: L("النمط", "Theme"), type: "select", default: "ink", options: [{ value: "ink", label: "Ink" }, { value: "aqua", label: "Aqua" }, { value: "sand", label: "Sand" }] },
      { name: "image_url", label: L("رابط صورة", "Image URL"), nullable: true }, { name: "link", label: L("رابط داخل التطبيق", "In-app link"), nullable: true, hint: "/order, /subscriptions, /gifts" },
      { name: "promo_code", label: L("كود خصم", "Promo code"), nullable: true, half: true }, { name: "cta_ar", label: L("زر بالعربية", "CTA (AR)"), nullable: true, half: true }, { name: "cta_en", label: L("زر بالإنجليزية", "CTA (EN)"), nullable: true, half: true },
      { name: "starts_at", label: L("يبدأ", "Starts"), type: "date", nullable: true }, { name: "ends_at", label: L("ينتهي", "Ends"), type: "date", nullable: true }, { name: "sort", label: L("الترتيب", "Sort"), type: "number" },
      { name: "is_active", label: L("مفعّل", "Active"), type: "bool" }]}
    columns={[{ label: L("العنوان", "Title"), render: (r) => <b>{pick(r, "title")}</b> }, { label: L("المكان", "Placement"), render: (r) => r.placement }, { label: L("الكود", "Code"), render: (r) => r.promo_code ?? "—" },
      { label: L("الفترة", "Period"), render: (r) => <span className="xs">{r.starts_at ? date(r.starts_at) : "—"} → {r.ends_at ? date(r.ends_at) : "∞"}</span> }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

export function Faqs() {
  return <CrudPage path="faqs" perm="content.manage" title={L("الأسئلة الشائعة", "FAQ")}
    fields={[{ name: "q_ar", label: L("السؤال بالعربية", "Question (AR)"), required: true }, { name: "a_ar", label: L("الجواب بالعربية", "Answer (AR)"), type: "textarea", required: true },
      { name: "q_en", label: L("السؤال بالإنجليزية", "Question (EN)"), required: true }, { name: "a_en", label: L("الجواب بالإنجليزية", "Answer (EN)"), type: "textarea", required: true },
      { name: "sort", label: L("الترتيب", "Sort"), type: "number" }, { name: "is_active", label: L("مفعّل", "Active"), type: "bool" }]}
    columns={[{ label: L("السؤال", "Question"), render: (r) => pick(r, "q") }, { label: L("الحالة", "Status"), render: (r) => <OnOff on={r.is_active} /> }]} />;
}

/** Price matrix: one price per (service, vehicle type). Empty = not offered for that type. */
export function Prices() {
  const { catalog, reloadCatalog, can } = useAdmin();
  const services = useLoad<any[]>(api, "/admin/services");
  const types = useLoad<any[]>(api, "/admin/vehicle-types");
  const prices = useLoad<any[]>(api, "/admin/prices");
  const [grid, setGrid] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (prices.data) setGrid(Object.fromEntries(prices.data.map((p) => [`${p.service_id}:${p.vehicle_type_id}`, String(p.price)]))); }, [prices.data]);
  if (services.error || types.error || prices.error) return <ErrorBox message={services.error ?? types.error ?? prices.error ?? ""} />;
  if (!services.data || !types.data || !prices.data) return <SkeletonCards n={3} h={60} />;
  const original = Object.fromEntries(prices.data.map((p) => [`${p.service_id}:${p.vehicle_type_id}`, String(p.price)]));
  const changed = Object.keys({ ...grid, ...original }).filter((k) => (grid[k] ?? "") !== (original[k] ?? ""));
  return (
    <>
      <PageHead title={L("الأسعار", "Prices")} sub={L("سعر كل خدمة لكل فئة سيارة بالدينار العراقي. اترك الخانة فارغة إذا كانت الخدمة غير متاحة لهذه الفئة.", "Price per service per vehicle type (IQD). Leave empty if not offered.")}
        actions={can("catalog.manage") && <Button variant="primary" loading={busy} disabled={!changed.length} onClick={async () => {
          setBusy(true);
          try {
            await api.put("/admin/prices", changed.map((k) => { const [s, t] = k.split(":").map(Number); const v = grid[k]; return { service_id: s, vehicle_type_id: t, price: v === "" || v == null ? null : Number(v) }; }));
            toast.success(L("حُفظت الأسعار", "Prices saved")); void prices.reload(); reloadCatalog();
          } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L(`حفظ التغييرات (${changed.length})`, `Save changes (${changed.length})`)}</Button>} />
      <Table head={[L("الخدمة", "Service"), ...types.data.map((t) => pick(t, "name"))]}>
        {services.data.map((s) => (
          <tr key={s.id}>
            <td><b>{pick(s, "name")}</b> <Badge tone={s.kind === "main" ? "aqua" : ""}>{s.kind === "main" ? L("رئيسية", "Main") : L("إضافة", "Add-on")}</Badge>{!s.is_active && <Badge>{L("متوقفة", "Off")}</Badge>}</td>
            {types.data!.map((t) => { const k = `${s.id}:${t.id}`; return (
              <td key={t.id}><input className="input ltr num" style={{ minWidth: 110, borderColor: (grid[k] ?? "") !== (original[k] ?? "") ? "var(--aqua-500)" : undefined }} inputMode="numeric" placeholder="—"
                value={grid[k] ?? ""} disabled={!can("catalog.manage")} onChange={(e) => setGrid({ ...grid, [k]: e.target.value.replace(/\D/g, "") })} /></td>
            ); })}
          </tr>
        ))}
      </Table>
      {catalog && <p className="xs muted" style={{ marginTop: 10 }}>{L(`يظهر للزبائن الآن ${num(catalog.services.length)} خدمة مفعّلة.`, `${num(catalog.services.length)} active services are visible to customers.`)}</p>}
    </>
  );
}
