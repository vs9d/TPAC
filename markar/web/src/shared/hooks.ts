import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "./api";

/** Loads `path` and exposes data / loading / error / reload. Keeps previous data while reloading. */
export function useLoad<T = any>(api: Api, path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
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
