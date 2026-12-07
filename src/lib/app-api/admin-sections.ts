import "server-only";
import { getSession, isStaffRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { creatorQueueCounts, creatorTotals } from "@/lib/data/creators-admin";
import { creatorBalance } from "@/lib/creators";
import { signedUrls } from "@/lib/storage";

/**
 * The rest of the phone dashboard: each read is the same query thetpac.com/admin/<section> runs, behind the same
 * staff (or admin) check. Changes go through the website's own admin actions.
 */
async function staff() {
  const s = await getSession();
  return s && isStaffRole(s.profile?.role) ? s : null;
}
const UUID = /^[0-9a-f-]{36}$/;
type P = Record<string, unknown>;
const s = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const clean = (v: string) => v.replace(/[%_,()]/g, "");
const pageOf = (v: unknown) => Math.max(1, Math.min(500, Number(v) || 1));
const first = <T extends { sort_order: number }>(list: T[] | null | undefined) => [...(list ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0];

// ---------- products & stock
async function products(p: P) {
  const supabase = await createClient();
  const page = pageOf(p.page);
  const size = 30;
  let q = supabase.from("products")
    .select("id, slug, name_ar, name_en, base_price, is_published, is_featured, is_new_arrival, sales_count, product_images(url, sort_order), product_variants(id, inventory(quantity))", { count: "exact" })
    .order("created_at", { ascending: false }).range((page - 1) * size, page * size - 1);
  const term = clean(s(p.q));
  if (term) q = q.or(`name_ar.ilike.%${term}%,name_en.ilike.%${term}%,slug.ilike.%${term}%`);
  if (p.status === "published") q = q.eq("is_published", true);
  if (p.status === "hidden") q = q.eq("is_published", false);
  const { data, count } = await q;
  type Raw = { id: string; slug: string; name_ar: string; name_en: string; base_price: number; is_published: boolean; is_featured: boolean; is_new_arrival: boolean; sales_count: number; product_images: { url: string; sort_order: number }[]; product_variants: { id: string; inventory: { quantity: number } | null }[] };
  const items = ((data ?? []) as unknown as Raw[]).map((r) => ({
    id: r.id, slug: r.slug, name_ar: r.name_ar, name_en: r.name_en, base_price: r.base_price, is_published: r.is_published, is_featured: r.is_featured,
    is_new_arrival: r.is_new_arrival, sales_count: r.sales_count, image: first(r.product_images)?.url ?? null,
    stock: r.product_variants.reduce((n, v) => n + (v.inventory?.quantity ?? 0), 0), variants: r.product_variants.length,
  }));
  return { items: p.stock === "out" ? items.filter((r) => r.stock === 0) : p.stock === "low" ? items.filter((r) => r.stock > 0 && r.stock < 10) : items, total: count ?? 0, page };
}

async function product(p: P) {
  const id = s(p.id, 40);
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data: prod } = await supabase.from("products").select("id, slug, name_ar, name_en, base_price, compare_at_price, is_published, is_featured, is_new_arrival, is_limited, sales_count, created_at").eq("id", id).maybeSingle();
  if (!prod) return null;
  const [{ data: images }, { data: variants }, { data: colors }, { data: sizes }] = await Promise.all([
    supabase.from("product_images").select("id, url, sort_order, color_id").eq("product_id", id).order("sort_order"),
    supabase.from("product_variants").select("id, sku, size_code, color_id, price_override, is_active, inventory(quantity, low_stock_threshold)").eq("product_id", id),
    supabase.from("colors").select("id, name_ar, name_en, hex, sort_order").order("sort_order"),
    supabase.from("sizes").select("code, sort_order").order("sort_order"),
  ]);
  const order = new Map(((sizes ?? []) as { code: string; sort_order: number }[]).map((x) => [x.code, x.sort_order]));
  const colorById = new Map(((colors ?? []) as { id: string; name_ar: string; name_en: string; hex: string }[]).map((c) => [c.id, c]));
  type V = { id: string; sku: string; size_code: string; color_id: string; price_override: number | null; is_active: boolean; inventory: { quantity: number; low_stock_threshold: number } | null };
  return {
    product: prod,
    images: images ?? [],
    variants: ((variants ?? []) as unknown as V[])
      .map((v) => ({ id: v.id, sku: v.sku, size: v.size_code, color: colorById.get(v.color_id) ?? null, price: v.price_override, active: v.is_active, qty: v.inventory?.quantity ?? 0, low: v.inventory?.low_stock_threshold ?? 3 }))
      .sort((a, b) => (a.color?.name_en ?? "").localeCompare(b.color?.name_en ?? "") || (order.get(a.size) ?? 99) - (order.get(b.size) ?? 99)),
  };
}

async function inventory(p: P) {
  const supabase = await createClient();
  const page = pageOf(p.page);
  const size = 40;
  let q = supabase.from("product_variants")
    .select("id, sku, size_code, product:products!inner(id, name_ar, name_en), color:colors(name_ar, name_en, hex), inventory!inner(quantity, low_stock_threshold)", { count: "exact" })
    .order("sku").range((page - 1) * size, page * size - 1);
  const term = clean(s(p.q));
  if (term) q = q.or(`sku.ilike.%${term}%`);
  if (p.low) q = q.lte("inventory.quantity", 5);
  const { data, count } = await q;
  return { items: data ?? [], total: count ?? 0, page };
}

// ---------- creators
async function creators(p: P) {
  const status = ["pending", "approved", "suspended", "rejected"].includes(s(p.status)) ? s(p.status) : "all";
  let q = createAdminClient().from("creators").select("user_id, username, display_name, avatar_url, bio, phone, status, auto_approve, commission_mode, commission_value, created_at").order("created_at", { ascending: false }).limit(300);
  if (status !== "all") q = q.eq("status", status);
  const { data } = await q;
  const list = (data ?? []) as { user_id: string }[];
  const [totals, counts] = await Promise.all([creatorTotals(list.map((c) => c.user_id)), creatorQueueCounts().catch(() => ({ pending: 0, designs: 0, withdrawals: 0 }))]);
  return { counts, items: list.map((c) => ({ ...c, totals: totals.get(c.user_id) ?? null })) };
}

async function creatorDesigns(p: P) {
  const status = ["pending", "approved", "changes_requested", "rejected", "hidden"].includes(s(p.status)) ? s(p.status) : "pending";
  const { data } = await createAdminClient().from("creator_products")
    .select("id, title, description, category, tags, markup, base_price, status, submitted_at, review_note, creators(username, display_name), products(slug, base_price, product_images(url, sort_order), product_designs(artwork_url))")
    .eq("status", status).order("submitted_at", { ascending: status !== "pending" }).limit(100);
  type Row = { id: string; products: { slug: string; base_price: number; product_images: { url: string; sort_order: number }[]; product_designs: { artwork_url: string }[] } | null } & P;
  return ((data ?? []) as unknown as Row[]).map(({ products: pr, ...r }) => ({
    ...r, slug: pr?.slug ?? null, price: (pr?.base_price ?? 0),
    images: [...(pr?.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order).slice(0, 4).map((i) => i.url),
    artwork: (pr?.product_designs ?? []).map((d) => d.artwork_url).filter(Boolean),
  }));
}

async function withdrawals(p: P) {
  const status = ["requested", "approved", "paid", "rejected"].includes(s(p.status)) ? s(p.status) : "requested";
  const { data } = await createAdminClient().from("creator_withdrawals").select("id, creator_id, amount, method, account, status, admin_note, created_at, processed_at, creators(username, display_name)").eq("status", status).order("created_at", { ascending: status === "requested" }).limit(200);
  const rows = (data ?? []) as unknown as { creator_id: string }[];
  const balances = new Map(await Promise.all([...new Set(rows.map((r) => r.creator_id))].map(async (id) => [id, await creatorBalance(id)] as const)));
  return rows.map((r) => ({ ...r, balance: balances.get(r.creator_id) ?? null }));
}

// ---------- coupons
async function discounts() {
  const supabase = await createClient();
  const [{ data: codes }, { data: uses }] = await Promise.all([
    supabase.from("discount_codes").select("*").not("code", "like", "CLUB-%").not("code", "like", "SHIP-%").order("created_at", { ascending: false }),
    supabase.from("discount_usage").select("discount_code_id, amount").limit(5000),
  ]);
  const stat = new Map<string, { uses: number; amount: number }>();
  for (const u of (uses ?? []) as { discount_code_id: string; amount: number }[]) {
    const x = stat.get(u.discount_code_id) ?? { uses: 0, amount: 0 };
    x.uses += 1; x.amount += u.amount;
    stat.set(u.discount_code_id, x);
  }
  return ((codes ?? []) as { id: string }[]).map((c) => ({ ...c, usage: stat.get(c.id) ?? { uses: 0, amount: 0 } }));
}

// ---------- banners & homepage
async function banners() {
  const supabase = await createClient();
  const [{ data: list }, { data: sections }] = await Promise.all([
    supabase.from("promo_banners").select("*").order("placement").order("sort_order"),
    supabase.from("homepage_sections").select("*").order("sort_order"),
  ]);
  return { banners: list ?? [], sections: sections ?? [] };
}

// ---------- reviews
async function reviews(p: P) {
  const supabase = await createClient();
  let q = supabase.from("reviews").select("id, avatar_url, label, rating, body, author_name, author_city, photos, source, is_verified, is_featured, is_approved, created_at, product:products(id, name_ar, name_en)")
    .order("is_approved").order("created_at", { ascending: false }).limit(200);
  if (p.status === "pending") q = q.eq("is_approved", false);
  if (p.status === "published") q = q.eq("is_approved", true);
  return (await q).data ?? [];
}

// ---------- community designs
async function community(p: P) {
  const status = ["pending", "approved", "rejected", "hidden"].includes(s(p.status)) ? s(p.status) : "pending";
  const db = createAdminClient();
  const { data } = await db.from("community_designs").select("id, title, designer_name, designer_phone, garment_type, status, preview_front_path, preview_back_path, image_front, reward_per_sale, rewards_paid, created_at").eq("status", status).order("created_at", { ascending: false }).limit(100);
  type Row = { id: string; preview_front_path: string | null; preview_back_path: string | null } & P;
  const rows = (data ?? []) as Row[];
  // pieces sold from each design (delivered orders), for the designer's reward
  const sold = new Map<string, number>();
  if (rows.length) {
    const { data: made } = await db.from("custom_designs").select("id, community_design_id").in("community_design_id", rows.map((r) => r.id));
    const owner = new Map(((made ?? []) as { id: string; community_design_id: string }[]).map((m) => [m.id, m.community_design_id]));
    if (owner.size) {
      const { data: lines } = await db.from("order_items").select("custom_design_id, quantity, order_id").in("custom_design_id", [...owner.keys()]);
      const ls = (lines ?? []) as { custom_design_id: string; quantity: number; order_id: string }[];
      const { data: ords } = ls.length ? await db.from("orders").select("id, status").in("id", [...new Set(ls.map((l) => l.order_id))]) : { data: [] };
      const delivered = new Set(((ords ?? []) as { id: string; status: string }[]).filter((o) => o.status === "delivered").map((o) => o.id));
      for (const l of ls) if (delivered.has(l.order_id)) { const k = owner.get(l.custom_design_id)!; sold.set(k, (sold.get(k) ?? 0) + l.quantity); }
    }
  }
  const urls = await signedUrls(rows.flatMap((r) => [r.preview_front_path, r.preview_back_path].filter(Boolean) as string[]));
  return rows.map(({ preview_front_path: f, preview_back_path: b, ...r }) => ({ ...r, front: f ? urls[f] ?? null : null, back: b ? urls[b] ?? null : null, sold: sold.get(r.id) ?? 0 }));
}

// ---------- universities & companies
async function bulkList(p: P) {
  const supabase = await createClient();
  let q = supabase.from("bulk_order_requests").select("id, request_number, organization_name, contact_name, phone, product_type, estimated_quantity, status, created_at, group_order_id").order("created_at", { ascending: false }).limit(200);
  if (["new", "contacted", "quoted", "approved", "rejected", "converted"].includes(s(p.status))) q = q.eq("status", s(p.status));
  return (await q).data ?? [];
}

async function bulkRequest(p: P) {
  const id = s(p.id, 40);
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data: r } = await supabase.from("bulk_order_requests").select("*").eq("id", id).maybeSingle<{ group_order_id: string | null; product_type: string; estimated_quantity: number } & P>();
  if (!r) return null;
  const [{ data: art }, { data: quotes }] = await Promise.all([
    supabase.from("uploaded_artwork").select("id, storage_path, original_name, mime_type").eq("bulk_request_id", id),
    supabase.from("quotations").select("*").eq("bulk_request_id", id).order("created_at", { ascending: false }),
  ]);
  const { data: members } = r.group_order_id
    ? await createAdminClient().from("group_order_members").select("id, name, size_code, quantity, print_name, preview_front_path").eq("group_id", r.group_order_id).order("created_at")
    : { data: [] };
  const people = (members ?? []) as { id: string; preview_front_path: string | null }[];
  const files = (art ?? []) as { id: string; storage_path: string; original_name: string | null; mime_type: string }[];
  const urls = await signedUrls([...files.map((a) => a.storage_path), ...people.map((m) => m.preview_front_path).filter((x): x is string => !!x)]);
  const { data: unit } = await supabase.rpc("bulk_unit_price", { p_product_type: r.product_type, p_quantity: r.estimated_quantity });
  return {
    request: r, suggestedUnit: typeof unit === "number" ? unit : null, quotations: quotes ?? [],
    files: files.map((a) => ({ id: a.id, name: a.original_name ?? a.id, type: a.mime_type, url: urls[a.storage_path] ?? null })),
    members: people.map(({ preview_front_path: f, ...m }) => ({ ...m, preview: f ? urls[f] ?? null : null })),
  };
}

// ---------- customers
async function customers(p: P) {
  const supabase = await createClient();
  const page = pageOf(p.page);
  const { data } = await supabase.rpc("admin_customers", { p_search: s(p.q) || null, p_limit: 30, p_offset: (page - 1) * 30, p_repeat_only: p.repeat === true });
  const r = (data ?? {}) as { total?: number; items?: P[] };
  return { items: r.items ?? [], total: r.total ?? 0, page };
}

async function customer(p: P) {
  const id = s(p.id, 40);
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data: profile } = await supabase.from("customer_profiles").select("*").eq("id", id).maybeSingle<{ phone: string | null } & P>();
  if (!profile) return null;
  let oq = supabase.from("orders").select("id, order_number, status, total, created_at").order("created_at", { ascending: false }).limit(100);
  oq = profile.phone ? oq.or(`user_id.eq.${id},phone.eq.${profile.phone}`) : oq.eq("user_id", id);
  const [{ data: orders }, { data: addresses }, { data: points }] = await Promise.all([
    oq, supabase.from("addresses").select("*").eq("user_id", id),
    createAdminClient().from("club_ledger").select("points").eq("user_id", id).limit(10000),
  ]);
  return { profile, orders: orders ?? [], addresses: addresses ?? [], points: ((points ?? []) as { points: number }[]).reduce((n, r) => n + r.points, 0) };
}

// ---------- messages, notifications
async function inquiries() {
  const supabase = await createClient();
  return (await supabase.from("contact_inquiries").select("*").order("is_resolved").order("created_at", { ascending: false }).limit(200)).data ?? [];
}

async function notifications() {
  const supabase = await createClient();
  return (await supabase.from("notifications").select("id, title, body, link, created_at, read_at").eq("audience", "admin").eq("channel", "in_app").order("created_at", { ascending: false }).limit(100)).data ?? [];
}

// ---------- club & delivery (admin)
async function club() {
  const db = createAdminClient();
  const [{ data: ledger }, { data: recent }] = await Promise.all([
    db.from("club_ledger").select("user_id, points").limit(50000),
    db.from("club_ledger").select("id, user_id, kind, points, order_number, coupon_code, note, created_at").order("created_at", { ascending: false }).limit(30),
  ]);
  const bal = new Map<string, number>();
  let issued = 0, redeemed = 0;
  for (const r of (ledger ?? []) as { user_id: string; points: number }[]) {
    bal.set(r.user_id, (bal.get(r.user_id) ?? 0) + r.points);
    if (r.points > 0) issued += r.points; else redeemed -= r.points;
  }
  const top = [...bal.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 15);
  const ids = [...new Set([...top.map(([id]) => id), ...((recent ?? []) as { user_id: string }[]).map((r) => r.user_id)])];
  const { data: people } = ids.length ? await db.from("customer_profiles").select("id, full_name, phone").in("id", ids) : { data: [] };
  const who = new Map(((people ?? []) as { id: string; full_name: string | null; phone: string | null }[]).map((x) => [x.id, x]));
  return {
    members: [...bal.values()].filter((v) => v > 0).length, issued, redeemed,
    top: top.map(([id, points]) => ({ id, points, name: who.get(id)?.full_name ?? null, phone: who.get(id)?.phone ?? null })),
    recent: ((recent ?? []) as ({ user_id: string } & P)[]).map((r) => ({ ...r, name: who.get(r.user_id)?.full_name ?? null })),
  };
}

async function delivery() {
  const supabase = await createClient();
  return (await supabase.from("delivery_zones").select("*").order("sort_order")).data ?? [];
}

const SECTIONS: Record<string, { admin?: boolean; run: (p: P) => Promise<unknown> }> = {
  products: { run: products }, product: { run: product }, inventory: { run: inventory },
  creators: { run: creators }, creatorDesigns: { run: creatorDesigns }, withdrawals: { run: withdrawals },
  discounts: { run: discounts }, banners: { run: banners }, reviews: { run: reviews }, community: { run: community },
  bulkList: { run: bulkList }, bulkRequest: { run: bulkRequest }, customers: { run: customers }, customer: { run: customer },
  inquiries: { run: inquiries }, notifications: { run: notifications },
  club: { admin: true, run: club }, delivery: { run: delivery },
};

/** One admin section's data for the app; null for anyone who isn't on the team. */
export async function adminSection(name: unknown, params: unknown) {
  const sess = await staff();
  const sec = typeof name === "string" ? SECTIONS[name] : undefined;
  if (!sess || !sec) return null;
  if (sec.admin && sess.profile?.role !== "admin") return null;
  return sec.run((params && typeof params === "object" ? params : {}) as P);
}
