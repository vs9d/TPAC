import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Api } from "../shared/api";
import { loadUntil } from "../shared/retry";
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
const Ctx = createContext<{ catalog: Catalog | null; config: Config | null; catalogFailed: boolean; refresh: () => void; setArea: (lat: number, lng: number, coverage: any) => void }>(
  { catalog: null, config: null, catalogFailed: false, refresh: () => {}, setArea: () => {} });

/** The catalog follows the customer's place: a branch city (e.g. Mosul) has its own prices and services. */
let area: Area | null = null;
const catalogPath = () => (area ? `/catalog?lat=${area.lat}&lng=${area.lng}` : "/catalog");

/** The last catalog stays on the phone, so car types and services are there at once and survive a failed load; a fresh copy replaces it. */
const SAVED = "markar.catalog";
const savedCatalog = (): Catalog | null => {
  try { const c = JSON.parse(localStorage.getItem(SAVED) ?? "null"); return c?.vehicleTypes?.length && Array.isArray(c.services) && Array.isArray(c.plans) ? c : null; } catch { return null; }
};

export function DataProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(savedCatalog);
  const [catalogFailed, setFailed] = useState(false);
  const [config, setConfig] = useState<Config | null>(null);
  const stops = useRef<{ catalog?: () => void; config?: () => void }>({});
  const loadCatalog = () => {
    stops.current.catalog?.();
    stops.current.catalog = loadUntil(() => api.get<Catalog>(catalogPath()), (c) => {
      setCatalog(c); setFailed(false);
      try { localStorage.setItem(SAVED, JSON.stringify(c)); } catch { /* storage full: only the copy is lost */ }
    }, () => setFailed(true));
  };
  const load = () => { loadCatalog(); stops.current.config?.(); stops.current.config = loadUntil(() => api.get<Config>("/config"), setConfig); };
  useEffect(() => { load(); return () => { stops.current.catalog?.(); stops.current.config?.(); }; }, []);
  const setArea = (lat: number, lng: number, coverage: any) => {
    if (!coverage?.ok) return;
    const branch = coverage.branch?.id ?? null;
    const was = area?.branch ?? null;
    area = { lat, lng, branch };
    if (branch !== was || (catalog && (catalog.branch_id ?? null) !== branch)) loadCatalog();
  };
  return <Ctx.Provider value={{ catalog, config, catalogFailed, refresh: load, setArea }}>{children}</Ctx.Provider>;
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
