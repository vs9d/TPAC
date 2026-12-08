import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { rpc } from "./api";

/**
 * Report + block for content other people publish (reviews, customer designs, creators) — App Store guideline 1.2.
 * Reported items and everything from a blocked person disappear from this phone at once;
 * the report goes to the TPAC team (admin → Inquiries), who act on it within 24 hours.
 */
export type ReportKind = "review" | "community" | "creator" | "creator_design";
export type ReportReason = "offensive" | "spam" | "copyright" | "other";

/** Who published it: a stable key per person (creator username, or the name shown on a review/design). */
export const authorKey = (kind: "review" | "community" | "creator", name: string | null | undefined) =>
  name ? `${kind === "creator" ? "creator" : "person"}:${name.trim().toLowerCase()}` : "";

interface Moderation {
  hidden: string[]; // `${kind}:${id}` the person reported
  blocked: { key: string; name: string }[];
  hide: (kind: ReportKind, id: string) => void;
  block: (key: string, name: string) => void;
  unblockAll: () => void;
}

export const useModeration = create<Moderation>()(persist((set) => ({
  hidden: [],
  blocked: [],
  hide: (kind, id) => set((s) => ({ hidden: [...new Set([...s.hidden, `${kind}:${id}`])].slice(-500) })),
  block: (key, name) => set((s) => (key && !s.blocked.some((b) => b.key === key) ? { blocked: [...s.blocked, { key, name }].slice(-300) } : s)),
  unblockAll: () => set({ hidden: [], blocked: [] }),
}), { name: "tpac-moderation", storage: createJSONStorage(() => AsyncStorage) }));

/** Filter for lists: drops what this person reported or whose author they blocked. */
export function useVisible() {
  const hidden = useModeration((s) => s.hidden);
  const blocked = useModeration((s) => s.blocked);
  return (kind: ReportKind, id: string, author?: string) =>
    !hidden.includes(`${kind}:${id}`) && !(author && blocked.some((b) => b.key === author));
}

export const sendReport = (p: { kind: ReportKind; id: string; author?: string; reason: ReportReason; blocked?: boolean }) =>
  rpc<{ ok: boolean }>("app.report", p);
