import { q, type Db } from "../db/pool.js";
import { areaOf, pointInPolygon } from "../lib/geo.js";
import { withinHours } from "../lib/time.js";
import { AppError } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";

export type Zone = { id: number; name_ar: string; name_en: string; kind: "service" | "blocked"; polygon: [number, number][];
  areas: { name: string; polygon: [number, number][] }[];
  is_active: boolean; accepting_orders: boolean; hours: any; required_captains: number;
  branch_id: number | null; branch_status: "soon" | "live" | "paused" | null; branch_name_ar: string | null; branch_name_en: string | null };

const zoneSize = (z: Pick<Zone, "polygon" | "areas">) => z.areas.reduce((n, a) => n + areaOf(a.polygon), areaOf(z.polygon));

/** The active zones covering a place, the smallest first: a neighbourhood's own zone goes before the city's. */
export async function zonesAt(db: Db, lat: number, lng: number): Promise<Zone[]> {
  const rows = await q<Zone>(
    `SELECT z.id, z.name_ar, z.name_en, z.kind, z.polygon, z.areas, z.is_active, z.accepting_orders, z.hours, z.required_captains,
            z.branch_id, b.status AS branch_status, b.name_ar AS branch_name_ar, b.name_en AS branch_name_en
       FROM zones z LEFT JOIN branches b ON b.id = z.branch_id
      WHERE z.is_active AND $1 BETWEEN z.min_lat AND z.max_lat AND $2 BETWEEN z.min_lng AND z.max_lng`, [lat, lng], db);
  return rows.filter((z) => pointInPolygon({ lat, lng }, z.polygon) || z.areas.some((a) => pointInPolygon({ lat, lng }, a.polygon))).sort((a, b) => zoneSize(a) - zoneSize(b));
}

/** `reason` tells the statistics page why («الإحصائيات»): blocked, no_zone, branch_soon, branch_paused, not_accepting, hours. */
export type Coverage = { ok: true; zone: Zone | null } | { ok: false; code: string; reason: string; message: string; zone?: Zone;
  branch?: { id: number; name_ar: string; name_en: string } };

/** Decides whether a location can be served right now (or at `at`, for an appointment). */
export async function coverageAt(db: Db, lat: number, lng: number, at?: Date): Promise<Coverage> {
  const zones = await zonesAt(db, lat, lng);
  if (zones.some((z) => z.kind === "blocked")) {
    return { ok: false, code: "out_of_coverage", reason: "blocked", message: "الخدمة غير متوفرة حالياً في منطقتك" };
  }
  const service = zones.filter((z) => z.kind === "service");
  const s = await getSettings(db);
  if (service.length === 0) {
    return s.coverage.require_zone
      ? { ok: false, code: "out_of_coverage", reason: "no_zone", message: "الخدمة غير متوفرة حالياً في منطقتك، نعمل على التوسع قريباً" }
      : { ok: true, zone: null };
  }
  // A branch that hasn't opened yet (or is paused) serves nobody; customers can ask to be told when it opens.
  const ready = service.filter((z) => !z.branch_id || z.branch_status === "live");
  if (!ready.length) {
    const z = service[0];
    const branch = { id: z.branch_id!, name_ar: z.branch_name_ar ?? "", name_en: z.branch_name_en ?? "" };
    return z.branch_status === "soon"
      ? { ok: false, code: "branch_soon", reason: "branch_soon", zone: z, branch, message: `مركار قريباً بـ${branch.name_ar}! سجّل حتى يوصلك إشعار أول ما نفتح` }
      : { ok: false, code: "zone_closed", reason: "branch_paused", zone: z, branch, message: "الخدمة متوقفة مؤقتاً في منطقتك" };
  }
  const open = ready.find((z) => z.accepting_orders && withinHours(z.hours, at));
  if (!open) {
    const z = ready[0];
    return { ok: false, code: "zone_closed", zone: z, reason: !z.accepting_orders ? "not_accepting" : "hours",
      message: !z.accepting_orders ? "استقبال الطلبات متوقف مؤقتاً في منطقتك"
        : at ? "هذا الموعد خارج أوقات العمل في منطقتك" : "الخدمة متوقفة الآن في منطقتك خارج أوقات العمل" };
  }
  return { ok: true, zone: open };
}

export async function assertCoverage(db: Db, lat: number, lng: number, at?: Date) {
  const c = await coverageAt(db, lat, lng, at);
  if (!c.ok) throw new AppError(422, c.code, c.message, { reason: c.reason });
  return c.zone;
}

/** The branch serving a place (null: the head office, or no zone). */
export async function branchAt(db: Db, lat: number, lng: number): Promise<number | null> {
  const z = (await zonesAt(db, lat, lng)).find((z) => z.kind === "service" && z.branch_id);
  return z?.branch_id ?? null;
}
