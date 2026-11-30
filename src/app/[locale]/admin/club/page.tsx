import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { adminT } from "@/lib/admin-i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Card } from "@/components/admin/ui";
import { AdminForm, Input, Checkbox, Submit, Textarea } from "@/components/admin/form";
import { saveClubSettings, adjustClubPoints } from "@/lib/actions/admin/club";
import { getClubSettings } from "@/lib/club";
import { formatDate, formatIQD } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminClub({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = adminT(locale);
  const s = await getClubSettings();
  const db = createAdminClient();
  const [{ data: ledger }, { data: recent }, { data: coupons }] = await Promise.all([
    db.from("club_ledger").select("user_id, points").limit(50000),
    db.from("club_ledger").select("id, user_id, kind, points, order_number, coupon_code, note, created_at").order("created_at", { ascending: false }).limit(30),
    db.from("club_coupons").select("kind, discount_codes(used_count, value, type)").limit(50000),
  ]);
  const bal = new Map<string, number>();
  let issued = 0, redeemed = 0;
  for (const r of (ledger ?? []) as { user_id: string; points: number }[]) {
    bal.set(r.user_id, (bal.get(r.user_id) ?? 0) + r.points);
    if (r.points > 0) issued += r.points; else redeemed += -r.points;
  }
  const top = [...bal.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 15);
  const ids = [...new Set([...top.map(([id]) => id), ...((recent ?? []) as { user_id: string }[]).map((r) => r.user_id)])];
  const { data: people } = ids.length ? await db.from("customer_profiles").select("id, full_name, email, phone").in("id", ids) : { data: [] };
  const who = new Map(((people ?? []) as { id: string; full_name: string | null; email: string | null; phone: string | null }[]).map((p) => [p.id, p]));
  const used = ((coupons ?? []) as unknown as { kind: string; discount_codes: { used_count: number; value: number; type: string } | null }[]).filter((c) => (c.discount_codes?.used_count ?? 0) > 0);
  const money = (n: number) => formatIQD(n, locale);
  const outstanding = [...bal.values()].reduce((a, v) => a + Math.max(0, v), 0);
  return (
    <div className="space-y-6">
      <PageHeader title={t("نادي TPAC", "TPAC Club")} subtitle={t("نقاط ومستويات ومكافآت للزبائن المسجّلين", "Points, tiers and rewards for signed-in customers")} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[[t("أعضاء عندهم نقاط", "Members with points"), String([...bal.values()].filter((v) => v > 0).length)], [t("نقاط انعطت", "Points given"), issued.toLocaleString()], [t("نقاط انصرفت أو انشالت", "Points used or removed"), redeemed.toLocaleString()], [t("قيمة النقاط المتبقية", "Value still to redeem"), money(outstanding * s.point_value)]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-paper p-4"><p className="text-xs text-mute">{k}</p><p className="mt-1 text-xl font-bold tabular-nums">{v}</p></div>
        ))}
      </div>
      <p className="text-sm text-mute">{t(`كوبونات النادي المستعملة: ${used.length}`, `Club codes used: ${used.length}`)}</p>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={t("الإعدادات", "Settings")}>
          <AdminForm action={saveClubSettings} className="space-y-3">
            <Checkbox name="enabled" label={t("النادي شغّال", "Club is on")} defaultChecked={s.enabled} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input name="points_per_1000" type="number" step="0.01" min={0.01} label={t("نقاط لكل ١٬٠٠٠ د.ع", "Points per 1,000 IQD")} defaultValue={s.points_per_1000} />
              <Input name="point_value" type="number" min={1} label={t("قيمة النقطة (د.ع)", "Point value (IQD)")} defaultValue={s.point_value} />
              <Input name="redeem_options" label={t("خيارات التحويل (نقاط، بفاصلة)", "Redeem options (points, comma-separated)")} defaultValue={s.redeem_options.join(", ")} dir="ltr" />
              <Input name="coupon_days" type="number" min={1} label={t("صلاحية الكوبون (أيام)", "Code valid for (days)")} defaultValue={s.coupon_days} />
              <Input name="welcome_bonus" type="number" min={0} label={t("هدية الانضمام (نقاط)", "Welcome gift (points)")} defaultValue={s.welcome_bonus} />
            </div>
            <p className="text-xs text-mute">{t(`يعني الزبون يرجعله ~${Math.round((s.points_per_1000 * s.point_value) / 10)}٪ من مشترياته بالمستوى الأول.`, `≈ ${Math.round((s.points_per_1000 * s.point_value) / 10)}% back at the first tier.`)}</p>
            {s.tiers.map((tier, i) => (
              <fieldset key={tier.key} className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-3">
                <legend className="px-1 text-sm font-bold">{locale === "ar" ? tier.name_ar : tier.name_en}</legend>
                {i === 0 ? <p className="text-xs text-mute sm:col-span-1">{t("من أول ما يسجّل", "From sign-up")}</p> : <Input name={`tier_${tier.key}_min`} type="number" min={1} label={t("من مشتريات سنوية (د.ع)", "From yearly spend (IQD)")} defaultValue={tier.min_spend} />}
                <Input name={`tier_${tier.key}_mult`} type="number" step="0.05" min={1} max={5} label={t("مضاعف النقاط", "Points multiplier")} defaultValue={tier.multiplier} />
                <Checkbox name={`tier_${tier.key}_ship`} label={t("توصيل مجاني شهري", "Monthly free delivery")} defaultChecked={tier.free_delivery_monthly} />
              </fieldset>
            ))}
            <Submit>{t("حفظ", "Save")}</Submit>
          </AdminForm>
        </Card>
        <div className="space-y-6">
          <Card title={t("هدية أو تعديل نقاط", "Gift or adjust points")}>
            <AdminForm action={adjustClubPoints} className="space-y-3" resetOnSuccess>
              <Input name="who" label={t("إيميل أو رقم الزبون", "Customer email or phone")} required dir="ltr" />
              <Input name="points" type="number" label={t("النقاط (سالب للخصم)", "Points (negative to remove)")} required />
              <Textarea name="note" label={t("السبب (يشوفه الزبون)", "Reason (the customer sees it)")} rows={2} required />
              <Submit variant="outline">{t("تطبيق", "Apply")}</Submit>
            </AdminForm>
          </Card>
          <Card title={t("أعلى الأرصدة", "Top balances")}>
            {top.length === 0 ? <p className="text-sm text-mute">{t("ماكو بعد.", "None yet.")}</p> : (
              <ul className="divide-y divide-line text-sm">{top.map(([id, v]) => { const p = who.get(id); return <li key={id} className="flex justify-between gap-3 py-2"><span className="min-w-0 truncate">{p?.full_name ?? "—"} <span className="text-mute" dir="ltr">{p?.email ?? p?.phone ?? ""}</span></span><b className="tabular-nums">{v}</b></li>; })}</ul>
            )}
          </Card>
        </div>
      </div>
      <Card title={t("آخر الحركات", "Latest movements")}>
        {(recent ?? []).length === 0 ? <p className="text-sm text-mute">{t("ماكو بعد.", "None yet.")}</p> : (
          <ul className="divide-y divide-line text-sm">
            {((recent ?? []) as { id: string; user_id: string; kind: string; points: number; order_number: string | null; coupon_code: string | null; note: string | null; created_at: string }[]).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="min-w-0">{who.get(r.user_id)?.full_name ?? "—"} · <span className="text-mute">{r.kind}{r.order_number ? ` · ${r.order_number}` : ""}{r.coupon_code ? ` · ${r.coupon_code}` : ""}{r.note && r.kind === "adjust" ? ` · ${r.note}` : ""}</span><span className="block text-xs text-mute">{formatDate(r.created_at, locale)}</span></span>
                <b className="tabular-nums" dir="ltr">{r.points > 0 ? "+" : ""}{r.points}</b>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
