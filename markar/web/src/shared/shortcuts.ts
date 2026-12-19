import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

/**
 * iPhone shortcuts (store app 1.0.3+): the Spotlight tiles under «مركار», Siri, the Shortcuts app and the
 * home-screen long-press menu. The native side keeps the page the person picked; this opens it.
 */
type Plugin = { consume(): Promise<{ path?: string }>; addListener(e: "open", cb: () => void): Promise<{ remove(): void }> | { remove(): void } | undefined };
const plugin = () => (window as any).Capacitor?.Plugins?.Shortcuts as Plugin | undefined;

const ALLOWED = /^\/(order|gifts|orders|wallet|subscriptions|wheel|loyalty)(\?[\w=&-]*)?$/;

export function useNativeShortcuts() {
  const navigate = useNavigate();
  // A tapped notification opens its page in place (see nativePush), instead of reloading the whole app.
  useEffect(() => {
    const go = (e: Event) => { const url = (e as CustomEvent<string>).detail; if (typeof url === "string" && url.startsWith("/")) { e.preventDefault(); navigate(url); } };
    window.addEventListener("mrcar:navigate", go);
    return () => window.removeEventListener("mrcar:navigate", go);
  }, [navigate]);
  useEffect(() => {
    const P = plugin();
    const C = (window as any).Capacitor;
    if (!P || C?.isPluginAvailable?.("Shortcuts") === false) return;
    const take = async () => {
      try {
        const { path } = await P.consume();
        if (path && ALLOWED.test(path)) navigate(path);
      } catch { /* older app without the plugin */ }
    };
    void take();
    // addListener gives a handle or a promise of one depending on the Capacitor version; never let it break the app.
    let sub: { remove(): void } | undefined;
    try {
      void Promise.resolve(P.addListener("open", () => void take())).then((h) => { sub = h ?? undefined; }, () => {});
    } catch { /* no events: the app still checks on start and on resume */ }
    const onVisible = () => document.visibilityState === "visible" && void take();
    document.addEventListener("visibilitychange", onVisible);
    return () => { try { sub?.remove(); } catch { /* ignore */ } document.removeEventListener("visibilitychange", onVisible); };
  }, [navigate]);
}
