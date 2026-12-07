import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * A request from the TPAC phone app. While it runs, `createClient()` and `getSession()` use the app's
 * Supabase token (Authorization: Bearer …) instead of the browser's cookies, so every existing server
 * function runs with that person's permissions and the same Row Level Security as on the website.
 * Cookies are never read in this mode (no cross-site request can borrow a browser session).
 */
interface AppRequest { token: string | null; platform: string | null }
const store = new AsyncLocalStorage<AppRequest>();

export function runAsApp<T>(req: AppRequest, fn: () => Promise<T>): Promise<T> {
  return store.run(req, fn);
}
export function appRequest(): AppRequest | undefined {
  return store.getStore();
}
