import { useEffect, useState } from "react";
import { api, sock } from "./ctx";

/**
 * Captain GPS tracker.
 *  - Runs while the captain is online or has an active job.
 *  - Sends a fix over the socket when the captain moved enough or the interval elapsed
 *    (faster during a job, slower when idle, slower again on low battery).
 *  - A heartbeat asks for a fresh fix even when standing still, so the server knows the location is current.
 *  - When the connection drops, fixes are queued (with their real GPS timestamps) and flushed as one batch on reconnect;
 *    the server ignores anything older than what it already has, so nothing is ever shown out of order.
 * Browsers pause GPS when the app is fully in the background; the native wrapper (see docs) keeps it running.
 */
export type Fix = { lat: number; lng: number; heading: number | null; speed: number | null; accuracy: number; at: number };
type State = { running: boolean; mode: "idle" | "job"; last: Fix | null; lastSentAt: number | null; queued: number; error: string | null; lowBattery: boolean };

let state: State = { running: false, mode: "idle", last: null, lastSentAt: null, queued: 0, error: null, lowBattery: false };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };

let watchId: number | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let queue: Fix[] = [];
let lastSent: Fix | null = null;
let wakeLock: any = null;

const R = 6371000;
const dist = (a: Fix, b: Fix) => {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const interval = () => (state.mode === "job" ? (state.lowBattery ? 8000 : 4000) : state.lowBattery ? 30000 : 15000);
const minMove = () => (state.mode === "job" ? 12 : 40);

function toFix(p: GeolocationPosition): Fix {
  return { lat: p.coords.latitude, lng: p.coords.longitude, heading: Number.isFinite(p.coords.heading) ? p.coords.heading : null,
    speed: Number.isFinite(p.coords.speed) ? p.coords.speed : null, accuracy: Math.round(p.coords.accuracy), at: p.timestamp || Date.now() };
}

function send(batch: Fix[]) {
  const s = sock.get();
  if (s?.connected) {
    s.timeout(8000).emit("loc", batch.length === 1 ? batch[0] : batch, (err: unknown, r: any) => {
      if (err || !r?.ok) { queue = [...batch, ...queue].slice(-50); set({ queued: queue.length }); }
      else set({ lastSentAt: Date.now() });
    });
  } else if (navigator.onLine) {
    // Socket not up yet: fall back to HTTP.
    api.post("/captain/location", batch).then(() => set({ lastSentAt: Date.now() })).catch(() => { queue = [...batch, ...queue].slice(-50); set({ queued: queue.length }); });
  } else {
    queue = [...queue, ...batch].slice(-50);
    set({ queued: queue.length });
  }
}

export function flushQueue() {
  if (!queue.length) return;
  const batch = queue.sort((a, b) => a.at - b.at);
  queue = [];
  set({ queued: 0 });
  send(batch);
}

function onFix(f: Fix, force = false) {
  if (f.accuracy > 200 && state.last && state.last.accuracy < f.accuracy) return;   // ignore a poor fix when a better one exists
  set({ last: f, error: null });
  const due = !lastSent || force || f.at - lastSent.at >= interval() || dist(lastSent, f) >= minMove();
  if (!due) return;
  lastSent = f;
  if (queue.length) { queue.push(f); flushQueue(); } else send([f]);
}

function start() {
  if (!("geolocation" in navigator)) { set({ error: "unsupported" }); return; }
  if (watchId == null) {
    watchId = navigator.geolocation.watchPosition((p) => onFix(toFix(p)), (e) => set({ error: e.code === 1 ? "denied" : "unavailable" }),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
  }
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = setInterval(() => {
    navigator.geolocation.getCurrentPosition((p) => onFix(toFix(p), true), () => {}, { enableHighAccuracy: state.mode === "job" || !state.lowBattery, maximumAge: 5000, timeout: 15000 });
  }, Math.max(interval() * 2, 20000));
  set({ running: true });
}

function stop() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  if (heartbeat) clearInterval(heartbeat);
  watchId = null; heartbeat = null;
  releaseWake();
  set({ running: false });
}

async function holdWake() {
  try { if (!wakeLock && "wakeLock" in navigator) { wakeLock = await (navigator as any).wakeLock.request("screen"); wakeLock.addEventListener?.("release", () => (wakeLock = null)); } } catch { /* not granted */ }
}
function releaseWake() { try { wakeLock?.release(); } catch { /* ignore */ } wakeLock = null; }

/** Call whenever availability / job state changes. */
export function track(opts: { online: boolean; job: boolean }) {
  const want = opts.online || opts.job;
  const mode = opts.job ? "job" : "idle";
  if (mode !== state.mode) set({ mode });
  if (want) { start(); if (opts.job) void holdWake(); else releaseWake(); } else stop();
}

/** Forces an immediate fix (used right before going online). */
export function currentFix(): Promise<Fix> {
  return new Promise((res, rej) => navigator.geolocation.getCurrentPosition((p) => { const f = toFix(p); set({ last: f, error: null }); res(f); },
    (e) => { set({ error: e.code === 1 ? "denied" : "unavailable" }); rej(e); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }));
}

// Battery awareness (Chrome/Android expose this; elsewhere we assume normal).
(navigator as any).getBattery?.().then((b: any) => {
  const upd = () => set({ lowBattery: !b.charging && b.level <= 0.2 });
  upd(); b.addEventListener("levelchange", upd); b.addEventListener("chargingchange", upd);
}).catch(() => {});
window.addEventListener("online", flushQueue);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && state.mode === "job" && state.running) void holdWake(); });

export function useTracker() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return state;
}
