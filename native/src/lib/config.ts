import Constants from "expo-constants";

/** The website the app talks to (same server, same database). */
export const SITE_URL: string = String(Constants.expoConfig?.extra?.siteUrl ?? "https://thetpac.com").replace(/\/$/, "");

/** Product photos can be stored as site paths (/products/...). */
export function imageUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (/^(https?:|data:|file:|blob:)/.test(url)) return url;
  return `${SITE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}
