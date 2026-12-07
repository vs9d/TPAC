"use server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeIraqiPhone } from "@/lib/phone";
import { pushToUsers, staffUserIds } from "@/lib/notifications/push";
import { rateLimit } from "@/lib/rate-limit";
import { logActivity } from "./common";

const schema = z.object({
  audience: z.enum(["opted_in", "customer", "team"]),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().max(300).default(""),
  /** a page of the store: /product/…, /collections/…, /design … (opens that screen in the app) */
  link: z.string().trim().max(300).regex(/^(\/[^\s]*)?$/).default(""),
  customer: z.string().trim().max(120).default(""),
});

/**
 * Admin: a notification to phones and browsers (TPAC app + web push).
 * Offers go only to customers who agreed to marketing; a single customer (by phone or email) gets it as a service message.
 */
export async function sendAdminPush(input: unknown): Promise<{ ok: boolean; error?: string; sent?: number; people?: number }> {
  const session = await assertAdmin();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  if (!(await rateLimit("share", `admin-push:${session.userId}`))) return { ok: false, error: "rate_limited" };
  const d = parsed.data;
  const db = createAdminClient();
  let ids: string[] = [];
  if (d.audience === "team") ids = await staffUserIds();
  else if (d.audience === "customer") {
    const phone = normalizeIraqiPhone(d.customer);
    const q = db.from("customer_profiles").select("id").limit(1);
    const { data } = phone ? await q.eq("phone", phone) : d.customer.includes("@") ? await q.ilike("email", d.customer) : { data: [] };
    ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
    if (!ids.length) return { ok: false, error: "customer_not_found" };
  } else {
    // only people with a phone or browser that can receive it, and who said yes to offers
    const [{ data: web }, { data: app }] = await Promise.all([
      db.from("push_subscriptions").select("user_id").limit(20000),
      db.from("native_push_tokens").select("user_id").limit(20000),
    ]);
    const reachable = [...new Set([...(web ?? []), ...(app ?? [])].map((r) => (r as { user_id: string | null }).user_id).filter(Boolean) as string[])];
    for (let i = 0; i < reachable.length; i += 500) {
      const { data } = await db.from("customer_profiles").select("id").in("id", reachable.slice(i, i + 500)).eq("marketing_opt_in", true);
      ids.push(...((data ?? []) as { id: string }[]).map((r) => r.id));
    }
  }
  let sent = 0;
  for (let i = 0; i < ids.length; i += 40) {
    const r = await pushToUsers(ids.slice(i, i + 40), { title: d.title, body: d.body, url: d.link || "/", tag: "tpac-news" });
    sent += r.sent;
  }
  await logActivity("push.broadcast", "notification", null, { audience: d.audience, people: ids.length, sent, title: d.title });
  return { ok: true, sent, people: ids.length };
}
