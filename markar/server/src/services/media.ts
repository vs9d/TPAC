import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { q, type Db } from "../db/pool.js";
import { getSettings } from "../lib/settings.js";

/*
 * Car photos are private files. Apps get short-lived signed links (an <img> cannot send a bearer token),
 * and only for orders the viewer may see.
 */
const sig = (id: string, exp: number) => createHmac("sha256", config.jwtSecret).update(`photo:${id}:${exp}`).digest("base64url");

export function photoUrl(id: string, ttlSec = 6 * 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return `/api/files/photos/${id}?exp=${exp}&sig=${sig(id, exp)}`;
}

export function verifyPhoto(id: string, exp: string, given: string) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Date.now() / 1000) return false;
  const a = Buffer.from(sig(id, e)), b = Buffer.from(String(given));
  return a.length === b.length && timingSafeEqual(a, b);
}

const msgSig = (id: string, exp: number) => createHmac("sha256", config.jwtSecret).update(`msg:${id}:${exp}`).digest("base64url");

/** Signed link to a photo sent in an order chat. */
export function messagePhotoUrl(id: string, ttlSec = 6 * 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return `/api/files/messages/${id}?exp=${exp}&sig=${msgSig(id, exp)}`;
}

export function verifyMessagePhoto(id: string, exp: string, given: string) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Date.now() / 1000) return false;
  const a = Buffer.from(msgSig(id, e)), b = Buffer.from(String(given));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Photos of an order for a given audience (customers only when the operator allows it, and once washed). */
export async function orderPhotos(db: Db, order: { id: string; status: string }, audience: "customer" | "captain" | "admin") {
  if (audience === "customer") {
    const s = await getSettings(db);
    if (!s.photos.show_to_customer || !["completed", "closed"].includes(order.status)) return [];
  }
  const rows = await q<{ id: string; kind: string; created_at: string }>("SELECT id, kind, created_at FROM order_photos WHERE order_id=$1 ORDER BY created_at", [order.id], db);
  return rows.map((r) => ({ ...r, url: photoUrl(r.id) }));
}

/** Notification tones shipped with the apps (web/public/sounds and inside the iOS/Android packages). */
export const BUILTIN_SOUNDS = ["chime", "bell", "horn", "alert", "soft"] as const;
