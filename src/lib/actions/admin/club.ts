"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertAdmin } from "@/lib/auth";
import { DEFAULT_CLUB, getClubSettings, type ClubTier } from "@/lib/club";
import { normalizeIraqiPhone } from "@/lib/phone";
import { bool, str, logActivity, type ActionState } from "./common";

const int = (v: FormDataEntryValue | null, min: number, max: number) => {
  const n = Math.trunc(Number(str(v)));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export async function saveClubSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await assertAdmin();
  const before = await getClubSettings();
  const ppk = Number(str(form.get("points_per_1000")));
  const value = int(form.get("point_value"), 1, 100000);
  const days = int(form.get("coupon_days"), 1, 3650);
  const welcome = int(form.get("welcome_bonus"), 0, 100000);
  const options = [...new Set(str(form.get("redeem_options")).split(/[,\s،]+/).map((x) => Math.trunc(Number(x))).filter((n) => n > 0 && n <= 1_000_000))].sort((a, b) => a - b).slice(0, 8);
  if (!(ppk > 0 && ppk <= 100) || value === null || days === null || welcome === null || !options.length) return { ok: false, error: "validation" };
  const tiers: ClubTier[] = (before.tiers.length ? before.tiers : DEFAULT_CLUB.tiers).map((t, i) => {
    const min = i === 0 ? 0 : int(form.get(`tier_${t.key}_min`), 1, 1_000_000_000) ?? t.min_spend;
    const mult = Number(str(form.get(`tier_${t.key}_mult`)));
    return { ...t, min_spend: min, multiplier: mult >= 1 && mult <= 5 ? Math.round(mult * 100) / 100 : t.multiplier, free_delivery_monthly: bool(form.get(`tier_${t.key}_ship`)) };
  });
  const next = { ...before, enabled: bool(form.get("enabled")), points_per_1000: Math.round(ppk * 100) / 100, point_value: value, coupon_days: days, welcome_bonus: welcome, redeem_options: options, tiers };
  const { error } = await createAdminClient().from("website_settings").upsert({ key: "club", value: next, updated_by: session.userId }, { onConflict: "key" });
  if (error) return { ok: false, error: "generic" };
  await logActivity("club.settings", "website_settings", null, next);
  revalidatePath("/[locale]/admin/club", "page");
  revalidatePath("/[locale]/club", "page");
  return { ok: true, message: "انحفظ ✓" };
}

/** Staff gift or correction: written as an "adjust" row with who and why (never edits history). */
export async function adjustClubPoints(_: ActionState, form: FormData): Promise<ActionState> {
  const session = await assertAdmin();
  const who = str(form.get("who")).trim();
  const points = int(form.get("points"), -1_000_000, 1_000_000);
  const note = str(form.get("note")).trim().slice(0, 300);
  if (!who || !points || note.length < 2) return { ok: false, error: "validation", fields: { note: note.length < 2 ? "required" : "" } };
  const db = createAdminClient();
  const phone = normalizeIraqiPhone(who);
  const { data: p } = await db.from("customer_profiles").select("id, full_name").or(who.includes("@") ? `email.eq.${who.toLowerCase()}` : `phone.eq.${phone ?? "x"}`).maybeSingle();
  if (!p) return { ok: false, error: "not_found", fields: { who: "not_found" } };
  if (points < 0) {
    const { data: rows } = await db.from("club_ledger").select("points").eq("user_id", p.id);
    const bal = ((rows ?? []) as { points: number }[]).reduce((a, r) => a + r.points, 0);
    if (bal + points < 0) return { ok: false, error: "validation", fields: { points: "balance" } };
  }
  const { error } = await db.from("club_ledger").insert({ user_id: p.id, kind: "adjust", points, note, created_by: session.userId });
  if (error) return { ok: false, error: "generic" };
  await db.from("notifications").insert({ audience: "customer", user_id: p.id, channel: "in_app", event: "club.adjusted", title: points > 0 ? `نادي TPAC: هدية ${points} نقطة 🎁` : `نادي TPAC: تعديل ${points} نقطة`, body: note, link: "/ar/account/club" });
  await logActivity("club.adjust", "customer", p.id, { points, note });
  revalidatePath("/[locale]/admin/club", "page");
  return { ok: true, message: `✓ ${p.full_name ?? who}: ${points > 0 ? "+" : ""}${points}` };
}
