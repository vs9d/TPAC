import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** One original print file of a product (the uploaded artwork, never a mockup). */
export interface DesignFile {
  design_id: string;
  area_code: string;
  area_ar: string;
  area_en: string;
  path: string | null;
  url: string;
  width: number | null;
  height: number | null;
  cm_w: number | null;
  cm_h: number | null;
}
export interface CreatorSnap { id: string; username: string; display_name: string; avatar_url: string | null; design_id: string; title: string }
export interface ProductSnap { id: string; slug: string; name_ar: string; name_en: string; type_id: string | null; type_ar: string | null; type_en: string | null }

/** What an order line points to: the product (as it is now, and as it was at the sale), its creator and its print files. */
export interface LineLink {
  productId: string | null;
  /** the product today — null when it was deleted */
  current: { id: string; slug: string; published: boolean; name_ar: string; name_en: string } | null;
  /** the product at the sale (falls back to today's data for orders placed before snapshots existed) */
  snap: ProductSnap | null;
  creator: CreatorSnap | null;
  files: DesignFile[];
  /** where the line came from */
  source: "creator" | "custom" | "store";
}

/** Order line columns added by add-order-links.sql — absent (undefined) until it has been run. */
export interface LinkedItem {
  id: string;
  product_id: string | null;
  custom_design_id?: string | null;
  product_ref?: string | null;
  product_snapshot?: ProductSnap | null;
  creator_id?: string | null;
  creator_product_id?: string | null;
  creator_snapshot?: CreatorSnap | null;
  design_files?: DesignFile[] | null;
}

export type Live = { product: ProductSnap | null; creator: CreatorSnap | null; files: DesignFile[] };

/** Today's product, type, creator and print files for these product ids (service role: creators are admin-only). */
export async function liveLinks(ids: string[]): Promise<Map<string, Live>> {
  const out = new Map<string, Live>();
  if (!ids.length) return out;
  const db = createAdminClient();
  const [{ data: products }, { data: cps }, { data: designs }] = await Promise.all([
    db.from("products").select("id, slug, name_ar, name_en, product_type_id").in("id", ids),
    db.from("creator_products").select("id, title, product_id, creator_id, creators(user_id, username, display_name, avatar_url)").in("product_id", ids),
    db.from("product_designs").select("id, product_id, artwork_url, artwork_path, artwork_width, artwork_height, width, height, sort_order, product_print_areas(code, name_ar, name_en, max_width_cm, max_height_cm)").in("product_id", ids).order("sort_order"),
  ]);
  const typeIds = [...new Set((products ?? []).map((p) => p.product_type_id as string | null).filter(Boolean))] as string[];
  const { data: types } = typeIds.length ? await db.from("product_types").select("id, name_ar, name_en").in("id", typeIds) : { data: [] };
  const typeById = new Map((types ?? []).map((t) => [t.id as string, t]));
  for (const id of ids) out.set(id, { product: null, creator: null, files: [] });
  for (const p of products ?? []) {
    const t = p.product_type_id ? typeById.get(p.product_type_id as string) : undefined;
    out.get(p.id)!.product = { id: p.id, slug: p.slug, name_ar: p.name_ar, name_en: p.name_en, type_id: (p.product_type_id as string | null) ?? null, type_ar: t?.name_ar ?? null, type_en: t?.name_en ?? null };
  }
  for (const cp of cps ?? []) {
    const c = (Array.isArray(cp.creators) ? cp.creators[0] : cp.creators) as { user_id: string; username: string; display_name: string; avatar_url: string | null } | null;
    if (c) out.get(cp.product_id as string)!.creator = { id: c.user_id, username: c.username, display_name: c.display_name, avatar_url: c.avatar_url, design_id: cp.id as string, title: cp.title as string };
  }
  for (const d of designs ?? []) {
    const a = (Array.isArray(d.product_print_areas) ? d.product_print_areas[0] : d.product_print_areas) as { code: string; name_ar: string; name_en: string; max_width_cm: number; max_height_cm: number } | null;
    out.get(d.product_id as string)!.files.push({
      design_id: d.id as string, area_code: a?.code ?? "design", area_ar: a?.name_ar ?? "تصميم", area_en: a?.name_en ?? "Design",
      path: (d.artwork_path as string | null) ?? null, url: d.artwork_url as string,
      width: (d.artwork_width as number | null) ?? null, height: (d.artwork_height as number | null) ?? null,
      cm_w: a ? Math.round(Number(a.max_width_cm) * Number(d.width) * 10) / 10 : null,
      cm_h: a ? Math.round(Number(a.max_height_cm) * Number(d.height) * 10) / 10 : null,
    });
  }
  return out;
}

/**
 * Links each order line to its product by id (so a renamed product still opens), keeping what was saved
 * at the sale. A deleted product keeps its saved name and files; a hidden one is flagged.
 */
export async function orderLineLinks(items: LinkedItem[]): Promise<Record<string, LineLink>> {
  const res: Record<string, LineLink> = {};
  if (!items.length) return res;
  const ids = [...new Set(items.map((i) => i.product_ref ?? i.product_id).filter(Boolean))] as string[];
  const db = createAdminClient();
  const [{ data: now }, live] = await Promise.all([
    ids.length ? db.from("products").select("id, slug, is_published, name_ar, name_en").in("id", ids) : Promise.resolve({ data: [] as never[] }),
    // older orders / before add-order-links.sql: today's data stands in for the snapshot
    liveLinks([...new Set(items.filter((i) => i.product_snapshot == null || i.design_files === undefined || i.creator_snapshot === undefined)
      .map((i) => i.product_ref ?? i.product_id).filter(Boolean))] as string[]),
  ]);
  const nowById = new Map((now ?? []).map((p: { id: string; slug: string; is_published: boolean; name_ar: string; name_en: string }) => [p.id, p]));
  for (const it of items) {
    const pid = it.product_ref ?? it.product_id ?? null;
    const l = pid ? live.get(pid) : undefined;
    const cur = pid ? nowById.get(pid) : undefined;
    const creator = it.creator_snapshot ?? (it.creator_snapshot === undefined ? l?.creator ?? null : null);
    const files = it.design_files?.length ? it.design_files : (l?.files ?? []);
    res[it.id] = {
      productId: pid,
      current: cur ? { id: cur.id, slug: cur.slug, published: cur.is_published, name_ar: cur.name_ar, name_en: cur.name_en } : null,
      snap: it.product_snapshot ?? l?.product ?? null,
      creator,
      files,
      source: creator ? "creator" : it.custom_design_id ? "custom" : "store",
    };
  }
  return res;
}

/** Whether add-order-links.sql has been run (the packaging step and the saved links exist). */
export async function orderLinksReady(): Promise<boolean> {
  const { error } = await createAdminClient().from("order_items").select("product_ref").limit(1);
  return !error;
}
