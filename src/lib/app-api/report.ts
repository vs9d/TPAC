import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { notifyAdmin } from "@/lib/notifications";

/**
 * "Report" from the app on content other people published (a review, a community design, a creator page or design).
 * Lands in the inquiries inbox (admin → Inquiries) and alerts the team, who review it within 24 hours.
 * Only the reference to the content is sent, nothing personal about whoever published it.
 */
const KINDS = { review: "تقييم", community: "تصميم زبون", creator: "صفحة مبدع", creator_design: "تصميم مبدع" } as const;
const REASONS = { offensive: "محتوى مسيء", spam: "سبام أو احتيال", copyright: "حقوق ملكية", other: "سبب آخر" } as const;

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");

export async function reportContent(input: unknown): Promise<{ ok: boolean; error?: string }> {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const kind = clip(o.kind, 20) as keyof typeof KINDS;
  const reason = clip(o.reason, 20) as keyof typeof REASONS;
  const id = clip(o.id, 80);
  if (!(kind in KINDS) || !id) return { ok: false, error: "validation" };
  if (!(await rateLimit("contact", "report"))) return { ok: false, error: "rate_limited" };
  const session = await getSession();
  const author = clip(o.author, 120);
  const note = clip(o.note, 500);
  const label = `${KINDS[kind]}${author ? ` — ${author}` : ""}`;
  const message = [
    `بلاغ من التطبيق: ${REASONS[reason] ?? REASONS.other}`,
    `المحتوى: ${label}`,
    `المعرّف: ${kind}:${id}`,
    note ? `ملاحظة المُبلِّغ: ${note}` : "",
    o.blocked ? "المُبلِّغ حظر صاحب المحتوى أيضاً." : "",
  ].filter(Boolean).join("\n");
  const { error } = await createAdminClient().from("contact_inquiries").insert({
    name: "بلاغ محتوى (التطبيق)",
    email: session?.email ?? null,
    message,
  });
  if (error) return { ok: false, error: "generic" };
  await notifyAdmin("inquiry.created", `بلاغ على ${KINDS[kind]}`, message, "/ar/admin/inquiries");
  return { ok: true };
}
