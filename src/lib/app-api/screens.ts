import "server-only";
import { getBanners, getHomepageKeys, getHomepageSections, getSettings, getDeliveryZones } from "@/lib/data/content";
import { getCategories, getCollections, getColors, getSizes, searchProducts } from "@/lib/data/catalog";
import { getStoreReviews } from "@/lib/data/reviews";
import { creatorShowcase, showcaseCreators } from "@/lib/data/creators";
import { getPortfolio } from "@/lib/data/portfolio";
import { inWindow } from "@/lib/format";
import type { HomepageSection } from "@/lib/types";
import { publicEnv } from "@/lib/env";
import { getSession, isStaffRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMyCreator } from "@/lib/creators";

/**
 * What the app's screens need in one request, built from the same data functions as the website, so the
 * admin's homepage order, banners, featured collection and hidden sections apply to the app at once.
 */

const DEFAULT_ORDER = ["hero", "categories", "collections", "new_arrivals", "featured_collection", "best_sellers", "creators", "custom_design", "reviews", "bulk", "story", "social", "newsletter"];
const empty = { total: 0, items: [] };

export async function home() {
  const [sections, heroBanners, promoBanners, categories, collections, settings, allKeys] = await Promise.all([
    getHomepageSections(), getBanners("hero"), getBanners("promo").catch(() => []), getCategories(), getCollections(), getSettings(),
    getHomepageKeys().catch(() => [] as string[]),
  ]);
  const byKey = new Map<string, HomepageSection>(sections.map((s) => [s.key, s]));
  const order = sections.length ? sections.map((s) => s.key) : [...DEFAULT_ORDER];
  const slot = (key: string, after: string) => {
    if (order.includes(key) || allKeys.includes(key)) return;
    const i = order.indexOf(after);
    order.splice(i < 0 ? order.length : i + 1, 0, key);
  };
  slot("collections", "categories");
  slot("reviews", "custom_design");
  slot("creators", "best_sellers");
  const scheduled = collections.find((c) => c.is_featured && (c.featured_from || c.featured_until) && inWindow(c.featured_from, c.featured_until));
  const featuredSlug = scheduled?.slug ?? (byKey.get("featured_collection")?.data?.collection_slug as string) ?? collections.find((c) => c.is_featured && inWindow(c.featured_from, c.featured_until))?.slug;
  const featured = collections.find((c) => c.slug === featuredSlug) ?? null;
  const has = (k: string) => order.includes(k);
  const [newArrivals, bestSellers, featuredItems, creatorItems, creatorFaces, reviews, portfolio] = await Promise.all([
    has("new_arrivals") ? searchProducts({ new: true, sort: "newest", limit: 10 }).catch(() => empty) : empty,
    has("best_sellers") ? searchProducts({ sort: "popular", limit: 10 }).catch(() => empty) : empty,
    featured ? searchProducts({ collection: featured.slug, limit: 6, sort: "popular" }).catch(() => empty) : empty,
    has("creators") ? creatorShowcase({ limit: 10 }).catch(() => ({ items: [], total: 0 })) : { items: [], total: 0 },
    has("creators") ? showcaseCreators(16).catch(() => []) : [],
    getStoreReviews({ limit: 6 }).catch(() => null),
    has("bulk") ? getPortfolio().catch(() => ({ clients: [], projects: [] })) : { clients: [], projects: [] },
  ]);
  const now = Date.now();
  const live = <T extends { is_active: boolean; starts_at: string | null; ends_at: string | null }>(b: T) =>
    b.is_active && (!b.starts_at || Date.parse(b.starts_at) <= now) && (!b.ends_at || Date.parse(b.ends_at) > now);
  return {
    order: order.filter((k) => byKey.get(k)?.is_visible !== false),
    sections: Object.fromEntries(sections.map((s) => [s.key, s])),
    banners: { hero: heroBanners.filter(live), promo: promoBanners.filter(live) },
    categories, collections, featured, settings: { brand: settings.brand, contact: settings.contact, social: settings.social, currency: settings.currency },
    newArrivals: newArrivals.items, bestSellers: bestSellers.items, featuredItems: featuredItems.items,
    creators: { items: creatorItems.items, faces: creatorFaces },
    reviews: reviews ? { stats: reviews.stats, items: reviews.reviews } : null,
    clients: portfolio.clients.slice(0, 16),
  };
}

/** Lists for the shop filters, checkout and the studio. */
export async function catalogMeta() {
  const [categories, collections, colors, sizes, zones, settings] = await Promise.all([
    getCategories(), getCollections(), getColors(), getSizes(), getDeliveryZones(), getSettings(),
  ]);
  return { categories, collections, colors, sizes, zones, checkout: settings.checkout, currency: settings.currency, contact: settings.contact };
}

/** Public connection details for the app's Supabase client (the same values every web page ships). */
export async function appConfig() {
  return { supabaseUrl: publicEnv.supabaseUrl, supabaseAnonKey: publicEnv.supabaseAnonKey, minVersion: process.env.TPAC_APP_MIN_VERSION ?? "1.0.0" };
}

/** Who is signed in: profile, role, creator status and unread counts (all from the session, never from the app). */
export async function me() {
  const session = await getSession();
  if (!session) return null;
  const supabase = await createClient();
  const [creator, unread] = await Promise.all([
    getMyCreator().catch(() => null),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", session.userId).eq("audience", "customer").is("read_at", null),
  ]);
  return {
    id: session.userId,
    email: session.email,
    profile: session.profile,
    role: session.profile?.role ?? "customer",
    isStaff: isStaffRole(session.profile?.role),
    creator: creator ? { status: creator.status, username: creator.username, display_name: creator.display_name, avatar_url: creator.avatar_url } : null,
    unread: unread.count ?? 0,
  };
}
