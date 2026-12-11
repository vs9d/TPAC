import pg from "pg";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://markar:markar@localhost:5432/markar_test";
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await c.end();
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = "test";
  const { migrate } = await import("../src/db/migrate.js");
  const { pool } = await import("../src/db/pool.js");
  await migrate(false);
  await pool.end();
}
