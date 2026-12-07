import { useEffect, useRef } from "react";
import { rpc } from "@/lib/api";
import { useCart, lineItem, lineKey, type CartLine } from "@/lib/cart";
import { useSession } from "@/lib/session";

/** Same as the website: a signed-in person's bag is saved to the account, so it follows them across devices. */
export function CartSync() {
  const hydrated = useCart((s) => s.hydrated);
  const version = useCart((s) => s.version);
  const userId = useSession((s) => s.me?.id ?? null);
  const synced = useRef<string | null>(null);

  useEffect(() => {
    if (!hydrated || !userId || synced.current === userId) return;
    synced.current = userId;
    const local = useCart.getState().lines;
    rpc<{ ok: boolean; data?: CartLine[] }>("cart.syncCart", local.map(lineItem))
      .then((res) => {
        if (!res.ok || !res.data) return;
        const snaps = new Map(local.map((l) => [lineKey(l), l.snapshot]));
        useCart.getState().replace(res.data.map((l) => ({ ...l, snapshot: snaps.get(lineKey(l)) })));
      })
      .catch(() => {
        synced.current = null;
      });
  }, [hydrated, userId]);

  useEffect(() => {
    if (!hydrated || !userId || synced.current !== userId || version === 0) return;
    const t = setTimeout(() => void rpc("cart.saveCart", useCart.getState().lines.map(lineItem)).catch(() => undefined), 800);
    return () => clearTimeout(t);
  }, [version, hydrated, userId]);

  return null;
}
