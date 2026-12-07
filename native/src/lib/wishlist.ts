import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { rpc } from "./api";
import { getSupabase } from "./supabase";
import { useSession } from "./session";

/**
 * Wishlist: kept on the phone for guests; for a signed-in person it is the account's favourites
 * (the same list as thetpac.com → My account → Favourites).
 */
interface WishState {
  ids: string[];
  has: (id: string) => boolean;
  toggle: (id: string) => Promise<boolean>;
  pull: () => Promise<void>;
}

export const useWishlist = create<WishState>()(
  persist(
    (set, get) => ({
      ids: [],
      has: (id) => get().ids.includes(id),
      toggle: async (id) => {
        const on = !get().ids.includes(id);
        set((s) => ({ ids: on ? [id, ...s.ids] : s.ids.filter((x) => x !== id) }));
        if (useSession.getState().status === "signed_in") {
          try {
            const r = await rpc<{ ok: boolean; favorite?: boolean }>("forms.toggleFavorite", id);
            if (r.ok && r.favorite !== on) set((s) => ({ ids: r.favorite ? [id, ...s.ids.filter((x) => x !== id)] : s.ids.filter((x) => x !== id) }));
          } catch {
            /* offline: the phone keeps it and the next pull settles it */
          }
        }
        return on;
      },
      // after signing in: favourites saved on the phone go to the account, then the account's list wins
      pull: async () => {
        const sb = await getSupabase();
        const me = useSession.getState().me;
        if (!sb || !me) return;
        const { data, error } = await sb.from("favorites").select("product_id, created_at").eq("user_id", me.id).order("created_at", { ascending: false });
        if (error) return;
        const server = (data ?? []).map((r) => r.product_id as string);
        const localOnly = get().ids.filter((x) => !server.includes(x));
        for (const id of localOnly) await rpc("forms.toggleFavorite", id).catch(() => undefined);
        set({ ids: [...localOnly, ...server] });
      },
    }),
    { name: "tpac-wishlist", storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ ids: s.ids }) },
  ),
);
