import { createServer } from "node:http";
import { config } from "./config.js";
import { createApp } from "./app.js";
import { migrate } from "./db/migrate.js";
import { one, pool } from "./db/pool.js";
import { hashPassword } from "./lib/crypto.js";
import { startJobs } from "./jobs.js";
import { startSocket } from "./realtime/socket.js";

async function main() {
  await migrate();
  await bootstrapAdmin();
  const app = createApp();
  const http = createServer(app);
  const io = await startSocket(http);
  const stopJobs = config.runJobs ? startJobs() : async () => {};
  http.listen(config.port, () => console.log(`Markar API listening on :${config.port} (${config.nodeEnv})`));
  const shutdown = async () => {
    await stopJobs();
    io.close();
    http.close();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

/** Hosts without a shell (e.g. Render free): create the first super admin from ADMIN_EMAIL / ADMIN_PASSWORD once. Never overwrites an existing admin. */
async function bootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase(), password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !password) return;
  if (password.length < 10) { console.warn("ADMIN_PASSWORD must be at least 10 characters — admin not created"); return; }
  const role = await one("SELECT id FROM admin_roles WHERE key='super_admin'");
  const a = await one(`INSERT INTO admins(name, email, password_hash, role_id) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING email`,
    [process.env.ADMIN_NAME || "مدير مركار", email, await hashPassword(password), role.id]);
  if (a) console.log(`Super admin created: ${a.email}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
