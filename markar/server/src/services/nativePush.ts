import { connect, type ClientHttp2Session } from "node:http2";
import { createPrivateKey, sign } from "node:crypto";
import { q } from "../db/pool.js";
import { getSettings } from "../lib/settings.js";
import { BUILTIN_SOUNDS } from "./media.js";

/*
 * Native push for the store apps, so captains hear new orders even when the app is closed:
 *  - iPhone: Apple Push Notification service, token auth (APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID).
 *  - Android: Firebase Cloud Messaging HTTP v1 (FCM_SERVICE_ACCOUNT = the service-account JSON).
 * Both are optional: without keys nothing is sent and the apps still get live socket events and web push.
 */

const env = (k: string) => (process.env[k] ?? "").trim();
const pem = (s: string) => s.replace(/\\n/g, "\n");
const BUNDLES = { customer: env("APNS_BUNDLE_CUSTOMER") || "iq.mrcar.app", captain: env("APNS_BUNDLE_CAPTAIN") || "iq.mrcar.captain" };

export const apnsReady = () => !!(env("APNS_KEY") && env("APNS_KEY_ID") && env("APNS_TEAM_ID"));
export const fcmReady = () => !!env("FCM_SERVICE_ACCOUNT");

const b64u = (x: Buffer | string) => Buffer.from(x).toString("base64url");
function jwt(alg: "ES256" | "RS256", header: object, claims: object, keyPem: string) {
  const input = `${b64u(JSON.stringify({ alg, typ: "JWT", ...header }))}.${b64u(JSON.stringify(claims))}`;
  const key = createPrivateKey(pem(keyPem));
  const s = alg === "ES256" ? sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" }) : sign("sha256", Buffer.from(input), key);
  return `${input}.${b64u(s)}`;
}

// ------------------------------------------------------------------ APNs
let apnsToken: { v: string; at: number } | null = null;
let h2: ClientHttp2Session | null = null;
const apnsHost = () => env("APNS_HOST") || (env("APNS_SANDBOX") === "true" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");

function apnsAuth() {
  if (!apnsToken || Date.now() - apnsToken.at > 40 * 60_000) {
    apnsToken = { v: jwt("ES256", { kid: env("APNS_KEY_ID") }, { iss: env("APNS_TEAM_ID"), iat: Math.floor(Date.now() / 1000) }, env("APNS_KEY")), at: Date.now() };
  }
  return apnsToken.v;
}

function apnsSend(token: string, topic: string, body: object, urgent: boolean, pushType = "alert"): Promise<number> {
  return new Promise((resolve) => {
    if (!h2 || h2.closed || h2.destroyed) { h2 = connect(apnsHost()); h2.on("error", () => { h2 = null; }); }
    const req = h2.request({ ":method": "POST", ":path": `/3/device/${token}`, authorization: `bearer ${apnsAuth()}`,
      "apns-topic": topic, "apns-push-type": pushType, "apns-priority": urgent ? "10" : "5", "content-type": "application/json" });
    let status = 0;
    req.on("response", (h) => { status = Number(h[":status"]); });
    req.on("data", () => {});
    req.on("end", () => resolve(status));
    req.on("error", () => resolve(0));
    req.setTimeout(10_000, () => { req.close(); resolve(0); });
    req.end(JSON.stringify(body));
  });
}

/** A Live Activity push (update / end / push-to-start) to the customer app. Returns the APNs status (0 = network error). */
export function apnsLiveActivity(token: string, body: object, urgent: boolean) {
  return apnsSend(token, `${BUNDLES.customer}.push-type.liveactivity`, body, urgent, "liveactivity");
}

// ------------------------------------------------------------------- FCM
let fcmToken: { v: string; exp: number } | null = null;
async function fcmAuth() {
  const sa = JSON.parse(env("FCM_SERVICE_ACCOUNT"));
  if (!fcmToken || fcmToken.exp < Date.now() + 60_000) {
    const now = Math.floor(Date.now() / 1000);
    const assertion = jwt("RS256", {}, { iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }, sa.private_key);
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
    const j: any = await r.json();
    if (!j.access_token) throw new Error("fcm auth failed");
    fcmToken = { v: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  }
  return { token: fcmToken.v, project: sa.project_id as string };
}

// ---------------------------------------------------------------- sending
const URGENT = new Set(["offer", "pool", "booking_start", "assigned", "booking_new"]);

/** Which bundled tone a notification plays: new-order tone for offers, important tone for job changes. */
export async function toneFor(kind: string) {
  const s = (await getSettings()).sounds;
  if (!s?.enabled) return null;
  if (kind === "chat" || kind === "support") return "default"; // chat messages ring with the phone's usual notification sound
  const name = ["offer", "pool"].includes(kind) ? s.new_order : URGENT.has(kind) || kind.startsWith("order_") ? s.important : null;
  return name && (BUILTIN_SOUNDS as readonly string[]).includes(name) ? name : name ? "default" : null;
}

export async function sendNative(to: { type: string; id: string | null }, n: { title: string; body: string; kind: string; data?: Record<string, unknown> }) {
  if (!to.id || (!apnsReady() && !fcmReady())) return;
  const tokens = await q<{ id: number; token: string; platform: string; app: "customer" | "captain" }>(
    "SELECT id, token, platform, app FROM native_push_tokens WHERE subject_type=$1 AND subject_id=$2", [to.type, to.id]);
  if (!tokens.length) return;
  // Announcements play the phone's normal sound, so they show and sound like any app notification.
  const tone = (await toneFor(n.kind)) ?? (n.kind === "campaign" ? "default" : null);
  const urgent = URGENT.has(n.kind);
  const data = Object.fromEntries(Object.entries({ ...(n.data ?? {}), kind: n.kind }).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  await Promise.all(tokens.map(async (t) => {
    let gone = false;
    try {
      if (t.platform === "ios" && apnsReady()) {
        const status = await apnsSend(t.token, BUNDLES[t.app], {
          aps: { alert: { title: n.title, body: n.body }, ...(tone ? { sound: tone === "default" ? "default" : `${tone}.wav` } : {}),
            ...(urgent ? { "interruption-level": "time-sensitive" } : {}) }, ...data }, urgent);
        gone = status === 410 || status === 400;
      } else if (t.platform === "android" && fcmReady()) {
        const { token, project } = await fcmAuth();
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
          method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ message: { token: t.token, data, notification: { title: n.title, body: n.body },
            android: { priority: urgent ? "HIGH" : "NORMAL", notification: { channel_id: tone && tone !== "default" ? `mrcar_${tone}` : "mrcar_default",
              ...(tone && tone !== "default" ? { sound: tone } : {}) } } } }) });
        if (r.status === 404 || r.status === 400) gone = /UNREGISTERED|INVALID_ARGUMENT|NOT_FOUND/.test(await r.text());
      }
    } catch (e) { console.error("native push failed", (e as Error).message); }
    if (gone) await q("DELETE FROM native_push_tokens WHERE id=$1", [t.id]);
  }));
}
