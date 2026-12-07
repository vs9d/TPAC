import { Platform } from "react-native";
import Constants from "expo-constants";
import { SITE_URL } from "./config";

export class ApiError extends Error {
  constructor(public code: string, public status = 0) {
    super(code);
  }
}

let tokenSource: () => Promise<string | null> = async () => null;
/** session.ts tells the API client where the current access token comes from */
export const setTokenSource = (f: () => Promise<string | null>) => void (tokenSource = f);

const APP = `${Platform.OS}/${Constants.expoConfig?.version ?? "1"}`;

/**
 * Calls a website server function through /api/app/rpc, as the signed-in person.
 * Prices, stock, discounts, permissions and earnings are all worked out by the server.
 */
export function rpc<T = unknown>(fn: string, ...args: unknown[]): Promise<T> {
  return call<T>(fn, args, true);
}
/** Same, without the person's token (public data, and the app's own start-up settings). */
export function rpcPublic<T = unknown>(fn: string, ...args: unknown[]): Promise<T> {
  return call<T>(fn, args, false);
}

async function call<T>(fn: string, args: unknown[], withToken: boolean): Promise<T> {
  const token = withToken ? await tokenSource().catch(() => null) : null;
  let res: Response;
  try {
    res = await fetch(`${SITE_URL}/api/app/rpc`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-tpac-app": APP, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ fn, args }),
    });
  } catch {
    throw new ApiError("offline");
  }
  const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: T; error?: string } | null;
  if (!res.ok || !body?.ok) throw new ApiError(body?.error ?? "server_error", res.status);
  return body.data as T;
}

/** For website actions written for HTML forms: the server turns this into FormData. */
export const form = (fields: Record<string, unknown>) => ({ $form: fields });

/** Server actions answer {ok:false, error} instead of throwing: this turns that into an ApiError. */
export async function act<T extends { ok?: boolean; error?: string }>(fn: string, ...args: unknown[]): Promise<T> {
  const r = await rpc<T>(fn, ...args);
  if (r && typeof r === "object" && r.ok === false) throw new ApiError(r.error ?? "generic");
  return r;
}
