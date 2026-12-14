import "server-only";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import {
  CREATOR_ORDER_STATUS, creatorBalance, creatorBasePrice, creatorMaxMarkup, effectiveCommission, getCreatorByUsername, getCreatorSettings, getMyCreator,
  type Creator,
} from "@/lib/creators";
import { creatorDaily, creatorEarnings, creatorFollowers, creatorListings, topCreators } from "@/lib/data/creators";
import { getColors } from "@/lib/data/catalog";
import { absolute, mockupFor, normType, viewAspect, type PrintAreaRow, type ProductDesignRow, type ProductTypeRow, type TypeViewRow } from "@/lib/print-config";
import { saveCreatorDesign } from "@/lib/actions/creators";

/**
 * TPAC Creators for the phone app: the same numbers, rules and privacy as thetpac.com/creator-studio.
 * Every amount is worked out here on the server from the creator's own rows; customers never appear.
 */

const uuid = /^[0-9a-f-]{36}$/;
type Gate = { state: "none" } | { state: "pending" | "rejected" | "suspended"; note: string | null } | { state: "approved"; me: Creator };

async function gate(): Promise<Gate | null> {
  const session = await getSession();
  if (!session) return null;
  const me = await getMyCreator();
  if (!me) return { state: "none" };
  if (me.status !== "approved") return { state: me.status, note: me.review_note };
  return { state: "approved", me };
}

const publicMe = (me: Creator) => ({
  user_id: me.user_id, username: me.username, display_name: me.display_name, bio: me.bio, avatar_url: me.avatar_url, cover_url: me.cover_url,
  phone: me.phone, email: me.email, email_notifications: me.email_notifications, socials: me.socials ?? {}, auto_approve: !!me.auto_approve,
});

/* ------------------------------------------------------------------ public */

/** A creator's public page (thetpac.com/creator/[username]). */
export async function creatorPage(username: unknown) {
  if (typeof username !== "string" || username.length > 40) return null;
  const c = await getCreatorByUsername(username.toLowerCase());
  if (!c) return null;
  const [items, followers, session] = await Promise.all([creatorListings(c.user_id, { publishedOnly: true }), creatorFollowers(c.user_id), getSession()]);
  const following = session ? !!(await createAdminClient().from("creator_follows").select("user_id").eq("user_id", session.userId).eq("creator_id", c.user_id).maybeSingle()).data : false;
  return {
    creator: { user_id: c.user_id, username: c.username, display_name: c.display_name, bio: c.bio, avatar_url: c.avatar_url, cover_url: c.cover_url, socials: c.socials ?? {}, notice: c.public_notice ?? null, verified: !!c.is_verified },
    followers, following,
    items: items.map((p) => ({ id: p.id, slug: p.slug, title: p.title, price: p.price, image: p.image })),
  };
}

/** The creators hub (thetpac.com/creators): top creators, the person's own creator state, and the real numbers the FAQ quotes. */
export async function creatorsHub() {
  const db = createAdminClient();
  const [top, g, s, { data: open }] = await Promise.all([
    topCreators("all", 8), gate().catch(() => null), getCreatorSettings(),
    db.from("product_types").select("code, name_ar, name_en, default_price, creator_base_price").eq("is_active", true).eq("creator_enabled", true).order("sort_order"),
  ]);
  const ex = ((open ?? []) as { code: string; name_ar: string; name_en: string; default_price: number; creator_base_price: number | null }[]).sort((a, b) => Number(b.code === "hoodie") - Number(a.code === "hoodie"))[0];
  return {
    top, state: g?.state ?? "guest",
    settings: { commission_mode: s.commission_mode, commission_value: s.commission_value, hold_days: s.hold_days, min_withdrawal: s.min_withdrawal, payout_methods: s.payout_methods, review_required: s.review_required, goals: s.goals ?? [] },
    example: { base: ex ? creatorBasePrice(ex) : 25000, name_ar: ex?.name_ar ?? "الهودي", name_en: ex?.name_en ?? "hoodie" },
  };
}

/* ------------------------------------------------------------------ the creator's own studio */

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Studio home: gate + overview (thetpac.com/creator-studio). */
export async function studioOverview() {
  const g = await gate();
  if (!g) return null;
  if (g.state !== "approved") return { gate: g };
  const me = g.me;
  const db = createAdminClient();
  const [b, earnings, listings, daily, settings, { count: unread }] = await Promise.all([
    creatorBalance(me.user_id), creatorEarnings(me.user_id, 5000), creatorListings(me.user_id), creatorDaily(me.user_id, 400), getCreatorSettings(),
    db.from("creator_notifications").select("id", { count: "exact", head: true }).eq("creator_id", me.user_id).is("read_at", null),
  ]);
  const live = earnings.filter((e) => e.status !== "void");
  const orders = new Set(live.map((e) => e.order_id)).size;
  const completed = new Set(live.filter((e) => e.status === "cleared").map((e) => e.order_id)).size;
  const pieces = live.reduce((n, e) => n + e.quantity, 0);
  const pageViews = daily.reduce((n, d) => n + d.page_views, 0);
  const productViews = daily.reduce((n, d) => n + d.product_views, 0);
  const published = listings.filter((l) => l.status === "approved").length;
  const conv = pageViews + productViews > 0 ? (orders / (pageViews + productViews)) * 100 : 0;
  const totalEarned = live.reduce((n, e) => n + e.amount, 0);
  const monthStart = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit" }).format(new Date()) + "-01T00:00:00+03:00");
  const ownIds = new Set(listings.map((l) => l.id));
  const soldThisMonth = live.filter((e) => e.creator_product_id && ownIds.has(e.creator_product_id) && new Date(e.created_at) >= monthStart).reduce((n, e) => n + e.quantity, 0);
  const goals = [...(settings.goals ?? [])].sort((a, b) => a.pieces - b.pieces);
  const reached = [...goals].reverse().find((x) => soldThisMonth >= x.pieces) ?? null;
  const nextGoal = goals.find((x) => soldThisMonth < x.pieces) ?? null;
  const rule = effectiveCommission(me, null, settings);
  const sumBy = (key: (d: Date) => string) => {
    const m = new Map<string, number>();
    for (const e of live) { const k = key(new Date(e.created_at)); m.set(k, (m.get(k) ?? 0) + e.amount); }
    return m;
  };
  const now = new Date();
  const byDay = sumBy(day);
  const days = Array.from({ length: 30 }, (_, i) => { const k = day(new Date(now.getTime() - (29 - i) * 86400000)); return { key: k, label: k.slice(5), value: byDay.get(k) ?? 0 }; });
  const weekKey = (d: Date) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 1) % 7)); return day(x); };
  const byWeek = sumBy(weekKey);
  const weeks = Array.from({ length: 12 }, (_, i) => { const k = weekKey(new Date(now.getTime() - (11 - i) * 7 * 86400000)); return { key: k, label: k.slice(5), value: byWeek.get(k) ?? 0 }; });
  const monthKey = (d: Date) => d.toISOString().slice(0, 7);
  const byMonth = sumBy(monthKey);
  const months = Array.from({ length: 12 }, (_, i) => { const k = monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 15)); return { key: k, label: k, value: byMonth.get(k) ?? 0 }; });
  const thisMonth = byMonth.get(monthKey(now)) ?? 0;
  const lastMonth = byMonth.get(monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 15))) ?? 0;
  const bestSelling = listings.map((l) => ({ title: l.title, n: live.filter((e) => e.creator_product_id === l.id).reduce((s, e) => s + e.quantity, 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 5);
  const mostViewed = listings.filter((l) => l.view_count > 0).sort((a, b) => b.view_count - a.view_count).slice(0, 5).map((l) => ({ title: l.title, n: l.view_count }));
  return {
    gate: { state: "approved" as const },
    me: publicMe(me), unread: unread ?? 0,
    stats: { totalEarned, available: b.available, pending: b.pending + b.cleared_waiting, pieces, orders, completed, published, designs: listings.length, pageViews, productViews, conv },
    goal: goals.length ? { soldThisMonth, next: nextGoal, reached, rule } : null,
    charts: { days, weeks, months, thisMonth, change: lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : null },
    bestSelling, mostViewed,
  };
}

async function approved() {
  const g = await gate();
  return g?.state === "approved" ? g.me : null;
}

export async function studioDesigns() {
  const me = await approved();
  if (!me) return null;
  const list = await creatorListings(me.user_id);
  return { display_name: me.display_name, username: me.username, items: list.map((p) => ({ id: p.id, title: p.title, status: p.status, price: p.price, image: p.image, view_count: p.view_count, review_note: p.review_note, is_published: p.is_published, slug: p.slug })) };
}

export async function studioOrders() {
  const me = await approved();
  if (!me) return null;
  const rows = await creatorEarnings(me.user_id);
  const now = Date.now();
  return rows.map((r) => {
    const s = CREATOR_ORDER_STATUS[r.order_status ?? ""] ?? ["—", "—"];
    const label: [string, string] = r.status === "void" ? (r.void_reason === "returned" ? ["مسترجع", "Returned"] : ["ملغي", "Cancelled"]) : s;
    return {
      id: r.id, order_number: r.order_number, product_name: r.product_name, size_code: r.size_code, quantity: r.quantity, amount: r.amount, created_at: r.created_at,
      void: r.status === "void", delivered: r.order_status === "delivered", label,
      earning: r.status === "void" ? "removed" : r.status === "pending" ? "pending" : r.available_at && new Date(r.available_at).getTime() > now ? "waiting" : "available",
      available_at: r.available_at,
    };
  });
}

export async function studioWallet() {
  const me = await approved();
  if (!me) return null;
  const [b, s, { data: wds }] = await Promise.all([creatorBalance(me.user_id), getCreatorSettings(), createAdminClient().from("creator_withdrawals").select("id, amount, method, status, created_at, admin_note").eq("creator_id", me.user_id).order("created_at", { ascending: false })]);
  return { balance: b, hold_days: s.hold_days, min_withdrawal: s.min_withdrawal, payout_methods: s.payout_methods, withdrawals: wds ?? [] };
}

export async function studioNotifications() {
  const me = await approved();
  if (!me) return null;
  const { data } = await createAdminClient().from("creator_notifications").select("id, title, body, link, read_at, created_at").eq("creator_id", me.user_id).order("created_at", { ascending: false }).limit(100);
  return data ?? [];
}

export async function studioLinks() {
  const me = await approved();
  if (!me) return null;
  const db = createAdminClient();
  const [{ data: links }, listings] = await Promise.all([
    db.from("creator_links").select("id, code, label, clicks, created_at, creator_product_id").eq("creator_id", me.user_id).order("created_at", { ascending: false }).limit(200),
    creatorListings(me.user_id),
  ]);
  const rows = (links ?? []) as { id: string; code: string; label: string; clicks: number; created_at: string; creator_product_id: string | null }[];
  const ids = rows.map((l) => l.id);
  const { data: attr } = ids.length ? await db.from("order_attributions").select("order_id, link_id").in("link_id", ids) : { data: [] };
  const attributions = (attr ?? []) as { order_id: string; link_id: string }[];
  const orderIds = [...new Set(attributions.map((a) => a.order_id))];
  const { data: earn } = orderIds.length ? await db.from("creator_earnings").select("order_id, quantity").eq("creator_id", me.user_id).neq("status", "void").in("order_id", orderIds) : { data: [] };
  const piecesByOrder = new Map<string, number>();
  for (const e of (earn ?? []) as { order_id: string; quantity: number }[]) piecesByOrder.set(e.order_id, (piecesByOrder.get(e.order_id) ?? 0) + e.quantity);
  const titles = new Map(listings.map((l) => [l.id, l.title]));
  const site = publicEnv.siteUrl.replace(/^https?:\/\//, "");
  return {
    designs: listings.filter((l) => l.status === "approved").map((l) => ({ id: l.id, title: l.title })),
    links: rows.map((l) => {
      const orders = attributions.filter((a) => a.link_id === l.id && piecesByOrder.has(a.order_id));
      return { id: l.id, url: `${site}/c/${l.code}`, label: l.label, design: l.creator_product_id ? titles.get(l.creator_product_id) ?? null : null, clicks: l.clicks, orders: orders.length, pieces: orders.reduce((n, a) => n + (piecesByOrder.get(a.order_id) ?? 0), 0) };
    }),
  };
}

export async function studioCollabs() {
  const me = await approved();
  if (!me) return null;
  const { data } = await createAdminClient().from("creator_collaborators")
    .select("id, share_percent, status, created_at, owner:creators!creator_collaborators_owner_id_fkey(username, display_name), creator_products(title, status, products(slug))")
    .eq("creator_id", me.user_id).neq("status", "declined").order("created_at", { ascending: false }).limit(100);
  type Row = { id: string; share_percent: number; status: string; owner: { username: string; display_name: string } | null; creator_products: { title: string; status: string; products: { slug: string } | null } | null };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, share_percent: r.share_percent, status: r.status, owner: r.owner, title: r.creator_products?.title ?? "",
    slug: r.creator_products?.status === "approved" ? r.creator_products.products?.slug ?? null : null,
  }));
}

/** The creator's own profile, also for creators still waiting for review (they can fix it meanwhile). */
export async function studioProfile() {
  const session = await getSession();
  if (!session) return null;
  const me = await getMyCreator();
  return me ? publicMe(me) : null;
}

/** Garments open to creators, with TPAC's base price and the markup cap (new design, step 1). */
export async function studioTypes() {
  const me = await approved();
  if (!me) return null;
  const [{ data }, s] = await Promise.all([
    createAdminClient().from("product_types").select("*, product_type_views(*, product_print_areas(*))").eq("is_active", true).eq("creator_enabled", true).order("sort_order"),
    getCreatorSettings(),
  ]);
  return ((data as (ProductTypeRow & { creator_max_markup: number | null; creator_base_price: number | null })[]) ?? []).map((t) => {
    const n = normType(t);
    const v = (n.product_type_views ?? []).find((x) => x.is_active) ?? n.product_type_views?.[0];
    return { id: t.id, name_ar: t.name_ar, name_en: t.name_en, base: creatorBasePrice(t), cap: creatorMaxMarkup(t, s), image: v ? mockupFor(v, t.garment_shape) : null };
  });
}

/** One of the creator's designs, with everything the editor needs (thetpac.com/creator-studio/designs/[id]). */
export async function studioDesign(id: unknown) {
  if (typeof id !== "string" || !uuid.test(id)) return null;
  const me = await approved();
  if (!me) return null;
  const db = createAdminClient();
  const { data: cp } = await db.from("creator_products").select("*, products(slug, product_images(color_id, sort_order, is_generated))").eq("id", id).eq("creator_id", me.user_id).maybeSingle();
  if (!cp) return null;
  const [{ data: typeRow }, colors, { data: designs }, { data: variants }, settings, { data: collabs }] = await Promise.all([
    db.from("product_types").select("*, product_type_views(*, product_print_areas(*))").eq("id", cp.product_type_id).maybeSingle(),
    getColors(),
    db.from("product_designs").select("*").eq("product_id", cp.product_id).order("sort_order"),
    db.from("product_variants").select("color_id, size_code, is_active").eq("product_id", cp.product_id),
    getCreatorSettings(),
    db.from("creator_collaborators").select("id, share_percent, status, partner:creators!creator_collaborators_creator_id_fkey(username, display_name)").eq("creator_product_id", cp.id).order("created_at"),
  ]);
  if (!typeRow) return null;
  const type = normType(typeRow as ProductTypeRow) as ProductTypeRow & { creator_max_markup?: number | null; creator_commission_mode?: string | null; creator_commission_value?: number | null; default_price: number; creator_base_price?: number | null };
  const active = ((variants ?? []) as { color_id: string; size_code: string; is_active: boolean }[]).filter((v) => v.is_active);
  // creators place artwork in TPAC's print areas only (no free placement)
  const views = (type.product_type_views ?? []).filter((v) => v.is_active).map((v) => ({
    id: v.id, code: v.code, name_ar: v.name_ar, name_en: v.name_en, mockup_width: v.mockup_width, mockup_height: v.mockup_height,
    mockup: mockupFor(v, type.garment_shape), mockup_url: v.mockup_url, color_mockups: v.color_mockups ?? {},
    areas: (v.product_print_areas ?? []).filter((a) => a.is_active && a.code !== "free").map((a) => ({ id: a.id, code: a.code, name_ar: a.name_ar, name_en: a.name_en, x: a.x, y: a.y, width: a.width, height: a.height, max_width_cm: a.max_width_cm, max_height_cm: a.max_height_cm })),
  })).filter((v) => v.areas.length);
  const offered = colors.filter((c) => !type.default_color_ids?.length || type.default_color_ids.includes(c.id));
  return {
    listing: { id: cp.id, product_id: cp.product_id, title: cp.title, description: cp.description, category: cp.category, tags: cp.tags ?? [], markup: cp.markup, status: cp.status, review_note: cp.review_note, slug: (cp.products as { slug: string } | null)?.slug ?? null, cover_color: [...((cp.products as { product_images?: { color_id: string | null; sort_order: number }[] } | null)?.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.color_id ?? null },
    garment_shape: type.garment_shape,
    views,
    colors: offered.map((c) => ({ id: c.id, hex: c.hex, name_ar: c.name_ar, name_en: c.name_en })),
    sizes: type.default_sizes?.length ? type.default_sizes : ["S", "M", "L", "XL", "XXL"],
    chosenColors: [...new Set(active.map((v) => v.color_id))],
    chosenSizes: [...new Set(active.map((v) => v.size_code))],
    designs: ((designs ?? []) as ProductDesignRow[]).map((d) => ({ id: d.id, area_id: d.area_id, artwork_url: d.artwork_url, artwork_path: d.artwork_path, artwork_width: d.artwork_width ?? 1000, artwork_height: d.artwork_height ?? 1000, x: Number(d.x), y: Number(d.y), width: Number(d.width), height: Number(d.height) })),
    base: creatorBasePrice(type), maxMarkup: creatorMaxMarkup(type, settings),
    rule: effectiveCommission(me, type, settings), reviewRequired: settings.review_required && !me.auto_approve,
    collabs: ((collabs ?? []) as unknown as { id: string; share_percent: number; status: string; partner: { username: string; display_name: string } | null }[]).map((r) => ({ id: r.id, share_percent: r.share_percent, status: r.status, username: r.partner?.username ?? "", display_name: r.partner?.display_name ?? "" })),
  };
}

/* ------------------------------------------------------------------ product photos, drawn on the server */

interface DesignIn { id?: string; area_id: string; artwork_url: string; artwork_path: string | null; artwork_width: number; artwork_height: number; x: number; y: number; width: number; height: number }

const BG = { r: 0xef, g: 0xec, b: 0xe6 };
async function loadImage(src: string): Promise<Buffer> {
  if (src.startsWith("data:")) {
    const body = src.slice(src.indexOf(",") + 1);
    return src.slice(0, src.indexOf(",")).endsWith(";base64") ? Buffer.from(body, "base64") : Buffer.from(decodeURIComponent(body), "utf8");
  }
  const url = src.startsWith("/") ? `${publicEnv.siteUrl}${src}` : src;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`image ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Same picture as the website's composeProductImage(): 1200×1500 JPEG, mockup fitted with 5% margin, artwork kept in proportion. */
async function compose(mockup: Buffer, aspect: number, items: { art: Buffer; x: number; y: number; width: number; height: number }[]): Promise<Buffer> {
  const W = 1200;
  const H = 1500;
  const pad = 0.05;
  let mw = W * (1 - 2 * pad);
  let mh = mw / aspect;
  if (mh > H * (1 - 2 * pad)) { mh = H * (1 - 2 * pad); mw = mh * aspect; }
  const ox = (W - mw) / 2;
  const oy = (H - mh) / 2;
  const layers: { input: Buffer; left: number; top: number }[] = [{ input: await sharp(mockup, { density: 200 }).resize(Math.round(mw), Math.round(mh), { fit: "fill" }).png().toBuffer(), left: Math.round(ox), top: Math.round(oy) }];
  for (const it of items) {
    const bw = Math.max(1, Math.round(it.width * mw));
    const bh = Math.max(1, Math.round(it.height * mh));
    const art = await sharp(it.art).resize(bw, bh, { fit: "inside" }).png().toBuffer({ resolveWithObject: true });
    layers.push({ input: art.data, left: Math.round(ox + it.x * mw + (bw - art.info.width) / 2), top: Math.round(oy + it.y * mh + (bh - art.info.height) / 2) });
  }
  return sharp({ create: { width: W, height: H, channels: 3, background: BG } }).composite(layers).jpeg({ quality: 90 }).toBuffer();
}

/**
 * Save a design from the app. The app uploads the artwork (signed URL, into this listing's art folder) and
 * sends where it sits; the product photos are drawn here — one per view with artwork × chosen colour, like the
 * website's studio — and then the website's own saveCreatorDesign() checks and stores everything.
 */
export async function studioSaveDesign(input: unknown) {
  const me = await approved();
  if (!me) return { ok: false, error: "not_authorized" };
  const i = (input ?? {}) as { id?: string; color_ids?: string[]; cover_color?: string | null; designs?: DesignIn[] };
  if (typeof i.id !== "string" || !uuid.test(i.id) || !Array.isArray(i.designs) || !Array.isArray(i.color_ids)) return { ok: false, error: "validation" };
  if (!(await rateLimit("upload", `creator:${me.user_id}`))) return { ok: false, error: "rate_limited" };
  const db = createAdminClient();
  const { data: cp } = await db.from("creator_products").select("id, product_id, product_type_id").eq("id", i.id).eq("creator_id", me.user_id).maybeSingle();
  if (!cp) return { ok: false, error: "not_found" };
  const pid = cp.product_id as string;
  // only this listing's own uploaded files are drawn
  if (!i.designs.length || i.designs.length > 12 || i.designs.some((d) => !d.artwork_path || !d.artwork_path.startsWith(`products/${pid}/art/`))) return { ok: false, error: "validation" };
  const [{ data: typeRow }, colors] = await Promise.all([db.from("product_types").select("*, product_type_views(*, product_print_areas(*))").eq("id", cp.product_type_id).maybeSingle(), getColors()]);
  if (!typeRow) return { ok: false, error: "not_found" };
  const type = normType(typeRow as ProductTypeRow);
  const views = (type.product_type_views ?? []).filter((v) => v.is_active);
  const areaView = new Map<string, { a: PrintAreaRow; v: TypeViewRow }>();
  for (const v of views) for (const a of v.product_print_areas ?? []) if (a.is_active && a.code !== "free") areaView.set(a.id, { a, v });
  if (i.designs.some((d) => !areaView.has(d.area_id))) return { ok: false, error: "validation" };

  const arts = new Map<string, Buffer>();
  for (const d of i.designs) {
    if (arts.has(d.artwork_path!)) continue;
    const { data: file, error } = await db.storage.from("product-images").download(d.artwork_path!);
    if (error || !file) return { ok: false, error: "upload_missing" };
    arts.set(d.artwork_path!, Buffer.from(await file.arrayBuffer()));
  }
  const byView = views.filter((v) => i.designs!.some((d) => areaView.get(d.area_id)?.v.id === v.id)).sort((a, b) => Number(b.code === "combo") - Number(a.code === "combo"));
  const chosen = colors.filter((c) => i.color_ids!.includes(c.id)).sort((a, b) => Number(b.id === i.cover_color) - Number(a.id === i.cover_color));
  const cols = chosen.length ? chosen.slice(0, 6).map((c) => ({ c, store: c.id as string | null })) : [{ c: colors[0] ?? null, store: null }];
  const perColour = Math.max(1, Math.min(5, Math.floor(24 / cols.length)));
  const images: { url: string; storage_path: string; color_id: string | null; view_id: string }[] = [];
  try {
    for (const { c, store } of cols) {
      for (const v of byView.slice(0, perColour)) {
        const src = mockupFor(v, type.garment_shape, c);
        if (!src) continue;
        const items = i.designs.filter((d) => areaView.get(d.area_id)?.v.id === v.id).map((d) => ({ art: arts.get(d.artwork_path!)!, ...absolute(areaView.get(d.area_id)!.a, d) }));
        const jpg = await compose(await loadImage(src), viewAspect(v), items);
        const path = `products/${pid}/gen/${crypto.randomUUID()}.jpg`;
        const { error } = await db.storage.from("product-images").upload(path, jpg, { contentType: "image/jpeg", cacheControl: "31536000" });
        if (error) throw error;
        images.push({ url: db.storage.from("product-images").getPublicUrl(path).data.publicUrl, storage_path: path, color_id: store, view_id: v.id });
      }
    }
  } catch (e) {
    console.error("app studio: photos failed", e);
    return { ok: false, error: "photos_failed" };
  }
  return saveCreatorDesign({ ...(input as object), images });
}
