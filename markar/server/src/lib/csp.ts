import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";

/** sha256 hashes of the small inline scripts in the built pages (splash setup), so CSP can allow exactly those and nothing else. */
function inlineScriptHashes(webDir: string) {
  const out = new Set<string>();
  for (const f of ["index.html", "captain.html", "admin.html"]) {
    const p = join(webDir, f);
    if (!existsSync(p)) continue;
    for (const m of readFileSync(p, "utf8").matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      out.add(`'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
    }
  }
  return [...out];
}

/**
 * Content-Security-Policy for every response: scripts only from this site (plus the hashed inline splash scripts),
 * no plugins, no framing by other sites, forms only to this site. Violations are reported to /api/csp-report.
 *
 * Inside the store apps (iOS WKWebView / Android WebView) the native bridge adds its own script to the page, so there the
 * policy is sent as Report-Only: it is logged, never enforced, and nothing in the apps can break. Browsers enforce it.
 */
export function contentSecurityPolicy(webDir: string) {
  const hashes = inlineScriptHashes(webDir);
  const base = [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    "report-uri /api/csp-report",
  ];
  return (req: Request, res: Response, next: NextFunction) => {
    const host = req.get("host") ?? "";
    // Socket.IO connects back to this host; listed explicitly for browsers whose 'self' does not cover ws:/wss:.
    const connect = `connect-src 'self' ${config.isProd ? "" : `ws://${host} `}wss://${host}`;
    const policy = [...base, connect, ...(config.isProd ? ["upgrade-insecure-requests"] : [])].join("; ");
    const ua = req.get("user-agent") ?? "";
    const nativeApp = /; wv\)/.test(ua) || (/\b(iPhone|iPad|iPod)\b/.test(ua) && !/Safari\//.test(ua));
    res.setHeader(nativeApp ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", policy);
    res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), interest-cohort=()");
    next();
  };
}
