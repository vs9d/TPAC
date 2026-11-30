import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { adminT } from "@/lib/admin-i18n";
import { getSettings } from "@/lib/data/content";
import { PageHeader, Card } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/form";
import { saveNavSettings } from "@/lib/actions/admin/settings";
import { NAV_ITEMS, NAV_PLACES, navShown } from "@/lib/nav-items";

export const dynamic = "force-dynamic";
const SHORT: Record<string, [string, string]> = { header: ["فوق (كمبيوتر)", "Top (desktop)"], mobile: ["قائمة الموبايل", "Mobile menu"], footer: ["الفوتر", "Footer"] };

/** Show or hide any link in the store's menus, per place. Hiding never removes the page itself. */
export default async function AdminMenus({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = adminT(locale);
  const ar = locale === "ar";
  const hidden = (await getSettings()).nav?.hidden ?? {};
  return (
    <div className="space-y-6">
      <PageHeader title={t("القوائم", "Menus")} subtitle={t("شيل الصح حتى تخفي الرابط من القائمة، ورجّعه بأي وقت. الصفحة نفسها تبقى شغّالة.", "Untick to hide a link from a menu, tick to bring it back. The page itself keeps working.")} />
      <Card>
        <AdminForm action={saveNavSettings} className="space-y-4">
          <ul className="divide-y divide-line">
            {NAV_ITEMS.map((item) => (
              <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="font-semibold">{ar ? item.ar : item.en}</span>
                <span className="flex flex-wrap gap-2">
                  {NAV_PLACES.filter((p) => item.places.includes(p.key)).map((p) => (
                    <label key={p.key} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-sm has-[:checked]:border-pine has-[:checked]:bg-pine-soft/40">
                      <input type="checkbox" name={`show:${item.key}:${p.key}`} defaultChecked={navShown(hidden, item.key, p.key)} className="size-4 accent-ink" />
                      {ar ? SHORT[p.key][0] : SHORT[p.key][1]}
                    </label>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <Submit>{t("حفظ", "Save")}</Submit>
        </AdminForm>
      </Card>
      <p className="text-xs text-mute">{t("أقسام الصفحة الرئيسية (مثل «من تصميم مبدعينا») تنخفى من «الصفحة الرئيسية»، وزر تنزيل التطبيق من «الإعدادات ← تطبيق الموبايل».", "Homepage sections (like “Designed by our creators”) are hidden from “Homepage”; the app button from “Settings → Phone app”.")}</p>
    </div>
  );
}
