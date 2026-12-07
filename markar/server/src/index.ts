import { createServer } from "node:http";
import { config } from "./config.js";
import { createApp } from "./app.js";
import { migrate } from "./db/migrate.js";
import { pool } from "./db/pool.js";
import { startJobs } from "./jobs.js";
import { startSocket } from "./realtime/socket.js";

async function main() {
  await migrate();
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

main().catch((e) => { console.error(e); process.exit(1); });
