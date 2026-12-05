import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/content";
import { OPEN_STATUSES, isQuietHour, normalizeUrgent, ageText, type UrgentOrder } from "@/lib/urgent";

const COLS = "id, order_number, customer_name, status, created_at, governorate, total";

/** Open express orders, oldest first (the one waiting longest on top). Server-side, for staff only. */
export async function openUrgentOrders(limit = 50): Promise<UrgentOrder[]> {
  const { data } = await createAdminClient().from("orders").select(COLS)
    .eq("delivery_method", "express").in("status", OPEN_STATUSES as unknown as string[])
    .order("created_at", { ascending: true }).limit(limit);
  return (data ?? []) as UrgentOrder[];
}

/**
 * Every N minutes (settings → urgent) while express orders are open: one push to the team's phones
 * listing them. Called by the cron route and whenever an admin page checks for urgent orders,
 * so it keeps going without a cron as long as someone has the dashboard open.
 */
export async function processUrgentReminders(now = Date.now()): Promise<{ sent: number; open: number; skipped?: string }> {
  const s = normalizeUrgent((await getSettings()).urgent);
  if (!s.enabled) return { sent: 0, open: 0, skipped: "off" };
  if (isQuietHour(s, now)) return { sent: 0, open: 0, skipped: "night" };
  const db = createAdminClient();
  const { data: mark } = await db.from("app_secrets").select("value").eq("key", "urgent_reminder").maybeSingle();
  const last = Number((mark?.value as { last_at?: number } | null)?.last_at ?? 0);
  if (now - last < s.every_minutes * 60000 - 20000) return { sent: 0, open: 0, skipped: "wait" };
  const orders = await openUrgentOrders(20);
  if (!orders.length) return { sent: 0, open: 0 };
  // claim this slot first, so two callers at once don't both send
  await db.from("app_secrets").upsert({ key: "urgent_reminder", value: { last_at: now } }, { onConflict: "key" });
  const { pushToUsers, staffUserIds } = await import("@/lib/notifications/push");
  const oldest = orders[0]!;
  const r = await pushToUsers(await staffUserIds(), (l) => ({
    title: l === "ar" ? `⚡ عندك ${orders.length} ${orders.length === 1 ? "طلب مستعجل" : "طلبات مستعجلة"}` : `⚡ ${orders.length} express ${orders.length === 1 ? "order" : "orders"} waiting`,
    body: orders.slice(0, 4).map((o) => `${o.order_number} · ${o.customer_name} · ${ageText(o.created_at, l, now)}`).join("\n")
      + (orders.length > 4 ? (l === "ar" ? `\n+${orders.length - 4} غيرها` : `\n+${orders.length - 4} more`) : ""),
    url: orders.length === 1 ? `/${l}/admin/orders/${oldest.id}` : `/${l}/admin/orders?urgent=1`,
    tag: "urgent-orders",
  }));
  return { sent: r.sent, open: orders.length };
}
