import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Play, Plus, Trash2, Upload } from "lucide-react";
import { previewUrl, TONES } from "../shared/sound";
import { useLoad } from "../shared/hooks";
import { dateTime, L, pick } from "../shared/i18n";
import { Badge, Button, ErrorBox, Field, Sheet, SkeletonCards, Switch, Tabs, useToast } from "../shared/ui";
import { api, useAdmin } from "./ctx";
import { PageHead, Table } from "./kit";
import { AlertRow } from "./alertLog";

// Human labels for every setting the server knows. Unknown keys still render with their raw name.
const LABELS: Record<string, Record<string, [string, string, string?]>> = {
  dispatch: { mode: ["طريقة توزيع الطلبات", "Dispatch mode"], offer_timeout_sec: ["مدة قبول الطلب (ثانية)", "Time to accept (s)", "بعدها ينتهي الطلب عند الكابتن ويروح لكابتن ثاني"], max_attempts: ["أقصى عدد محاولات إسناد", "Max dispatch attempts"], search_radius_km: ["نطاق البحث عن كابتن (كم)", "Search radius (km)"],
    location_fresh_sec: ["صلاحية موقع الكابتن (ثانية)", "Captain location freshness (s)", "الكابتن الذي لم يرسل موقعه خلال هذه المدة لا يستقبل طلبات"], search_timeout_min: ["أقصى مدة بحث (دقيقة)", "Max search time (min)"],
    use_road_eta: ["استخدام زمن الطريق الفعلي للترتيب", "Rank by road travel time"] },
  commission: { type: ["نوع العمولة (percent/fixed)", "Commission type (percent/fixed)"], value: ["قيمة العمولة الافتراضية", "Default commission value"] },
  loyalty: { enabled: ["تفعيل نظام النقاط", "Loyalty enabled"], points_per_1000: ["نقاط لكل 1000 د.ع", "Points per 1,000 IQD"], subscription_bonus: ["نقاط شراء اشتراك", "Subscription bonus points"],
    referral_referrer: ["نقاط صاحب الدعوة", "Referrer points"], referral_referee: ["نقاط المدعو", "Referee points"], point_value_iqd: ["قيمة النقطة (د.ع)", "Point value (IQD)"],
    max_redeem_percent: ["أقصى نسبة دفع بالنقاط %", "Max % payable by points"], min_redeem_points: ["أقل نقاط للاستخدام", "Min points to redeem"] },
  wallet: { min_topup: ["أقل مبلغ شحن", "Min top-up"], max_topup: ["أعلى مبلغ شحن", "Max top-up"], max_balance: ["أقصى رصيد للمحفظة", "Max wallet balance"], refund_destination: ["وجهة الاسترداد", "Refund destination"] },
  captain_wallet: { pending_hold_hours: ["مدة تعليق الأرباح (ساعة)", "Earnings hold (hours)"], min_withdrawal: ["أقل مبلغ سحب", "Min withdrawal"], max_cash_debt: ["أقصى مديونية نقدية للكابتن", "Max captain cash debt", "يتوقف إسناد الطلبات النقدية للكابتن عند تجاوزها"] },
  orders: { customer_cancel_until: ["يستطيع الزبون الإلغاء حتى حالة", "Customer can cancel until status"], allow_cash: ["السماح بالدفع النقدي", "Allow cash"], allow_wallet: ["السماح بالدفع بالمحفظة", "Allow wallet"], allow_gateway: ["السماح بالدفع الإلكتروني", "Allow online payment"],
    instant_enabled: ["الطلب الآن (الفوري) شغّال", "Orders for right now are on", "إذا طفيته الزبون ما يگدر يطلب «الآن»، بس يگدر يحجز موعد لاحق"],
    instant_off_ar: ["الرسالة للزبون وقت الإيقاف (عربي)", "Message while paused (Arabic)"], instant_off_en: ["الرسالة للزبون وقت الإيقاف (إنجليزي)", "Message while paused (English)"] },
  gifts: { expiry_days: ["صلاحية الهدية (يوم)", "Gift expiry (days)"], max_balance_gift: ["أقصى هدية رصيد", "Max balance gift"] },
  coverage: { require_zone: ["رفض الطلبات خارج المناطق", "Reject orders outside zones"] },
  captain: { enforce_schedule: ["إلزام أوقات العمل", "Enforce working hours"], auto_offline_after_min: ["تحويل الكابتن الصامت لغير متاح بعد (دقيقة)", "Auto-offline silent captains after (min)"],
    location_history_days: ["مدة الاحتفاظ بسجل المواقع (يوم)", "Location history retention (days)", "خصوصية الموقع: تُحذف السجلات الأقدم تلقائياً"] },
  booking: { enabled: ["تفعيل الحجز المسبق", "Scheduled booking on"], days_ahead: ["كم يوم قدّام يگدر الزبون يحجز", "Days ahead customers can book"],
    slot_min: ["الفرق بين المواعيد (دقيقة)", "Slot step (min)"], lead_min: ["أقل مدة قبل الموعد (دقيقة)", "Minimum notice (min)"],
    buffer_min: ["استراحة الكابتن بين الطلبات (دقيقة)", "Captain break between jobs (min)", "تُضاف بعد كل غسلة قبل الموعد اللي بعده"],
    start_lead_min: ["يتحرك الكابتن قبل الموعد بـ (دقيقة)", "Captain sets off before (min)"], break_from: ["بداية استراحة الكباتن اليومية", "Daily break from"], break_to: ["نهاية الاستراحة", "Daily break to"],
    customer_change_until_min: ["يگدر الزبون يعدّل الموعد لحد (دقيقة قبله)", "Customer can reschedule until (min before)"],
    customer_cancel_until_min: ["يگدر الزبون يلغي الحجز لحد (دقيقة قبله)", "Customer can cancel until (min before)"],
    late_alert_min: ["تنبيه التأخير بعد (دقيقة)", "Late alert after (min)"], hours: ["أيام وساعات العمل", "Working days & hours"] },
  photos: { enabled: ["تصوير السيارة قبل وبعد الغسيل", "Before/after car photos", "اختياري للكابتن ويگدر يتخطاه"], show_to_customer: ["إظهار الصور للزبون بعد انتهاء الغسلة", "Show photos to the customer when done"], retention_days: ["مدة حفظ الصور (يوم)", "Keep photos for (days)", "صور السيارات وصور المحادثة الأقدم من هالمدة تنحذف وحدها حتى ما يمتلي السيرفر. 0 = تبقى دائماً"] },
  sounds: { enabled: ["تشغيل أصوات التنبيه", "Alert sounds on"], new_order: ["نغمة الطلب الجديد", "New order tone"], important: ["نغمة التنبيهات المهمة", "Important alert tone"] },
  support: { phone: ["هاتف الدعم", "Support phone"], whatsapp: ["واتساب", "WhatsApp"], email: ["البريد", "Email"], hours_ar: ["ساعات الدعم (عربي)", "Hours (AR)"], hours_en: ["ساعات الدعم (إنجليزي)", "Hours (EN)"], chat_enabled: ["المراسلة داخل التطبيق", "In-app messages", "الزبون يراسل الإدارة من التطبيق، وترد عليه من «محادثات الزبائن»"], chat_welcome_ar: ["رسالة الترحيب بالمحادثة (عربي)", "Chat welcome (AR)"], chat_welcome_en: ["رسالة الترحيب بالمحادثة (إنجليزي)", "Chat welcome (EN)"] },
  home_hero: { image_url: ["الصورة", "Picture"], title_ar: ["العنوان (عربي)", "Title (Arabic)", "فارغ = «احجز غسلة بمكانك»"], title_en: ["العنوان (إنجليزي)", "Title (English)"],
    subtitle_ar: ["السطر الثاني (عربي)", "Subtitle (Arabic)", "فارغ = «كابتن مركار يوصلك وين ما تكون»"], subtitle_en: ["السطر الثاني (إنجليزي)", "Subtitle (English)"] },
  thanks: { enabled: ["تفعيل ملصقات الشكر", "Thank-you stickers on", "بعد تقييم 4 أو 5 نجوم، الزبون يدز ملصق شكر للكابتن، واحد لكل غسلة"] },
  stamps: { enabled: ["تفعيل بطاقة الأختام", "Stamp card on", "ختم لكل غسلة مدفوعة، وبعد العدد المحدد الغسلة الجاية مجانية"],
    washes_needed: ["عدد الغسلات للحصول على غسلة مجانية", "Paid washes for a free one", "مثال: 4 = الغسلة الخامسة مجانية"],
    service_id: ["الغسلة المجانية تكون", "Free wash is"], expiry_days: ["صلاحية الغسلة المجانية (يوم)", "Free wash valid for (days)"] },
  reminders: { enabled: ["تفعيل التذكير الذكي", "Smart reminder on", "التطبيق يتعلم كل شكد يغسل الزبون، ومن يحين الوقت يدزله إشعار وبيه زر يعيد نفس الطلب"],
    default_days: ["المدة الافتراضية بين الغسلات (يوم)", "Default days between washes", "للزبون اللي غسل مرة وحدة بس، لأن ماكو بعد شي نتعلم منه"],
    min_days: ["أقل مدة (يوم)", "Shortest gap (days)", "حتى لو الزبون يغسل كل يومين، ما نذكره قبل هالمدة"],
    max_days: ["أكثر مدة (يوم)", "Longest gap (days)", "إذا الزبون يغسل نادراً، نذكره بعد هالمدة بالأكثر"],
    hour_from: ["يبدأ الإرسال الساعة (بتوقيت بغداد)", "Send from (Baghdad hour)", "مثال: 10 = من 10 الصبح"], hour_to: ["ينتهي الإرسال الساعة", "Send until (hour)", "مثال: 20 = لحد 8 بالليل"],
    title_ar: ["عنوان الإشعار (عربي)", "Title (Arabic)"], body_ar: ["نص الإشعار (عربي)", "Text (Arabic)", "{days} = عدد الأيام من آخر غسلة، {car} = اسم السيارة"],
    title_en: ["عنوان الإشعار (إنجليزي)", "Title (English)"], body_en: ["نص الإشعار (إنجليزي)", "Text (English)"] },
  two_captains: { helper_share_percent: ["نصيب الكابتن الثاني من حصة الكباتن (%)", "Second captain's part of the captains' share (%)", "مثال: 50 = تنقسم حصة الكباتن بالنص بين الاثنين"] },
  order_note: { enabled: ["إظهار الملاحظة للزبون", "Show the note to customers", "تطلع بملخص الطلب قبل ما يأكد"], text_ar: ["نص الملاحظة (عربي)", "Note (Arabic)"], text_en: ["نص الملاحظة (إنجليزي)", "Note (English)"] },
  welcome_offer: { enabled: ["إظهار النافذة", "Show the pop-up", "تطلع أول ما يفتح التطبيق للزائر وللزبون اللي بعده ما طلب، مرة باليوم"], code: ["كود الخصم", "Promo code", "النسبة تنأخذ من نفس الكود بصفحة «أكواد الخصم». إذا الكود موقوف أو منتهي، النافذة تختفي وحدها"],
    title_ar: ["العنوان (عربي)", "Title (Arabic)"], title_en: ["العنوان (إنجليزي)", "Title (English)"], text_ar: ["النص (عربي)", "Text (Arabic)"], text_en: ["النص (إنجليزي)", "Text (English)"] },
  store: { ios_customer: ["رابط مركار على App Store", "mrcar on the App Store", "يطلع بصفحة الموقع الرئيسية. اتركه فارغ حتى يطلع «قريباً»"], android_customer: ["رابط مركار على Google Play", "mrcar on Google Play"],
    ios_captain: ["رابط مركار كابتن على App Store", "mrcar Captain on the App Store"], android_captain: ["رابط مركار كابتن على Google Play", "mrcar Captain on Google Play"] },
};
const SECTIONS: [string, string, string][] = [["dispatch", "توزيع الطلبات", "Dispatch"], ["booking", "الحجز المسبق وساعات العمل", "Booking & hours"],
  ["sounds", "نغمات الإشعارات", "Notification sounds"], ["photos", "تصوير السيارة", "Car photos"], ["commission", "العمولة", "Commission"], ["orders", "الطلبات والدفع", "Orders & payment"], ["coverage", "التغطية", "Coverage"],
  ["captain", "الكباتن", "Captains"], ["captain_wallet", "محافظ الكباتن", "Captain wallets"], ["wallet", "محافظ الزبائن", "Customer wallets"], ["loyalty", "الولاء والنقاط", "Loyalty"],
  ["gifts", "الهدايا", "Gifts"], ["support", "الدعم", "Support"], ["home_hero", "صور الرئيسية", "Home pictures"], ["welcome_offer", "عرض أول غسلة", "First-wash offer"], ["order_note", "ملاحظة الطلب", "Order note"], ["two_captains", "الكابتن الثاني (VIP)", "Second captain (VIP)"], ["family", "طلب العائلة", "Family order"], ["reminders", "التذكير الذكي", "Smart reminder"], ["alerts", "إشعارات الإدارة (تيليكرام والإيميل)", "Staff alerts (Telegram & email)"], ["thanks", "شكر الكابتن", "Captain thanks"], ["stamps", "بطاقة الأختام", "Stamp card"], ["vehicle_fields", "معلومات سيارة الزبون", "Customer car details"], ["captain_documents", "مستمسكات الكابتن", "Captain documents"], ["store", "روابط المتاجر", "App stores"]];

export function Settings() {
  const { data, error, reload } = useLoad<any>(api, "/admin/settings");
  const [sec, setSec] = useState("dispatch");
  const [draft, setDraft] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const svc = useLoad<any>(api, sec === "stamps" ? "/admin/services" : null, [sec]);
  const mainServices = (Array.isArray(svc.data) ? svc.data : svc.data?.rows ?? svc.data?.items ?? []).filter((x: any) => x.kind === "main");
  useEffect(() => { if (data) setDraft(structuredClone(data[sec] ?? {})); }, [data, sec]);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data || !draft) return <SkeletonCards n={3} />;
  const labels = LABELS[sec] ?? {};
  const changed = JSON.stringify(draft) !== JSON.stringify(data[sec]);
  return (
    <>
      <PageHead title={L("إعدادات النظام", "System settings")} sub={L("كل تغيير يُطبَّق فوراً ويُسجَّل في سجل التدقيق", "Changes apply immediately and are audited")} />
      <div className="row wrap" style={{ marginBottom: 14 }}>{SECTIONS.map(([k, ar, en]) => <button key={k} className={`chip ${sec === k ? "on" : ""}`} onClick={() => setSec(k)}>{L(ar, en)}</button>)}</div>
      <div className="card stack" style={{ maxWidth: 720 }}>
        {sec === "sounds" && <SoundsEditor draft={draft} setDraft={setDraft} />}
        {sec === "home_hero" && <HeroEditor draft={draft} setDraft={setDraft} />}
        {sec === "vehicle_fields" && <VehicleFieldsEditor draft={draft} setDraft={setDraft} />}
        {sec === "captain_documents" && <DocsEditor draft={draft} setDraft={setDraft} />}
        {sec === "family" && <FamilyEditor draft={draft} setDraft={setDraft} />}
        {sec === "reminders" && <ReminderStats draft={draft} />}
        {sec === "alerts" && <AlertsEditor draft={draft} setDraft={setDraft} saved={data.alerts} />}
        {sec !== "vehicle_fields" && sec !== "captain_documents" && sec !== "family" && sec !== "alerts" && Object.entries(draft)
          .sort(([a], [b]) => sec !== "reminders" ? 0 : (Object.keys(labels).indexOf(a) + 1 || 99) - (Object.keys(labels).indexOf(b) + 1 || 99)).map(([k, v]) => {
          if (sec === "sounds" && k !== "enabled") return null;
          if (sec === "home_hero") return null; // all of it is in HeroEditor
          if (k === "zone_min") return null;
          if (k === "hours" && sec === "booking") return <HoursEditor key={k} value={v as any} onChange={(h) => setDraft({ ...draft, hours: h })} />;
          const lb = labels[k];
          const label = lb ? L(lb[0], lb[1]) : k;
          return <div key={k}>
            {typeof v === "boolean" ? <div className="row between"><div><div className="small bold">{label}</div>{lb?.[2] && <div className="xs muted">{lb[2]}</div>}</div><Switch on={v} onChange={(x) => setDraft({ ...draft, [k]: x })} /></div>
              : <Field label={label} hint={lb?.[2]}>
                  {k === "mode" && sec === "dispatch" ? <div className="stack-sm">
                      {[["nearest", "أقرب كابتن بالتسلسل", "Nearest captain, one at a time", "الطلب يروح لأقرب كابتن، وإذا ما قبل خلال المدة يروح للي بعده"],
                        ["zone_pool", "كل كباتن المنطقة يشوفون الطلب", "Every captain in the zone sees it", "أول كابتن يقبل ياخذ الطلب ويختفي عند الباقين"]].map(([val, ar, en, hint]) => (
                        <button key={val} type="button" className={`opt-card ${v === val ? "on" : ""}`} onClick={() => setDraft({ ...draft, mode: val })}><b className="small">{L(ar, en)}</b><span className="xs muted">{hint}</span></button>))}
                    </div>
                    : k === "offer_timeout_sec" ? <div className="row wrap">
                      {[15, 30, 45, 60].map((n) => <button key={n} type="button" className={`chip ${v === n ? "on" : ""}`} onClick={() => setDraft({ ...draft, [k]: n })}>{n} {L("ثانية", "s")}</button>)}
                      <input className="input ltr num" style={{ width: 110 }} type="number" min={10} max={600} value={String(v)} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) || 0 })} aria-label={L("مدة مخصصة", "Custom")} />
                    </div>
                    : (k === "break_from" || k === "break_to") ? <input className="input ltr" type="time" value={String(v ?? "")} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
                    : k === "customer_cancel_until" ? <select className="input" value={String(v)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}>
                      {["received", "searching", "accepted", "en_route", "arrived"].map((s) => <option key={s} value={s}>{s}</option>)}</select>
                    : k === "service_id" && sec === "stamps" ? <select className="input" value={String(v ?? "")} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}>
                      {(mainServices ?? []).map((x: any) => <option key={x.id} value={x.id}>{pick(x, "name")}</option>)}</select>
                    : k === "type" && sec === "commission" ? <select className="input" value={String(v)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}><option value="percent">{L("نسبة مئوية", "Percent")}</option><option value="fixed">{L("مبلغ ثابت", "Fixed")}</option></select>
                    : <input className={`input ${typeof v === "number" ? "ltr num" : ""}`} dir={k.endsWith("_en") ? "ltr" : undefined} type={typeof v === "number" ? "number" : "text"} step="any" value={String(v ?? "")}
                        onChange={(e) => setDraft({ ...draft, [k]: typeof v === "number" ? (e.target.value === "" ? 0 : Number(e.target.value)) : e.target.value })} />}
                </Field>}
          </div>;
        })}
        <div className="row">
          <Button variant="primary" loading={busy} disabled={!changed} onClick={async () => {
            setBusy(true);
            try { await api.put(`/admin/settings/${sec}`, draft); toast.success(L("حُفظت الإعدادات", "Settings saved")); void reload(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
          }}>{L("حفظ", "Save")}</Button>
          {changed && <Button variant="secondary" onClick={() => setDraft(structuredClone(data[sec]))}>{L("تراجع", "Revert")}</Button>}
        </div>
      </div>
    </>
  );
}

export function ContentPages() {
  const { data, error, reload } = useLoad<any[]>(api, "/admin/content-pages");
  const [key, setKey] = useState("terms");
  const [f, setF] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { const p = data?.find((x) => x.key === key); setF(p ? { title_ar: p.title_ar, title_en: p.title_en, body_ar: p.body_ar, body_en: p.body_en } : { title_ar: "", title_en: "", body_ar: "", body_en: "" }); }, [data, key]);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data || !f) return <SkeletonCards n={2} />;
  return (
    <>
      <PageHead title={L("الصفحات", "Pages")} sub={L("الشروط وسياسة الخصوصية ومن نحن وتواصل معنا", "Terms, privacy, about and contact")} />
      <Tabs value={key} onChange={setKey} options={data.map((p) => ({ value: p.key, label: pick(p, "title") }))} />
      <div className="card stack" style={{ marginTop: 14 }}>
        <div className="grid-2">
          <Field label={L("العنوان بالعربية", "Title (AR)")}><input className="input" value={f.title_ar} onChange={(e) => setF({ ...f, title_ar: e.target.value })} /></Field>
          <Field label={L("العنوان بالإنجليزية", "Title (EN)")}><input className="input ltr" value={f.title_en} onChange={(e) => setF({ ...f, title_en: e.target.value })} /></Field>
        </div>
        <Field label={L("المحتوى بالعربية", "Body (AR)")}><textarea className="input" style={{ minHeight: 220 }} value={f.body_ar} onChange={(e) => setF({ ...f, body_ar: e.target.value })} /></Field>
        <Field label={L("المحتوى بالإنجليزية", "Body (EN)")}><textarea className="input ltr" style={{ minHeight: 220 }} value={f.body_en} onChange={(e) => setF({ ...f, body_en: e.target.value })} /></Field>
        <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true);
          try { await api.put(`/admin/content-pages/${key}`, f); toast.success(L("تم الحفظ", "Saved")); void reload(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </>
  );
}

const PERM: Record<string, [string, string]> = {
  "dashboard.view": ["عرض لوحة المعلومات", "View dashboard"], "map.view": ["الخريطة الحية", "Live map"], "orders.view": ["عرض الطلبات", "View orders"], "orders.manage": ["إدارة الطلبات", "Manage orders"],
  "orders.refund": ["استرداد المبالغ", "Refunds"], "customers.view": ["عرض الزبائن", "View customers"], "customers.manage": ["إدارة الزبائن", "Manage customers"], "wallets.adjust": ["تعديل المحافظ", "Adjust wallets"],
  "captains.view": ["عرض الكباتن", "View captains"], "captains.manage": ["إدارة الكباتن", "Manage captains"], "captains.finance": ["مالية الكباتن", "Captain finance"], "rewards.manage": ["مكافآت الكباتن", "Captain bonuses"],
  "zones.manage": ["المناطق", "Zones"], "catalog.manage": ["الخدمات والأسعار", "Services & prices"], "subscriptions.manage": ["الاشتراكات", "Subscriptions"], "loyalty.manage": ["الولاء", "Loyalty"],
  "payments.manage": ["بوابات الدفع", "Gateways"], "finance.view": ["التقارير المالية", "Finance"], "notifications.send": ["إرسال الإشعارات", "Send notifications"], "content.manage": ["المحتوى", "Content"],
  "settings.manage": ["الإعدادات", "Settings"], "staff.manage": ["الموظفون والصلاحيات", "Staff & roles"], "audit.view": ["سجل التدقيق", "Audit log"],
};

export function Staff() {
  const staff = useLoad<any[]>(api, "/admin/staff");
  const roles = useLoad<any[]>(api, "/admin/roles");
  const perms = useLoad<string[]>(api, "/admin/permissions");
  const { me, can } = useAdmin();
  const branches = useLoad<any[]>(api, can("branches.manage") ? "/admin/branches" : null);
  const [tab, setTab] = useState<"staff" | "roles">("staff");
  const [editStaff, setEditStaff] = useState<any>(null);
  const [editRole, setEditRole] = useState<any>(null);
  const toast = useToast();
  if (staff.error) return <ErrorBox message={staff.error} onRetry={staff.reload} />;
  return (
    <>
      <PageHead title={L("الموظفون والصلاحيات", "Staff & roles")} actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => tab === "staff" ? setEditStaff({}) : setEditRole({ permissions: [] })}>{tab === "staff" ? L("موظف جديد", "New staff") : L("دور جديد", "New role")}</Button>} />
      <Tabs value={tab} onChange={setTab} options={[{ value: "staff", label: L("الموظفون", "Staff") }, { value: "roles", label: L("الأدوار", "Roles") }]} />
      <div style={{ height: 14 }} />
      {tab === "staff" ? (!staff.data ? <SkeletonCards n={3} h={44} /> : (
        <Table head={[L("الاسم", "Name"), L("البريد", "Email"), L("الهاتف", "Phone"), L("الدور", "Role"), L("الحالة", "Status"), L("آخر دخول", "Last login"), ""]}>
          {staff.data.map((s) => <tr key={s.id}><td className="bold">{s.name}{s.id === me?.id && <Badge tone="aqua">{L("أنت", "You")}</Badge>}</td><td className="ltr" style={{ textAlign: "start" }}>{s.email}</td><td className="ltr" style={{ textAlign: "start" }}>{s.phone ?? "—"}</td><td>{s.role_name_ar}{s.branch_name_ar && <div className="xs muted">{s.branch_name_ar}</div>}</td>
            <td><Badge tone={s.is_active ? "success" : ""}>{s.is_active ? L("فعّال", "Active") : L("معطّل", "Disabled")}</Badge></td><td className="xs">{s.last_login_at ? dateTime(s.last_login_at) : "—"}</td>
            <td><Button size="sm" variant="ghost" onClick={() => setEditStaff(s)}>{L("تعديل", "Edit")}</Button></td></tr>)}
        </Table>
      )) : (!roles.data ? <SkeletonCards n={3} h={44} /> : (
        <Table head={[L("الدور", "Role"), L("الصلاحيات", "Permissions"), ""]}>
          {roles.data.map((r) => <tr key={r.id}><td className="bold">{pick(r, "name")}<div className="xs faint">{r.key}</div></td>
            <td><div className="row wrap" style={{ gap: 4 }}>{r.permissions.includes("*") ? <Badge tone="ink">{L("كل الصلاحيات", "Everything")}</Badge> : r.permissions.map((p: string) => <Badge key={p}>{PERM[p] ? L(PERM[p][0], PERM[p][1]) : p}</Badge>)}</div></td>
            <td>{r.key !== "super_admin" && <Button size="sm" variant="ghost" onClick={() => setEditRole(r)}>{L("تعديل", "Edit")}</Button>}</td></tr>)}
        </Table>
      ))}

      <StaffSheet row={editStaff} roles={roles.data ?? []} branches={branches.data ?? []} onClose={() => setEditStaff(null)} onDone={() => { setEditStaff(null); void staff.reload(); toast.success(L("تم الحفظ", "Saved")); }} />
      <RoleSheet row={editRole} perms={perms.data ?? []} onClose={() => setEditRole(null)} onDone={() => { setEditRole(null); void roles.reload(); toast.success(L("تم الحفظ", "Saved")); }} />
    </>
  );
}

function StaffSheet({ row, roles, branches, onClose, onDone }: { row: any; roles: any[]; branches: any[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<any>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (row) { setErr(null); setF({ name: row.name ?? "", email: row.email ?? "", role_id: row.role_id ?? roles.find((r) => r.key !== "super_admin")?.id, is_active: row.is_active ?? true, password: "", phone: row.phone ?? "", branch_id: row.branch_id ?? null }); } }, [row]);
  const isNew = row && !row.id;
  return (
    <Sheet open={!!row} onClose={onClose} title={isNew ? L("موظف جديد", "New staff member") : L("تعديل الموظف", "Edit staff member")}>
      <div className="stack">
        <Field label={L("الاسم", "Name")}><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        {isNew && <Field label={L("البريد الإلكتروني", "Email")}><input className="input ltr" type="email" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>}
        <Field label={L("رقم الهاتف في تطبيق مركار (اختياري)", "Phone in the mrcar app (optional)")}
          hint={L("عند تسجيل الدخول بهذا الرقم في تطبيق الزبون تظهر «لوحة التحكم» في صفحة حسابي، وتُفتح بكلمة مرور الموظف.", "Signing into the customer app with this number shows “Control panel” under Account, unlocked with the staff password.")}>
          <input className="input ltr" type="tel" inputMode="tel" placeholder="07xxxxxxxxx" value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label={L("الدور", "Role")}><select className="input" value={f.role_id ?? ""} onChange={(e) => setF({ ...f, role_id: Number(e.target.value) })}>{roles.map((r) => <option key={r.id} value={r.id}>{pick(r, "name")}</option>)}</select></Field>
        {branches.length > 0 && <Field label={L("الفرع", "Branch")} hint={L("حساب الفرع يشوف شغل فرعه بس", "A branch account sees only its branch's work")}>
          <select className="input" value={f.branch_id ?? ""} onChange={(e) => setF({ ...f, branch_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{L("الإدارة العامة (كل شي)", "Head office (everything)")}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{pick(b, "name")}</option>)}
          </select></Field>}
        <Field label={isNew ? L("كلمة المرور (10 أحرف على الأقل)", "Password (min 10 chars)") : L("كلمة مرور جديدة (اختياري)", "New password (optional)")}><input className="input ltr" type="password" autoComplete="new-password" value={f.password ?? ""} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {!isNew && <div className="row between"><span className="small">{L("الحساب فعّال", "Account active")}</span><Switch on={!!f.is_active} onChange={(v) => setF({ ...f, is_active: v })} /></div>}
        <div className="xs muted">{L("تعطيل الحساب أو تغيير كلمة المرور يُنهي كل جلساته فوراً.", "Disabling or changing the password ends all their sessions.")}</div>
        {err && <div className="small" style={{ color: "var(--danger)" }}>{err}</div>}
        <Button variant="primary" loading={busy} onClick={async () => {
          setBusy(true); setErr(null);
          try {
            if (isNew) await api.post("/admin/staff", { name: f.name, email: f.email, password: f.password, role_id: f.role_id, phone: f.phone || undefined, branch_id: f.branch_id ?? undefined });
            else await api.put(`/admin/staff/${row.id}`, { name: f.name, role_id: f.role_id !== row.role_id ? f.role_id : undefined, is_active: f.is_active !== row.is_active ? f.is_active : undefined, password: f.password || undefined, phone: (f.phone ?? "") !== (row.phone ?? "") ? f.phone : undefined,
              branch_id: (f.branch_id ?? null) !== (row.branch_id ?? null) ? f.branch_id : undefined });
            onDone();
          } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </Sheet>
  );
}

function RoleSheet({ row, perms, onClose, onDone }: { row: any; perms: string[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<any>({ permissions: [] });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (row) { setErr(null); setF({ key: row.key ?? "", name_ar: row.name_ar ?? "", name_en: row.name_en ?? "", permissions: row.permissions ?? [] }); } }, [row]);
  const isNew = row && !row.id;
  return (
    <Sheet open={!!row} onClose={onClose} title={isNew ? L("دور جديد", "New role") : L("تعديل الدور", "Edit role")} wide>
      <div className="stack">
        <div className="grid-2">
          {isNew && <Field label={L("المعرّف (إنجليزي)", "Key")}><input className="input ltr" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} /></Field>}
          <Field label={L("الاسم بالعربية", "Arabic name")}><input className="input" value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></Field>
          <Field label={L("الاسم بالإنجليزية", "English name")}><input className="input ltr" value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field>
        </div>
        <div className="grid-2">{perms.map((p) => (
          <label key={p} className="row small" style={{ cursor: "pointer" }}><input type="checkbox" checked={f.permissions.includes(p)} onChange={(e) => setF({ ...f, permissions: e.target.checked ? [...f.permissions, p] : f.permissions.filter((x: string) => x !== p) })} />
            {PERM[p] ? L(PERM[p][0], PERM[p][1]) : p}</label>))}</div>
        {err && <div className="small" style={{ color: "var(--danger)" }}>{err}</div>}
        <Button variant="primary" onClick={async () => {
          setErr(null);
          try { if (isNew) await api.post("/admin/roles", f); else await api.put(`/admin/roles/${row.id}`, { name_ar: f.name_ar, name_en: f.name_en, permissions: f.permissions }); onDone(); } catch (e: any) { setErr(e.message); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </Sheet>
  );
}

export function Audit() {
  const [entity, setEntity] = useState("");
  const [offset, setOffset] = useState(0);
  const qs = new URLSearchParams({ limit: "100", offset: String(offset), ...(entity ? { entity } : {}) }).toString();
  const { data, error, reload } = useLoad<any[]>(api, `/admin/audit?${qs}`, [qs]);
  const [open, setOpen] = useState<any>(null);
  return (
    <>
      <PageHead title={L("سجل التدقيق", "Audit log")} sub={L("كل إجراء حساس بواسطة الموظفين: من، متى، ماذا تغيّر، ولماذا. السجل غير قابل للتعديل.", "Every sensitive staff action: who, when, what changed and why. Append-only.")} />
      <div className="toolbar"><select className="input" value={entity} onChange={(e) => { setOffset(0); setEntity(e.target.value); }}>
        <option value="">{L("كل العناصر", "All entities")}</option>{["order", "customer", "captain", "captain_document", "withdrawal", "zone", "settings", "service_prices", "subscription_plans", "promo_codes", "payment_gateways", "admins", "admin_roles", "notification_campaigns", "content_pages"].map((e) => <option key={e} value={e}>{e}</option>)}
      </select></div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={6} h={40} /> : <>
        <Table head={[L("الوقت", "Time"), L("الموظف", "Staff"), L("الإجراء", "Action"), L("العنصر", "Entity"), L("السبب", "Reason"), "IP", ""]} empty={!data.length}>
          {data.map((a) => <tr key={a.id}><td className="xs">{dateTime(a.created_at)}</td><td>{a.admin_name ?? "—"}</td><td><code>{a.action}</code></td><td className="xs">{a.entity}{a.entity_id ? ` • ${String(a.entity_id).slice(0, 8)}` : ""}</td>
            <td className="small">{a.reason}</td><td className="xs ltr">{a.ip}</td><td>{(a.before || a.after) && <Button size="sm" variant="ghost" onClick={() => setOpen(a)}>{L("التفاصيل", "Details")}</Button>}</td></tr>)}
        </Table>
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>{L("الأحدث", "Newer")}</Button>
          <Button size="sm" variant="secondary" disabled={data.length < 100} onClick={() => setOffset(offset + 100)}>{L("الأقدم", "Older")}</Button>
        </div>
      </>}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.action} wide>
        {open && <div className="grid-2" style={{ alignItems: "start" }}>
          <div><div className="small bold">{L("قبل", "Before")}</div><pre className="xs ltr" style={{ whiteSpace: "pre-wrap", background: "var(--surface-2)", padding: 10, borderRadius: 10, maxHeight: 420, overflow: "auto" }}>{JSON.stringify(open.before, null, 2)}</pre></div>
          <div><div className="small bold">{L("بعد", "After")}</div><pre className="xs ltr" style={{ whiteSpace: "pre-wrap", background: "var(--surface-2)", padding: 10, borderRadius: 10, maxHeight: 420, overflow: "auto" }}>{JSON.stringify(open.after, null, 2)}</pre></div>
        </div>}
      </Sheet>
    </>
  );
}

/** Suspicious activity: failed staff logins, wrong login codes, refused permissions, rate limits, forged payments. */
export function SecurityLog() {
  const [kind, setKind] = useState("");
  const [offset, setOffset] = useState(0);
  const qs = new URLSearchParams({ limit: "100", offset: String(offset), ...(kind ? { kind } : {}) }).toString();
  const { data, error, reload } = useLoad<{ events: any[]; summary: { kind: string; n: number; ips: number }[]; kinds: Record<string, string> }>(api, `/admin/security-events?${qs}`, [qs]);
  const name = (k: string) => data?.kinds[k] ?? k;
  return (
    <>
      <PageHead title={L("سجل الأمان", "Security log")} sub={L("كل نشاط مشبوه: دخول إدارة فاشل، رموز غلط، محاولات بدون صلاحية، تجاوز حد الطلبات، ومحاولات تزوير الدفع. إذا تكرر شي يوصلك تنبيه.", "Suspicious activity: failed staff logins, wrong codes, refused permissions, rate limits and forged payments. Repeats raise an alert.")}
        actions={<Button size="sm" variant="secondary" onClick={reload}>{L("تحديث", "Refresh")}</Button>} />
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={6} h={40} /> : <>
        <div className="card stack-sm" style={{ marginBottom: 12 }}>
          <div className="small bold">{L("آخر 24 ساعة", "Last 24 hours")}</div>
          {data.summary.length ? <div className="row wrap" style={{ gap: 8 }}>
            {data.summary.map((s) => <button key={s.kind} type="button" className={`chip ${kind === s.kind ? "on" : ""}`} onClick={() => { setOffset(0); setKind(kind === s.kind ? "" : s.kind); }}>
              {name(s.kind)} <b>{s.n}</b> <span className="xs muted">({s.ips} IP)</span></button>)}
          </div> : <div className="small muted">{L("ماكو أي نشاط مشبوه ✅", "No suspicious activity ✅")}</div>}
        </div>
        <div className="toolbar"><select className="input" value={kind} onChange={(e) => { setOffset(0); setKind(e.target.value); }}>
          <option value="">{L("كل الأنواع", "All kinds")}</option>{Object.entries(data.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></div>
        <Table head={[L("الوقت", "Time"), L("النوع", "Kind"), "IP", L("الحساب", "Account"), L("المسار", "Path"), L("التفاصيل", "Details")]} empty={!data.events.length}>
          {data.events.map((e) => <tr key={e.id}><td className="xs">{dateTime(e.created_at)}</td><td><Badge tone={/payment|token|locked/.test(e.kind) ? "danger" : "warning"}>{name(e.kind)}</Badge></td>
            <td className="xs ltr">{e.ip ?? "—"}</td><td className="xs ltr">{e.subject ?? "—"}</td><td className="xs ltr">{e.path ?? "—"}</td>
            <td className="xs ltr">{e.detail ? Object.entries(e.detail).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" • ").slice(0, 140) : ""}</td></tr>)}
        </Table>
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>{L("الأحدث", "Newer")}</Button>
          <Button size="sm" variant="secondary" disabled={data.events.length < 100} onClick={() => setOffset(offset + 100)}>{L("الأقدم", "Older")}</Button>
        </div>
      </>}
    </>
  );
}

const DAYS: [string, string][] = [["الأحد", "Sun"], ["الاثنين", "Mon"], ["الثلاثاء", "Tue"], ["الأربعاء", "Wed"], ["الخميس", "Thu"], ["الجمعة", "Fri"], ["السبت", "Sat"]];

/** Which days customers can book and the hours on each (one range per day; a day switched off takes no bookings). */
/**
 * Working days and hours for bookings. One range per day; an end at or before the start runs past midnight
 * (00:00 – 00:00 = open all 24 hours). Quick presets fill every day at once.
 */
function HoursEditor({ value, onChange }: { value: Record<string, [string, string][]>; onChange: (v: Record<string, [string, string][]>) => void }) {
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("22:00");
  const allDays = (r: [string, string] | null) => onChange(Object.fromEntries(DAYS.map((_, i) => [String(i), r ? [r] : []])));
  const is24 = (r?: [string, string]) => !!r && r[0] === r[1];
  const label = (r: [string, string]) => is24(r) ? L("24 ساعة", "24 hours")
    : r[1] <= r[0] ? L(`${r[0]} – ${r[1]} (لليوم الثاني)`, `${r[0]} – ${r[1]} (next day)`) : `${r[0]} – ${r[1]}`;
  return (
    <div className="stack">
      <div className="card flat stack-sm hours-quick">
        <div className="small bold">{L("تطبيق نفس الدوام على كل الأيام", "Same hours for every day")}</div>
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="chip" onClick={() => allDays(["00:00", "00:00"])}>{L("24 ساعة (00:00 – 00:00)", "24 hours (00:00 – 00:00)")}</button>
          <button type="button" className="chip" onClick={() => allDays(["10:00", "22:00"])}>{L("10 الصبح – 10 بالليل", "10 am – 10 pm")}</button>
          <button type="button" className="chip" onClick={() => allDays(["08:00", "20:00"])}>{L("8 الصبح – 8 بالليل", "8 am – 8 pm")}</button>
        </div>
        <div className="row wrap" style={{ gap: 8, alignItems: "center" }}>
          <span className="small">{L("أو حدد:", "Or set:")}</span>
          <input className="input ltr" style={{ width: 130 }} type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span>–</span>
          <input className="input ltr" style={{ width: 130 }} type="time" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button size="sm" variant="secondary" onClick={() => allDays([from, to])}>{L("طبّق على كل الأيام", "Apply to all days")}</Button>
        </div>
        <div className="xs muted">{L("إذا وقت النهاية قبل البداية أو يساويها، الدوام يكمل لليوم الثاني. مثال: 00:00 – 00:00 = طول اليوم، و 16:00 – 02:00 = من 4 العصر لـ 2 بالليل.",
          "An end at or before the start runs into the next day: 00:00 – 00:00 = all day, 16:00 – 02:00 = 4 pm to 2 am.")}</div>
      </div>
      <div>
        <div className="small bold" style={{ marginBottom: 8 }}>{L("كل يوم لحاله", "Day by day")}</div>
        <div className="stack-sm">{DAYS.map(([ar, en], i) => {
          const r = value?.[String(i)]?.[0];
          const set = (x: [string, string][]) => onChange({ ...value, [String(i)]: x });
          return (
            <div key={i} className="row wrap hours-row" style={{ gap: 8 }}>
              <Switch on={!!r} onChange={(on) => set(on ? [["10:00", "22:00"]] : [])} />
              <span className="small" style={{ width: 70 }}>{L(ar, en)}</span>
              {r ? <>
                <input className="input ltr" style={{ width: 120 }} type="time" value={r[0]} onChange={(e) => set([[e.target.value, r[1]]])} /><span>–</span>
                <input className="input ltr" style={{ width: 120 }} type="time" value={r[1]} onChange={(e) => set([[r[0], e.target.value]])} />
                <button type="button" className={`chip ${is24(r) ? "on" : ""}`} onClick={() => set([is24(r) ? ["10:00", "22:00"] : ["00:00", "00:00"]])}>{L("24 ساعة", "24h")}</button>
                <span className="xs muted">{label(r)}</span>
              </> : <span className="xs muted">{L("عطلة — بدون حجوزات", "Closed — no bookings")}</span>}
            </div>
          );
        })}</div>
      </div>
    </div>
  );
}

/** Pick the order tones (built-in or uploaded), preview them, and switch sounds on/off. */
function SoundsEditor({ draft, setDraft }: { draft: any; setDraft: (d: any) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const row = (k: "new_order" | "important", ar: string, en: string) => {
    const urlKey = `${k}_url`;
    const url = draft[urlKey] || `/sounds/${draft[k]}.wav`;
    return (
      <div className="card flat stack-sm">
        <div className="small bold">{L(ar, en)}</div>
        <div className="row wrap">{TONES.map((t) => <button key={t.id} type="button" className={`chip ${!draft[urlKey] && draft[k] === t.id ? "on" : ""}`}
          onClick={() => { setDraft({ ...draft, [k]: t.id, [urlKey]: "" }); void previewUrl(`/sounds/${t.id}.wav`).catch(() => {}); }}>{L(t.ar, t.en)}</button>)}
          {draft[urlKey] && <span className="chip on">{L("نغمة مرفوعة", "Uploaded tone")}</span>}</div>
        <div className="row">
          <Button size="sm" variant="secondary" icon={<Play size={14} />} onClick={() => previewUrl(url).catch(() => toast.error(L("تعذر تشغيل الصوت", "Couldn't play the sound")))}>{L("معاينة", "Preview")}</Button>
          <label className="btn sm secondary" style={{ cursor: "pointer" }}>{busy === k ? <span className="spin" /> : <Upload size={14} />}{L("رفع نغمة", "Upload tone")}
            <input type="file" accept="audio/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
              const fd = new FormData(); fd.append("file", f); setBusy(k);
              try { const r = await api.upload("/admin/sounds", fd); setDraft({ ...draft, [urlKey]: r.url }); void previewUrl(r.url).catch(() => {}); toast.info(L("اضغط حفظ لاعتماد النغمة", "Press Save to use this tone")); }
              catch (err: any) { toast.error(err.message); } finally { setBusy(null); }
            }} /></label>
        </div>
      </div>
    );
  };
  return (
    <div className="stack">
      {row("new_order", "نغمة استقبال الطلب الجديد", "New order tone")}
      {row("important", "نغمة التنبيهات المهمة (موعد بدأ، طلب أُسند إليك…)", "Important alerts (booking starts, order assigned…)")}
      <div className="xs muted">{L("على الآيفون والأندرويد، نغمة الإشعار والتطبيق مسكّر تكون من النغمات الجاهزة (المرفوعة تشتغل داخل التطبيق). وصوت الإشعار يتبع إعدادات صوت الموبايل.", "On iPhone and Android, notifications while the app is closed use the built-in tones (uploaded tones play inside the app), and follow the phone's sound settings.")}</div>
    </div>
  );
}

/** The big picture on the customer home screen: preview with the words on it, upload or go back to the built-in one. */
function HeroPreview({ src, title, sub }: { src: string; title: string; sub: string }) {
  return (
    <div style={{ position: "relative", borderRadius: 18, overflow: "hidden", aspectRatio: "2 / 1", background: "#111" }}>
      {src && <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to right, rgba(0,0,0,.65), transparent 70%)", color: "#fff", padding: 18, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-end" }}>
        <div style={{ width: "55%" }}><b style={{ fontSize: 20, display: "block" }}>{title}</b><span className="small">{sub}</span></div>
      </div>
    </div>
  );
}

function PictureUpload({ onDone, label }: { onDone: (url: string) => void; label: string }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <label className="btn secondary sm" style={{ cursor: "pointer" }}>
      {busy ? L("جاري الرفع…", "Uploading…") : label}
      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        const fd = new FormData(); fd.append("file", f); setBusy(true);
        try { const r = await api.upload("/admin/images", fd); onDone(r.url); toast.info(L("اضغط حفظ حتى تطلع الصورة بالتطبيق", "Press Save to show it in the app")); }
        catch (err: any) { toast.error(err.message); } finally { setBusy(false); }
      }} />
    </label>
  );
}

const HERO_LINKS: [string, string, string][] = [["/order", "الحجز", "Booking"], ["/subscriptions", "الاشتراكات", "Plans"], ["/gifts", "الهدايا", "Gifts"], ["/wheel", "عجلة الحظ", "Lucky wheel"],
  ["/loyalty", "النقاط والمكافآت", "Points & rewards"], ["/wallet", "المحفظة", "Wallet"], ["/support", "راسل الإدارة", "Message us"]];

/** The big picture on the customer home page: the first one, then the ones that take turns with it. */
function HeroEditor({ draft, setDraft }: { draft: any; setDraft: (d: any) => void }) {
  const slides: any[] = draft.slides ?? [];
  const setSlides = (x: any[]) => setDraft({ ...draft, slides: x });
  const change = (i: number, x: any) => setSlides(slides.map((s, k) => (k === i ? { ...s, ...x } : s)));
  const first = (
    <div className="card flat stack-sm">
      <b className="small">{L("الصورة 1 (الأساسية)", "Picture 1 (main)")}</b>
      <HeroPreview src={draft.image_url || "/img/book-wash.jpg"} title={draft.title_ar || "احجز غسلة بمكانك"} sub={draft.subtitle_ar || "كابتن مركار يوصلك وين ما تكون"} />
      <div className="row wrap">
        <PictureUpload label={L("تغيير الصورة", "Change the picture")} onDone={(url) => setDraft({ ...draft, image_url: url })} />
        {draft.image_url && <Button size="sm" variant="secondary" onClick={() => setDraft({ ...draft, image_url: "" })}>{L("رجّع الصورة الأصلية", "Back to the original")}</Button>}
      </div>
      <HeroWords v={draft} onChange={(x) => setDraft({ ...draft, ...x })} />
    </div>
  );
  return (
    <div className="stack">
      <div className="xs muted">{L("الصور تتبدل وحدها بالصفحة الرئيسية، والزبون يكدر يسحبها بإصبعه. الأفضل صورة عرضية (مثلاً 1200×600)، والكلام يطلع على يسارها.", "The pictures take turns on the home page and customers can swipe them. Wide pictures work best (e.g. 1200×600); the words sit on the left in Arabic.")}</div>
      {first}
      {slides.map((s, i) => (
        <div key={i} className="card flat stack-sm">
          <div className="row between"><b className="small">{L(`الصورة ${i + 2}`, `Picture ${i + 2}`)}</b><div className="row" style={{ gap: 6 }}>
            {i > 0 && <Button size="sm" variant="secondary" onClick={() => { const x = [...slides]; [x[i - 1], x[i]] = [x[i], x[i - 1]]; setSlides(x); }}>{L("قدّمها", "Move up")}</Button>}
            <Button size="sm" variant="soft-danger" onClick={() => setSlides(slides.filter((_, k) => k !== i))}>{L("حذف", "Remove")}</Button></div></div>
          <HeroPreview src={s.image_url} title={s.title_ar} sub={s.subtitle_ar} />
          <div className="row wrap"><PictureUpload label={L("تغيير الصورة", "Change the picture")} onDone={(url) => change(i, { image_url: url })} /></div>
          <HeroWords v={s} onChange={(x) => change(i, x)} />
          <Field label={L("من يدوس عليها يروح إلى", "Tapping it opens")}><select className="input" value={s.link || "/order"} onChange={(e) => change(i, { link: e.target.value })}>
            {HERO_LINKS.map(([v, ar, en]) => <option key={v} value={v}>{L(ar, en)}</option>)}</select></Field>
        </div>
      ))}
      {slides.length < 7 && <div className="row"><PictureUpload label={L("+ أضف صورة جديدة", "+ Add a picture")} onDone={(url) => setSlides([...slides, { image_url: url, title_ar: "", title_en: "", subtitle_ar: "", subtitle_en: "", link: "/order" }])} /></div>}
      {slides.length > 0 && <Field label={L("كل صورة تبقى (ثانية)", "Seconds per picture")} hint={L("من 3 إلى 30", "3 to 30")}><input className="input ltr num" type="number" min={3} max={30} value={String(draft.seconds ?? 5)} onChange={(e) => setDraft({ ...draft, seconds: Number(e.target.value) || 0 })} /></Field>}
    </div>
  );
}

function HeroWords({ v, onChange }: { v: any; onChange: (x: any) => void }) {
  const f = (k: string, ar: string, en: string, ltr?: boolean) => <Field label={L(ar, en)}><input className="input" dir={ltr ? "ltr" : undefined} maxLength={80} value={v[k] ?? ""} onChange={(e) => onChange({ [k]: e.target.value })} /></Field>;
  return <div className="hero-words">{f("title_ar", "العنوان (عربي)", "Title (Arabic)")}{f("subtitle_ar", "الوصف (عربي)", "Text (Arabic)")}{f("title_en", "العنوان (إنجليزي)", "Title (English)", true)}{f("subtitle_en", "الوصف (إنجليزي)", "Text (English)", true)}</div>;
}

// ---------------------------------------------------------------- what customers / captains are asked for
const CAR_FIELDS: [string, string, string, string][] = [["make", "شركة السيارة", "Make", "تويوتا"], ["model", "الموديل", "Model", "كامري"], ["year", "سنة الصنع", "Year", "2022"],
  ["color", "اللون", "Colour", "أبيض"], ["plate", "رقم اللوحة", "Plate", "بغداد 12345"], ["nickname", "اسم مختصر", "Nickname", "سيارة العائلة"]];

/** «طلب للعائلة»: on/off, the limits, and the price of each captain (the 1st, the 2nd, ...). */
/** Staff alerts outside the control panel: Telegram and email, each event on or off per channel. */
function AlertsEditor({ draft, setDraft, saved }: { draft: any; setDraft: (d: any) => void; saved: any }) {
  const toast = useToast();
  const st = useLoad<any>(api, "/admin/alerts/status");
  const [chats, setChats] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const ev = (k: string, ch: "telegram" | "email", def: boolean) => draft.events?.[k]?.[ch] ?? def;
  const setEv = (k: string, ch: "telegram" | "email", v: boolean, defs: any) =>
    setDraft({ ...draft, events: { ...(draft.events ?? {}), [k]: { telegram: ev(k, "telegram", defs.telegram), email: ev(k, "email", defs.email), [ch]: v } } });
  const test = async (channel: "telegram" | "email") => {
    if (dirty) { toast.error(L("احفظ التغييرات أول، وبعدها جرّب", "Save your changes first, then test")); return; }
    setBusy(channel);
    try { await api.post("/admin/alerts/test", { channel }); toast.success(L("انرسلت رسالة التجربة ✅", "Test message sent ✅")); }
    catch (e: any) { toast.error(e.message); } finally { setBusy(null); void st.reload(); }
  };
  const ok = st.data?.configured ?? {};
  const last = st.data?.last ?? {};
  const Status = ({ ch }: { ch: "telegram" | "email" }) => (
    <div className="xs" style={{ marginTop: 4 }}>
      {ok[ch] ? <span style={{ color: "var(--success, #16a34a)" }}>● {L("المفتاح موجود بالسيرفر", "Key set on the server")}</span>
        : <span style={{ color: "var(--danger)" }}>● {ch === "telegram" ? L("ناقص TELEGRAM_BOT_TOKEN بـ Render", "TELEGRAM_BOT_TOKEN missing in Render") : L("ناقص GMAIL_USER و GMAIL_APP_PASSWORD بـ Render", "GMAIL_USER / GMAIL_APP_PASSWORD missing in Render")}</span>}
      {last[ch] && <span className="muted"> · {last[ch].ok ? L("آخر إرسال نجح", "Last send OK") : L(`آخر إرسال فشل: ${last[ch].error ?? ""}`, `Last send failed: ${last[ch].error ?? ""}`)}</span>}
    </div>);
  const addChat = (id: string) => {
    const cur = String(draft.telegram_chats ?? "").split(/[\s,;،]+/).filter(Boolean);
    if (!cur.includes(id)) setDraft({ ...draft, telegram_chats: [...cur, id].join(", ") });
  };
  return (
    <div className="stack">
      <div className="card flat stack-sm">
        <div className="row between">
          <div><div className="small bold">✈️ {L("تيليكرام", "Telegram")}</div><div className="xs muted">{L("الإشعارات توصل لمحادثتك أو لمجموعة الإدارة بالتيليكرام فوراً", "Alerts arrive instantly in your chat or your staff group")}</div><Status ch="telegram" /></div>
          <Switch on={!!draft.telegram_enabled} onChange={(x) => setDraft({ ...draft, telegram_enabled: x })} />
        </div>
        <Field label={L("أرقام المحادثات", "Chat IDs")} hint={L("دوس «دوّر على المحادثات» بعد ما تدز رسالة للبوت أو تضيفه للمجموعة. تكدر تضيف أكثر من وحدة بينهن فارزة", "Press «Find chats» after messaging the bot or adding it to a group. Separate several with commas")}>
          <input className="input ltr" dir="ltr" value={draft.telegram_chats ?? ""} onChange={(e) => setDraft({ ...draft, telegram_chats: e.target.value })} placeholder="123456789, -1001234567890" />
        </Field>
        <div className="row wrap" style={{ gap: 8 }}>
          <Button size="sm" variant="secondary" loading={busy === "find"} disabled={!ok.telegram} onClick={async () => {
            setBusy("find");
            try { const r = await api.get("/admin/alerts/telegram/chats"); setChats(r); if (!r.length) toast.error(L("ماكو محادثات بعد — دز أي رسالة للبوت أو ضيفه للمجموعة، وبعدها دوّر مرة ثانية", "No chats yet — message the bot or add it to a group, then try again")); }
            catch (e: any) { toast.error(e.message); } finally { setBusy(null); }
          }}>{L("دوّر على المحادثات", "Find chats")}</Button>
          <Button size="sm" variant="secondary" loading={busy === "telegram"} disabled={!ok.telegram} onClick={() => test("telegram")}>{L("إرسال تجربة", "Send a test")}</Button>
        </div>
        <div className="row between">
          <div><div className="small bold">{L("الرد على الزبائن من التيليكرام", "Answer customers from Telegram")}</div>
            <div className="xs muted">{L("سوي رد (Reply) على رسالة الزبون بالتيليكرام، وجوابك يوصله داخل التطبيق. أي شخص بالمحادثات المضافة هنا يكدر يرد", "Reply to a customer's message in Telegram and it reaches them in the app. Anyone in the chats listed here can answer")}</div>
            {draft.telegram_replies !== false && ok.telegram && st.data && <div className="xs" style={{ marginTop: 4 }}>{st.data.replies?.ok ? <span style={{ color: "var(--success, #16a34a)" }}>● {L("شغّال", "Working")}</span>
              : <span style={{ color: "var(--danger)" }}>● {L("بعده ما اشتغل", "Not connected yet")}{st.data.replies?.error ? `: ${st.data.replies.error}` : ""}</span>}</div>}</div>
          <Switch on={draft.telegram_replies !== false} onChange={(x) => setDraft({ ...draft, telegram_replies: x })} />
        </div>
        <div className="row between wrap" style={{ gap: 8 }}>
          <div className="grow" style={{ minWidth: 200 }}><div className="small bold">📊 {L("ملخص الطلبات اليومي", "Daily orders summary")}</div>
            <div className="xs muted">{(draft.summary_hour ?? 0) < 6 ? L("يوصلك كل ليلة ملخص اليوم اللي خلص كامل.", "Every night: the full day that just ended.") : L("يوصلك ملخص اليوم لحد هالساعة، والطلبات اللي بعدها ما تنحسب بيه.", "Today up to this hour; later orders aren't in it.")} {L("وبأي وقت اكتب للبوت: ملخص، أو ملخص أمس، أو ملخص الأسبوع، أو ملخص الشهر", "Any time, send the bot /today, /yesterday, /week or /month")}</div></div>
          <select className="input" style={{ width: "auto" }} value={draft.summary_hour ?? 0} onChange={(e) => setDraft({ ...draft, summary_hour: Number(e.target.value) })} aria-label={L("ساعة الملخص", "Summary hour")}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h % 12 || 12}:00 {h < 12 ? L("ص", "AM") : L("م", "PM")}{h === 0 ? L(" (نص الليل)", " (midnight)") : ""}</option>)}
          </select>
          <Button size="sm" variant="secondary" loading={busy === "summary"} disabled={!ok.telegram} onClick={async () => {
            if (dirty) { toast.error(L("احفظ التغييرات أول، وبعدها جرّب", "Save your changes first, then test")); return; }
            setBusy("summary");
            try { await api.post("/admin/alerts/summary"); toast.success(L("انرسل ملخص اليوم للتيليكرام ✅", "Today's summary sent to Telegram ✅")); }
            catch (e: any) { toast.error(e.message); } finally { setBusy(null); void st.reload(); }
          }}>{L("دز ملخص اليوم هسه", "Send today's now")}</Button>
        </div>
        {chats?.length ? <div className="list">{chats.map((c) => (
          <div key={c.id} className="list-row"><div className="grow"><div className="small bold">{c.title || c.id}</div><div className="xs muted ltr">{c.type === "private" ? L("محادثة خاصة", "Private chat") : L("مجموعة", "Group")} · {c.id}</div></div>
            <Button size="sm" variant="primary" disabled={String(draft.telegram_chats ?? "").includes(c.id)} onClick={() => addChat(c.id)}>{L("إضافة", "Add")}</Button></div>))}</div> : null}
      </div>

      <div className="card flat stack-sm">
        <div className="row between">
          <div><div className="small bold">✉️ {L("الإيميل (جيميل)", "Email (Gmail)")}</div><div className="xs muted">{L("للأشياء المهمة، حتى يبقى عندك سجل بالإيميل", "For the important ones, so you keep a record by email")}</div><Status ch="email" /></div>
          <Switch on={!!draft.email_enabled} onChange={(x) => setDraft({ ...draft, email_enabled: x })} />
        </div>
        <Field label={L("يوصل لـ", "Send to")} hint={L("إيميل واحد أو أكثر بينهن فارزة", "One or more, separated by commas")}>
          <input className="input ltr" dir="ltr" type="email" multiple value={draft.email_to ?? ""} onChange={(e) => setDraft({ ...draft, email_to: e.target.value })} placeholder="you@gmail.com" />
        </Field>
        <div><Button size="sm" variant="secondary" loading={busy === "email"} disabled={!ok.email} onClick={() => test("email")}>{L("إرسال تجربة", "Send a test")}</Button></div>
      </div>

      <div>
        <div className="small bold" style={{ marginBottom: 6 }}>{L("شنو يوصلك وين", "What goes where")}</div>
        <div className="alert-ev">
          <div className="alert-ev-row head"><span>{L("الحدث", "Event")}</span><span>✈️</span><span>✉️</span></div>
          {(st.data?.events ?? []).map((e: any) => (
            <div key={e.key} className="alert-ev-row">
              <span className="small">{L(e.ar, e.en)}</span>
              <Switch on={!!ev(e.key, "telegram", e.telegram)} onChange={(x) => setEv(e.key, "telegram", x, e)} />
              <Switch on={!!ev(e.key, "email", e.email)} onChange={(x) => setEv(e.key, "email", x, e)} />
            </div>))}
        </div>
      </div>

      <div className="row wrap" style={{ gap: 12 }}>
        <Field label={L("«كابتن يرفض هواي» إذا رفض أو ما رد على", "«Declines a lot» after")} hint={L("عدد الطلبات", "orders")}>
          <input className="input ltr num" type="number" min={2} max={50} value={String(draft.rejects_count ?? 3)} onChange={(e) => setDraft({ ...draft, rejects_count: Number(e.target.value) || 0 })} /></Field>
        <Field label={L("خلال (دقيقة)", "Within (minutes)")}>
          <input className="input ltr num" type="number" min={5} max={1440} value={String(draft.rejects_window_min ?? 60)} onChange={(e) => setDraft({ ...draft, rejects_window_min: Number(e.target.value) || 0 })} /></Field>
      </div>

      {st.data?.recent?.length ? <div>
        <div className="small bold" style={{ marginBottom: 6 }}>{L("آخر الإشعارات", "Latest alerts")}</div>
        <div className="list">{st.data.recent.map((a: any) => <AlertRow key={a.id} a={a} />)}</div>
      </div> : null}
    </div>
  );
}

/** The smart reminder's numbers for the last 30 days, and a preview of the notification. */
function ReminderStats({ draft }: { draft: any }) {
  const { data } = useLoad<any>(api, "/admin/reminders/stats?days=30");
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const days = Math.max(draft.min_days ?? 5, draft.default_days ?? 10);
  return (
    <div className="stack">
      <div className="card flat row" style={{ gap: 12, background: "var(--sky-50, #f2f8fc)" }}>
        <div className="icon-tile sun" style={{ flex: "none" }}>🚗</div>
        <div className="grow"><b className="small">{String(draft.title_ar ?? "").replace(/\{days\}/g, String(days)).replace(/\{car\}/g, "كامري")}</b>
          <div className="small muted">{String(draft.body_ar ?? "").replace(/\{days\}/g, String(days)).replace(/\{car\}/g, "كامري")}</div></div>
        <span className="xs faint">{L("معاينة", "Preview")}</span>
      </div>
      <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 10 }}>
        {[[L("انرسلت", "Sent"), data?.sent ?? "—"], [L("انفتحت", "Opened"), data ? `${data.opened} (${pct(data.opened, data.sent)})` : "—"],
          [L("حجزوا خلال أسبوع", "Booked within a week"), data ? `${data.booked} (${pct(data.booked, data.sent)})` : "—"], [L("معدل المدة", "Average rhythm"), data?.avg_interval ? L(`${data.avg_interval} يوم`, `${data.avg_interval} days`) : "—"]]
          .map(([k, v]) => <div key={String(k)} className="card flat center"><div className="xs muted">{k}</div><b className="num">{v}</b></div>)}
      </div>
      <div className="xs muted">{L("آخر 30 يوم. كل زبون ياخذ تذكير واحد بس بعد كل غسلة، وما يوصله إذا عنده طلب أو حجز، أو مطفي التذكير من «حسابي».", "Last 30 days. One reminder per wash at most; none while an order or booking is open, or if the customer turned it off in their account.")}</div>
    </div>
  );
}

function FamilyEditor({ draft, setDraft }: { draft: any; setDraft: (d: any) => void }) {
  const maxCaptains = Math.max(1, Math.min(10, Math.trunc(draft.max_captains || 1)));
  const fees: number[] = Array.from({ length: maxCaptains }, (_, i) => Number(draft.captain_fees?.[i] ?? draft.captain_fees?.at?.(-1) ?? 0));
  const setFee = (i: number, v: number) => { const f = [...fees]; f[i] = v; setDraft({ ...draft, captain_fees: f }); };
  const ex = (cars: number, caps: number) => fees.slice(0, caps).reduce((a, b) => a + b, 0);
  const iq = (n: number) => `${n.toLocaleString("en")} د.ع`;
  return (
    <div className="stack">
      <div className="row between">
        <div><div className="small bold">{L("تفعيل طلب العائلة", "Family order on")}</div>
          <div className="xs muted">{L("الزبون يختار أكثر من سيارة من سياراته وعدد الكباتن، والسيارات تتوزع على الكباتن", "The customer picks several of their cars and how many captains; the cars are split across them")}</div></div>
        <Switch on={!!draft.enabled} onChange={(x) => setDraft({ ...draft, enabled: x })} />
      </div>
      <div className="row wrap" style={{ gap: 12 }}>
        <Field label={L("أكثر عدد سيارات بالطلب", "Max cars per order")}>
          <input className="input ltr num" type="number" min={2} max={20} value={String(draft.max_cars ?? 6)} onChange={(e) => setDraft({ ...draft, max_cars: Number(e.target.value) || 0 })} /></Field>
        <Field label={L("أكثر عدد كباتن بالطلب", "Max captains per order")}>
          <input className="input ltr num" type="number" min={1} max={10} value={String(draft.max_captains ?? 3)}
            onChange={(e) => { const n = Number(e.target.value) || 0; setDraft({ ...draft, max_captains: n, captain_fees: Array.from({ length: Math.max(1, Math.min(10, n)) }, (_, i) => fees[i] ?? fees.at(-1) ?? 0) }); }} /></Field>
      </div>
      <div>
        <div className="small bold">{L("سعر كل كابتن", "Price of each captain")}</div>
        <div className="xs muted">{L("يضاف على سعر غسيل السيارات. خلي الأول 0 إذا تريد الكابتن الأول مشمول بالسعر.", "Added on top of the washes. Leave the first at 0 to include the first captain.")}</div>
      </div>
      <div className="stack-sm">
        {fees.map((f, i) => (
          <div key={i} className="row" style={{ gap: 10 }}>
            <span className="chip-s tone-sky" style={{ minWidth: 112, justifyContent: "center" }}>{L(`الكابتن ${["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"][i]}`, `Captain #${i + 1}`)}</span>
            <input className="input ltr num grow" type="number" min={0} step={250} value={String(f)} onChange={(e) => setFee(i, e.target.value === "" ? 0 : Number(e.target.value))} aria-label={`fee ${i + 1}`} />
            <span className="xs muted">{L("د.ع", "IQD")}</span>
          </div>))}
      </div>
      <div className="card flat stack-xs" style={{ background: "var(--sky-50, #f2f8fc)" }}>
        <b className="small">{L("أمثلة على اللي يدفعه الزبون فوك سعر الغسيل", "What the customer pays on top of the washes")}</b>
        {[[3, 1], [3, 2], [4, 3]].filter(([, k]) => k <= maxCaptains).map(([cars, k]) => (
          <div key={`${cars}-${k}`} className="row between small"><span>{L(`${cars} سيارات بـ ${k} ${k === 1 ? "كابتن" : "كباتن"}`, `${cars} cars, ${k} captains`)}</span><b className="num">{iq(ex(cars, k))}</b></div>))}
        <span className="xs muted">{L("كل كابتن يغسل سياراته وحدة ورا الثانية، فكل ما زاد الكباتن خلص الطلب أسرع.", "Each captain washes their cars one after another, so more captains finish sooner.")}</span>
      </div>
    </div>
  );
}

function VehicleFieldsEditor({ draft, setDraft }: { draft: any; setDraft: (d: any) => void }) {
  const set = (k: string, p: { show?: boolean; required?: boolean }) => {
    const cur = { show: true, required: false, ...(draft[k] ?? {}), ...p };
    if (!cur.show) cur.required = false;
    if (p.required) cur.show = true;
    setDraft({ ...draft, [k]: cur });
  };
  const shown = CAR_FIELDS.filter(([k]) => draft[k]?.show);
  return (
    <div className="stack">
      <div className="xs muted">{L("حدد شنو يطلب التطبيق من الزبون لما يضيف سيارته. «فئة السيارة» (صالون، عالية…) دائماً مطلوبة لأنها تحدد السعر. إذا أخفيت الشركة والموديل، السيارة تنحفظ باسم فئتها.",
        "Choose what customers fill in when they add a car. The category is always required (it sets the price).")}</div>
      <div className="soft-list">
        <div className="list-row"><b className="grow small">{L("فئة السيارة", "Category")}</b><Badge tone="info">{L("مطلوبة دائماً", "Always required")}</Badge></div>
        {CAR_FIELDS.map(([k, ar, en]) => (
          <div key={k} className="list-row" style={{ gap: 14 }}>
            <b className="grow small">{L(ar, en)}</b>
            <label className="row xs" style={{ gap: 6 }}>{L("يظهر", "Shown")}<Switch on={!!draft[k]?.show} onChange={(x) => set(k, { show: x })} /></label>
            <label className="row xs" style={{ gap: 6, opacity: draft[k]?.show ? 1 : .4 }}>{L("إجباري", "Required")}<Switch on={!!draft[k]?.required} onChange={(x) => set(k, { required: x })} /></label>
          </div>
        ))}
      </div>
      <div className="card" style={{ background: "var(--surface-2, #F6F7F9)" }}>
        <div className="xs muted" style={{ marginBottom: 8 }}>{L("هيج تطلع للزبون:", "What the customer sees:")}</div>
        <div className="grid-2">{shown.length ? shown.map(([k, ar, en, ex]) => <Field key={k} label={L(ar, en) + (draft[k]?.required ? " *" : L(" (اختياري)", " (optional)"))}><input className="input" disabled placeholder={ex} /></Field>)
          : <div className="xs muted">{L("بس فئة السيارة", "Category only")}</div>}</div>
      </div>
    </div>
  );
}

function DocsEditor({ draft, setDraft }: { draft: any; setDraft: (d: any) => void }) {
  const docs: any[] = draft.docs ?? [];
  const put = (list: any[]) => setDraft({ ...draft, docs: list });
  const upd = (i: number, p: any) => put(docs.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const move = (i: number, by: number) => { const l = [...docs]; const [x] = l.splice(i, 1); l.splice(i + by, 0, x); put(l); };
  const add = (ar: string, en: string, key: string, selfie = false) => {
    let k = key, n = 2; while (docs.some((d) => d.key === k)) k = `${key}_${n++}`;
    put([...docs, { key: k, ar, en, required: true, selfie }]);
  };
  return (
    <div className="stack">
      <div className="xs muted">{L("هذني المستمسكات اللي يطلبها تطبيق الكابتن وقت التسجيل. الإجباري لازم يرفعه قبل ما يصير طلبه جاهز للمراجعة، وبصفحة الكابتن تشوف شنو ناقص. «صورة وجه» تفتح الكاميرا الأمامية مباشرة.",
        "The documents the captain app asks for when signing up. Required ones must be uploaded before review.")}</div>
      <div className="soft-list">
        {docs.map((d, i) => (
          <div key={d.key + i} className="list-row" style={{ flexWrap: "wrap", gap: 8 }}>
            <div className="stack-sm grow" style={{ minWidth: 220 }}>
              <input className="input" value={d.ar} maxLength={80} onChange={(e) => upd(i, { ar: e.target.value })} placeholder={L("الاسم بالعربي", "Arabic name")} />
              <input className="input ltr" value={d.en ?? ""} maxLength={80} onChange={(e) => upd(i, { en: e.target.value })} placeholder="English name" />
            </div>
            <label className="row xs" style={{ gap: 6 }}>{L("إجباري", "Required")}<Switch on={!!d.required} onChange={(x) => upd(i, { required: x })} /></label>
            <label className="row xs" style={{ gap: 6 }}>{L("صورة وجه", "Selfie")}<Switch on={!!d.selfie} onChange={(x) => upd(i, { selfie: x })} /></label>
            <div className="row" style={{ gap: 4 }}>
              <Button size="sm" variant="ghost" icon={<ArrowUp size={14} />} disabled={i === 0} onClick={() => move(i, -1)} />
              <Button size="sm" variant="ghost" icon={<ArrowDown size={14} />} disabled={i === docs.length - 1} onClick={() => move(i, 1)} />
              <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => put(docs.filter((_, j) => j !== i))} />
            </div>
          </div>
        ))}
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="xs muted">{L("إضافة سريعة:", "Quick add:")}</span>
        <button type="button" className="chip" onClick={() => { add("الهوية الوطنية الموحدة — الوجه", "National ID — front", "national_id_front"); }}>{L("الهوية (الوجه)", "ID front")}</button>
        <button type="button" className="chip" onClick={() => add("الهوية الوطنية الموحدة — الظهر", "National ID — back", "national_id_back")}>{L("الهوية (الظهر)", "ID back")}</button>
        <button type="button" className="chip" onClick={() => add("بطاقة السكن — الوجه", "Residence card — front", "residence_front")}>{L("السكن (الوجه)", "Residence front")}</button>
        <button type="button" className="chip" onClick={() => add("بطاقة السكن — الظهر", "Residence card — back", "residence_back")}>{L("السكن (الظهر)", "Residence back")}</button>
        <button type="button" className="chip" onClick={() => add("صورة شخصية قريبة على الوجه", "Close-up photo of your face", "selfie", true)}>{L("صورة شخصية", "Selfie")}</button>
        <button type="button" className="chip" onClick={() => add("إجازة السوق", "Driving licence", "driving_license")}>{L("إجازة السوق", "Licence")}</button>
        <button type="button" className="chip" onClick={() => add("مستمسك جديد", "New document", `doc_${docs.length + 1}`)}><Plus size={12} />{L("مستمسك آخر", "Other")}</button>
      </div>
    </div>
  );
}
