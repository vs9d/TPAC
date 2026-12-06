import { NextResponse } from "next/server";

/**
 * Android: thetpac.com links open in the TPAC app, and saved passwords are shared with it.
 * Needs ANDROID_CERT_SHA256 — the app-signing key's SHA-256 from Google Play Console → Test and release →
 * App integrity (several allowed, comma separated, e.g. the upload key too).
 */
export const dynamic = "force-static";
export const revalidate = 3600;

export function GET() {
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (!prints.length) return NextResponse.json([], { headers: { "cache-control": "public, max-age=600" } });
  return NextResponse.json([{
    relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
    target: { namespace: "android_app", package_name: process.env.APP_BUNDLE_ID?.trim() || "com.thetpac.app", sha256_cert_fingerprints: prints },
  }], { headers: { "cache-control": "public, max-age=3600" } });
}
