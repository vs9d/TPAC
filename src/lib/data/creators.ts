import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import type { Creator } from "@/lib/creators";

export interface CreatorListing {
  id: string; product_id: string; title: string; status: string; markup: number; base_price: number; view_count: number;
  slug: string; price: number; image: string | null; is_published: boolean; created_at: string; review_note: string | null; type_name: string | null;
}

/** A creator's listings with their product's price, slug and first photo. */
export async function creatorListings(creatorId: string, opts: { publishedOnly?: boolean } = {}): Promise<CreatorListing[]> {
  if (!isSupabaseConfigured()) return [];
  const db = createAdminClient();
  // every listing, however many: read in pages of 500
  const data: unknown[] = [];
  for (let from = 0; ; from += 500) {
    let q = db.from("creator_products")
      .select("id, product_id, title, status, markup, base_price, view_count, created_at, review_note, product_types(name_ar), products!inner(slug, base_price, is_published, product_images(url, sort_order))")
      .eq("creator_id", creatorId).order("created_at", { ascending: false }).order("id").range(from, from + 499);
    if (opts.publishedOnly) q = q.eq("status", "approved").eq("products.is_published", true);
    const { data: page } = await q;
    data.push(...(page ?? []));
    if (!page || page.length < 500) break;
  }
  type Row = { id: string; product_id: string; title: string; status: string; markup: number; base_price: number; view_count: number; created_at: string; review_note: string | null; product_types: { name_ar: string } | null; products: { slug: string; base_price: number; is_published: boolean; product_images: { url: string; sort_order: number }[] } };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, product_id: r.product_id, title: r.title, status: r.status, markup: r.markup, base_price: r.base_price, view_count: r.view_count,
    slug: r.products.slug, price: r.products.base_price, is_published: r.products.is_published, created_at: r.created_at, review_note: r.review_note,
    image: [...(r.products.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.url ?? null, type_name: r.product_types?.name_ar ?? null,
  }));
}

/** What the public may see about a creator in a list: never sales, orders or views (those are private to the creator and staff). */
export interface CreatorCard { user_id: string; username: string; display_name: string; avatar_url: string | null; cover_url: string | null; bio: string | null; verified: boolean; designs: number }

/**
 * Ranking of approved creators: pieces sold (this month or all time), then completed orders, then views.
 * The numbers are only used to order the list here on the server; the result carries the public fields only.
 */
export const topCreators = cache(async (range: "month" | "all" = "month", limit = 24): Promise<CreatorCard[]> => {
  if (!isSupabaseConfigured()) return [];
  const db = createAdminClient();
  const since = range === "month" ? new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString() : "2000-01-01";
  const [{ data: creators }, { data: earn }, { data: stats }, { data: listings }] = await Promise.all([
    db.from("creators").select("*").eq("status", "approved"),
    db.from("creator_earnings").select("creator_id, quantity, order_id, status").neq("status", "void").gte("created_at", since),
    db.from("creator_stats_daily").select("creator_id, page_views, product_views").gte("day", since.slice(0, 10)),
    db.from("creator_products").select("creator_id").eq("status", "approved"),
  ]);
  const agg = new Map<string, { pieces: number; orders: Set<string>; views: number; designs: number }>();
  const get = (id: string) => agg.get(id) ?? (agg.set(id, { pieces: 0, orders: new Set(), views: 0, designs: 0 }), agg.get(id)!);
  for (const e of (earn ?? []) as { creator_id: string; quantity: number; order_id: string; status: string }[]) {
    const a = get(e.creator_id);
    a.pieces += e.quantity;
    if (e.status === "cleared") a.orders.add(e.order_id);
  }
  for (const s of (stats ?? []) as { creator_id: string; page_views: number; product_views: number }[]) get(s.creator_id).views += s.page_views + s.product_views;
  for (const l of (listings ?? []) as { creator_id: string }[]) get(l.creator_id).designs += 1;
  // only public fields leave this function (never phone, email or notes)
  type Row = { user_id: string; username: string; display_name: string; avatar_url: string | null; cover_url: string | null; bio: string | null; is_verified?: boolean };
  return ((creators ?? []) as Row[])
    .map((r) => ({ user_id: r.user_id, username: r.username, display_name: r.display_name, avatar_url: r.avatar_url, cover_url: r.cover_url, bio: r.bio, verified: !!r.is_verified }))
    .map((c) => ({ c, a: get(c.user_id) }))
    .sort((x, y) => y.a.pieces - x.a.pieces || y.a.orders.size - x.a.orders.size || y.a.views - x.a.views || y.a.designs - x.a.designs)
    .slice(0, limit)
    .map(({ c, a }) => ({ ...c, designs: a.designs }));
});

export interface EarningRow {
  id: string; order_id: string; order_number: string; product_name: string; size_code: string | null; quantity: number; amount: number;
  status: string; void_reason: string | null; available_at: string | null; created_at: string; order_status: string | null; creator_product_id: string | null;
}
export async function creatorEarnings(creatorId: string, limit = 5000): Promise<EarningRow[]> {
  const db = createAdminClient();
  const { data } = await db.from("creator_earnings").select("id, order_id, order_number, product_name, size_code, quantity, amount, status, void_reason, available_at, created_at, creator_product_id").eq("creator_id", creatorId).order("created_at", { ascending: false }).limit(limit);
  const rows = (data ?? []) as Omit<EarningRow, "order_status">[];
  // only the order's status — never the customer, phone or address
  const { data: orders } = rows.length ? await db.from("orders").select("id, status").in("id", [...new Set(rows.map((r) => r.order_id))]) : { data: [] };
  const st = new Map(((orders ?? []) as { id: string; status: string }[]).map((o) => [o.id, o.status]));
  return rows.map((r) => ({ ...r, order_status: st.get(r.order_id) ?? null }));
}

export async function creatorDaily(creatorId: string, days = 120): Promise<{ day: string; page_views: number; product_views: number }[]> {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const { data } = await createAdminClient().from("creator_stats_daily").select("day, page_views, product_views").eq("creator_id", creatorId).gte("day", since).order("day");
  return (data ?? []) as { day: string; page_views: number; product_views: number }[];
}

export async function creatorFollowers(creatorId: string): Promise<number> {
  const { count } = await createAdminClient().from("creator_follows").select("user_id", { count: "exact", head: true }).eq("creator_id", creatorId);
  return count ?? 0;
}

export type { Creator };

/* ------------------------------------------------------------------ showcase (homepage + "creator designs" page) */

export interface ShowcaseItem {
  id: string; slug: string; title: string; price: number; image: string | null;
  creator: { username: string; display_name: string; avatar_url: string | null };
}
export interface ShowcaseCreator { username: string; display_name: string; avatar_url: string | null }

/** Approved, published designs of active creators, newest first — public fields only (never sales or views). */
export const creatorShowcase = cache(async (opts: { limit?: number; offset?: number } = {}): Promise<{ items: ShowcaseItem[]; total: number }> => {
  if (!isSupabaseConfigured()) return { items: [], total: 0 };
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 96);
  const offset = Math.max(opts.offset ?? 0, 0);
  const { data, count } = await createAdminClient().from("creator_products")
    .select("id, title, approved_at, creators!inner(username, display_name, avatar_url, status), products!inner(slug, base_price, is_published, product_images(url, sort_order))", { count: "exact" })
    .eq("status", "approved").eq("products.is_published", true).eq("creators.status", "approved")
    .order("approved_at", { ascending: false, nullsFirst: false }).order("id")
    .range(offset, offset + limit - 1);
  type Row = { id: string; title: string; creators: ShowcaseCreator & { status: string }; products: { slug: string; base_price: number; product_images: { url: string; sort_order: number }[] } };
  const items = ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, slug: r.products.slug, title: r.title, price: r.products.base_price,
    image: [...(r.products.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.url ?? null,
    creator: { username: r.creators.username, display_name: r.creators.display_name, avatar_url: r.creators.avatar_url },
  }));
  return { items, total: count ?? items.length };
});

/** Approved creators with at least one design in the store, with their photos (newest design first). */
export const showcaseCreators = cache(async (limit = 16): Promise<ShowcaseCreator[]> => {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createAdminClient().from("creator_products")
    .select("approved_at, creators!inner(username, display_name, avatar_url, status), products!inner(is_published)")
    .eq("status", "approved").eq("products.is_published", true).eq("creators.status", "approved")
    .order("approved_at", { ascending: false, nullsFirst: false }).limit(400);
  const seen = new Map<string, ShowcaseCreator>();
  for (const r of (data ?? []) as unknown as { creators: ShowcaseCreator }[]) {
    if (!seen.has(r.creators.username)) seen.set(r.creators.username, { username: r.creators.username, display_name: r.creators.display_name, avatar_url: r.creators.avatar_url });
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
});

/** Accepted collaborators on a creator's design (public: names only). */
export async function creatorPartners(productId: string): Promise<{ username: string; display_name: string }[]> {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createAdminClient().from("creator_collaborators")
    .select("creators!creator_collaborators_creator_id_fkey(username, display_name, status), creator_products!inner(product_id)")
    .eq("status", "accepted").eq("creator_products.product_id", productId);
  return ((data ?? []) as unknown as { creators: { username: string; display_name: string; status: string } | null }[])
    .map((r) => r.creators).filter((c): c is { username: string; display_name: string; status: string } => !!c && c.status === "approved")
    .map(({ username, display_name }) => ({ username, display_name }));
}
