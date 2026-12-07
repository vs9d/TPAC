import { useEffect, useRef, useState } from "react";
import { rpc } from "./api";
import { useCart, lineItem, lineKey } from "./cart";
import type { CartQuote } from "@/types/api";

/** Server-calculated quote for the bag (prices, stock, coupon, delivery are never worked out on the phone). */
export function useQuote(opts: { governorate?: string; delivery_method?: string; phone?: string; enabled?: boolean } = {}) {
  const lines = useCart((s) => s.lines);
  const hydrated = useCart((s) => s.hydrated);
  const discountCode = useCart((s) => s.discountCode);
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  const enabled = opts.enabled ?? true;
  const key = JSON.stringify([lines.map((l) => [lineKey(l), l.quantity]), discountCode, opts.governorate, opts.delivery_method, tick]);

  useEffect(() => {
    if (!hydrated || !enabled) return;
    if (!lines.length) {
      setQuote(null);
      return;
    }
    const id = ++seq.current;
    setLoading(true);
    const h = setTimeout(async () => {
      try {
        const res = await rpc<{ ok: boolean; data?: CartQuote; error?: string }>("cart.quoteCart", {
          items: lines.map(lineItem),
          discount_code: discountCode || undefined,
          governorate: opts.governorate || undefined,
          delivery_method: opts.delivery_method || undefined,
          phone: opts.phone || undefined,
        });
        if (id !== seq.current) return;
        if (res.ok && res.data) {
          setQuote(res.data);
          setError(null);
        } else setError(res.error ?? "quote_failed");
      } catch (e) {
        if (id === seq.current) setError((e as { code?: string }).code ?? "offline");
      } finally {
        if (id === seq.current) setLoading(false);
      }
    }, 150);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hydrated, enabled]);

  return { quote, loading, error, lines, hydrated, retry: () => setTick((n) => n + 1) };
}
