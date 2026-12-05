import { NextResponse, after } from "next/server";
import { getSession, isStaffRole } from "@/lib/auth";
import { getSettings } from "@/lib/data/content";
import { openUrgentOrders, processUrgentReminders } from "@/lib/data/urgent-orders";
import { normalizeUrgent } from "@/lib/urgent";

export const dynamic = "force-dynamic";

/** Open express orders for the dashboard's reminder; also nudges the phone reminders when they're due. */
export async function GET() {
  const session = await getSession();
  if (!session || !isStaffRole(session.profile?.role)) return NextResponse.json({ error: "not_authorized" }, { status: 403 });
  const [orders, settings] = await Promise.all([openUrgentOrders(), getSettings()]);
  after(() => processUrgentReminders().catch((e) => console.error("urgent reminders", e)));
  return NextResponse.json({ orders, settings: normalizeUrgent(settings.urgent) }, { headers: { "Cache-Control": "no-store" } });
}
