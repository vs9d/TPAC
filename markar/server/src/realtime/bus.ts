import type { Server } from "socket.io";

let io: Server | null = null;
export function setIo(server: Server | null) { io = server; }
export function getIo() { return io; }

export const rooms = {
  customer: (id: string) => `c:${id}`,
  captain: (id: string) => `k:${id}`,
  order: (id: string) => `o:${id}`,
  /** Head-office staff: everything. */
  admins: "admins",
  /** A branch's staff: only their branch. */
  branch: (id: number) => `b:${id}`,
};

/** Emits to one or more rooms; a socket in several of them receives the event once. */
export function emit(room: string | string[], event: string, payload: unknown) {
  io?.to(room).emit(event, payload);
}

/** Staff-facing events: head office always, plus the branch the thing belongs to. */
export function emitStaff(branchId: number | null | undefined, event: string, payload: unknown) {
  emit(branchId ? [rooms.admins, rooms.branch(branchId)] : rooms.admins, event, payload);
}
