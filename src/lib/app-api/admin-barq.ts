import "server-only";
import { getSession, isStaffRole } from "@/lib/auth";
import { barqExport } from "@/lib/data/barq-export";

/** The Al-Barq Excel sheet for the app (base64, the app saves it and opens the share sheet). Staff only. */
export async function adminBarqExport(params: unknown) {
  const s = await getSession();
  if (!s || !isStaffRole(s.profile?.role)) return null;
  const p = (params && typeof params === "object" ? params : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.length <= 200 ? v : undefined);
  const ids = Array.isArray(p.ids) ? p.ids.filter((x): x is string => typeof x === "string") : undefined;
  const { name, count, bytes } = await barqExport({ status: str(p.status), ids, q: str(p.q), source: str(p.source) });
  return { name, count, base64: Buffer.from(bytes).toString("base64") };
}
