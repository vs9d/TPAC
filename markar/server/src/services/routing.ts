import { config } from "../config.js";
import { haversineM, type LatLng } from "../lib/geo.js";

export type Route = { distanceM: number; durationS: number; geometry: [number, number][] | null; source: "osrm" | "estimate" };

const CITY_SPEED_MS = 25 / 3.6; // Baghdad average urban speed
const DETOUR = 1.35;
let osrmDownUntil = 0;

export function estimate(from: LatLng, to: LatLng): Route {
  const d = haversineM(from, to) * DETOUR;
  return { distanceM: Math.round(d), durationS: Math.round(d / CITY_SPEED_MS), geometry: null, source: "estimate" };
}

async function osrm(path: string): Promise<any | null> {
  if (!config.osrmUrl || Date.now() < osrmDownUntil || config.isTest) return null;
  try {
    const res = await fetch(`${config.osrmUrl}${path}`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) throw new Error(`osrm ${res.status}`);
    const j = await res.json();
    if (j.code !== "Ok") throw new Error(j.code);
    return j;
  } catch {
    osrmDownUntil = Date.now() + 60_000; // back off for a minute, fall back to estimates
    return null;
  }
}

/** Road route with ETA; falls back to a straight-line estimate when the routing engine is unreachable. */
export async function route(from: LatLng, to: LatLng, withGeometry = false): Promise<Route> {
  const j = await osrm(`/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=${withGeometry ? "simplified" : "false"}&geometries=geojson`);
  if (!j?.routes?.[0]) return estimate(from, to);
  const r = j.routes[0];
  return {
    distanceM: Math.round(r.distance), durationS: Math.round(r.duration), source: "osrm",
    geometry: withGeometry ? (r.geometry.coordinates as [number, number][]).map(([lng, lat]) => [lat, lng]) : null,
  };
}

/** Road travel times from many origins to one destination (for picking the truly nearest captain). */
export async function durationsTo(origins: LatLng[], dest: LatLng): Promise<{ durationS: number; distanceM: number; source: string }[]> {
  if (origins.length === 0) return [];
  const coords = [...origins, dest].map((p) => `${p.lng},${p.lat}`).join(";");
  const j = await osrm(`/table/v1/driving/${coords}?destinations=${origins.length}&annotations=duration,distance`);
  return origins.map((o, i) => {
    const dur = j?.durations?.[i]?.[0];
    const dist = j?.distances?.[i]?.[0];
    if (typeof dur === "number" && typeof dist === "number") return { durationS: Math.round(dur), distanceM: Math.round(dist), source: "osrm" };
    const e = estimate(o, dest);
    return { durationS: e.durationS, distanceM: e.distanceM, source: "estimate" };
  });
}
