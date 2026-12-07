import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { SITE_URL } from "./config";

/** Screens of the app use the same paths as thetpac.com (without /ar or /en). */
const KNOWN = [
  /^\/$/, /^\/shop/, /^\/product\/[^/]+$/, /^\/collections(\/[^/]+)?$/, /^\/design/, /^\/cart$/, /^\/checkout(\/success)?/, /^\/track/,
  /^\/account(\/.*)?$/, /^\/creators(\/(top|designs|join))?$/, /^\/creator\/[^/]+$/, /^\/creator-studio(\/.*)?$/, /^\/bulk$/, /^\/portfolio(\/[^/]+)?$/,
  /^\/group(\/.*)?$/, /^\/community(\/new)?$/, /^\/club$/, /^\/reviews$/, /^\/contact$/, /^\/pages\/[^/]+$/, /^\/size-finder$/, /^\/couples$/,
  /^\/admin(\/.*)?$/, /^\/wishlist$/, /^\/search$/,
];
const SITE_HOST = /(^|\.)thetpac\.com$/i;

/** A link from the website, a banner, a notification or tpac://open/... → the app path, or null for outside links. */
export function appPath(link: string | null | undefined): string | null {
  if (!link) return null;
  let path = link.trim();
  const own = /^tpac:\/\/(?:open)?(\/[^\s]*)?$/i.exec(path);
  if (own) path = own[1] || "/";
  else if (/^https?:\/\//i.test(path)) {
    try {
      const u = new URL(path);
      if (!SITE_HOST.test(u.hostname) && u.origin !== SITE_URL) return null;
      path = `${u.pathname}${u.search}`;
    } catch {
      return null;
    }
  } else if (!path.startsWith("/")) path = `/${path}`;
  path = path.replace(/^\/(ar|en)(?=\/|$|\?)/, "") || "/";
  const bare = path.split("?")[0].replace(/\/$/, "") || "/";
  if (bare === "/account/favorites") return "/wishlist";
  return KNOWN.some((r) => r.test(bare)) ? path : null;
}

/** Opens any link: our screens inside the app, everything else in the in-app browser. */
export function openLink(link: string | null | undefined, fallback = "/shop") {
  const p = appPath(link ?? fallback) ?? (link ? null : fallback);
  if (p) return router.push(p as never);
  if (link) void WebBrowser.openBrowserAsync(link).catch(() => undefined);
}
