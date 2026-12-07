import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { appRequest } from "@/lib/app-api/context";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env";

/**
 * Supabase client bound to the visitor's session cookies. All queries run
 * with the visitor's privileges and are subject to Row Level Security.
 */
export async function createClient(): Promise<CookieClient> {
  // the TPAC phone app: the person's own token, never cookies
  const app = appRequest();
  if (app) {
    return createPlainClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: app.token ? { Authorization: `Bearer ${app.token}` } : {} },
    }) as unknown as CookieClient;
  }
  return cookieClient();
}

type CookieClient = Awaited<ReturnType<typeof cookieClient>>;

async function cookieClient() {
  const cookieStore = await cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are refreshed by the proxy instead.
        }
      },
    },
  });
}
