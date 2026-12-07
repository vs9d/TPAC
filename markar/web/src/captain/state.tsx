import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { L } from "../shared/i18n";
import { chime } from "../shared/push";
import { useConnected, useSocketEvent } from "../shared/socket";
import { useToast } from "../shared/ui";
import { api, sock } from "./ctx";
import { flushQueue, track } from "./tracker";

const ACTIVE = ["accepted", "en_route", "arrived", "washing"];
type Offer = { offer: { id: string; order_id: string; expires_at: string; distance_m: number; eta_seconds: number; timeout_sec: number }; order: any };
type Ctx = { me: any; setMe: (m: any) => void; order: any; setOrder: (o: any) => void; offer: Offer | null; setOffer: (o: Offer | null) => void;
  refresh: () => Promise<void>; loading: boolean; error: string | null };
const C = createContext<Ctx>(null as any);

export function CaptainProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<any>(null);
  const [order, setOrder] = useState<any>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const connected = useConnected(sock);

  const refresh = useCallback(async () => {
    try {
      const [m, cur] = await Promise.all([api.get("/captain/me"), api.get("/captain/current")]);
      setMe(m); setOrder(cur.order); setOffer(cur.offer); setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  // Re-sync after every reconnect (offers may have expired meanwhile) and flush queued GPS fixes.
  useEffect(() => { if (connected) { flushQueue(); void refresh(); } }, [connected]);
  // GPS runs while online or on a job.
  useEffect(() => { track({ online: !!me?.is_online, job: !!order }); }, [me?.is_online, !!order]);

  useSocketEvent(sock, "offer:new", (p: Offer) => { setOffer(p); chime(); });
  useSocketEvent(sock, "offer:cancelled", (p: any) => {
    setOffer((cur) => {
      if (cur?.offer.order_id !== p.order_id) return cur;
      toast.info(p.reason === "expired" ? L("انتهت مهلة العرض وتم تحويله لكابتن آخر", "Offer timed out and went to another captain") : L("أُلغي الطلب من قبل الزبون", "The customer cancelled"));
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
      toast.error(p.reason === "reassigned" ? L("حوّلت الإدارة هذا الطلب لكابتن آخر", "Operations reassigned this order") : L("أُلغي الطلب", "The order was cancelled"));
      return null;
    });
  });
  useSocketEvent(sock, "notification", (n: any) => { if (!["offer", "order_cancelled", "order_reassigned"].includes(n.kind)) toast.info(n.body, n.title); if (["account", "auto_offline", "assigned", "document"].includes(n.kind)) void refresh(); });

  return <C.Provider value={{ me, setMe, order, setOrder, offer, setOffer, refresh, loading, error }}>{children}</C.Provider>;
}
export const useCaptain = () => useContext(C);
