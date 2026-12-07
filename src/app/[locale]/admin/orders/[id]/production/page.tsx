import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { adminT } from "@/lib/admin-i18n";
import { PrintButton } from "@/components/admin/print-button";
import { JobSheet } from "@/components/admin/job-sheet";

/** Printable job sheet for one order (QR, pieces checklist, print details, delivery box). */
export default async function ProductionSheet({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!isLocale(locale) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = adminT(locale);
  const sheet = await JobSheet({ id, locale });
  if (!sheet) notFound();
  return (
    <div className="mx-auto max-w-4xl bg-paper p-6 print:max-w-none print:p-0">
      <div className="no-print mb-4 flex justify-end"><PrintButton label={t("طباعة", "Print")} /></div>
      {sheet}
    </div>
  );
}
