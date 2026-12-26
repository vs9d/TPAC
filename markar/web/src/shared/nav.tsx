import { createContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { matchPath, NavLink, useLocation, useNavigate, type Location } from "react-router-dom";
import { Plus } from "lucide-react";
import { L } from "./i18n";

const tick = () => navigator.vibrate?.(8);

/**
 * Floating labelled bottom navigation with an optional round action button — shared by the customer and captain apps.
 * The highlight is one pill that glides between tabs (it swells into a glass lens while it moves), and a finger can
 * drag it along the bar: the lens follows the finger and the tab under it opens on release. The pill is moved directly
 * on the GPU (transform / opacity only, no re-render per finger move) so it stays smooth while the next screen loads.
 */
export function PillNav({ items, onFab, fabLabel, fabIcon }: { items: { to: string; end?: boolean; icon: ReactNode; label: string; dot?: boolean }[]; onFab?: () => void; fabLabel?: string; fabIcon?: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const glideRef = useRef<HTMLSpanElement>(null);
  const active = items.findIndex((i) => matchPath({ path: i.to, end: i.end ?? false }, pathname));
  const g = useRef({ startX: 0, dragging: false, over: -1, suppress: false, timer: 0 as any, first: true });

  const tabs = () => Array.from(navRef.current?.querySelectorAll<HTMLElement>(":scope > a") ?? []);
  const placeAt = (i: number) => {
    const el = glideRef.current, a = tabs()[i];
    if (!el) return;
    if (!a) { el.style.opacity = "0"; return; }
    el.style.opacity = "1";
    el.style.width = `${a.offsetWidth}px`;
    el.style.transform = `translate3d(${a.offsetLeft}px,0,0)`;
  };
  useLayoutEffect(() => {
    const el = glideRef.current;
    if (g.current.first && el) { el.style.transition = "none"; placeAt(active); void el.offsetWidth; el.style.transition = ""; g.current.first = false; }
    else placeAt(active);
    const onResize = () => placeAt(active);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [active, items.length]);

  const indexAt = (x: number) => {
    let best = -1, d = Infinity;
    tabs().forEach((k, i) => { const c = k.offsetLeft + k.offsetWidth / 2, dd = Math.abs(c - x); if (dd < d) { d = dd; best = i; } });
    return best;
  };
  const localX = (e: React.PointerEvent) => e.clientX - (navRef.current?.getBoundingClientRect().left ?? 0);
  const setHover = (i: number) => tabs().forEach((a, n) => a.classList.toggle("hover", n === i));
  const onDown = (e: React.PointerEvent) => { g.current.startX = e.clientX; g.current.dragging = false; g.current.over = indexAt(localX(e)); g.current.suppress = false; };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && !(e.buttons & 1)) return;
    const el = glideRef.current; if (!el) return;
    if (!g.current.dragging) {
      if (Math.abs(e.clientX - g.current.startX) <= 8) return;
      g.current.dragging = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      el.classList.add("lens");
    }
    const w = el.offsetWidth, max = (navRef.current?.clientWidth ?? 0) - w;
    el.style.transform = `translate3d(${Math.min(Math.max(localX(e) - w / 2, 0), max)}px,0,0)`;
    const i = indexAt(localX(e));
    if (i !== g.current.over) { g.current.over = i; setHover(i); tick(); }
  };
  const finish = (go: boolean) => {
    const el = glideRef.current;
    if (!g.current.dragging || !el) { if (!go) placeAt(active); return; }
    g.current.dragging = false;
    g.current.suppress = go; // the click that follows a drag must not open the tab where the finger started
    el.classList.remove("lens");
    setHover(-1);
    const i = g.current.over;
    if (go && i >= 0 && i !== active) { placeAt(i); navigate(items[i].to); } else placeAt(active);
  };

  return (
    <div className="pnav">
      <div className="pnav-inner">
        <nav ref={navRef} className="pill" aria-label={L("التنقل", "Navigation")}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)}
          onClickCapture={(e) => { if (g.current.suppress) { e.preventDefault(); e.stopPropagation(); g.current.suppress = false; } }}>
          {items.map((i, n) => <NavLink key={i.to} to={i.to} end={i.end} aria-label={i.label} title={i.label} draggable={false}
            onPointerDown={() => { if (n !== active) placeAt(n); }}
            onClick={() => { if (n !== active) { placeAt(n); tick(); } }}>
            <span className="ic">{i.icon}</span><span className="lbl">{i.label}</span>{i.dot && <span className="nb" />}</NavLink>)}
          <span ref={glideRef} className="pnav-glide" aria-hidden><i /></span>
        </nav>
        {onFab && <button className="fab" onClick={onFab} aria-label={fabLabel} title={fabLabel}>{fabIcon ?? <Plus size={28} strokeWidth={2.4} />}</button>}
      </div>
    </div>
  );
}

/** True inside the picture of the previous screen shown under a swipe: it must not navigate or count as a visit. */
export const SwipePreview = createContext(false);

/**
 * Swipe back from anywhere on the screen, not only the edge (right-to-left in Arabic, left-to-right in English): the page
 * follows the finger with the previous screen showing underneath (rendered by `under`), and past a third of the width
 * (or with a quick flick) it slides away. It does what the screen's own back button does; tab screens and sheets ignore
 * it, and so does anything that scrolls sideways (carousels, maps, sliders) or takes text.
 */
export function SwipeBack({ roots, under }: { roots: string[]; under?: (location: Location) => ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const stack = useRef<Record<number, Location>>({});
  const [prev, setPrev] = useState<Location | null>(null);
  const underRef = useRef(under);
  underRef.current = under;
  useEffect(() => { stack.current[history.state?.idx ?? 0] = location; }, [location]);

  useEffect(() => {
    let sx = 0, sy = 0, st = 0, dx = 0, lock: "x" | "y" | null = null, on = false, dir = 1, w = 1;
    let page: HTMLElement | null = null;
    const underEl = () => document.querySelector<HTMLElement>(".swipe-under");
    const sideways = (el: Element | null) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.matches("input, textarea, select, [contenteditable], .leaflet-container, .overlay, [data-noswipe]")) return true;
        const cs = getComputedStyle(n);
        if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 2) return true;
      }
      return false;
    };
    const backBtn = () => Array.from(document.querySelectorAll<HTMLElement>("[data-back]")).find((b) => b.offsetParent !== null && !b.closest(".swipe-under"));
    const paint = (x: number) => {
      page!.style.transform = `translate3d(${x * dir}px,0,0)`;
      const u = underEl();
      if (u) { const k = 1 - x / w; u.style.transform = `translate3d(${-0.3 * w * k * dir}px,0,0)`; u.style.setProperty("--dim", String(0.18 * k)); }
    };
    const start = (e: TouchEvent) => {
      on = false;
      if (e.touches.length !== 1 || roots.includes(window.location.pathname) || document.querySelector(".overlay")) return;
      if (!backBtn() && !((history.state?.idx ?? 0) > 0)) return;
      if (sideways(e.target as Element)) return;
      const t = e.touches[0];
      sx = t.clientX; sy = t.clientY; st = performance.now(); dx = 0; lock = null; on = true;
      dir = document.documentElement.dir === "rtl" ? -1 : 1; w = window.innerWidth;
    };
    const move = (e: TouchEvent) => {
      if (!on) return;
      const t = e.touches[0];
      const ddx = (t.clientX - sx) * dir, ddy = t.clientY - sy;
      if (!lock) {
        if (Math.abs(ddx) < 10 && Math.abs(ddy) < 10) return;
        lock = ddx > 0 && Math.abs(ddx) > Math.abs(ddy) * 1.4 ? "x" : "y";
        if (lock === "y") { on = false; return; }
        page = Array.from(document.querySelectorAll<HTMLElement>("#root .app")).find((a) => !a.closest(".swipe-under")) ?? null;
        if (!page) { on = false; return; }
        page.classList.add("swiping");
        page.style.transition = "none";
        const p = stack.current[(history.state?.idx ?? 0) - 1];
        if (p && underRef.current) setPrev(p);
      }
      e.preventDefault();
      dx = Math.max(0, ddx);
      paint(dx);
    };
    const end = () => {
      if (!on || lock !== "x" || !page) { on = false; return; }
      on = false;
      const p = page, v = dx / Math.max(1, performance.now() - st);
      const go = dx > w * 0.33 || (v > 0.45 && dx > 40);
      const ease = "transform .26s cubic-bezier(.2,.8,.2,1)";
      p.style.transition = ease;
      const u = underEl();
      if (u) u.style.transition = ease;
      paint(go ? w : 0);
      setTimeout(() => {
        const hadUnder = !!underEl();
        if (go) {
          const b = backBtn();
          if (b) b.click(); else navigate(-1);
          if (!hadUnder) {
            document.documentElement.style.setProperty("--swipe-dir", String(dir));
            document.documentElement.classList.add("swipe-enter");
            setTimeout(() => document.documentElement.classList.remove("swipe-enter"), 320);
          }
          tick();
        }
        const settle = () => requestAnimationFrame(() => requestAnimationFrame(() => {
          p.classList.remove("swiping"); p.style.transition = ""; p.style.transform = "";
          setPrev(null);
        }));
        // Going back within one screen (the ordering steps) keeps the same page element: wait for its new content.
        let once = false;
        const ready = () => { if (!once) { once = true; window.removeEventListener("popstate", ready); settle(); } };
        if (go) { window.addEventListener("popstate", ready); setTimeout(ready, 300); } else ready();
      }, 250);
      page = null;
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
    };
  }, [roots.join("|"), navigate]);

  return prev && under ? createPortal(<div className="swipe-under" aria-hidden><SwipePreview.Provider value={true}>{under(prev)}</SwipePreview.Provider></div>, document.body) : null;
}

/** Starts every screen at the top (SPA navigation would otherwise keep the previous scroll position). */
export function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
