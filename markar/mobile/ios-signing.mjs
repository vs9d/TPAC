// Copied from the TPAC app's .github/scripts/ios-signing.mjs (same Apple account), with the profile prefix configurable.
// App Store signing for the iPhone cloud build, through the App Store Connect API (no Mac, no registered device).
// Creates an "Apple Distribution" certificate (key made here, never leaves the runner) and an App Store profile
// for the bundle id, then writes the .p12 and the profile for the build to use.
// Env: ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID, BUNDLE_ID, OUT_DIR, P12_PASS, RUN (build number), EXT_BUNDLE_ID (optional)
// Prints shell lines PROFILE_NAME='…' PROFILE_UUID='…' P12='…' to `source`
import { createPrivateKey, sign } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const env = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`missing ${k}`);
  return v;
};
const KEY = createPrivateKey(readFileSync(env("ASC_KEY_PATH"), "utf8"));
const OUT = env("OUT_DIR");
const BUNDLE = env("BUNDLE_ID");
const PASS = env("P12_PASS");
const RUN = process.env.RUN || String(Date.now());
const API = "https://api.appstoreconnect.apple.com/v1";
const PREFIX = process.env.PROFILE_PREFIX || "mrcar CI"; // only profiles with this prefix are replaced

const b64url = (b) => Buffer.from(b).toString("base64url");
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: env("ASC_KEY_ID"), typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: env("ASC_ISSUER_ID"), iat: now, exp: now + 1000, aud: "appstoreconnect-v1" }));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key: KEY, dsaEncoding: "ieee-p1363" });
  return `${head}.${body}.${b64url(sig)}`;
}
async function api(method, path, body) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${jwt()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const json = text ? JSON.parse(text) : {};
  if (!r.ok) {
    const err = new Error(`${method} ${path} → ${r.status}: ${(json.errors ?? []).map((e) => `${e.title} ${e.detail ?? ""}`).join("; ") || text}`);
    err.status = r.status;
    throw err;
  }
  return json;
}
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "inherit"] }).toString();
// macOS's own openssl (LibreSSL) makes .p12 files that `security import` reads
const OPENSSL = "/usr/bin/openssl";

mkdirSync(OUT, { recursive: true });

// 1. the App ID
const ids = await api("GET", `/bundleIds?filter[identifier]=${encodeURIComponent(BUNDLE)}&limit=200`);
let bundle = ids.data.find((b) => b.attributes.identifier === BUNDLE);
if (!bundle) {
  // not registered yet: register it (the App Store Connect app record itself still has to be made by hand)
  console.error(`Registering App ID ${BUNDLE}`);
  const name = (process.env.APP_NAME || BUNDLE).replace(/[^A-Za-z0-9 ]/g, "").trim() || BUNDLE.replace(/\./g, " ");
  bundle = (await api("POST", "/bundleIds", { data: { type: "bundleIds", attributes: { identifier: BUNDLE, name, platform: "IOS" } } })).data;
}

// 1b. push notifications on the App ID (so the profile carries aps-environment); the build adds the entitlement only if this worked
let push = false;
try {
  const caps = await api("GET", `/bundleIds/${bundle.id}/bundleIdCapabilities`);
  push = caps.data.some((c) => c.attributes.capabilityType === "PUSH_NOTIFICATIONS");
  if (!push) {
    await api("POST", "/bundleIdCapabilities", { data: { type: "bundleIdCapabilities", attributes: { capabilityType: "PUSH_NOTIFICATIONS" },
      relationships: { bundleId: { data: { type: "bundleIds", id: bundle.id } } } } });
    console.error(`Enabled push notifications on ${BUNDLE}`);
    push = true;
  }
} catch (e) { console.error(`Push capability not enabled (${e.message}); building without push`); }

// 2. a distribution certificate from a key made here
const keyPem = join(OUT, "dist.key");
const csrPem = join(OUT, "dist.csr");
sh(OPENSSL, ["req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPem, "-out", csrPem, "-subj", `/CN=${PREFIX}/O=mrcar/C=IQ`]);
const csr = readFileSync(csrPem, "utf8");
const certBody = { data: { type: "certificates", attributes: { certificateType: "DISTRIBUTION", csrContent: csr } } };
let cert;
try {
  cert = await api("POST", "/certificates", certBody);
} catch (e) {
  if (e.status !== 409) throw e;
  // the account allows only a few distribution certificates: free the oldest one and try again
  const list = await api("GET", "/certificates?filter[certificateType]=DISTRIBUTION&limit=200");
  const oldest = [...list.data].sort((a, b) => String(a.attributes.expirationDate).localeCompare(String(b.attributes.expirationDate)))[0];
  if (!oldest) throw e;
  console.error(`Certificate limit reached — revoking the oldest distribution certificate (${oldest.attributes.name}, expires ${oldest.attributes.expirationDate})`);
  await api("DELETE", `/certificates/${oldest.id}`);
  cert = await api("POST", "/certificates", certBody);
}
const certDer = join(OUT, "dist.cer");
const certPem = join(OUT, "dist.pem");
const p12 = join(OUT, "dist.p12");
writeFileSync(certDer, Buffer.from(cert.data.attributes.certificateContent, "base64"));
sh(OPENSSL, ["x509", "-inform", "DER", "-in", certDer, "-out", certPem]);
sh(OPENSSL, ["pkcs12", "-export", "-inkey", keyPem, "-in", certPem, "-out", p12, "-passout", `pass:${PASS}`, "-name", PREFIX]);

// 3. an App Store profile for that certificate (older CI profiles removed first)
const old = await api("GET", `/profiles?filter[name]=${encodeURIComponent(PREFIX)}&limit=200`);
for (const p of old.data.filter((p) => p.attributes.name.startsWith(PREFIX))) await api("DELETE", `/profiles/${p.id}`).catch(() => {});
const name = `${PREFIX} ${RUN}`;
const prof = await api("POST", "/profiles", {
  data: {
    type: "profiles",
    attributes: { name, profileType: "IOS_APP_STORE" },
    relationships: {
      bundleId: { data: { type: "bundleIds", id: bundle.id } },
      certificates: { data: [{ type: "certificates", id: cert.data.id }] },
    },
  },
});
const uuid = prof.data.attributes.uuid;
function install(p) {
  const content = Buffer.from(p.data.attributes.profileContent, "base64");
  for (const dir of [join(homedir(), "Library/MobileDevice/Provisioning Profiles"), join(homedir(), "Library/Developer/Xcode/UserData/Provisioning Profiles")]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${p.data.attributes.uuid}.mobileprovision`), content);
  }
}
install(prof);

// 4. optional: an App Store profile for an app extension (e.g. the Live Activity widget), same certificate
let extName = "";
const EXT = process.env.EXT_BUNDLE_ID || "";
if (EXT) {
  const extIds = await api("GET", `/bundleIds?filter[identifier]=${encodeURIComponent(EXT)}&limit=200`);
  let extBundle = extIds.data.find((b) => b.attributes.identifier === EXT);
  if (!extBundle) {
    console.error(`Registering App ID ${EXT}`);
    extBundle = (await api("POST", "/bundleIds", { data: { type: "bundleIds", attributes: { identifier: EXT, name: EXT.replace(/\./g, " "), platform: "IOS" } } })).data;
  }
  extName = `${PREFIX} ${RUN} ext`;
  install(await api("POST", "/profiles", {
    data: {
      type: "profiles",
      attributes: { name: extName, profileType: "IOS_APP_STORE" },
      relationships: {
        bundleId: { data: { type: "bundleIds", id: extBundle.id } },
        certificates: { data: [{ type: "certificates", id: cert.data.id }] },
      },
    },
  }));
}

const q = (v) => `'${String(v).replace(/'/g, "'\\''")}'`; // shell-quoted, for `source`
console.log(`PROFILE_NAME=${q(name)}`);
console.log(`PROFILE_UUID=${q(uuid)}`);
console.log(`P12=${q(p12)}`);
console.log(`PUSH=${push ? 1 : 0}`);
console.log(`EXT_PROFILE_NAME=${q(extName)}`);
