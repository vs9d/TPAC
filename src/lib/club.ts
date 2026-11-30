import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";

export interface ClubTier { key: string; name_ar: string; name_en: string; min_spend: number; multiplier: number; free_delivery_monthly: boolean }
export interface ClubSettings {
  enabled: boolean; points_per_1000: number; point_value: number; redeem_options: number[];
  coupon_days: number; welcome_bonus: number; tiers: ClubTier[];
}
export const DEFAULT_CLUB: ClubSettings = {
  enabled: true, points_per_1000: 1, point_value: 50, redeem_options: [100, 200, 500], coupon_days: 60, welcome_bonus: 50,
  tiers: [
    { key: "bronze", name_ar: "برونزي", name_en: "Bronze", min_spend: 0, multiplier: 1, free_delivery_monthly: false },
    { key: "silver", name_ar: "فضي", name_en: "Silver", min_spend: 150000, multiplier: 1.25, free_delivery_monthly: false },
    { key: "gold", name_ar: "ذهبي", name_en: "Gold", min_spend: 400000, multiplier: 1.5, free_delivery_monthly: true },
  ],
};

export const getClubSettings = cache(async (): Promise<ClubSettings> => {
  if (!isSupabaseConfigured()) return DEFAULT_CLUB;
  const { data } = await createAdminClient().from("website_settings").select("value").eq("key", "club").maybeSingle();
  const v = { ...DEFAULT_CLUB, ...((data?.value as Partial<ClubSettings>) ?? {}) };
  v.tiers = [...(v.tiers?.length ? v.tiers : DEFAULT_CLUB.tiers)].sort((a, b) => a.min_spend - b.min_spend);
  v.redeem_options = [...(v.redeem_options ?? [])].filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
  return v;
});

export const tierFor = (spend: number, s: ClubSettings): ClubTier => [...s.tiers].reverse().find((t) => spend >= t.min_spend) ?? s.tiers[0]!;
/** Points an order of this value earns (same formula as the database trigger). */
export const pointsFor = (merch: number, s: ClubSettings, tier?: ClubTier) => Math.floor((Math.max(0, merch) / 1000) * s.points_per_1000 * (tier?.multiplier ?? 1));

export interface ClubLedgerRow { id: string; kind: string; points: number; order_number: string | null; coupon_code: string | null; note: string | null; created_at: string }
export interface ClubCoupon { code: string; kind: "points" | "free_delivery"; value: number; type: string; ends_at: string | null; used: boolean; expired: boolean; created_at: string }
export interface ClubMember {
  balance: number; pending: number; spend12m: number; tier: ClubTier; next: ClubTier | null; toNext: number;
  ledger: ClubLedgerRow[]; coupons: ClubCoupon[]; freeDeliveryThisMonth: boolean;
}

/** Everything the member's club page shows. Server-side only; the member's own rows only. */
export async function getClubMember(userId: string, s: ClubSettings): Promise<ClubMember> {
  const db = createAdminClient();
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
  const period = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  const [{ data: ledger }, { data: orders }, { data: coupons }] = await Promise.all([
    db.from("club_ledger").select("id, kind, points, order_number, coupon_code, note, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(2000),
    db.from("orders").select("status, subtotal, discount_total, created_at").eq("user_id", userId).neq("status", "cancelled").limit(2000),
    db.from("club_coupons").select("code, kind, period, created_at, discount_codes(type, value, ends_at, used_count, max_uses, is_active)").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);
  const rows = (ledger ?? []) as ClubLedgerRow[];
  const balance = rows.reduce((a, r) => a + r.points, 0);
  const os = (orders ?? []) as { status: string; subtotal: number; discount_total: number; created_at: string }[];
  const spend12m = os.filter((o) => o.status === "delivered" && o.created_at > since).reduce((a, o) => a + Math.max(0, o.subtotal - o.discount_total), 0);
  const tier = tierFor(spend12m, s);
  const next = s.tiers.find((t) => t.min_spend > spend12m) ?? null;
  const pending = os.filter((o) => o.status !== "delivered").reduce((a, o) => a + pointsFor(o.subtotal - o.discount_total, s, tier), 0);
  type CRow = { code: string; kind: "points" | "free_delivery"; period: string | null; created_at: string; discount_codes: { type: string; value: number; ends_at: string | null; used_count: number; max_uses: number | null; is_active: boolean } | null };
  const now = Date.now();
  const list = ((coupons ?? []) as unknown as CRow[]).map((c) => ({
    code: c.code, kind: c.kind, type: c.discount_codes?.type ?? "fixed", value: c.discount_codes?.value ?? 0, ends_at: c.discount_codes?.ends_at ?? null, created_at: c.created_at,
    used: !!c.discount_codes && c.discount_codes.max_uses != null && c.discount_codes.used_count >= c.discount_codes.max_uses,
    expired: !c.discount_codes?.is_active || (!!c.discount_codes?.ends_at && new Date(c.discount_codes.ends_at).getTime() < now),
  }));
  return {
    balance, pending, spend12m, tier, next, toNext: next ? next.min_spend - spend12m : 0,
    ledger: rows.slice(0, 60), coupons: list,
    freeDeliveryThisMonth: ((coupons ?? []) as unknown as CRow[]).some((c) => c.kind === "free_delivery" && c.period === period),
  };
}
