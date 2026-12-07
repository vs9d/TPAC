import { create } from "zustand";
import { rpc, setTokenSource, ApiError } from "./api";
import { getSupabase } from "./supabase";
import { kv } from "./storage";

export interface Me {
  id: string;
  email: string | null;
  profile: { full_name: string | null; phone: string | null; email: string | null; preferred_locale: "ar" | "en"; marketing_opt_in: boolean } | null;
  role: "customer" | "staff" | "admin";
  isStaff: boolean;
  creator: { status: "pending" | "approved" | "rejected" | "suspended"; username: string; display_name: string; avatar_url: string | null } | null;
  unread: number;
}

type Tokens = { access_token: string; refresh_token: string };

interface SessionState {
  status: "loading" | "guest" | "signed_in";
  me: Me | null;
  init: () => Promise<void>;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUp: (input: Record<string, string>) => Promise<{ ok: boolean; error?: string; fields?: Record<string, string>; confirm?: boolean }>;
  signOut: () => Promise<void>;
}

const ME = "tpac:me";

setTokenSource(async () => {
  const sb = await getSupabase();
  const { data } = (await sb?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.access_token ?? null;
});

async function adopt(tokens: Tokens) {
  const sb = await getSupabase();
  if (!sb) throw new ApiError("offline");
  const { error } = await sb.auth.setSession(tokens);
  if (error) throw new ApiError("session_failed");
}

/** The signed-in person (same accounts as thetpac.com). */
export const useSession = create<SessionState>()((set, get) => ({
  status: "loading",
  me: null,
  init: async () => {
    // show the last known account at once (offline too), then confirm with the server
    const cached = await kv.get<Me>(ME);
    const sb = await getSupabase();
    const { data } = (await sb?.auth.getSession()) ?? { data: { session: null } };
    if (!data.session) {
      set({ status: "guest", me: null });
      return;
    }
    set({ status: "signed_in", me: cached });
    sb?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") set({ status: "guest", me: null });
    });
    await get().refresh();
  },
  refresh: async () => {
    try {
      const me = await rpc<Me | null>("app.me");
      if (!me) {
        // the token was revoked or the account deleted
        const sb = await getSupabase();
        await sb?.auth.signOut({ scope: "local" }).catch(() => undefined);
        await kv.remove(ME);
        set({ status: "guest", me: null });
        return;
      }
      void kv.set(ME, me);
      set({ status: "signed_in", me });
    } catch {
      /* offline: keep what we have */
    }
  },
  signIn: async (email, password) => {
    try {
      const r = await rpc<{ ok: boolean; error?: string; session?: Tokens }>("app.auth.signIn", { email, password });
      if (!r.ok || !r.session) return { ok: false, error: r.error ?? "invalid_credentials" };
      await adopt(r.session);
      set({ status: "signed_in" });
      await get().refresh();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.code : "generic" };
    }
  },
  signUp: async (input) => {
    try {
      const r = await rpc<{ ok: boolean; error?: string; fields?: Record<string, string>; session?: Tokens | null }>("app.auth.signUp", input);
      if (!r.ok) return { ok: false, error: r.error, fields: r.fields };
      if (!r.session) return { ok: true, confirm: true };
      await adopt(r.session);
      set({ status: "signed_in" });
      await get().refresh();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.code : "generic" };
    }
  },
  signOut: async () => {
    // this phone stops getting the account's notifications (while the session can still say whose token it is)
    const push = await import("./push");
    const token = await push.savedPushToken();
    if (token) await rpc("push.deleteAppPushToken", token).catch(() => undefined);
    await push.forgetPushToken();
    const sb = await getSupabase();
    await sb?.auth.signOut({ scope: "local" }).catch(() => undefined);
    await kv.remove(ME);
    set({ status: "guest", me: null });
    // nothing of the account stays on the phone: cached orders, addresses, club, favourites
    const [{ queryClient }, { useWishlist }] = await Promise.all([import("./query"), import("./wishlist")]);
    queryClient.clear();
    useWishlist.setState({ ids: [] });
  },
}));
