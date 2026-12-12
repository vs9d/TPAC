import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "./api";

/** Last answer per API client and path: a screen opened again shows its data at once while it refreshes. */
const cache = new WeakMap<Api, Map<string, unknown>>();
function cacheOf(api: Api) {
  let m = cache.get(api);
  if (!m) { const mm = new Map<string, unknown>(); m = mm; cache.set(api, mm); api.onAuthChange(() => mm.clear()); }
  return m;
}

/** Loads `path` and exposes data / loading / error / reload. Keeps previous data while reloading, and starts from the last copy. */
export function useLoad<T = any>(api: Api, path: string | null, deps: unknown[] = []) {
  const [data, setDataState] = useState<T | null>(() => (path ? (cacheOf(api).get(path) as T | undefined) ?? null : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const setData: typeof setDataState = useCallback((v) => {
    setDataState((cur) => {
      const next = typeof v === "function" ? (v as (c: T | null) => T | null)(cur) : v;
      if (path) { if (next == null) cacheOf(api).delete(path); else cacheOf(api).set(path, next); }
      return next;
    });
  }, [api, path]);
  const reload = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    try {
      const d = await api.get<T>(path);
      if (n === seq.current) { setData(d); setError(null); }
    } catch (e: any) {
      if (n === seq.current) setError(e.message);
    } finally { if (n === seq.current) setLoading(false); }
  }, [api, path, setData]);
  useEffect(() => {
    // A different path with a saved copy: show that copy at once (otherwise the previous data stays until the answer comes).
    const c = path ? cacheOf(api).get(path) : undefined;
    if (c !== undefined) setDataState(c as T);
  }, [api, path]);
  useEffect(() => { void reload(); }, [reload, ...deps]);
  return { data, setData, error, loading, reload };
}

export function useInterval(fn: () => void, ms: number | null) {
  const r = useRef(fn);
  r.current = fn;
  useEffect(() => { if (ms == null) return; const t = setInterval(() => r.current(), ms); return () => clearInterval(t); }, [ms]);
}

/** Re-renders every `ms` so relative times ("2 min ago", staleness) stay honest. */
export function useNow(ms = 5000) {
  const [now, setNow] = useState(Date.now());
  useInterval(() => setNow(Date.now()), ms);
  return now;
}
