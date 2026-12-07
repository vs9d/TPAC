import { describe, it, expect, afterEach } from "vitest";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { apnsConfig, apnsPayload, fcmConfig, fcmMessage, signJwt } from "@/lib/notifications/native-push";
import { appPath } from "@/components/pwa/native-app";
import { isAppUserAgent } from "@/lib/native-app";

const part = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split(".")[i]!, "base64url").toString());
const verify = (jwt: string, pub: string, opts: object = {}) => {
  const [h, c, s] = jwt.split(".");
  const v = createVerify("SHA256");
  v.update(`${h}.${c}`);
  return v.verify({ key: pub, ...opts }, Buffer.from(s!, "base64url"));
};

describe("app notifications: signed tokens", () => {
  it("signs Apple's ES256 token (64-byte raw signature)", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwt = signJwt({ alg: "ES256", kid: "ABC123" }, { iss: "TEAM", iat: 1 }, privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    expect(part(jwt, 0)).toEqual({ alg: "ES256", kid: "ABC123" });
    expect(part(jwt, 1)).toEqual({ iss: "TEAM", iat: 1 });
    expect(Buffer.from(jwt.split(".")[2]!, "base64url").length).toBe(64);
    expect(verify(jwt, publicKey.export({ type: "spki", format: "pem" }).toString(), { dsaEncoding: "ieee-p1363" })).toBe(true);
  });
  it("signs Google's RS256 token", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwt = signJwt({ alg: "RS256", typ: "JWT" }, { iss: "x@y.iam.gserviceaccount.com" }, privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    expect(verify(jwt, publicKey.export({ type: "spki", format: "pem" }).toString())).toBe(true);
  });
});

describe("app notifications: messages", () => {
  const m = { title: "طلبك انشحن 🚚", body: "TP1234 بالطريق", url: "/ar/track?order=TP1234", tag: "order-TP1234" };
  it("Apple payload carries the page to open", () => {
    expect(apnsPayload(m)).toEqual({ aps: { alert: { title: m.title, body: m.body }, sound: "default", "thread-id": m.tag }, url: m.url });
  });
  it("Firebase message uses the orders channel and string data", () => {
    const f = fcmMessage("tok", m).message;
    expect(f.token).toBe("tok");
    expect(f.data).toEqual({ url: m.url, tag: m.tag });
    expect(f.android.notification.channel_id).toBe("orders");
    expect(fcmMessage("tok", { title: "x", body: "" }).message.data).toEqual({ url: "", tag: "" });
  });
});

describe("app notifications: settings", () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it("is off until the keys are set", () => {
    delete process.env.APNS_KEY; delete process.env.FCM_SERVICE_ACCOUNT;
    expect(apnsConfig()).toBeNull();
    expect(fcmConfig()).toBeNull();
  });
  it("reads the keys as text or base64", () => {
    const sa = { project_id: "tpac", client_email: "a@b.c", private_key: "-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----\n" };
    process.env.FCM_SERVICE_ACCOUNT = Buffer.from(JSON.stringify(sa)).toString("base64");
    expect(fcmConfig()?.project_id).toBe("tpac");
    process.env.FCM_SERVICE_ACCOUNT = JSON.stringify(sa);
    expect(fcmConfig()?.client_email).toBe("a@b.c");
    process.env.APNS_KEY = Buffer.from("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----").toString("base64");
    process.env.APNS_KEY_ID = "K1"; process.env.APPLE_TEAM_ID = "T1";
    const c = apnsConfig()!;
    expect(c.key.startsWith("-----BEGIN PRIVATE KEY-----")).toBe(true);
    expect([c.topic, c.host]).toEqual(["com.thetpac.app", "https://api.push.apple.com"]);
  });
});

describe("inside the app", () => {
  it("opens only TPAC's own links on a page in the app", () => {
    expect(appPath("https://thetpac.com/ar/product/x?y=1#z")).toBe("/ar/product/x?y=1#z");
    expect(appPath("https://www.thetpac.com/ar")).toBe("/ar");
    expect(appPath("/ar/account/orders")).toBe("/ar/account/orders");
    expect(appPath("https://evil.com/ar")).toBeNull();
    expect(appPath("https://thetpac.com.evil.com/x")).toBeNull();
    expect(appPath("//evil.com/x")).toBeNull();
    expect(appPath(undefined)).toBeNull();
    expect(appPath("tpac://open/ar/shop?c=hoodies")).toBe("/ar/shop?c=hoodies");
    expect(appPath("tpac://open")).toBe("/");
    expect(appPath("tpac://open//evil.com")).toBe("/");
    expect(appPath("tpac://other/x")).toBeNull();
  });
  it("knows the app's user agent", () => {
    expect(isAppUserAgent("Mozilla/5.0 (iPhone) AppleWebKit Mobile/15E148 TPACApp/1")).toBe(true);
    expect(isAppUserAgent("Mozilla/5.0 Safari")).toBe(false);
  });
});
