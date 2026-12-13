import "server-only";
import { cdn } from "@/lib/cdn";

type SB = { from: (t: string) => any; storage: { from: (b: string) => { getPublicUrl: (p: string) => { data: { publicUrl: string } } } } }; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Product photos and print files that orders point to stay in storage: an order keeps the picture and the artwork of what was bought,
 * even after the product's photos are regenerated, replaced or deleted. Returns the paths that are
 * safe to remove.
 */
export async function withoutOrderedImages(supabase: SB, paths: string[], bucket = "product-images"): Promise<string[]> {
  if (!paths.length) return paths;
  const byUrl = new Map(paths.map((p) => [supabase.storage.from(bucket).getPublicUrl(p).data.publicUrl, p]));
  // an order line may hold the CDN form of the same photo
  for (const [u, p] of [...byUrl]) if (cdn(u) !== u) byUrl.set(cdn(u), p);
  const [{ data }, { data: art, error: artErr }] = await Promise.all([
    supabase.from("order_items").select("image_url").in("image_url", [...byUrl.keys()]),
    // the original print files an order was made from (see order_items.design_paths)
    supabase.from("order_items").select("design_paths").overlaps("design_paths", paths),
  ]);
  const used = new Set(((data ?? []) as { image_url: string }[]).map((r) => byUrl.get(r.image_url)));
  for (const r of (art ?? []) as { design_paths: string[] | null }[]) for (const p of r.design_paths ?? []) used.add(p);
  // before add-order-links.sql there's no record of which artwork was sold: keep every print file
  if (artErr) for (const p of paths) if (p.includes("/art/")) used.add(p);
  return paths.filter((p) => !used.has(p));
}

type ItemLike = { id: string; product_id?: string | null; variant_id?: string | null };

/** The product's current photo for each order line (the line's colour first) — a fallback for old orders whose photo is gone. */
export async function currentItemImages(supabase: SB, items: ItemLike[]): Promise<Record<string, string>> {
  const productIds = [...new Set(items.map((i) => i.product_id).filter(Boolean) as string[])];
  if (!productIds.length) return {};
  const variantIds = [...new Set(items.map((i) => i.variant_id).filter(Boolean) as string[])];
  const [{ data: imgs }, { data: vars }] = await Promise.all([
    supabase.from("product_images").select("product_id, url, color_id, sort_order").in("product_id", productIds).order("sort_order"),
    variantIds.length ? supabase.from("product_variants").select("id, color_id").in("id", variantIds) : Promise.resolve({ data: [] }),
  ]);
  const colorOf = new Map(((vars ?? []) as { id: string; color_id: string | null }[]).map((v) => [v.id, v.color_id]));
  const list = (imgs ?? []) as { product_id: string; url: string; color_id: string | null }[];
  const out: Record<string, string> = {};
  for (const it of items) {
    if (!it.product_id) continue;
    const mine = list.filter((x) => x.product_id === it.product_id);
    const color = it.variant_id ? colorOf.get(it.variant_id) : null;
    const pick = (color && mine.find((x) => x.color_id === color)) || mine.find((x) => !x.color_id) || mine[0];
    if (pick?.url) out[it.id] = pick.url;
  }
  return out;
}
