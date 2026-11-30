"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { getClubSettings } from "@/lib/club";

type R = { ok: true; code: string; value?: number } | { ok: false; error: string };
const known = ["insufficient_points", "invalid_option", "club_disabled", "not_eligible", "already_claimed"];
const reason = (m: string | undefined) => known.find((k) => m?.includes(k)) ?? "generic";

/** Points → a one-time discount code. Done by the database under a lock; the amount is never taken from the browser. */
export async function redeemClubPoints(points: unknown): Promise<R> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_signed_in" };
  const s = await getClubSettings();
  const p = Number(points);
  if (!s.enabled) return { ok: false, error: "club_disabled" };
  if (!Number.isInteger(p) || !s.redeem_options.includes(p)) return { ok: false, error: "invalid_option" };
  if (!(await rateLimit("share", "club"))) return { ok: false, error: "rate_limited" };
  const { data, error } = await createAdminClient().rpc("club_redeem", { p_user: session.userId, p_points: p });
  if (error) return { ok: false, error: reason(error.message) };
  revalidatePath("/[locale]/account/club", "page");
  return { ok: true, code: (data as { code: string }).code, value: (data as { value: number }).value };
}

export async function claimClubFreeDelivery(): Promise<R> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_signed_in" };
  if (!(await getClubSettings()).enabled) return { ok: false, error: "club_disabled" };
  if (!(await rateLimit("share", "club"))) return { ok: false, error: "rate_limited" };
  const { data, error } = await createAdminClient().rpc("club_claim_free_delivery", { p_user: session.userId });
  if (error) return { ok: false, error: reason(error.message) };
  revalidatePath("/[locale]/account/club", "page");
  return { ok: true, code: (data as { code: string }).code };
}
