import { useQuery } from "@tanstack/react-query";
import { getSupabase } from "./supabase";
import type { ProductCard } from "@/types/api";

/** The same product-card fields thetpac.com reads for the favourites page. */
export const CARD_SELECT = "id, slug, name_ar, name_en, base_price, compare_at_price, is_new_arrival, is_limited, is_customizable, is_active, product_images(url, alt_ar, alt_en, sort_order), product_variants(is_active, inventory(quantity), color:colors(hex))";

interface Row {
  id: string; slug: string; name_ar: string; name_en: string; base_price: number; compare_at_price: number | null;
  is_new_arrival: boolean; is_limited: boolean; is_customizable: boolean; is_active: boolean;
  product_images: { url: string; alt_ar: string | null; alt_en: string | null; sort_order: number }[];
  product_variants: { is_active: boolean; inventory: { quantity: number } | null; color: { hex: string } | null }[];
}

export const toCard = (p: Row): ProductCard => ({
  id: p.id, slug: p.slug, name_ar: p.name_ar, name_en: p.name_en, price: p.base_price, compare_at_price: p.compare_at_price,
  is_new_arrival: p.is_new_arrival, is_limited: p.is_limited, is_customizable: p.is_customizable,
  images: [...p.product_images].sort((a, b) => a.sort_order - b.sort_order).slice(0, 2),
  colors: [...new Set(p.product_variants.map((v) => v.color?.hex).filter(Boolean) as string[])],
  in_stock: p.product_variants.some((v) => v.is_active && (v.inventory?.quantity ?? 0) > 0),
});

/** Product cards for a list of ids, in that order (wishlist). Only products on sale (RLS: active products). */
export function useCardsByIds(ids: string[]) {
  return useQuery({
    queryKey: ["cards", ids],
    enabled: ids.length > 0,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const sb = await getSupabase();
      if (!sb) throw new Error("offline");
      const { data, error } = await sb.from("products").select(CARD_SELECT).in("id", ids.slice(0, 200)).eq("is_active", true);
      if (error) throw error;
      const byId = new Map(((data ?? []) as unknown as Row[]).map((r) => [r.id, toCard(r)]));
      return ids.map((id) => byId.get(id)).filter((x): x is ProductCard => !!x);
    },
  });
}
