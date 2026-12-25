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
  // Setting OTPIQ_API_KEY is enough to switch to OTPIQ (it overrides SMS_PROVIDER=console from the demo blueprint).
  smsProvider: process.env.OTPIQ_API_KEY && (!process.env.SMS_PROVIDER || process.env.SMS_PROVIDER === "console")
    ? "otpiq" : env("SMS_PROVIDER", isProd ? "http" : "console"),
  otpiq: {
    apiKey: process.env.OTPIQ_API_KEY || "",
    // auto | whatsapp-sms | sms | whatsapp | telegram-sms | whatsapp-telegram-sms | telegram
    provider: process.env.OTPIQ_PROVIDER || "whatsapp-sms",
    senderId: process.env.OTPIQ_SENDER_ID || "",
  },
  // App Store / Play review account: this number always signs in with REVIEW_CODE and receives no message.
  reviewPhone: process.env.REVIEW_PHONE || "",
  reviewCode: process.env.REVIEW_CODE || "",
  smsHttpUrl: process.env.SMS_HTTP_URL || "",
  smsHttpToken: process.env.SMS_HTTP_TOKEN || "",
  // Without a trailing slash: links are built as `${url}/api/...`, and "//api" would miss the API routes.
  publicUrl: env("PUBLIC_URL", hostUrl || "http://localhost:5173").trim().replace(/\/+$/, ""),
  apiPublicUrl: env("API_PUBLIC_URL", hostUrl || "http://localhost:4000").trim().replace(/\/+$/, ""),
  corsOrigins: (process.env.CORS_ORIGINS || hostUrl || "http://localhost:5173").split(",").map((s) => s.trim()),
  uploadDir: env("UPLOAD_DIR", "./uploads"),
  placesUrl: process.env.PLACES_URL ?? "https://nominatim.openstreetmap.org",
  osrmUrl: process.env.OSRM_URL ?? "https://router.project-osrm.org",
  vapidPublic: process.env.VAPID_PUBLIC_KEY || "",
  vapidPrivate: process.env.VAPID_PRIVATE_KEY || "",
  vapidSubject: process.env.VAPID_SUBJECT || "mailto:ops@markar.iq",
  sandboxGatewaySecret: env("SANDBOX_GATEWAY_SECRET", isProd ? "disabled" : "dev-sandbox-secret"),
  // Al Qaseh card payment gateway. The defaults are its public test (UAT) environment.
  alqaseh: {
    clientId: (process.env.ALQASEH_CLIENT_ID || "").trim(),
    secret: (process.env.ALQASEH_CLIENT_SECRET || "").trim(),
    apiUrl: (process.env.ALQASEH_API_URL || "https://api-test.alqaseh.com/v1").trim().replace(/\/+$/, ""),
    payUrl: (process.env.ALQASEH_PAY_URL || "https://pay-test.alqaseh.com").trim().replace(/\/+$/, ""),
  },
  // Wayl payment links. WAYL_ENV=test makes test links (no real money).
  wayl: {
    apiKey: (process.env.WAYL_API_KEY || "").trim(),
    apiUrl: (process.env.WAYL_API_URL || "https://api.thewayl.com").trim().replace(/\/+$/, ""),
    env: (process.env.WAYL_ENV || "live").trim().toLowerCase() === "test" ? "test" : "live",
  },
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
if (config.reviewPhone && !/^\d{6}$/.test(config.reviewCode)) {
  throw new Error("REVIEW_CODE must be 6 digits when REVIEW_PHONE is set");
}
if (config.demoMode) console.warn("⚠ DEMO_MODE: login codes are returned on screen — do not use with real customers");
if (config.isProd) {
  // Settings that are harmless today but unsafe if something else changes: shown in the deploy log on every start.
  const risky = [
    config.jwtSecret.length < 32 && "JWT_SECRET shorter than 32 characters",
    config.otpSecret.length < 32 && "OTP_SECRET shorter than 32 characters",
    process.env.ALLOW_SANDBOX_GATEWAY === "true" && "ALLOW_SANDBOX_GATEWAY=true (test payments; delete it)",
    !!config.wayl.apiKey && config.wayl.env === "test" && "WAYL_ENV=test (Wayl test links move no real money; set live before customers pay)",
    config.otpDevEcho && "OTP_DEV_ECHO=true (set false)",
    config.demoMode && "DEMO_MODE=true (set false)",
  ].filter(Boolean);
  if (risky.length) console.warn(`⚠ SECURITY: risky production settings: ${risky.join(", ")}`);
}
