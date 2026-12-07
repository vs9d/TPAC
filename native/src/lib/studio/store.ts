import { create, type StateCreator, type StoreApi, type UseBoundStore } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { OptionChoice } from "@site/design-pricing";
import { uid, type GarmentType, type Obj, type PrintLocation } from "./model";

const MAX_HISTORY = 60;
type Choice = OptionChoice & { addons: string[] };

/** One piece being designed (a couple design has two). */
export interface PieceState { objs: Obj[]; colorId: string; sizes: Record<string, number> }

interface Studio {
  garment: GarmentType | null;
  location: PrintLocation;
  piece: 0 | 1;
  couple: boolean;
  pieces: [PieceState, PieceState];
  selected: string | null;
  choice: Choice;
  name: string;
  notes: string;
  boxText: string;
  past: Obj[][];
  future: Obj[][];
  /** a couple design shared by link: the owner waits for piece 2, the partner designs it */
  share: ShareState | null;
  /** the design before the gesture in progress started (what undo returns to) */
  pending: Obj[] | null;
  // ---- piece shortcuts (the one on the canvas)
  setGarment: (g: GarmentType) => void;
  setLocation: (l: PrintLocation) => void;
  setColor: (id: string) => void;
  setSizes: (s: Record<string, number>) => void;
  select: (id: string | null) => void;
  /** live change (dragging); `commit` records it for undo */
  update: (o: Obj, commit?: boolean) => void;
  patch: (id: string, p: Partial<Obj>) => void;
  add: (o: Obj) => void;
  addMany: (os: Obj[], piece?: 0 | 1) => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  reorder: (id: string, dir: "up" | "down") => void;
  clear: () => void;
  replaceAll: (objs: Obj[]) => void;
  undo: () => void;
  redo: () => void;
  setCouple: (on: boolean) => void;
  setPiece: (p: 0 | 1) => void;
  setChoice: (c: Choice) => void;
  setText: (k: "name" | "notes" | "boxText", v: string) => void;
  reset: () => void;
  setShare: (s: ShareState | null) => void;
  /** puts a stored piece (from a share link) in place, keeping the other one */
  setPieceData: (i: 0 | 1, p: PieceState) => void;
}
export interface ShareState { token: string; role: "owner" | "partner"; from: string | null; partnerDone: string | null }

const empty = (): PieceState => ({ objs: [], colorId: "", sizes: {} });
const initial = {
  garment: null, location: "front" as PrintLocation, piece: 0 as 0 | 1, couple: false, pieces: [empty(), empty()] as [PieceState, PieceState],
  selected: null, choice: { addons: [] } as Choice, name: "", notes: "", boxText: "", past: [] as Obj[][], future: [] as Obj[][], pending: null as Obj[] | null, share: null as ShareState | null,
};

const body: StateCreator<Studio> = (set, get) => {
      const cur = () => get().pieces[get().piece];
      const writeObjs = (objs: Obj[], record: boolean) =>
        set((s) => {
          const pieces = [...s.pieces] as [PieceState, PieceState];
          const before = pieces[s.piece].objs;
          pieces[s.piece] = { ...pieces[s.piece], objs };
          return record ? { pieces, past: [...s.past, before].slice(-MAX_HISTORY), future: [] } : { pieces };
        });
      return {
        ...initial,
        setGarment: (garment) => set({ garment }),
        setLocation: (location) => set({ location, selected: null }),
        setColor: (colorId) => set((s) => { const pieces = [...s.pieces] as [PieceState, PieceState]; pieces[s.piece] = { ...pieces[s.piece], colorId }; return { pieces }; }),
        setSizes: (sizes) => set((s) => { const pieces = [...s.pieces] as [PieceState, PieceState]; pieces[s.piece] = { ...pieces[s.piece], sizes }; return { pieces }; }),
        select: (selected) => set({ selected }),
        update: (o, commit = false) => set((s) => {
          const pieces = [...s.pieces] as [PieceState, PieceState];
          const before = pieces[s.piece].objs;
          pieces[s.piece] = { ...pieces[s.piece], objs: before.map((x) => (x.id === o.id ? o : x)) };
          if (!commit) return { pieces, pending: s.pending ?? before };
          // a finished gesture: undo returns to the design before it started
          return { pieces, pending: null, past: [...s.past, s.pending ?? before].slice(-MAX_HISTORY), future: [] };
        }),
        patch: (id, p) => writeObjs(cur().objs.map((x) => (x.id === id ? { ...x, ...p } : x)), true),
        add: (o) => { writeObjs([...cur().objs, o], true); set({ selected: o.id, location: o.location }); },
        addMany: (os, piece) => set((s) => {
          const at = piece ?? s.piece;
          const pieces = [...s.pieces] as [PieceState, PieceState];
          pieces[at] = { ...pieces[at], objs: [...pieces[at].objs, ...os] };
          return { pieces, past: at === s.piece ? [...s.past, s.pieces[at].objs].slice(-MAX_HISTORY) : s.past, future: [] };
        }),
        remove: (id) => { writeObjs(cur().objs.filter((x) => x.id !== id), true); set({ selected: null }); },
        duplicate: (id) => {
          const o = cur().objs.find((x) => x.id === id);
          if (!o) return;
          const copy = { ...o, id: uid(), left: o.left + 14, top: o.top + 14, groupName: false };
          writeObjs([...cur().objs, copy], true);
          set({ selected: copy.id });
        },
        reorder: (id, dir) => {
          const list = [...cur().objs];
          const i = list.findIndex((x) => x.id === id);
          const j = dir === "up" ? i + 1 : i - 1;
          if (i < 0 || j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j]!, list[i]!];
          writeObjs(list, true);
        },
        clear: () => { writeObjs(cur().objs.filter((o) => o.groupName), true); set({ selected: null }); },
        replaceAll: (objs) => set((s) => { const pieces = [...s.pieces] as [PieceState, PieceState]; pieces[s.piece] = { ...pieces[s.piece], objs }; return { pieces, past: [], future: [], selected: null }; }),
        undo: () => set((s) => {
          const prev = s.past[s.past.length - 1];
          if (!prev) return {};
          const pieces = [...s.pieces] as [PieceState, PieceState];
          const now = pieces[s.piece].objs;
          pieces[s.piece] = { ...pieces[s.piece], objs: prev };
          return { pieces, past: s.past.slice(0, -1), future: [now, ...s.future].slice(0, MAX_HISTORY), selected: null };
        }),
        redo: () => set((s) => {
          const next = s.future[0];
          if (!next) return {};
          const pieces = [...s.pieces] as [PieceState, PieceState];
          const now = pieces[s.piece].objs;
          pieces[s.piece] = { ...pieces[s.piece], objs: next };
          return { pieces, past: [...s.past, now], future: s.future.slice(1), selected: null };
        }),
        setCouple: (couple) => set((s) => ({ couple, piece: couple ? s.piece : 0, pieces: couple ? [s.pieces[0], { ...s.pieces[1], colorId: s.pieces[1].colorId || s.pieces[0].colorId }] : s.pieces })),
        setPiece: (piece) => set({ piece, selected: null, past: [], future: [] }),
        setChoice: (choice) => set({ choice }),
        setText: (k, v) => set({ [k]: v } as Partial<Studio>),
        reset: () => set({ ...initial, pieces: [empty(), empty()] }),
        setShare: (share) => set({ share }),
        setPieceData: (i, p) => set((s) => { const pieces = [...s.pieces] as [PieceState, PieceState]; pieces[i] = p; return { pieces, ...(i === s.piece ? { past: [], future: [], selected: null } : {}) }; }),
      };
};

export type StudioStore = UseBoundStore<StoreApi<Studio>>;

/** The customer's own studio: the draft is kept on the phone. */
export const useStudio: StudioStore = create<Studio>()(
  persist(
    body,
    {
      name: "tpac-studio",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      // the draft survives leaving the tab or closing the app; history doesn't need to
      partialize: (s) => ({ garment: s.garment, location: s.location, piece: s.piece, couple: s.couple, pieces: s.pieces, choice: s.choice, name: s.name, notes: s.notes, boxText: s.boxText, share: s.share }),
    },
  ),
);

/** A studio of its own that isn't kept (a group member's piece), so the customer's draft stays as it was. */
export const createTempStudio = (): StudioStore => create<Studio>()(body);
