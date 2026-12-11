import pg from "pg";
import { config } from "../config.js";

// BIGINT (int8) and NUMERIC come back as strings by default; amounts here are IQD and fit in a JS number.
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: Number(process.env.PG_POOL_MAX || 20) });
// An idle connection dropped by the database (restart, maintenance, failover) must not crash the process:
// the pool discards it and opens a new one on the next query.
pool.on("error", (e) => console.error("postgres idle client error:", e.message));

export type Db = pg.Pool | pg.PoolClient;

export async function q<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  const r = await db.query(text, params as any[]);
  return r.rows as T[];
}

export async function one<T = any>(text: string, params: unknown[] = [], db: Db = pool): Promise<T | null> {
  const rows = await q<T>(text, params, db);
  return rows[0] ?? null;
}

/** Runs fn in a transaction, retrying on serialization failures / deadlocks. */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>, retries = 3): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const out = await fn(c);
      await c.query("COMMIT");
      return out;
    } catch (e: any) {
      await c.query("ROLLBACK").catch(() => {});
      if ((e?.code === "40001" || e?.code === "40P01") && attempt < retries) continue;
      throw e;
    } finally {
      c.release();
    }
  }
}
