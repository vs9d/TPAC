/**
 * Public storage files (product photos, banners, designs, videos) served through the TPAC image CDN
 * (cdn/worker.js on Cloudflare), so each file leaves Supabase once instead of on every visit.
 * The database keeps the original Supabase URLs: only what the browser or the app loads is rewritten.
 * Turned off (URLs left as they are) while no CDN address is set.
 */
const DEFAULT_IMAGE_CDN = "";
const SUPABASE = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
export const IMAGE_CDN = (process.env.NEXT_PUBLIC_IMAGE_CDN || DEFAULT_IMAGE_CDN).replace(/\/$/, "");
const FROM = `${SUPABASE}/storage/v1/object/public/`;
const on = () => !!IMAGE_CDN && /^https?:\/\//.test(SUPABASE);

export function cdn<T extends string | null | undefined>(url: T): T {
  if (!on() || typeof url !== "string" || !url.startsWith(FROM)) return url;
  return `${IMAGE_CDN}${url.slice(SUPABASE.length)}` as T;
}

/** Every storage URL inside a block of text (e.g. a JSON response). */
export function cdnText(text: string): string {
  return on() ? text.split(FROM).join(`${IMAGE_CDN}/storage/v1/object/public/`) : text;
}

/** Back to the stored form (for comparisons with database values). */
export function uncdn(url: string): string {
  return on() && url.startsWith(`${IMAGE_CDN}/storage/`) ? `${SUPABASE}${url.slice(IMAGE_CDN.length)}` : url;
}
