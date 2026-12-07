import "server-only";
import { getBanners, getHomepageKeys, getHomepageSections, getSettings, getDeliveryZones } from "@/lib/data/content";
import { getCategories, getCollections, getColors, getSizes, searchProducts, getProductBySlug, getReviews } from "@/lib/data/catalog";
import { getStoreReviews } from "@/lib/data/reviews";
import { creatorShowcase, showcaseCreators, creatorPartners } from "@/lib/data/creators";
import { getPortfolio } from "@/lib/data/portfolio";
import { inWindow } from "@/lib/format";
import type { HomepageSection } from "@/lib/types";
import { publicEnv } from "@/lib/env";
import { getSession, isStaffRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMyCreator, getCreatorById } from "@/lib/creators";
import { getGiftBox } from "@/lib/gift-box";
import { loadPayableOrder, onlinePaymentAvailable, paymentState, startOnlinePayment, syncOnlinePayment } from "@/lib/payments";
import { getClubMember, getClubSettings, pointsFor, tierFor } from "@/lib/club";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { signedUrls } from "@/lib/storage";
import { currentItemImages } from "@/lib/data/ordered-images";
import type { OrderItem } from "@/lib/types";
import { DEFAULT_PAGES, PAGE_SLUGS, type PageSlug } from "@/lib/content/pages";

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

const GARMENT_BY_CATEGORY: Record<string, string> = { "oversized-t-shirts": "oversized", hoodies: "hoodie", sweatshirts: "sweatshirt", "long-sleeve": "longsleeve" };

/** Everything the website's product page shows (src/app/[locale]/(store)/product/[slug]/page.tsx), for the app. */
export async function productScreen(slug: unknown) {
  if (typeof slug !== "string" || !slug || slug.length > 200) return null;
  const found = await getProductBySlug(slug);
  if (!found) return null;
  const product = { ...found, product_variants: found.product_variants.filter((v) => v.is_active !== false) };
  const [sizes, reviews, related, session, giftBox] = await Promise.all([
    getSizes(),
    getReviews(product.id),
    searchProducts({ category: product.category?.slug, exclude: product.id, limit: 6, sort: "popular" }).catch(() => empty),
    getSession(),
    getGiftBox().catch(() => null),
  ]);
  const creatorId = (product as unknown as { creator_id?: string | null }).creator_id;
  const creator = creatorId ? await getCreatorById(creatorId).catch(() => null) : null;
  const partners = creator ? await creatorPartners(product.id).catch(() => []) : [];
  let favorite = false;
  if (session) {
    const { data } = await (await createClient()).from("favorites").select("product_id").eq("user_id", session.userId).eq("product_id", product.id).maybeSingle();
    favorite = !!data;
  }
  const tagGarment = ["hoodie", "sweatshirt", "oversized", "longsleeve"].find((g) => product.tags.map((t) => t.toLowerCase()).includes(g));
  const garment = GARMENT_BY_CATEGORY[product.category?.slug ?? ""] ?? tagGarment ?? "tshirt";
  // the artwork files stay private: the app gets the product without them
  const { product_designs: _designs, ...safe } = product as typeof product & { product_designs?: unknown };
  return {
    product: safe,
    sizeOrder: sizes.map((s) => s.code),
    garment,
    reviews,
    related: related.items,
    giftBox,
    favorite,
    creator: creator ? { user_id: creator.user_id, username: creator.username, display_name: creator.display_name, avatar_url: creator.avatar_url } : null,
    partners,
  };
}

/** The checkout success screen (same facts as /checkout/success): payment state from the database, Club points. */
export async function orderPlaced(orderNumber: unknown) {
  if (typeof orderNumber !== "string" || !/^TP\d{4,10}$/.test(orderNumber)) return null;
  const payable = await loadPayableOrder({ order_number: orderNumber });
  if (!payable) return null;
  let payment = paymentState(payable);
  // just back from the payment page: ask Wayl before showing "awaiting payment"
  if (payment === "pending" && onlinePaymentAvailable()) payment = await syncOnlinePayment(payable).catch(() => payment);
  const session = await getSession();
  let clubPoints = 0;
  if (session) {
    const s = await getClubSettings();
    if (s.enabled) {
      const db = createAdminClient();
      const { data: o } = await db.from("orders").select("subtotal, discount_total").eq("order_number", orderNumber).eq("user_id", session.userId).maybeSingle();
      if (o) {
        const { data: past } = await db.from("orders").select("subtotal, discount_total").eq("user_id", session.userId).eq("status", "delivered").gte("created_at", new Date(Date.now() - 365 * 86_400_000).toISOString());
        const spend = ((past ?? []) as { subtotal: number; discount_total: number }[]).reduce((a, x) => a + Math.max(0, x.subtotal - x.discount_total), 0);
        clubPoints = pointsFor(o.subtotal - o.discount_total, s, tierFor(spend, s));
      }
    }
  }
  return { order_number: orderNumber, payment, cancelled: payable.status === "cancelled", clubPoints };
}

/** "Pay now" for an online order still awaiting payment: a fresh Wayl link (same as /api/payments/wayl/pay). */
export async function payOrder(orderNumber: unknown) {
  if (typeof orderNumber !== "string" || !/^TP\d{4,10}$/.test(orderNumber) || !onlinePaymentAvailable()) return { ok: false, error: "payment_unavailable" };
  if (!(await rateLimit("payment", orderNumber))) return { ok: false, error: "rate_limited" };
  const order = await loadPayableOrder({ order_number: orderNumber });
  if (!order || order.payment_method !== "online") return { ok: false, error: "not_found" };
  if ((await syncOnlinePayment(order)) !== "pending" || order.status === "cancelled") return { ok: true, url: null };
  const fresh = await loadPayableOrder({ id: order.id });
  return { ok: true, url: await startOnlinePayment(fresh ?? order) };
}

/**
 * One of the signed-in person's orders (thetpac.com/account/orders/[id]). The RLS client only returns it
 * when it belongs to them; custom-design pictures come back as short-lived signed links.
 */
export async function orderDetail(id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const session = await getSession();
  if (!session) return null;
  const supabase = await createClient();
  const { data: order } = await supabase.from("orders").select("id, order_number, status, created_at, customer_name, phone, governorate, city, address_line, delivery_method, payment_method, subtotal, discount_total, discount_code, delivery_fee, total").eq("id", id).maybeSingle<Record<string, unknown>>();
  if (!order) return null;
  const [{ data: items }, { data: history }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id).returns<OrderItem[]>(),
    supabase.from("order_status_history").select("to_status, created_at").eq("order_id", id).order("created_at"),
  ]);
  const list = items ?? [];
  const privatePaths = list.filter((i) => i.custom_design_id && i.image_url && !i.image_url.startsWith("/")).map((i) => i.image_url!);
  const [urls, current] = await Promise.all([signedUrls(privatePaths), currentItemImages(supabase as never, list)]);
  return {
    order,
    items: list.map((it) => ({
      id: it.id, variant_id: it.variant_id, custom_design_id: it.custom_design_id, name_ar: it.name_ar, name_en: it.name_en,
      size_code: it.size_code, color_name_ar: it.color_name_ar, color_name_en: it.color_name_en, color_hex: it.color_hex,
      quantity: it.quantity, line_total: it.line_total, options: it.options ?? null,
      image: (it.image_url ? (it.image_url.startsWith("/") || it.image_url.startsWith("http") ? it.image_url : urls[it.image_url]) : null) ?? current[it.id] ?? null,
    })),
    history: ((history ?? []) as { to_status: string; created_at: string }[]).map((h) => ({ status: h.to_status, at: h.created_at })),
  };
}

/** The member's TPAC Club page (thetpac.com/account/club): settings + their own balance, tier, codes and history. */
export async function clubScreen() {
  const session = await getSession();
  if (!session) return null;
  const s = await getClubSettings();
  if (!s.enabled) return { enabled: false as const };
  // welcome bonus, once per account (same as the website)
  if (s.welcome_bonus > 0) await createAdminClient().rpc("club_welcome", { p_user: session.userId }).then(() => undefined, () => undefined);
  const member = await getClubMember(session.userId, s);
  return { enabled: true as const, settings: s, member };
}

/* ------------------------------------------------------------------ contact + info pages */

/** Contact details shown on thetpac.com/contact (public settings only). */
export async function contactInfo() {
  const s = await getSettings();
  return { contact: s.contact, social: s.social };
}

/** An info page (about, shipping, returns, size guide, FAQ, privacy, terms) with the admin's edits. */
export async function infoPage(slug: unknown) {
  if (typeof slug !== "string" || !(PAGE_SLUGS as readonly string[]).includes(slug)) return null;
  const base = DEFAULT_PAGES[slug as PageSlug];
  const { data } = await createAdminClient().from("website_settings").select("value").eq("key", "pages").maybeSingle();
  const override = (data?.value as Record<string, Partial<typeof base>> | undefined)?.[slug];
  return { slug, ...base, ...Object.fromEntries(Object.entries(override ?? {}).filter(([, v]) => typeof v === "string" && v.trim())) } as typeof base & { slug: string };
}

/** TPAC Club landing (thetpac.com/club): the public rules only — points, value, welcome gift, tiers. */
export async function clubInfo() {
  const s = await getClubSettings();
  return { enabled: s.enabled, points_per_1000: s.points_per_1000, point_value: s.point_value, welcome_bonus: s.welcome_bonus, tiers: s.tiers };
}

/** The print studio (thetpac.com/design): garments, placements, options, tiers, settings, FAQ, the admin's photos + areas, colours. */
export async function designerData() {
  const { loadStudioData } = await import("@/components/designer/studio-data");
  const d = await loadStudioData();
  return { garments: d.garments, locations: d.locations, options: d.options, tiers: d.tiers, settings: d.settings, faq: d.faq, templates: d.templates, colors: d.colors, open: d.open };
}

/** An approved community design, opened in the studio to order it as it is. */
export async function designerCommunity(id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { getCommunityDesignForStudio } = await import("@/lib/data/community");
  return getCommunityDesignForStudio(id);
}

/**
 * The organiser's page of a group order (the website's /group/manage/<token>), through their own secret token:
 * the group, who joined, the request number, and short-lived links to each member's design and previews.
 */
export async function groupManage(token: unknown) {
  if (typeof token !== "string") return null;
  const { getGroupByToken } = await import("@/lib/data/group");
  const found = await getGroupByToken(token);
  if (!found) return null;
  const { members } = found;
  const artIds = members.map((m) => m.artwork_id).filter((x): x is string => !!x);
  const { data: arts } = artIds.length ? await createAdminClient().from("uploaded_artwork").select("id, storage_path").in("id", artIds) : { data: [] };
  const paths = new Map(((arts ?? []) as { id: string; storage_path: string }[]).map((a) => [a.id, a.storage_path]));
  const previewPaths = members.flatMap((m) => [m.preview_front_path, m.preview_back_path].filter((x): x is string => !!x));
  const signed = await signedUrls([...paths.values(), ...previewPaths]);
  const previews = Object.fromEntries(members.filter((m) => m.preview_front_path && signed[m.preview_front_path]).map((m) => [m.id, { front: signed[m.preview_front_path!]!, back: m.preview_back_path ? signed[m.preview_back_path] ?? null : null }]));
  const memberArt = Object.fromEntries([...paths.entries()].map(([id, p]) => [id, signed[p]]).filter(([, u]) => u)) as Record<string, string>;
  // the phone needs no one's phone number but the organiser's own (it is theirs)
  return { ...found, members: members.map(({ preview_front_path: _f, preview_back_path: _b, ...m }) => m), previews, memberArt };
}
