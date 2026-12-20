import { shrinkForm } from "./shrink";
import { trackHeaders } from "./track";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export type Tokens = { accessToken: string; refreshToken: string };
type Listener = () => void;

/** One client per app (customer / captain / admin); tokens are kept per app so they never mix. */
export class Api {
  private tokens: Tokens | null;
  private refreshing: Promise<boolean> | null = null;
  private listeners = new Set<Listener>();

  constructor(private app: "customer" | "captain" | "admin") {
    const raw = localStorage.getItem(this.key);
    this.tokens = raw ? JSON.parse(raw) : null;
  }
  private get key() { return `markar.${this.app}.session`; }
  get loggedIn() { return !!this.tokens; }
  get accessToken() { return this.tokens?.accessToken ?? ""; }
  onAuthChange(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  setTokens(t: Tokens | null) {
    this.tokens = t;
    if (t) localStorage.setItem(this.key, JSON.stringify(t)); else localStorage.removeItem(this.key);
    this.listeners.forEach((l) => l());
  }

  async refresh(): Promise<boolean> {
    if (!this.tokens) return false;
    this.refreshing ??= (async () => {
      try {
        const body = { refreshToken: this.tokens!.refreshToken };
        // In the store app's background the WebView's network can be throttled: use native HTTP there.
        const C = (window as any).Capacitor, H = C?.isNativePlatform?.() && document.visibilityState === "hidden" ? C.Plugins?.CapacitorHttp : null;
        if (H) {
          const r = await H.request({ method: "POST", url: `${location.origin}/api/auth/refresh`, headers: { "content-type": "application/json" }, data: body });
          if (r.status === 401) { this.setTokens(null); return false; }
          if (r.status >= 300) return false;
          this.setTokens(typeof r.data === "string" ? JSON.parse(r.data) : r.data);
          return true;
        }
        const r = await fetch("/api/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) { this.setTokens(null); return false; }
        this.setTokens(await r.json());
        return true;
      } catch { return false; } finally { setTimeout(() => (this.refreshing = null), 0); }
    })();
    return this.refreshing;
  }

  async req<T = any>(method: string, path: string, body?: unknown, opts: { headers?: Record<string, string>; form?: FormData } = {}): Promise<T> {
    const send = () => fetch(`/api${path}`, {
      method,
      headers: { ...(opts.form ? {} : { "content-type": "application/json" }), ...trackHeaders(), ...(this.tokens ? { authorization: `Bearer ${this.tokens.accessToken}` } : {}), ...opts.headers },
      body: opts.form ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    let res: Response;
    try { res = await send(); } catch { throw new ApiError(0, "network", navigator.onLine ? "تعذر الاتصال بالخادم، حاول مجدداً" : "لا يوجد اتصال بالإنترنت"); }
    if (res.status === 401 && this.tokens && (await this.refresh())) res = await send();
    const text = await res.text();
    const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
    if (!res.ok) {
      if (res.status === 401 && this.tokens) this.setTokens(null);
      // 502/503/504 without our JSON body come from the host while the server restarts (deploys).
      const restarting = !data?.error && res.status >= 502 && res.status <= 504;
      throw new ApiError(res.status, data?.error?.code ?? (restarting ? "restarting" : "error"),
        data?.error?.message ?? (restarting ? "يتم تحديث الخدمة الآن، حاول بعد دقيقة" : "حدث خطأ، حاول مجدداً"));
    }
    return data as T;
  }
  get<T = any>(p: string) { return this.req<T>("GET", p); }
  post<T = any>(p: string, b?: unknown, h?: Record<string, string>) { return this.req<T>("POST", p, b ?? {}, { headers: h }); }
  put<T = any>(p: string, b?: unknown) { return this.req<T>("PUT", p, b ?? {}); }
  patch<T = any>(p: string, b?: unknown) { return this.req<T>("PATCH", p, b ?? {}); }
  del<T = any>(p: string) { return this.req<T>("DELETE", p); }
  /** Photos are shrunk on the phone first (see shrink.ts): the server keeps them on a small disk. */
  async upload<T = any>(p: string, form: FormData) { return this.req<T>("POST", p, undefined, { form: await shrinkForm(form) }); }
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
