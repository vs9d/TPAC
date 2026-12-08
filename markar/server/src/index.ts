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

/**
 * Hosts without a shell (e.g. Render free): the super admin named by ADMIN_EMAIL is created at boot, and its
 * password is set from ADMIN_PASSWORD on every boot — so the password stored in the host's settings is the one
 * that works, and changing it there (which restarts the service) is how a forgotten password is reset.
 */
async function bootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase(), password = (process.env.ADMIN_PASSWORD ?? "").trim();
  if (!email || !password) return;
  if (password.length < 8) { console.error("ADMIN_PASSWORD must be at least 8 characters — admin not created/updated"); return; }
  const role = await one("SELECT id FROM admin_roles WHERE key='super_admin'");
  const a = await one(`INSERT INTO admins(name, email, password_hash, role_id) VALUES ($1, $2, $3, $4)
                       ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash, is_active=true RETURNING email`,
    [process.env.ADMIN_NAME || "مدير مركار", email, await hashPassword(password), role.id]);
  console.log(`Super admin ready: ${a.email} (password from ADMIN_PASSWORD)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
