import type { Request } from "express";
import { q, type Db } from "../db/pool.js";

export async function audit(db: Db, req: Request, action: string, entity: string, entityId: string | number | null,
  before?: unknown, after?: unknown, reason?: string | null) {
  await q(`INSERT INTO audit_log(admin_id, action, entity, entity_id, before, after, reason, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [req.auth?.id ?? null, action, entity, entityId === null ? null : String(entityId),
      before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after), reason ?? null, req.ip ?? null], db);
}
