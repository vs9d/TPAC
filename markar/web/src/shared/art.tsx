/**
 * Markar photo kit: real car-care photography (mrcar crew, foam wash, interior, wheels).
 * Every service shows the photo the admin set on it (services.image_url, editable in Catalog);
 * when none is set it falls back to the bundled photo for its key, then to a stable rotation.
 */
const BY_KEY: Record<string, string> = {
  exterior: "/img/svc-exterior.jpg",
  full: "/img/svc-full.jpg",
  interior: "/img/svc-full.jpg",
  tyre_shine: "/img/svc-tyre.jpg",
  engine: "/img/svc-engine.jpg",
  wax: "/img/svc-wax.jpg",
  polish: "/img/svc-wax.jpg",
  fragrance: "/img/svc-fragrance.jpg",
};
const ROTATION = ["/img/svc-exterior.jpg", "/img/svc-full.jpg", "/img/svc-wax.jpg", "/img/svc-engine.jpg", "/img/svc-tyre.jpg", "/img/hero-wash.jpg"];

export const PHOTOS = {
  hero: "/img/hero-wash.jpg",
  book: "/img/book-wash.jpg",
  foam: "/img/svc-exterior.jpg",
  rider: "/img/captain-rider.jpg",
  gift: "/img/captain-gift.jpg",
  interior: "/img/svc-full.jpg",
  wheel: "/img/svc-tyre.jpg",
} as const;

export function photoFor(key?: string | null, src?: string | null, index = 0): string {
  if (src) return src;
  if (key && BY_KEY[key]) return BY_KEY[key];
  let h = index;
  for (const ch of key ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ROTATION[h % ROTATION.length];
}

/** A service photo that fills its box (use inside .art-card .art, .detail-hero, .thumb). */
export function ServiceArt({ k, src, index = 0, alt = "", lazy }: { k?: string | null; src?: string | null; index?: number; alt?: string; lazy?: boolean; eager?: boolean }) {
  return <img className="photo" src={photoFor(k, src, index)} alt={alt} loading={lazy ? "lazy" : "eager"} decoding="async" draggable={false} />;
}

/** Full-bleed photo for onboarding / promo surfaces. */
export function HeroArt({ src = PHOTOS.hero, alt = "" }: { src?: string; alt?: string }) {
  return <img className="photo" src={src} alt={alt} decoding="async" draggable={false} />;
}
