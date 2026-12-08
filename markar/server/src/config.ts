import "node:process";

function env(name: string, fallback?: string): string {
  const v = process.env[name];
  if (v === undefined || v === "") {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required environment variable ${name}`);
  }
  return v;
}

const nodeEnv = process.env.NODE_ENV ?? "development";
// On Render the service's public https URL is provided; use it when PUBLIC_URL etc. are not set.
const hostUrl = process.env.RENDER_EXTERNAL_URL || "";
const isProd = nodeEnv === "production";

export const config = {
  nodeEnv,
  isProd,
  isTest: nodeEnv === "test",
  port: Number(env("PORT", "4000")),
  databaseUrl: env("DATABASE_URL", "postgres://markar:markar@localhost:5432/markar"),
  redisUrl: process.env.REDIS_URL || "",
  jwtSecret: env("JWT_SECRET", isProd ? undefined : "dev-only-jwt-secret-change-me"),
  otpSecret: env("OTP_SECRET", isProd ? undefined : "dev-only-otp-secret-change-me"),
  // Returns the OTP in the API response. Refused in production (see assert below).
  otpDevEcho: process.env.OTP_DEV_ECHO === "true",
  // Public demo deployments (no SMS provider yet): explicitly allows OTP echo even with NODE_ENV=production.
  demoMode: process.env.DEMO_MODE === "true",
  smsProvider: env("SMS_PROVIDER", isProd ? "http" : "console"),
  smsHttpUrl: process.env.SMS_HTTP_URL || "",
  smsHttpToken: process.env.SMS_HTTP_TOKEN || "",
  publicUrl: env("PUBLIC_URL", hostUrl || "http://localhost:5173"),
  apiPublicUrl: env("API_PUBLIC_URL", hostUrl || "http://localhost:4000"),
  corsOrigins: (process.env.CORS_ORIGINS || hostUrl || "http://localhost:5173").split(",").map((s) => s.trim()),
  uploadDir: env("UPLOAD_DIR", "./uploads"),
  osrmUrl: process.env.OSRM_URL ?? "https://router.project-osrm.org",
  vapidPublic: process.env.VAPID_PUBLIC_KEY || "",
  vapidPrivate: process.env.VAPID_PRIVATE_KEY || "",
  vapidSubject: process.env.VAPID_SUBJECT || "mailto:ops@markar.iq",
  sandboxGatewaySecret: env("SANDBOX_GATEWAY_SECRET", isProd ? "disabled" : "dev-sandbox-secret"),
  zaincash: {
    merchantId: process.env.ZAINCASH_MERCHANT_ID || "",
    secret: process.env.ZAINCASH_SECRET || "",
    msisdn: process.env.ZAINCASH_MSISDN || "",
    baseUrl: process.env.ZAINCASH_BASE_URL || "https://test.zaincash.iq",
  },
  accessTtlSec: 15 * 60,
  refreshTtlDays: 60,
  runJobs: process.env.RUN_JOBS !== "false",
  tz: "Asia/Baghdad",
};

if (config.isProd && config.otpDevEcho && !config.demoMode) {
  throw new Error("OTP_DEV_ECHO must never be enabled in production (set DEMO_MODE=true only for a public demo)");
}
if (config.demoMode) console.warn("⚠ DEMO_MODE: login codes are returned on screen — do not use with real customers");
