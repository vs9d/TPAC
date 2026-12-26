import { one, type Db, pool } from "../db/pool.js";
import { bad } from "../lib/errors.js";
import { getSettings, VEHICLE_FIELDS, type VehicleField } from "../lib/settings.js";

const LABEL: Record<VehicleField, string> = { make: "شركة السيارة", model: "موديل السيارة", year: "سنة الصنع", color: "لون السيارة", plate: "رقم اللوحة", nickname: "الاسم المختصر" };
const DEFAULT = Object.fromEntries(VEHICLE_FIELDS.map((k) => [k, { show: true, required: k === "make" || k === "model" }])) as Record<VehicleField, { show: boolean; required: boolean }>;

/** What the operator asks customers for when they add a car (Settings → «معلومات السيارة»). */
export async function vehicleFields(db: Db = pool) {
  return { ...DEFAULT, ...((await getSettings(db)).vehicle_fields ?? {}) };
}

/**
 * Applies the operator's rules to a car the customer saves: hidden fields are dropped, required ones must be filled
 * (on an edit, a value already saved counts). A car saved with neither make nor model is named after its category.
 */
export async function applyVehicleRules(b: Record<string, any>, current?: Record<string, any> | null, db: Db = pool) {
  const f = await vehicleFields(db);
  for (const k of VEHICLE_FIELDS) {
    if (!f[k].show) { delete b[k]; continue; }
    if (!f[k].required) continue;
    const v = b[k] !== undefined ? b[k] : current?.[k];
    if (v == null || String(v).trim() === "") throw bad("vehicle_field_required", `${LABEL[k]} مطلوب`);
  }
  if (!current) {
    b.make = String(b.make ?? "").trim();
    b.model = String(b.model ?? "").trim();
    if (!b.make && !b.model && b.vehicleTypeId) {
      const t = await one<{ name_ar: string }>("SELECT name_ar FROM vehicle_types WHERE id=$1", [b.vehicleTypeId], db);
      b.make = t?.name_ar ?? "";
    }
  }
  return b;
}
