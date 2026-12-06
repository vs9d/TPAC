import "server-only";
import { createSign, createPrivateKey } from "node:crypto";
import { connect } from "node:http2";

/**
 * Notifications to the TPAC phone app (App Store / Google Play), next to the web push in ./push.ts.
 *
 *  iPhone  → Apple Push Notification service, signed with the APNs key (.p8) from the Apple developer account:
 *            APNS_KEY (the .p8 text, or base64 of it), APNS_KEY_ID, APPLE_TEAM_ID, APNS_BUNDLE_ID (com.thetpac.app),
 *            APNS_ENV = "development" only for a phone that runs a build from Xcode.
 *  Android → Firebase Cloud Messaging (HTTP v1), with a Firebase service account:
 *            FCM_SERVICE_ACCOUNT (the downloaded JSON, or base64 of it).
 *
 * Without these settings nothing is sent to the app (and nothing breaks).
 */

export interface NativeMessage { title: string; body: string; url?: string; tag?: string }
export type SendResult = "sent" | "gone" | "failed";

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const maybeB64 = (v: string) => (/^[A-Za-z0-9+/=\s]+$/.test(v.trim()) && !v.includes("-----") ? Buffer.from(v, "base64").toString("utf8") : v);

/** A signed JWT (ES256 for Apple, RS256 for Google). Exported for tests. */
export function signJwt(header: Record<string, unknown>, claims: Record<string, unknown>, pem: string): string {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const key = createPrivateKey(pem);
  const alg = header.alg;
  const signer = createSign("SHA256");
  signer.update(input);
  const sig = alg === "ES256" ? signer.sign({ key, dsaEncoding: "ieee-p1363" }) : signer.sign(key);
  return `${input}.${b64url(sig)}`;
}

/* ------------------------------- iPhone (APNs) ------------------------------- */

export function apnsConfig() {
  const raw = process.env.APNS_KEY;
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APPLE_TEAM_ID;
  if (!raw || !keyId || !teamId) return null;
  return {
    key: maybeB64(raw).replace(/\\n/g, "\n"), keyId, teamId,
    topic: process.env.APNS_BUNDLE_ID || "com.thetpac.app",
    host: process.env.APNS_ENV === "development" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com",
  };
}

let apnsJwt: { token: string; at: number } | null = null;
function apnsToken(c: NonNullable<ReturnType<typeof apnsConfig>>) {
  // Apple wants a fresh token at most every 60 minutes and at least every 20
  if (apnsJwt && Date.now() - apnsJwt.at < 40 * 60_000) return apnsJwt.token;
  const now = Math.floor(Date.now() / 1000);
  apnsJwt = { token: signJwt({ alg: "ES256", kid: c.keyId }, { iss: c.teamId, iat: now }, c.key), at: Date.now() };
  return apnsJwt.token;
}

/** The Apple payload (exported for tests). */
export function apnsPayload(m: NativeMessage) {
  return { aps: { alert: { title: m.title.slice(0, 120), body: m.body.slice(0, 300) }, sound: "default", ...(m.tag ? { "thread-id": m.tag } : {}) }, url: m.url };
}

async function sendApns(tokens: string[], m: NativeMessage): Promise<Map<string, SendResult>> {
  const out = new Map<string, SendResult>();
  const c = apnsConfig();
  if (!c || !tokens.length) return out;
  const session = connect(c.host);
  session.on("error", () => undefined);
  const body = JSON.stringify(apnsPayload(m));
  const auth = `bearer ${apnsToken(c)}`;
  try {
    await Promise.all(tokens.map((token) => new Promise<void>((resolve) => {
      const req = session.request({
        ":method": "POST", ":path": `/3/device/${token}`, authorization: auth,
        "apns-topic": c.topic, "apns-push-type": "alert", "apns-priority": "10", "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400),
        ...(m.tag ? { "apns-collapse-id": m.tag.slice(0, 64) } : {}), "content-type": "application/json",
      });
      let status = 0, text = "";
      const timer = setTimeout(() => { req.close(); out.set(token, "failed"); resolve(); }, 8000);
      req.on("response", (h) => { status = Number(h[":status"]); });
      req.on("data", (d) => { text += d; });
      req.on("end", () => {
        clearTimeout(timer);
        const reason = (() => { try { return (JSON.parse(text) as { reason?: string }).reason; } catch { return undefined; } })();
        out.set(token, status === 200 ? "sent" : status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" ? "gone" : "failed");
        if (status !== 200) console.error("apns", status, reason);
        resolve();
      });
      req.on("error", () => { clearTimeout(timer); out.set(token, "failed"); resolve(); });
      req.end(body);
    })));
  } finally {
    session.close();
  }
  return out;
}

/* ------------------------------- Android (FCM) ------------------------------- */

interface ServiceAccount { project_id: string; client_email: string; private_key: string }
export function fcmConfig(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(maybeB64(raw)) as ServiceAccount;
    return sa.project_id && sa.client_email && sa.private_key ? sa : null;
  } catch {
    console.error("FCM_SERVICE_ACCOUNT is not valid JSON");
    return null;
  }
}

let fcmAccess: { token: string; until: number } | null = null;
async function fcmAccessToken(sa: ServiceAccount): Promise<string> {
  if (fcmAccess && Date.now() < fcmAccess.until) return fcmAccess.token;
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt({ alg: "RS256", typ: "JWT" }, {
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }, sa.private_key);
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(8000),
  });
  const j = (await r.json()) as { access_token?: string; expires_in?: number };
  if (!r.ok || !j.access_token) throw new Error(`fcm auth ${r.status}`);
  fcmAccess = { token: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 300) * 1000 };
  return j.access_token;
}

/** The Firebase message (exported for tests). Data values must be strings. */
export function fcmMessage(token: string, m: NativeMessage) {
  return {
    message: {
      token,
      notification: { title: m.title.slice(0, 120), body: m.body.slice(0, 300) },
      data: { url: m.url ?? "", tag: m.tag ?? "" },
      android: { priority: "high", ttl: "86400s", notification: { channel_id: "orders", ...(m.tag ? { tag: m.tag } : {}), default_sound: true } },
    },
  };
}

async function sendFcm(tokens: string[], m: NativeMessage): Promise<Map<string, SendResult>> {
  const out = new Map<string, SendResult>();
  const sa = fcmConfig();
  if (!sa || !tokens.length) return out;
  let access: string;
  try {
    access = await fcmAccessToken(sa);
  } catch (e) {
    console.error(e);
    return out;
  }
  await Promise.all(tokens.map(async (token) => {
    try {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: "POST", headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
        body: JSON.stringify(fcmMessage(token, m)), signal: AbortSignal.timeout(8000),
      });
      if (r.ok) return void out.set(token, "sent");
      const j = (await r.json().catch(() => ({}))) as { error?: { status?: string; details?: { errorCode?: string }[] } };
      const code = j.error?.details?.find((d) => d.errorCode)?.errorCode ?? j.error?.status;
      out.set(token, r.status === 404 || code === "UNREGISTERED" || code === "INVALID_ARGUMENT" ? "gone" : "failed");
      if (r.status !== 404) console.error("fcm", r.status, code);
    } catch {
      out.set(token, "failed");
    }
  }));
  return out;
}

/** Sends one message per phone; returns what happened to each token. */
export async function sendNative(rows: { token: string; platform: "ios" | "android" }[], m: NativeMessage): Promise<Map<string, SendResult>> {
  const [ios, android] = await Promise.all([
    sendApns(rows.filter((r) => r.platform === "ios").map((r) => r.token), m),
    sendFcm(rows.filter((r) => r.platform === "android").map((r) => r.token), m),
  ]);
  return new Map([...ios, ...android]);
}

export const nativePushConfigured = () => ({ ios: !!apnsConfig(), android: !!fcmConfig() });
