import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Same cart lines as the website (src/components/cart/store.ts), so the account cart syncs both ways. */
export type OptionValues = Record<string, string>;
export interface CartSnapshot {
  name_ar: string;
  name_en: string;
  image?: string | null;
  size?: string;
  color_hex?: string;
  color_name_ar?: string;
  color_name_en?: string;
  unit_price?: number;
  slug?: string;
  print_locations?: string[];
  extras?: string;
}
export interface CartLine {
  variant_id?: string;
  custom_design_id?: string;
  quantity: number;
  options?: OptionValues;
  snapshot?: CartSnapshot;
}

const valuesKey = (o?: OptionValues | null) => {
  if (!o) return "";
  const keys = Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== "").sort();
  return keys.length ? JSON.stringify(keys.map((k) => [k, o[k]])) : "";
};
type Keyed = { variant_id?: string; custom_design_id?: string; options?: unknown; option_values?: OptionValues | null };
export const lineKey = (l: Keyed) => {
  if (!l.variant_id) return `d:${l.custom_design_id}`;
  const o = valuesKey(l.option_values ?? (Array.isArray(l.options) ? null : (l.options as OptionValues | undefined)));
  return o ? `${l.variant_id}|${o}` : l.variant_id;
};
/** What the server is sent for a line */
export const lineItem = (l: CartLine) =>
  l.variant_id
    ? { variant_id: l.variant_id, quantity: l.quantity, ...(valuesKey(l.options) ? { options: l.options } : {}) }
    : { custom_design_id: l.custom_design_id!, quantity: l.quantity };

interface CartState {
  lines: CartLine[];
  discountCode: string;
  version: number;
  hydrated: boolean;
  add: (line: CartLine) => void;
  setQuantity: (key: string, q: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  replace: (lines: CartLine[]) => void;
  setDiscountCode: (c: string) => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      discountCode: "",
      version: 0,
      hydrated: false,
      add: (line) =>
        set((s) => {
          const key = lineKey(line);
          const found = s.lines.find((l) => lineKey(l) === key);
          const lines = found
            ? s.lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(99, l.quantity + line.quantity), snapshot: line.snapshot ?? l.snapshot } : l))
            : [...s.lines, { ...line, quantity: Math.min(99, line.quantity) }];
          return { lines: lines.slice(0, 50), version: s.version + 1 };
        }),
      setQuantity: (key, q) => set((s) => ({ lines: s.lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.max(1, Math.min(99, q)) } : l)), version: s.version + 1 })),
      remove: (key) => set((s) => ({ lines: s.lines.filter((l) => lineKey(l) !== key), version: s.version + 1 })),
      clear: () => set((s) => ({ lines: [], discountCode: "", version: s.version + 1 })),
      replace: (lines) => set({ lines }),
      setDiscountCode: (discountCode) => set({ discountCode }),
    }),
    {
      name: "tpac-cart",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ lines: s.lines, discountCode: s.discountCode }),
      onRehydrateStorage: () => () => useCart.setState({ hydrated: true }),
    },
  ),
);

export const cartCount = (lines: CartLine[]) => lines.reduce((n, l) => n + l.quantity, 0);
