import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { config } from "./config.js";
import { errorHandler } from "./lib/http.js";
import { adminRouter } from "./routes/admin.js";
import { captainRouter } from "./routes/captain.js";
import { customerRouter } from "./routes/customer.js";
import { paymentsRouter } from "./routes/payments.js";
import { publicRouter } from "./routes/public.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" },
    // Send only our origin to other sites (never paths or query strings): MapTiler checks it against the key's allowed origins.
    referrerPolicy: { policy: "strict-origin-when-cross-origin" } }));
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: "200kb" }));
  app.use(express.urlencoded({ extended: false, limit: "50kb" }));
  app.use("/api", rateLimit({ windowMs: 60_000, limit: config.isTest ? 100_000 : 600, standardHeaders: true, legacyHeaders: false }));

  app.use("/uploads/public", express.static(resolve(join(config.uploadDir, "public")), { maxAge: "7d" }));
  app.use("/api", publicRouter);
  app.use("/api/customer", customerRouter);
  app.use("/api/captain", captainRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/payments", paymentsRouter);

  // In production the API can serve the built web apps (customer at /, captain at /captain, admin at /admin).
  const web = resolve(process.env.WEB_DIST ?? "../web/dist");
  if (existsSync(web)) {
    app.use(express.static(web, { index: false, maxAge: "1h" }));
    for (const [prefix, file] of [["/captain", "captain.html"], ["/admin", "admin.html"], ["/", "index.html"]] as const) {
      app.get(new RegExp(`^${prefix === "/" ? "/(?!api/|uploads/)" : prefix}`), (_req, res) => res.sendFile(join(web, file)));
    }
  }
  app.use("/api", (_req, res) => res.status(404).json({ error: { code: "not_found", message: "المسار غير موجود" } }));
  app.use(errorHandler);
  return app;
}
