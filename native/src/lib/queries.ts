import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { rpcPublic } from "./api";
import type { Home, Meta, ProductCard, ProductDetail, Review } from "@/types/api";

export interface CatalogQuery {
  q?: string;
  category?: string;
  collection?: string;
  sizes?: string[];
  colors?: string[];
  min_price?: number;
  max_price?: number;
  in_stock?: boolean;
  new?: boolean;
  best?: boolean;
  limited?: boolean;
  customizable?: boolean;
  sort?: "newest" | "popular" | "price_asc" | "price_desc";
  exclude?: string;
}

export const useHome = () => useQuery({ queryKey: ["home"], queryFn: () => rpcPublic<Home>("app.home") });
export const useMeta = () => useQuery({ queryKey: ["meta"], queryFn: () => rpcPublic<Meta>("app.meta"), staleTime: 10 * 60_000 });
export const useProduct = (slug: string) => useQuery({ queryKey: ["product", slug], queryFn: () => rpcPublic<ProductDetail | null>("catalog.product", slug), enabled: !!slug });
export const useReviews = (id?: string) => useQuery({ queryKey: ["reviews", id], queryFn: () => rpcPublic<Review[]>("catalog.reviews", id), enabled: !!id });

const PAGE = 20;
/** Shop / search / collection results, page by page (same search as the website). */
export function useCatalog(q: CatalogQuery, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["catalog", q],
    enabled,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => rpcPublic<{ total: number; items: ProductCard[] }>("catalog.search", { ...q, limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, pages) => {
      const got = pages.reduce((n, p) => n + p.items.length, 0);
      return got < last.total && last.items.length ? got : undefined;
    },
  });
}
export const useProducts = (q: CatalogQuery & { limit?: number }, enabled = true) =>
  useQuery({ queryKey: ["products", q], enabled, queryFn: () => rpcPublic<{ total: number; items: ProductCard[] }>("catalog.search", q) });
