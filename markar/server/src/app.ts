import cors from "cors";
import express from "express";
import helmet from "helmet";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { config } from "./config.js";
import { errorHandler } from "./lib/http.js";
import { contentSecurityPolicy } from "./lib/csp.js";
import { logSecurity } from "./services/security.js";
import { adminRouter } from "./routes/admin.js";
import { captainRouter } from "./routes/captain.js";
import { customerRouter } from "./routes/customer.js";
import { telegramRouter } from "./services/telegramReplies.js";
import { paymentsRouter } from "./routes/payments.js";
import { publicRouter } from "./routes/public.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" },
    // Send only our origin to other sites (never paths or query strings): MapTiler checks it against the key's allowed origins.
    referrerPolicy: { policy: "strict-origin-when-cross-origin" } }));
  const web = resolve(process.env.WEB_DIST ?? "../web/dist");
  app.use(contentSecurityPolicy(web));
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  // Browsers post CSP violation reports here (logged to the security log, at most 30 per IP every 15 minutes).
  app.post("/api/csp-report", express.json({ type: ["application/csp-report", "application/reports+json", "application/json"], limit: "20kb" }), (req, res) => {
    const r = (Array.isArray(req.body) ? req.body[0]?.body : req.body?.["csp-report"]) ?? {};
    void logSecurity("csp_violation", req, null, { directive: String(r["violated-directive"] ?? r.effectiveDirective ?? "").slice(0, 80),
      blocked: String(r["blocked-uri"] ?? r.blockedURL ?? "").slice(0, 160), page: String(r["document-uri"] ?? r.documentURL ?? "").slice(0, 160) }, 30);
    res.status(204).end();
  });
  app.use(express.json({ limit: "200kb" }));
  app.use(express.urlencoded({ extended: false, limit: "50kb" }));
  // Counted per signed-in account, not per address: in Iraq a whole mobile carrier's customers share a few
  // addresses, so a per-address limit would block them together. A token only counts as an account when its
  // signature is ours (an expired one still names its owner); anything else, and signed-out traffic such as
  // login codes, is counted per address.
  app.use("/api", rateLimit({ windowMs: 60_000, limit: config.isTest ? 100_000 : 600, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => {
      const h = req.headers.authorization;
      if (h?.startsWith("Bearer ")) {
        try {
          const t = jwt.verify(h.slice(7), config.jwtSecret, { algorithms: ["HS256"], ignoreExpiration: true }) as jwt.JwtPayload;
          if (t?.sub && t.typ) return `acct:${t.typ}:${t.sub}`;
        } catch { /* not ours: per address */ }
      }
      return `ip:${ipKeyGenerator(req.ip ?? "")}`;
    },
    handler: (req, res) => { void logSecurity("rate_limited", req, null, { limiter: "api" });
      res.status(429).json({ error: { code: "rate_limited", message: "طلبات كثيرة، حاول بعد قليل" } }); } }));

  app.use("/uploads/public", express.static(resolve(join(config.uploadDir, "public")), { maxAge: "7d" }));
  app.use("/api", publicRouter);
  app.use("/api/customer", customerRouter);
  app.use("/api/captain", captainRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/telegram", telegramRouter);

  // In production the API can serve the built web apps (customer at /, captain at /captain, admin at /admin).
  if (existsSync(web)) {
    app.use(express.static(web, { index: false, maxAge: "1h" }));
    // Paths that look like files (/.env, /.git/config, /backup.sql, /app.js.map) get a plain 404, never the app page.
    const looksLikeFile = /(^|\/)\.|\.[a-z0-9]{1,8}$/i;
    for (const [prefix, file] of [["/captain", "captain.html"], ["/admin", "admin.html"], ["/", "index.html"]] as const) {
      app.get(new RegExp(`^${prefix === "/" ? "/(?!api/|uploads/)" : prefix}`), (req, res) => (looksLikeFile.test(req.path)
        ? res.status(404).type("text/plain").send("Not found") : res.sendFile(join(web, file))));
    }
  }
  app.use("/api", (_req, res) => res.status(404).json({ error: { code: "not_found", message: "المسار غير موجود" } }));
  app.use(errorHandler);
  return app;
}
