import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { adminT } from "@/lib/admin-i18n";
import { createClient } from "@/lib/supabase/server";
import { isOrderStatus, type OrderStatus } from "@/lib/order-status";
import { PrintButton } from "@/components/admin/print-button";
import { JobSheet } from "@/components/admin/job-sheet";
import { cn } from "@/lib/format";

const BATCH: OrderStatus[] = ["received", "confirmed", "preparing", "printing", "quality_check", "packaging", "ready_to_ship"];
const MAX = 40;

/** The job sheets of many orders, one per page: print the day's work in one go. Express orders come first, then oldest first. */
export default async function JobSheets({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = adminT(locale);
  const dict = getDictionary(locale);
  const sp = await searchParams;
  const status: OrderStatus = sp.status && isOrderStatus(sp.status) ? sp.status : "confirmed";
  const supabase = await createClient();
  const ids = (sp.ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, MAX);
  let q = supabase.from("orders").select("id, delivery_method, created_at").order("created_at").limit(MAX);
  q = ids.length ? q.in("id", ids) : q.eq("status", status);
  const { data } = await q;
  const orders = ((data ?? []) as { id: string; delivery_method: string }[]).sort((a, b) => Number(b.delivery_method === "express") - Number(a.delivery_method === "express"));
  const sheets = await Promise.all(orders.map((o) => JobSheet({ id: o.id, locale })));

  return (
    <div className="mx-auto max-w-4xl bg-paper p-6 print:max-w-none print:p-0">
      <div className="no-print mb-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold">{t("أوراق الشغل", "Job sheets")} <span className="text-mute">({orders.length})</span></h1>
          {orders.length > 0 && <PrintButton label={t(`اطبع ${orders.length} ورقة`, `Print ${orders.length} sheets`)} />}
        </div>
        {!ids.length && (
          <nav className="flex flex-wrap gap-1.5" aria-label={t("الحالة", "Status")}>
            {BATCH.map((s) => (
              <Link key={s} href={`?status=${s}`} aria-current={s === status ? "page" : undefined}
                className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold", s === status ? "border-ink bg-ink text-paper" : "border-line hover:border-ink")}>{dict.status[s]}</Link>
            ))}
          </nav>
        )}
        <p className="text-xs text-mute">{t(`كل طلب بصفحة. المستعجلة أول. أقصى شي ${MAX} طلب بالمرة.`, `One order per page, express first. Up to ${MAX} orders at a time.`)}</p>
      </div>
      {!orders.length && <p className="py-16 text-center text-mute">{t("ماكو طلبات بهالحالة", "No orders in this status")}</p>}
      {sheets.map((s, i) => s && <div key={orders[i]!.id} className={cn(i < sheets.length - 1 && "mb-10 border-b-4 border-dashed border-line pb-10 print:mb-0 print:border-0 print:pb-0 print:[break-after:page]")}>{s}</div>)}
    </div>
  );
}
