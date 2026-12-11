import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { Api } from "./api";

/** One authenticated socket per app; reconnects with a fresh token after refresh. */
export function createSocket(api: Api) {
  let s: Socket | null = null;
  const connect = () => {
    s?.disconnect();
    if (!api.loggedIn) { s = null; return; }
    s = io({ auth: (cb) => cb({ token: api.accessToken }), transports: ["websocket", "polling"], reconnectionDelay: 800, reconnectionDelayMax: 6000 });
    s.on("connect_error", async (e) => {
      if (e.message === "unauthorized" && !(await api.refresh())) s?.disconnect();
    });
  };
  api.onAuthChange(() => { if (!s || !api.loggedIn) connect(); });
  connect();
  return { get: () => s, reconnect: connect };
}

export type SocketHandle = ReturnType<typeof createSocket>;

export function useSocketEvent<T = any>(h: SocketHandle, event: string, fn: (data: T) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const s = h.get();
    if (!s) return;
    const l = (d: T) => ref.current(d);
    s.on(event, l);
    return () => { s.off(event, l); };
  }, [h, event, h.get()]);
}

export function useConnected(h: SocketHandle) {
  const [c, setC] = useState(!!h.get()?.connected);
  useEffect(() => {
    const s = h.get();
    if (!s) return;
    const on = () => setC(true), off = () => setC(false);
    s.on("connect", on); s.on("disconnect", off);
    setC(s.connected);
    return () => { s.off("connect", on); s.off("disconnect", off); };
  }, [h, h.get()]);
  return c;
}

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener("online", a); window.addEventListener("offline", b);
    return () => { window.removeEventListener("online", a); window.removeEventListener("offline", b); };
  }, []);
  return on;
}
