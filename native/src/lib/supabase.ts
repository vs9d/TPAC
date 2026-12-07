import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { rpcPublic } from "./api";
import { kv, secureStorage } from "./storage";

/**
 * The same Supabase project as the website. The session (tokens) is kept in the Keychain / Keystore.
 * Personal data is read under Row Level Security, exactly like the website's own pages.
 */
let client: SupabaseClient | null = null;
let pending: Promise<SupabaseClient | null> | null = null;
const CFG = "tpac:supabase-config";

type Cfg = { supabaseUrl: string; supabaseAnonKey: string };

function make(cfg: Cfg) {
  const c = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { storage: secureStorage, storageKey: "tpac-auth", autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });
  if (Platform.OS !== "web") {
    // refresh tokens only while the app is open
    AppState.addEventListener("change", (s) => (s === "active" ? c.auth.startAutoRefresh() : c.auth.stopAutoRefresh()));
  }
  return c;
}

/** The client, once its (public) settings are known: cached for offline starts, refreshed from the server. */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (client) return Promise.resolve(client);
  pending ??= (async () => {
    const cached = await kv.get<Cfg>(CFG);
    const fresh = rpcPublic<Cfg>("app.config").then((cfg) => {
      if (cfg?.supabaseUrl) void kv.set(CFG, cfg);
      return cfg;
    });
    const cfg = cached?.supabaseUrl ? cached : await fresh.catch(() => null);
    if (cached) fresh.catch(() => undefined);
    if (!cfg?.supabaseUrl) {
      pending = null;
      return null;
    }
    client = make(cfg);
    return client;
  })();
  return pending;
}
