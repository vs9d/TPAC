import { appPath } from "@/lib/links";

/**
 * Links that open the app from outside (thetpac.com links, tpac://, notifications): the same paths as the
 * website, without /ar or /en. Anything the app has no screen for goes to the home screen.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return appPath(path) ?? "/";
  } catch {
    return "/";
  }
}
