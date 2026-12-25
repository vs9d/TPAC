import { config } from "../config.js";
import { one, q } from "../db/pool.js";
import { AppError } from "../lib/errors.js";
import { areaOf } from "../lib/geo.js";

/**
 * Finds a neighbourhood, district or city by name, with its boundary when OpenStreetMap has one, so staff can make it
 * a zone without drawing it. Uses OpenStreetMap's Nominatim: at most one request a second, answers are remembered.
 */
export type Place = { id: string; name_ar: string; name_en: string; governorate: string; detail: string; lat: number; lng: number; polygon: [number, number][] | null };
type Ring = [number, number][];

const MAX_POINTS = 200;
const KEEP_DAYS = 90;
let queue: Promise<unknown> = Promise.resolve();
let last = 0;

/** Drops points closer than `tol` degrees to the line between their neighbours (Douglas–Peucker). */
function thin(ring: Ring, tol: number): Ring {
  if (ring.length < 4) return ring;
  const keep = new Set([0, ring.length - 1]);
  const work: [number, number][] = [[0, ring.length - 1]];
  while (work.length) {
    const [a, b] = work.pop()!;
    const [ay, ax] = ring[a], [by, bx] = ring[b];
    const len = Math.hypot(bx - ax, by - ay);
    let far = -1, best = tol;
    for (let i = a + 1; i < b; i++) {
      const [y, x] = ring[i];
      const d = len ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len : Math.hypot(x - ax, y - ay);
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep.add(far); work.push([a, far], [far, b]); }
  }
  return ring.filter((_, i) => keep.has(i));
}

/** The outer boundary (the biggest part, when there are several) as [[lat,lng], …], light enough to store and draw. */
export function boundary(geo: any): Ring | null {
  const outers: number[][][] = geo?.type === "Polygon" ? [geo.coordinates[0]] : geo?.type === "MultiPolygon" ? geo.coordinates.map((p: any) => p[0]) : [];
  const rings = outers.filter((r) => r?.length >= 4).map((r) => r.map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))] as [number, number]));
  if (!rings.length) return null;
  let ring = rings.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
  const full = ring;
  for (let tol = 0.00005; ring.length > MAX_POINTS + 1; tol *= 2) ring = thin(full, tol);
  ring = ring.slice(0, -1); // the last point repeats the first
  return ring.length >= 3 ? ring : null;
}

function toPlace(r: any): Place {
  const n = r.namedetails ?? {}, a = r.address ?? {};
  const name = String(r.name || String(r.display_name ?? "").split(/[,،]/)[0]).trim();
  // Some areas are mapped under an English name only.
  const arabic = [n["name:ar"], n.name, n["alt_name:ar"], n.alt_name, n.official_name].find((x) => /[\u0600-\u06FF]/.test(x ?? ""));
  const ar = String(arabic ?? n.name ?? name).trim();
  return {
    id: `${r.osm_type}/${r.osm_id}`, name_ar: ar || name, name_en: String(n["name:en"] ?? n.int_name ?? (/[a-z]/i.test(n.name ?? "") ? n.name : ar)).trim(),
    governorate: String(a.state ?? a.province ?? a.city ?? "").replace(/^محافظة\s+/, "").trim(),
    detail: String(r.display_name ?? "").split(/[,،]/).slice(1, 4).map((x) => x.trim()).filter(Boolean).join("، "),
    lat: Number(r.lat), lng: Number(r.lon), polygon: boundary(r.geojson),
  };
}

const AREA = new Set(["place", "boundary", "landuse"]);

async function request(text: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const url = new URL("/search", config.placesUrl);
  url.search = new URLSearchParams({ q: text, format: "jsonv2", countrycodes: "iq", limit: "20", polygon_geojson: "1", addressdetails: "1", namedetails: "1", "accept-language": "ar,en",
    ...(near ? { viewbox: [near.lng - 0.4, near.lat + 0.4, near.lng + 0.4, near.lat - 0.4].map((v) => v.toFixed(3)).join(",") } : {}) }).toString();
  const res = await fetch(url, { headers: { "user-agent": "zone-search/1.0" }, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`places ${res.status}`);
  const rows = (await res.json()) as any[];
  const seen = new Set<string>();
  // Areas only (a bank or a street with the same name is no zone); the ones with a boundary first.
  return rows.filter((r) => AREA.has(r.category)).map(toPlace)
    .filter((p) => { const k = `${p.name_ar}|${p.lat.toFixed(2)}|${p.lng.toFixed(2)}`; if (!p.polygon && seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => Number(!!b.polygon) - Number(!!a.polygon)).slice(0, 8);
}

/** One request at a time, a second apart; a refusal is tried once more. */
function ask(text: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const turn = queue.then(async () => {
    for (let left = 1; ; left--) {
      const wait = last + 1100 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      try { return await request(text, near); } catch (e) { if (!left) throw e; }
    }
  });
  queue = turn.catch(() => {});
  return turn;
}

/** «منطقة البنوك» is mapped as «حي البنوك» or «البنوك». */
function spellings(text: string) {
  const bare = text.replace(/^(منطقة|منطقه|حي|زون|محلة|محله)\s+/, "").trim();
  return [...new Set([text, bare, `حي ${bare}`])].filter((x) => x.length >= 2);
}

export async function searchPlaces(text: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const words = text.replace(/\s+/g, " ").trim();
  const key = `${words.toLowerCase()}|${near ? `${near.lat.toFixed(0)},${near.lng.toFixed(0)}` : ""}`;
  const hit = await one<{ places: Place[] }>(`SELECT places FROM place_searches WHERE key=$1 AND at > now() - make_interval(days => ${KEEP_DAYS})`, [key]);
  if (hit) return hit.places;
  try {
    let places: Place[] = [];
    for (const t of /[\u0600-\u06FF]/.test(words) ? spellings(words) : [words]) if ((places = await ask(t, near)).length) break;
    // Nothing found isn't remembered: the map may gain the area.
    if (places.length) await q("INSERT INTO place_searches(key, places) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET places=EXCLUDED.places, at=now()", [key, JSON.stringify(places)]);
    return places;
  } catch (e: any) {
    console.error("[places]", e?.message);
    throw new AppError(503, "places_unavailable", "خدمة البحث بالخرائط ما ردّت، جرّب مرة ثانية بعد شوية أو ارسم الحدود بإيدك");
  }
}
