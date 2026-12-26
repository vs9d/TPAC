import { q, type Db } from "../db/pool.js";

export const VEHICLE_FIELDS = ["make", "model", "year", "color", "plate", "nickname"] as const;
export type VehicleField = (typeof VEHICLE_FIELDS)[number];
export type CaptainDoc = { key: string; ar: string; en: string; required: boolean; selfie?: boolean };

type HeroWords = { image_url: string; title_ar: string; title_en: string; subtitle_ar: string; subtitle_en: string };

export type Settings = {
  dispatch: { mode: "nearest" | "zone_pool"; offer_timeout_sec: number; max_attempts: number; search_radius_km: number; location_fresh_sec: number; search_timeout_min: number; use_road_eta: boolean };
  commission: { type: "percent" | "fixed"; value: number };
  loyalty: { enabled: boolean; points_per_1000: number; subscription_bonus: number; referral_referrer: number; referral_referee: number; point_value_iqd: number; max_redeem_percent: number; min_redeem_points: number };
  wallet: { min_topup: number; max_topup: number; max_balance: number; refund_destination: "wallet" };
  captain_wallet: { pending_hold_hours: number; min_withdrawal: number; max_cash_debt: number };
  orders: { customer_cancel_until: string; allow_cash: boolean; allow_wallet: boolean; allow_gateway: boolean; instant_enabled?: boolean; instant_off_ar?: string; instant_off_en?: string };
  gifts: { expiry_days: number; max_balance_gift: number };
  subscriptions: { reminder_days: number; reminder_remaining_washes: number };
  coverage: { require_zone: boolean };
  captain: { enforce_schedule: boolean; auto_offline_after_min: number; location_history_days: number };
  booking: { enabled: boolean; days_ahead: number; slot_min: number; lead_min: number; buffer_min: number; start_lead_min: number;
    hours: Record<string, [string, string][]>; break_from: string; break_to: string; customer_change_until_min: number; customer_cancel_until_min: number; late_alert_min: number; zone_min?: Record<string, number> };
  photos: { enabled: boolean; show_to_customer: boolean; retention_days?: number };
  sounds: { enabled: boolean; new_order: string; important: string; new_order_url: string; important_url: string };
  wheel: { enabled: boolean; expiry_days: number };
  companies: { auto_invoice: boolean };
  support: { phone: string; whatsapp: string; email: string; hours_ar: string; hours_en: string; chat_enabled?: boolean; chat_welcome_ar?: string; chat_welcome_en?: string };
  order_note?: { enabled: boolean; text_ar: string; text_en: string };
  welcome_offer?: { enabled: boolean; code: string; title_ar: string; title_en: string; text_ar: string; text_en: string };
  home_hero?: HeroWords & { seconds?: number; slides?: (HeroWords & { link: string })[] };
  two_captains?: { helper_share_percent: number };
  family?: { enabled: boolean; max_cars: number; max_captains: number; captain_fees: number[] };
  thanks?: { enabled: boolean };
  stamps?: { enabled: boolean; washes_needed: number; service_id: number | null; expiry_days: number };
  vehicle_fields?: Record<VehicleField, { show: boolean; required: boolean }>;
  captain_documents?: { docs: CaptainDoc[] };
  reminders?: { enabled: boolean; default_days: number; min_days: number; max_days: number; hour_from: number; hour_to: number;
    title_ar: string; body_ar: string; title_en: string; body_en: string };
  alerts?: { telegram_enabled: boolean; telegram_chats: string; telegram_replies?: boolean; summary_hour?: number; email_enabled: boolean; email_to: string; rejects_count: number; rejects_window_min: number;
    events: Record<string, { telegram?: boolean; email?: boolean }> };
  analytics?: { enabled: boolean; retention_days: number };
  store?: { ios_customer: string; android_customer: string; ios_captain: string; android_captain: string };
};

let cache: { at: number; value: Settings } | null = null;

export async function getSettings(db?: Db): Promise<Settings> {
  if (!db && cache && Date.now() - cache.at < 5000) return cache.value;
  const rows = await q<{ key: string; value: any }>("SELECT key, value FROM settings", [], db);
  const value = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Settings;
  if (!db) cache = { at: Date.now(), value };
  return value;
}

export function invalidateSettings() { cache = null; }
