import { q, type Db } from "../db/pool.js";
import { pointInPolygon } from "../lib/geo.js";
import { withinHours } from "../lib/time.js";
import { AppError } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";

export type Zone = { id: number; name_ar: string; name_en: string; kind: "service" | "blocked"; polygon: [number, number][];
  is_active: boolean; accepting_orders: boolean; hours: any; required_captains: number };

export async function zonesAt(db: Db, lat: number, lng: number): Promise<Zone[]> {
  const rows = await q<Zone>(
    `SELECT id, name_ar, name_en, kind, polygon, is_active, accepting_orders, hours, required_captains FROM zones
      WHERE is_active AND $1 BETWEEN min_lat AND max_lat AND $2 BETWEEN min_lng AND max_lng`, [lat, lng], db);
  return rows.filter((z) => pointInPolygon({ lat, lng }, z.polygon));
}

export type Coverage = { ok: true; zone: Zone | null } | { ok: false; code: string; message: string; zone?: Zone };

/** Decides whether a location can be served right now. */
export async function coverageAt(db: Db, lat: number, lng: number): Promise<Coverage> {
  const zones = await zonesAt(db, lat, lng);
  if (zones.some((z) => z.kind === "blocked")) {
    return { ok: false, code: "out_of_coverage", message: "الخدمة غير متوفرة حالياً في منطقتك" };
  }
  const service = zones.filter((z) => z.kind === "service");
  const s = await getSettings(db);
  if (service.length === 0) {
    return s.coverage.require_zone
      ? { ok: false, code: "out_of_coverage", message: "الخدمة غير متوفرة حالياً في منطقتك، نعمل على التوسع قريباً" }
      : { ok: true, zone: null };
  }
  const open = service.find((z) => z.accepting_orders && withinHours(z.hours));
  if (!open) {
    const z = service[0];
    return { ok: false, code: "zone_closed", zone: z,
      message: z.accepting_orders ? "الخدمة متوقفة الآن في منطقتك خارج أوقات العمل" : "استقبال الطلبات متوقف مؤقتاً في منطقتك" };
  }
  return { ok: true, zone: open };
}

export async function assertCoverage(db: Db, lat: number, lng: number) {
  const c = await coverageAt(db, lat, lng);
  if (!c.ok) throw new AppError(422, c.code, c.message);
  return c.zone;
}
