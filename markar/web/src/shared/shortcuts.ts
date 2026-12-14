import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

/**
 * iPhone shortcuts (store app 1.0.3+): the Spotlight tiles under «مركار», Siri, the Shortcuts app and the
 * home-screen long-press menu. The native side keeps the page the person picked; this opens it.
 */
type Plugin = { consume(): Promise<{ path?: string }>; addListener(e: "open", cb: () => void): Promise<{ remove(): void }> };
const plugin = () => (window as any).Capacitor?.Plugins?.Shortcuts as Plugin | undefined;

const ALLOWED = /^\/(order|gifts|orders|wallet|subscriptions|wheel|loyalty)(\?[\w=&-]*)?$/;

export function useNativeShortcuts() {
  const navigate = useNavigate();
  useEffect(() => {
    const P = plugin();
    if (!P) return;
    const take = async () => {
      try {
        const { path } = await P.consume();
        if (path && ALLOWED.test(path)) navigate(path);
      } catch { /* older app without the plugin */ }
    };
    void take();
    let sub: { remove(): void } | undefined;
    void P.addListener("open", () => void take()).then((s) => (sub = s));
    const onVisible = () => document.visibilityState === "visible" && void take();
    document.addEventListener("visibilitychange", onVisible);
    return () => { sub?.remove(); document.removeEventListener("visibilitychange", onVisible); };
  }, [navigate]);
}
