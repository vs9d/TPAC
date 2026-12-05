"use client";
import { useEffect } from "react";
import { useCart } from "./store";

/** Empties the bag once, when an online payment is confirmed (the bag is kept until then). */
export function ClearCart({ order }: { order: string }) {
  const hydrated = useCart((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated) return;
    const key = `tpac_paid_${order}`;
    try {
      if (localStorage.getItem(key)) return; // revisiting the page later must not empty a new bag
      localStorage.setItem(key, "1");
    } catch { /* private mode: clear anyway */ }
    useCart.getState().clear();
  }, [hydrated, order]);
  return null;
}
