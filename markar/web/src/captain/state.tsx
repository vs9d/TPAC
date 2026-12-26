import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { L } from "../shared/i18n";
import { registerNativePush } from "../shared/nativePush";
import { playTone, stopTone, type SoundCfg } from "../shared/sound";
import { useConnected, useSocketEvent } from "../shared/socket";
import { useToast } from "../shared/ui";
import { api, sock } from "./ctx";
import { loadUntil } from "../shared/retry";
import { flushQueue, track } from "./tracker";

const ACTIVE = ["accepted", "en_route", "arrived", "washing"];
type Offer = { offer: { id: string; order_id: string; expires_at: string; distance_m: number; eta_seconds: number; timeout_sec: number }; order: any };
export type PoolItem = { order: any; distance_m: number; eta_seconds: number; expires_at: string; timeout_sec: number };
export type HelpItem = { order: any; distance_m: number | null; eta_seconds?: number | null };
type Ctx = { me: any; setMe: (m: any) => void; order: any; setOrder: (o: any) => void; offer: Offer | null; setOffer: (o: Offer | null) => void;
  refresh: () => Promise<void>; loading: boolean; error: string | null; config: any; pool: PoolItem[]; setPool: (fn: (p: PoolItem[]) => PoolItem[]) => void;
  helpers: HelpItem[]; setHelpers: (fn: (p: HelpItem[]) => HelpItem[]) => void;
  scheduleVersion: number };
const C = createContext<Ctx>(null as any);

export function CaptainProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<any>(null);
  const [order, setOrder] = useState<any>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<any>(null);
  const [pool, setPoolState] = useState<PoolItem[]>([]);
  const [scheduleVersion, setScheduleVersion] = useState(0);
  const [helpers, setHelpersState] = useState<HelpItem[]>([]);
  const setHelpers = useCallback((fn: (p: HelpItem[]) => HelpItem[]) => setHelpersState(fn), []);
  const setPool = useCallback((fn: (p: PoolItem[]) => PoolItem[]) => setPoolState(fn), []);
  const sounds = (config?.sounds ?? null) as SoundCfg | null;
  const toast = useToast();
  const connected = useConnected(sock);

  const refresh = useCallback(async () => {
    try {
      const [m, cur, pl, hl] = await Promise.all([api.get("/captain/me"), api.get("/captain/current"), api.get("/captain/pool").catch(() => []),
        api.get("/captain/helper-requests").catch(() => [])]);
      // ...a fresh list for whoever just came online
      setMe(m); setOrder(cur.order); setOffer(cur.offer); setPoolState(pl ?? []); setHelpersState(hl ?? []); setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); const stop = loadUntil(() => api.get("/config"), setConfig); void registerNativePush(api, "/captain", "captain"); return stop; }, [refresh]);
  // Re-sync after every reconnect (offers may have expired meanwhile) and flush queued GPS fixes.
  useEffect(() => { if (connected) { flushQueue(); void refresh(); } }, [connected]);
  // GPS runs while online or on a job.
  useEffect(() => { track({ online: !!me?.is_online, job: !!order }); }, [me?.is_online, !!order]);

  useSocketEvent(sock, "offer:new", (p: Offer) => { setOffer(p); playTone(sounds, "new_order", true); });
  // Zone pool: every captain in the area sees the order; it disappears for everyone once someone takes it.
  useSocketEvent(sock, "pool:new", (p: PoolItem) => {
    setPoolState((cur) => [p, ...cur.filter((x) => x.order.id !== p.order.id)]);
    playTone(sounds, "new_order");
  });
  useSocketEvent(sock, "pool:gone", (p: any) => setPoolState((cur) => cur.filter((x) => x.order.id !== p.order_id)));
  useSocketEvent(sock, "schedule:update", () => setScheduleVersion((v) => v + 1));
  // VIP: a job looking for a second captain; gone for everyone once someone joins.
  useSocketEvent(sock, "helper:new", (p: HelpItem) => {
    setHelpersState((cur) => [p, ...cur.filter((x) => x.order.id !== p.order.id)]);
    playTone(sounds, "new_order");
  });
  useSocketEvent(sock, "helper:gone", (p: any) => setHelpersState((cur) => cur.filter((x) => x.order.id !== p.order_id)));
  // Stop the ringing as soon as the offer is answered, taken or gone.
  useEffect(() => { if (!offer) stopTone(); }, [offer]);
  useSocketEvent(sock, "offer:cancelled", (p: any) => {
    setOffer((cur) => {
      if (cur?.offer.order_id !== p.order_id) return cur;
      if (p.reason === "assigned") return null; // staff gave it to this captain: the job itself opens
      toast.info(p.reason === "reassigned" ? L("الإدارة وجّهت الطلب لكابتن آخر", "Operations gave this order to another captain") : p.reason === "expired" ? L("انتهت مهلة العرض وتم تحويله لكابتن آخر", "Offer timed out and went to another captain") : L("أُلغي الطلب من قبل الزبون", "The customer cancelled"));
      return null;
    });
  });
  useSocketEvent(sock, "order:update", (o: any) => {
    setOrder((cur: any) => {
      if (ACTIVE.includes(o.status) && (!cur || cur.id === o.id)) return { ...cur, ...o };
      if (cur?.id === o.id) return null;
      return cur;
    });
  });
  useSocketEvent(sock, "order:cancelled", (p: any) => {
    setOrder((cur: any) => {
      if (cur?.id !== p.order_id) return cur;
      toast.error(p.reason === "reassigned" ? L("حُوّل هذا الطلب لكابتن آخر", "Operations reassigned this order") : L("أُلغي الطلب", "The order was cancelled"));
      return null;
    });
  });
  useSocketEvent(sock, "notification", (n: any) => { if (!["offer", "pool", "order_cancelled", "order_reassigned", "helper_request", "thanks"].includes(n.kind)) toast.info(n.body, n.title); if (["account", "auto_offline", "assigned", "document"].includes(n.kind)) void refresh();
    if (["booking_new", "booking_start", "assigned", "order_cancelled", "order_reassigned"].includes(n.kind)) { setScheduleVersion((v) => v + 1); if (n.kind !== "order_cancelled") playTone(sounds, "important"); } });

  return <C.Provider value={{ me, setMe, order, setOrder, offer, setOffer, refresh, loading, error, config, pool, setPool, helpers, setHelpers, scheduleVersion }}>{children}</C.Provider>;
}
export const useCaptain = () => useContext(C);
