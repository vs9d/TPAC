import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Api } from "../shared/api";
import { createSocket } from "../shared/socket";

export const api = new Api("customer");
export const sock = createSocket(api);

export type Catalog = {
  vehicleTypes: any[]; services: any[]; plans: any[]; banners: any[]; tiers: any[]; rewards: any[]; faqs: any[];
};
export type Config = { gateways: { key: string; name_ar: string; name_en: string }[]; payment: { cash: boolean; wallet: boolean; gateway: boolean };
  support: any; loyalty: any; wallet: { min_topup: number; max_topup: number }; gifts: any; vapidPublicKey: string | null;
  booking?: { enabled: boolean; days_ahead: number; change_until_min: number; cancel_until_min: number }; dispatch_mode?: string; wheel?: { enabled: boolean };
  photos?: { enabled: boolean; show_to_customer: boolean }; sounds?: any; push?: { apns: boolean; fcm: boolean };
  order_note?: { text_ar: string; text_en: string } | null; home_hero?: { image_url: string; title_ar: string; title_en: string; subtitle_ar: string; subtitle_en: string } | null };

const Ctx = createContext<{ catalog: Catalog | null; config: Config | null; refresh: () => void }>({ catalog: null, config: null, refresh: () => {} });

export function DataProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const load = () => { api.get("/catalog").then(setCatalog).catch(() => {}); api.get("/config").then(setConfig).catch(() => {}); };
  useEffect(load, []);
  return <Ctx.Provider value={{ catalog, config, refresh: load }}>{children}</Ctx.Provider>;
}
export const useData = () => useContext(Ctx);

export const priceOf = (service: any, vehicleTypeId: number | undefined) => (vehicleTypeId ? service?.prices?.[vehicleTypeId] : undefined) as number | undefined;
