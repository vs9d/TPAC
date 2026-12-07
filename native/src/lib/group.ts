import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { GroupTemplate } from "@site/group-template";
import { SITE_URL } from "@/lib/config";
import type { PrintLocation } from "@/lib/studio/model";

export interface GroupOrder {
  id: string; code: string; title: string; organizer_name: string; organizer_phone: string; product_type: string;
  idea: string | null; allow_names: boolean; deadline: string | null; status: "open" | "closed" | "submitted";
  product: { name_ar: string; name_en: string; slug: string; image: string | null; sizes: string[] } | null; closed: boolean;
  garment: string | null; color_id: string | null; template: GroupTemplate;
}
export interface GroupMember { id: string; name: string; size_code: string; quantity: number; print_name: string | null; note: string | null; created_at: string; artwork_id: string | null; artwork_ids: string[] | null }
export interface GroupManage { group: GroupOrder; members: GroupMember[]; request_number: string | null; previews: Record<string, { front: string; back: string | null }>; memberArt: Record<string, string> }

/** Sizes members can pick (BULK_SIZES on the website). */
export const GROUP_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL"];
export const GARMENT_LABEL: Record<string, [string, string]> = { hoodie: ["هودي", "Hoodie"], tshirt: ["تيشيرت", "T-shirt"], oversized: ["تيشيرت أوفرسايز", "Oversized tee"], sweatshirt: ["سويتشيرت", "Sweatshirt"] };
export const NAME_COLORS = ["#FFFFFF", "#111111", "#E3963C", "#376352", "#C8102E"];
export const groupLink = (code: string, locale: string) => `${SITE_URL}/${locale}/group/${code}`;
/** The organiser's fixed artwork, served to everyone who has the group's code. */
export const fixedUrls = (g: Pick<GroupOrder, "code" | "template">): Partial<Record<PrintLocation, string>> =>
  Object.fromEntries(Object.entries(g.template.fixed ?? {}).filter(([, v]) => v).map(([k, v]) => [k, `${SITE_URL}/api/art/${v}?group=${g.code}`]));

/** Groups this phone organised: their secret manage token stays here so the organiser can come back. */
interface Mine { list: { token: string; code: string; title: string; at: string }[]; add: (x: { token: string; code: string; title: string }) => void; remove: (token: string) => void }
export const useMyGroups = create<Mine>()(persist((set) => ({
  list: [],
  add: (x) => set((s) => ({ list: [{ ...x, at: new Date().toISOString() }, ...s.list.filter((y) => y.token !== x.token)].slice(0, 30) })),
  remove: (token) => set((s) => ({ list: s.list.filter((y) => y.token !== token) })),
}), { name: "tpac-groups", storage: createJSONStorage(() => AsyncStorage) }));
