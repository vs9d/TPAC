import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Api } from "../shared/api";
import { createSocket } from "../shared/socket";

export const api = new Api("customer");
export const sock = createSocket(api);

export type Catalog = {
  branch_id?: number | null; vehicleTypes: any[]; services: any[]; plans: any[]; banners: any[]; tiers: any[]; rewards: any[]; faqs: any[];
};
type HeroWords = { image_url: string; title_ar: string; title_en: string; subtitle_ar: string; subtitle_en: string };
export type Config = { gateways: { key: string; name_ar: string; name_en: string }[]; payment: { cash: boolean; wallet: boolean; gateway: boolean };
  support: any; loyalty: any; wallet: { min_topup: number; max_topup: number }; gifts: any; vapidPublicKey: string | null;
  booking?: { enabled: boolean; days_ahead: number; change_until_min: number; cancel_until_min: number }; dispatch_mode?: string; wheel?: { enabled: boolean }; reminders?: { enabled: boolean }; instant?: { enabled: boolean; message_ar: string; message_en: string };
  family?: { enabled: boolean; max_cars: number; max_captains: number; captain_fees: number[] };
  photos?: { enabled: boolean; show_to_customer: boolean }; sounds?: any; push?: { apns: boolean; fcm: boolean };
  thanks?: { enabled: boolean };
  welcome_offer?: { code: string; kind: "percent" | "fixed"; value: number; title_ar: string; title_en: string; text_ar: string; text_en: string } | null;
  order_note?: { text_ar: string; text_en: string } | null; home_hero?: HeroWords & { seconds?: number; slides?: (HeroWords & { link: string })[] } | null };

type Area = { lat: number; lng: number; branch: number | null };
const Ctx = createContext<{ catalog: Catalog | null; config: Config | null; refresh: () => void; setArea: (lat: number, lng: number, coverage: any) => void }>(
  { catalog: null, config: null, refresh: () => {}, setArea: () => {} });

/** The catalog follows the customer's place: a branch city (e.g. Mosul) has its own prices and services. */
let area: Area | null = null;
const catalogPath = () => (area ? `/catalog?lat=${area.lat}&lng=${area.lng}` : "/catalog");

export function DataProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const load = () => { api.get(catalogPath()).then(setCatalog).catch(() => {}); api.get("/config").then(setConfig).catch(() => {}); };
  useEffect(load, []);
  const setArea = (lat: number, lng: number, coverage: any) => {
    if (!coverage?.ok) return;
    const branch = coverage.branch?.id ?? null;
    const was = area?.branch ?? null;
    area = { lat, lng, branch };
    if (branch !== was || (catalog && (catalog.branch_id ?? null) !== branch)) api.get(catalogPath()).then(setCatalog).catch(() => {});
  };
  return <Ctx.Provider value={{ catalog, config, refresh: load, setArea }}>{children}</Ctx.Provider>;
}

/** «مركار قريباً بمدينتك»: ask to be told when the branch opens. */
export async function joinBranchWaitlist(branchId: number) {
  return api.post(`/customer/branches/${branchId}/waitlist`, {});
}
export const useData = () => useContext(Ctx);

export const priceOf = (service: any, vehicleTypeId: number | undefined) => (vehicleTypeId ? service?.prices?.[vehicleTypeId] : undefined) as number | undefined;

/** Orders for right now can be paused by the admin (booking a later time keeps working). */
export const instantOff = (config: Config | null) => config?.instant?.enabled === false;
export const instantMessage = (config: Config | null, ar: (a: string, e: string) => string) =>
  ar(config?.instant?.message_ar || "الطلب الفوري متوقف حالياً", config?.instant?.message_en || config?.instant?.message_ar || "Orders for right now are paused");
