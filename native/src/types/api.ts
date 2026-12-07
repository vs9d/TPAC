/** Shapes returned by the website's server (src/lib/types.ts there). */
export interface ProductCard {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  price: number;
  compare_at_price: number | null;
  is_new_arrival: boolean;
  is_limited: boolean;
  is_customizable: boolean;
  images: { url: string; alt_ar: string | null; alt_en: string | null }[];
  colors: string[];
  in_stock: boolean;
}
export interface Category { id: string; slug: string; name_ar: string; name_en: string; image_url: string | null; parent_id: string | null; description_ar?: string | null; description_en?: string | null }
export interface Collection { id: string; slug: string; name_ar: string; name_en: string; description_ar: string | null; description_en: string | null; image_url: string | null; is_featured: boolean }
export interface Color { id: string; code: string; name_ar: string; name_en: string; hex: string; sort_order: number }
export interface Size { code: string; label: string; sort_order: number }
export interface ProductImage { id: string; url: string; alt_ar: string | null; alt_en: string | null; color_id: string | null; sort_order: number; view_id?: string | null; is_generated?: boolean }
export interface Variant {
  id: string;
  sku: string;
  size_code: string;
  color_id: string;
  price_override: number | null;
  is_active: boolean;
  color?: Color;
  inventory?: { quantity: number; low_stock_threshold: number } | null;
}
export interface ProductDetail {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  material_ar: string | null;
  material_en: string | null;
  printing_ar: string | null;
  printing_en: string | null;
  base_price: number;
  compare_at_price: number | null;
  is_new_arrival: boolean;
  is_limited: boolean;
  is_customizable: boolean;
  print_enabled?: boolean;
  sales_count: number;
  tags: string[];
  couple_options?: { enabled?: boolean; fields?: unknown[] } | null;
  category: Category | null;
  product_images: ProductImage[];
  product_variants: Variant[];
  product_type?: { id: string; name_ar: string; name_en: string; size_chart?: unknown } | null;
  garment_options?: { slug: string; price: number; type: { name_ar: string; name_en: string } }[];
}
export interface Review { id: string; rating: number; title?: string | null; body: string | null; author_name?: string | null; name?: string | null; created_at: string; photos?: string[] }
export interface Banner {
  id: string;
  placement: "announcement" | "hero" | "promo";
  title_ar: string | null;
  title_en: string | null;
  subtitle_ar: string | null;
  subtitle_en: string | null;
  cta_label_ar: string | null;
  cta_label_en: string | null;
  link: string | null;
  image_url: string | null;
  video_url: string | null;
}
export interface HomeSection {
  key: string;
  title_ar: string | null;
  title_en: string | null;
  subtitle_ar: string | null;
  subtitle_en: string | null;
  body_ar: string | null;
  body_en: string | null;
  image_url: string | null;
  cta_label_ar: string | null;
  cta_label_en: string | null;
  cta_href: string | null;
  data: Record<string, unknown>;
}
export interface CreatorCard { user_id: string; username: string; display_name: string; avatar_url: string | null; cover_url: string | null; bio: string | null; designs: number }
export interface ShowcaseItem { id: string; slug: string; title: string; price: number; image: string | null; creator: { username: string; display_name: string; avatar_url: string | null } }
export interface PublicReview { id: string; rating: number; body: string | null; author_name: string | null; author_city: string | null; photos: string[]; source: string; is_verified: boolean; created_at: string; avatar_url: string | null; label: string | null; product: { slug: string; name_ar: string; name_en: string } | null }
export interface ReviewStats { count: number; average: number; satisfaction: number; with_photos: number; by_rating: Record<string, number> }
export interface Home {
  order: string[];
  sections: Record<string, HomeSection>;
  banners: { hero: Banner[]; promo: Banner[] };
  categories: Category[];
  collections: Collection[];
  featured: Collection | null;
  settings: { brand: { name: string; tagline_ar: string; tagline_en: string }; contact: { phone: string; whatsapp: string; email: string }; social: Record<string, string>; currency: unknown };
  newArrivals: ProductCard[];
  bestSellers: ProductCard[];
  featuredItems: ProductCard[];
  creators: { items: ShowcaseItem[]; faces: { username: string; display_name: string; avatar_url: string | null }[] };
  reviews: { stats: ReviewStats; items: PublicReview[] } | null;
  clients: { id: string; name_ar: string; name_en: string | null; logo_url: string | null }[];
}
export interface DeliveryZone { governorate: string; name_ar: string; name_en: string; standard_fee: number; express_fee: number | null; pickup_available: boolean; estimated_days_min: number; estimated_days_max: number; free_shipping_threshold: number | null }
export interface Meta {
  categories: Category[];
  collections: Collection[];
  colors: Color[];
  sizes: Size[];
  zones: DeliveryZone[];
  checkout: { min_order_total: number; allow_guest_checkout: boolean; online_payment_enabled: boolean };
  contact: { phone: string; whatsapp: string; email: string };
}
export interface ResolvedOption { key: string; label_ar: string; label_en: string; value: string }
export interface QuoteLine {
  variant_id?: string;
  custom_design_id?: string;
  product_id?: string;
  slug?: string;
  name_ar: string;
  name_en: string;
  size_code?: string;
  color_name_ar?: string;
  color_name_en?: string;
  color_hex?: string;
  image_url?: string | null;
  print_locations?: string[];
  unit_price: number;
  quantity: number;
  available?: number;
  line_total: number;
  option_values?: Record<string, string>;
  options?: ResolvedOption[] | null;
  error?: "unavailable" | "insufficient_stock" | "invalid_quantity" | "options_required";
}
export interface CartQuote {
  lines: QuoteLine[];
  subtotal: number;
  discount_total: number;
  delivery_fee: number;
  total: number;
  discount: { code: string; valid: boolean; error?: string; type?: string; value?: number; min_order_total?: number } | null;
  delivery: { available: boolean; method?: string; error?: string; days_min?: number; days_max?: number } | null;
  has_custom_items: boolean;
  min_order_total: number;
  errors: { code: string; [k: string]: unknown }[];
}
