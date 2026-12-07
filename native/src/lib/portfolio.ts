/** Mirrors the website's portfolio categories (src/lib/data/portfolio.ts). */
export const CATEGORIES = ["university", "college", "company", "organization", "sports", "custom"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, { ar: string; en: string }> = {
  university: { ar: "جامعات", en: "Universities" },
  college: { ar: "كليات", en: "Colleges" },
  company: { ar: "شركات", en: "Companies" },
  organization: { ar: "منظمات", en: "Organizations" },
  sports: { ar: "أندية رياضية", en: "Sports clubs" },
  custom: { ar: "طلبات خاصة", en: "Custom orders" },
};
export interface Client { id: string; name_ar: string; name_en: string | null; category: Category; logo_url: string | null }
export interface Project {
  id: string; title_ar: string; title_en: string | null; description_ar: string | null; description_en: string | null;
  category: Category; photos: { url: string }[]; completed_on: string | null; instagram_url?: string | null; is_featured: boolean; client?: Client | null;
}
export const clientName = (c: Client, isAr: boolean) => (isAr ? c.name_ar : c.name_en ?? c.name_ar);
