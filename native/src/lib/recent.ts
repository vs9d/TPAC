import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ProductCard, ProductDetail } from "@/types/api";

/** A product card plus the category it belongs to (for "recommended for you"). */
export type RecentCard = ProductCard & { category_slug: string | null };

interface RecentState {
  items: RecentCard[];
  seen: (p: ProductDetail) => void;
  clear: () => void;
}

const MAX = 16;

/** Card fields from a product page, so the rail on Home draws without another request. */
export function cardFromDetail(p: ProductDetail): RecentCard {
  const colors = new Map<string, string>();
  for (const v of p.product_variants) if (v.color && v.is_active !== false) colors.set(v.color.id, v.color.hex);
  const first = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order)[0];
  return {
    id: p.id,
    slug: p.slug,
    name_ar: p.name_ar,
    name_en: p.name_en,
    price: p.base_price,
    compare_at_price: p.compare_at_price,
    is_new_arrival: p.is_new_arrival,
    is_limited: p.is_limited,
    is_customizable: p.is_customizable,
    images: first ? [{ url: first.url, alt_ar: first.alt_ar, alt_en: first.alt_en }] : [],
    colors: [...colors.values()],
    in_stock: p.product_variants.some((v) => (v.inventory?.quantity ?? 0) > 0),
    category_slug: p.category?.slug ?? null,
  };
}

/** Recently viewed products, kept on the phone only (newest first). */
export const useRecent = create<RecentState>()(
  persist(
    (set) => ({
      items: [],
      seen: (p) => set((s) => ({ items: [cardFromDetail(p), ...s.items.filter((x) => x.id !== p.id)].slice(0, MAX) })),
      clear: () => set({ items: [] }),
    }),
    { name: "tpac:recent", storage: createJSONStorage(() => AsyncStorage) },
  ),
);
