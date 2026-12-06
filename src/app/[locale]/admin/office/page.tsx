import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getSession } from "@/lib/auth";
import { loadOfficeLive } from "@/lib/office/live";
import { OFFICE_ROLES, OFFICE_BRAIN } from "@/lib/office/content";
import { Office } from "@/components/admin/office/office";

export const metadata = { title: "مكتبي · TPAC Admin" };

/** The owner's office: the ten roles on a 3D floor, each desk with live numbers from the store, and the decisions board. Admins only. */
export default async function AdminOffice({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const session = await getSession();
  if (session?.profile?.role !== "admin") redirect(`/${locale}/admin`);
  const live = await loadOfficeLive(locale);
  return <Office roles={OFFICE_ROLES} brain={OFFICE_BRAIN} live={live} locale={locale} />;
}
