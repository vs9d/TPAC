import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { adminT } from "@/lib/admin-i18n";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data/content";
import { PageHeader, Card, Pill } from "@/components/admin/ui";
import { AdminForm, Input, Select, Checkbox, Submit, Textarea } from "@/components/admin/form";
import { saveSettings, saveDeliveryZone, savePageContent } from "@/lib/actions/admin/settings";
import { integrationStatus } from "@/lib/notifications";
import { onlinePaymentAvailable } from "@/lib/payments";
import { DEFAULT_PAGES, PAGE_SLUGS } from "@/lib/content/pages";
import { formatIraqiPhone } from "@/lib/phone";
import type { DeliveryZone } from "@/lib/types";
import { normalizeUrgent, EVERY_CHOICES } from "@/lib/urgent";

export default async function AdminSettings({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const session = await getSession();
  if (session?.profile?.role !== "admin") redirect(`/${locale}/admin`);
  const t = adminT(locale);
  const s = await getSettings();
  const urgent = normalizeUrgent(s.urgent);
  const supabase = await createClient();
  const [{ data: zones }, { data: pagesRow }] = await Promise.all([
    supabase.from("delivery_zones").select("*").order("sort_order"),
    supabase.from("website_settings").select("value").eq("key", "pages").maybeSingle(),
  ]);
  const pageOverrides = (pagesRow?.value as Record<string, Record<string, string>>) ?? {};
  const integ = integrationStatus();
  const status = (ok: boolean) => ok ? <Pill tone="good">{t("مُفعّل", "Configured")}</Pill> : <Pill tone="warn">{t("بانتظار الإعداد", "Pending configuration")}</Pill>;
  return (
    <div className="space-y-6">
      <PageHeader title={t("إعدادات الموقع", "Website settings")} />
      <Card title={t("التكاملات الخارجية", "External integrations")}>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center justify-between"><span>{t("البريد الإلكتروني (Resend)", "Email (Resend)")} — RESEND_API_KEY, EMAIL_FROM</span>{status(integ.email)}</li>
          <li className="flex items-center justify-between"><span>WhatsApp Business Cloud API — WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_ORDER_UPDATE</span>{status(integ.whatsapp)}</li>
          <li className="flex items-center justify-between"><span>{t("الدفع الإلكتروني", "Online payments")} — PAYMENT_PROVIDER</span>{status(onlinePaymentAvailable())}</li>
        </ul>
        <p className="mt-3 text-xs text-mute">{t("المفاتيح السرية تُضبط كمتغيرات بيئة على الخادم ولا تُخزن في قاعدة البيانات. الرسائل غير المرسلة تُسجّل بحالة «تم التخطي».", "Secrets are set as server environment variables and never stored in the database. Undelivered messages are logged as “skipped”.")}</p>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={t("العلامة التجارية", "Brand")}>
          <AdminForm action={saveSettings} className="grid gap-3">
            <input type="hidden" name="key" value="brand" />
            <Input name="name" label={t("الاسم", "Name")} defaultValue={s.brand.name} />
            <Input name="tagline_ar" label={t("الشعار النصي (عربي)", "Tagline (AR)")} defaultValue={s.brand.tagline_ar} />
            <Input name="tagline_en" label={t("الشعار النصي (إنجليزي)", "Tagline (EN)")} defaultValue={s.brand.tagline_en} dir="ltr" />
            <Input name="logo_url" label={t("رابط الشعار", "Logo URL")} defaultValue={s.brand.logo_url} dir="ltr" />
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("معلومات التواصل", "Contact information")}>
          <AdminForm action={saveSettings} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="key" value="contact" />
            <Input name="phone" label={t("الهاتف", "Phone")} defaultValue={formatIraqiPhone(s.contact.phone)} dir="ltr" />
            <Input name="whatsapp" label="WhatsApp" defaultValue={formatIraqiPhone(s.contact.whatsapp)} dir="ltr" />
            <Input name="email" label="Email" defaultValue={s.contact.email} dir="ltr" className="sm:col-span-2" />
            <Input name="address_ar" label={t("العنوان (عربي)", "Address (AR)")} defaultValue={s.contact.address_ar} />
            <Input name="address_en" label={t("العنوان (إنجليزي)", "Address (EN)")} defaultValue={s.contact.address_en} dir="ltr" />
            <Input name="hours_ar" label={t("ساعات العمل (عربي)", "Hours (AR)")} defaultValue={s.contact.hours_ar} />
            <Input name="hours_en" label={t("ساعات العمل (إنجليزي)", "Hours (EN)")} defaultValue={s.contact.hours_en} dir="ltr" />
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("التواصل الاجتماعي", "Social media")}>
          <AdminForm action={saveSettings} className="grid gap-3">
            <input type="hidden" name="key" value="social" />
            {(["instagram", "tiktok", "facebook", "snapchat"] as const).map((k) => <Input key={k} name={k} label={k} defaultValue={s.social[k]} dir="ltr" placeholder="https://" />)}
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("الطلب والعملة واللغة", "Checkout, currency & language")}>
          <AdminForm action={saveSettings} className="grid gap-3">
            <input type="hidden" name="key" value="checkout" />
            <Input name="min_order_total" type="number" min={0} step={250} label={t("الحد الأدنى للطلب (د.ع)", "Minimum order (IQD)")} defaultValue={s.checkout.min_order_total} />
            <Checkbox name="allow_guest_checkout" label={t("السماح بالطلب بدون حساب", "Allow guest checkout")} defaultChecked={s.checkout.allow_guest_checkout} />
            <p className="text-xs text-mute">{t("العملة: الدينار العراقي (IQD) — كل المبالغ أعداد صحيحة.", "Currency: Iraqi dinar (IQD) — all amounts are whole numbers.")}</p>
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
          <AdminForm action={saveSettings} className="mt-5 grid gap-3 border-t border-line pt-5">
            <input type="hidden" name="key" value="languages" />
            <Select name="default" label={t("اللغة الافتراضية للزوار الجدد", "Default language for new visitors")} defaultValue={s.languages.default} options={[{ value: "ar", label: "العربية" }, { value: "en", label: "English" }]} />
            <p className="text-xs text-mute">{t("ملاحظة: التوجيه الافتراضي حالياً للعربية (/ar).", "Note: the root URL currently redirects to Arabic (/ar).")}</p>
            <Submit className="w-fit" variant="outline">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("ثيم الكريسمس 🎄", "Christmas theme 🎄")} className="xl:col-span-2">
          <AdminForm action={saveSettings} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="key" value="season" />
            <div className="sm:col-span-2"><Checkbox name="christmas" label={t("تشغيل ثيم الكريسمس على المتجر", "Turn the Christmas theme on for the store")} defaultChecked={s.season.christmas} /></div>
            <Checkbox name="snow" label={t("❄️ ثلج نازل (الزبون يكدر يوقفه)", "❄️ Falling snow (customers can stop it)")} defaultChecked={s.season.snow} />
            <Checkbox name="lights" label={t("💡 أضواء ملونة تحت القائمة", "💡 Coloured lights under the header")} defaultChecked={s.season.lights} />
            <Checkbox name="hat" label={t("🎅 طاقية بابا نويل على الشعار", "🎅 Santa hat on the logo")} defaultChecked={s.season.hat} />
            <div />
            <Input name="banner_ar" label={t("نص الشريط (عربي)", "Bar text (Arabic)")} defaultValue={s.season.banner_ar} maxLength={140} />
            <Input name="banner_en" label={t("نص الشريط (إنكليزي)", "Bar text (English)")} defaultValue={s.season.banner_en} maxLength={140} dir="ltr" />
            <Input name="link" label={t("الشريط يودي على (اختياري)", "Bar links to (optional)")} defaultValue={s.season.link} placeholder="/design" dir="ltr" />
            <Input name="until" type="date" label={t("ينطفي تلقائياً بعد يوم", "Switches off after")} defaultValue={s.season.until} />
            <p className="text-xs text-mute sm:col-span-2">{t("يطلع شريط أحمر بالأعلى وبي عدّاد للكريسمس، وثلج خفيف، وأضواء تحت القائمة، وطاقية على الشعار، وثلج على الفوتر. بعد تاريخ الإطفاء يرجع الموقع لشكله الطبيعي لحاله. لوحة الإدارة ما تتأثر.", "A red bar on top with a Christmas countdown, light snow, lights under the header, a hat on the logo and snow on the footer. After the end date the store goes back to normal by itself. The admin isn't affected.")}</p>
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("تطبيق الموبايل", "Phone app")} className="xl:col-span-2">
          <AdminForm action={saveSettings} className="grid gap-3">
            <input type="hidden" name="key" value="app" />
            <Checkbox name="show_install" label={t("إظهار زر «نزّل تطبيق TPAC» للزبائن", "Show the “Get the TPAC app” button to customers")} defaultChecked={s.app.show_install} />
            <p className="text-xs text-mute">{t("لمن يكون شغّال: يطلع شريط صغير بالموبايل، وزر بالقائمة والفوتر، وزبائن الآيفون ينطلب منهم تنزيل التطبيق حتى توصلهم الإشعارات. لمن يكون مطفّي: كلها تختفي، والموقع يبقى يشتغل عادي، واللي منزّل التطبيق يبقى عنده.", "On: a small banner on phones, a button in the menu and footer, and iPhone customers are asked to install the app for notifications. Off: all hidden; the site works as usual and existing installs keep working.")}</p>
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("الطلبات المستعجلة ⚡", "Express orders ⚡")} className="xl:col-span-2">
          <AdminForm action={saveSettings} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="key" value="urgent" />
            <div className="sm:col-span-2"><Checkbox name="enabled" label={t("ذكّرني بطلبات التوصيل السريع لحد ما تطلع للتوصيل", "Remind me about express orders until they ship")} defaultChecked={urgent.enabled} /></div>
            <Select name="every_minutes" label={t("كل شكد يذكّرني", "Remind every")} defaultValue={String(urgent.every_minutes)}
              options={EVERY_CHOICES.map((m) => ({ value: String(m), label: m === 60 ? t("ساعة", "1 hour") : m === 120 ? t("ساعتين", "2 hours") : m > 120 ? t(`${m / 60} ساعات`, `${m / 60} hours`) : t(`${m} دقايق`, `${m} minutes`) }))} />
            <div className="self-end"><Checkbox name="quiet_night" label={t("لا ترسل للموبايل بالليل (١٢ – ٨ الصبح)", "No phone reminders at night (12–8am)")} defaultChecked={urgent.quiet_night} /></div>
            <p className="text-xs text-mute sm:col-span-2">{t("الطلب السريع يطلع بقائمة «الطلبات المستعجلة» وبزر أحمر بكل صفحات الإدارة. وكل فترة يوصلك تنبيه بصوت، وإشعار على الموبايل (إذا مفعّل إشعارات الموبايل)، لحد ما تحوّل الطلب «تم الشحن». كل طلب سريع جديد ينبّهك فوراً.", "Express orders get their own list and a red button on every admin page. A reminder with sound, plus a phone notification (if enabled), repeats until the order is marked shipped. A new express order alerts at once.")}</p>
            <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <Card title={t("إشعارات الطلبات", "Order notifications")} className="xl:col-span-2">
          <AdminForm action={saveSettings} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="key" value="notifications" />
            <Input name="admin_email" label={t("بريد الإدارة", "Admin email")} defaultValue={s.notifications.admin_email} dir="ltr" />
            <Input name="admin_whatsapp" label={t("واتساب الإدارة", "Admin WhatsApp")} defaultValue={formatIraqiPhone(s.notifications.admin_whatsapp)} dir="ltr" />
            <Checkbox name="customer_email" label={t("إشعار العميل بالبريد", "Email customers")} defaultChecked={s.notifications.customer_email} />
            <Checkbox name="customer_whatsapp" label={t("إشعار العميل بواتساب", "WhatsApp customers")} defaultChecked={s.notifications.customer_whatsapp} />
            <Checkbox name="admin_new_order" label={t("تنبيه الإدارة بالطلبات الجديدة", "Alert admins on new orders")} defaultChecked={s.notifications.admin_new_order} />
            <Checkbox name="admin_low_stock" label={t("تنبيه المخزون المنخفض", "Low-stock alerts")} defaultChecked={s.notifications.admin_low_stock} />
            <Checkbox name="admin_bulk_request" label={t("تنبيه طلبات الجملة", "Bulk request alerts")} defaultChecked={s.notifications.admin_bulk_request} />
            <Submit className="w-fit sm:col-span-2">{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
      </div>
      <Card title={t("رسوم التوصيل حسب المحافظة", "Delivery fees by governorate")}>
        <div className="mb-2 hidden grid-cols-[1.2fr_1fr_1fr_.6fr_.6fr_1fr_.5fr_.5fr_auto] gap-2 text-xs font-semibold text-mute lg:grid">
          <span>{t("المحافظة", "Governorate")}</span><span>{t("عادي", "Standard")}</span><span>{t("سريع (فارغ = غير متاح)", "Express (empty = n/a)")}</span><span>{t("أيام من", "Days min")}</span><span>{t("إلى", "max")}</span><span>{t("مجاني فوق", "Free over")}</span><span>{t("استلام", "Pickup")}</span><span>{t("فعال", "On")}</span><span />
        </div>
        <div className="space-y-2">
          {((zones as DeliveryZone[]) ?? []).map((z) => (
            <AdminForm key={z.id} action={saveDeliveryZone} className="grid grid-cols-2 items-center gap-2 border-b border-line pb-2 lg:grid-cols-[1.2fr_1fr_1fr_.6fr_.6fr_1fr_.5fr_.5fr_auto] lg:border-0 lg:pb-0">
              <input type="hidden" name="id" value={z.id} />
              <span className="col-span-2 text-sm font-semibold lg:col-span-1">{locale === "ar" ? z.name_ar : z.name_en}</span>
              <input name="standard_fee" type="number" min={0} step={250} defaultValue={z.standard_fee} className="field h-9 px-2 text-sm" aria-label="standard" />
              <input name="express_fee" type="number" min={0} step={250} defaultValue={z.express_fee ?? ""} className="field h-9 px-2 text-sm" aria-label="express" />
              <input name="estimated_days_min" type="number" min={0} defaultValue={z.estimated_days_min} className="field h-9 px-2 text-sm" aria-label="min days" />
              <input name="estimated_days_max" type="number" min={0} defaultValue={z.estimated_days_max} className="field h-9 px-2 text-sm" aria-label="max days" />
              <input name="free_shipping_threshold" type="number" min={0} step={1000} defaultValue={z.free_shipping_threshold ?? ""} className="field h-9 px-2 text-sm" aria-label="free over" />
              <input type="checkbox" name="pickup_available" defaultChecked={z.pickup_available} className="size-4 accent-ink" aria-label="pickup" />
              <input type="checkbox" name="is_active" defaultChecked={z.is_active} className="size-4 accent-ink" aria-label="active" />
              <Submit variant="outline" className="h-9">✓</Submit>
            </AdminForm>
          ))}
        </div>
      </Card>
      <Card title={t("صفحات المعلومات", "Information pages")}>
        <div className="space-y-3">
          {PAGE_SLUGS.map((slug) => {
            const p = { ...DEFAULT_PAGES[slug], ...(pageOverrides[slug] ?? {}) };
            return (
              <details key={slug} className="border border-line">
                <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{locale === "ar" ? p.title_ar : p.title_en} <span className="text-xs font-normal text-mute" dir="ltr">/pages/{slug}</span></summary>
                <AdminForm action={savePageContent} className="grid gap-3 border-t border-line p-4 sm:grid-cols-2">
                  <input type="hidden" name="slug" value={slug} />
                  <Input name="title_ar" label={t("العنوان (عربي)", "Title (AR)")} defaultValue={p.title_ar} />
                  <Input name="title_en" label={t("العنوان (إنجليزي)", "Title (EN)")} defaultValue={p.title_en} dir="ltr" />
                  <Textarea name="body_ar" label={t("المحتوى (عربي)", "Content (AR)")} defaultValue={p.body_ar} rows={10} />
                  <Textarea name="body_en" label={t("المحتوى (إنجليزي)", "Content (EN)")} defaultValue={p.body_en} rows={10} dir="ltr" />
                  <Submit className="w-fit">{t("حفظ", "Save")}</Submit>
                </AdminForm>
              </details>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
