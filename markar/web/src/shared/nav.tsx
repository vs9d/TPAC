import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { matchPath, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { L } from "./i18n";

const tick = () => navigator.vibrate?.(8);

/**
 * Floating labelled bottom navigation with an optional round action button — shared by the customer and captain apps.
 * The highlight is one pill that glides between tabs (it swells into a glass lens while it moves), and a finger can
 * drag it along the bar: the lens follows the finger and the tab under it opens on release.
 */
export function PillNav({ items, onFab, fabLabel, fabIcon }: { items: { to: string; end?: boolean; icon: ReactNode; label: string; dot?: boolean }[]; onFab?: () => void; fabLabel?: string; fabIcon?: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const active = items.findIndex((i) => matchPath({ path: i.to, end: i.end ?? false }, pathname));
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [drag, setDrag] = useState<number | null>(null); // finger x inside the bar while dragging
  const g = useRef({ startX: 0, dragging: false, over: -1, suppress: false });
  const prev = useRef(active);

  const tabRect = (i: number) => {
    const a = navRef.current?.children[i] as HTMLElement | undefined;
    return a ? { x: a.offsetLeft, w: a.offsetWidth } : null;
  };
  useLayoutEffect(() => {
    const place = () => setBox(active >= 0 ? tabRect(active) : null);
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active, items.length]);
  useEffect(() => {
    if (prev.current === active) return;
    prev.current = active;
    setMoving(true);
    const t = setTimeout(() => setMoving(false), 380);
    return () => clearTimeout(t);
  }, [active]);

  const indexAt = (x: number) => {
    const kids = Array.from(navRef.current?.children ?? []).filter((c) => c.tagName === "A") as HTMLElement[];
    let best = -1, d = Infinity;
    kids.forEach((k, i) => { const c = k.offsetLeft + k.offsetWidth / 2, dd = Math.abs(c - x); if (dd < d) { d = dd; best = i; } });
    return best;
  };
  const localX = (e: React.PointerEvent) => e.clientX - (navRef.current?.getBoundingClientRect().left ?? 0);
  const onDown = (e: React.PointerEvent) => { g.current = { startX: e.clientX, dragging: false, over: indexAt(localX(e)), suppress: false }; };
  const onMove = (e: React.PointerEvent) => {
    if (!(e.buttons & 1) && e.pointerType === "mouse") return;
    if (!g.current.dragging && Math.abs(e.clientX - g.current.startX) > 8) {
      g.current.dragging = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    if (!g.current.dragging) return;
    const x = localX(e);
    setDrag(x);
    const i = indexAt(x);
    if (i !== g.current.over) { g.current.over = i; tick(); }
  };
  const onUp = () => {
    if (!g.current.dragging) return;
    g.current.suppress = true; // the click that follows a drag must not open the tab where the finger started
    const i = g.current.over;
    setDrag(null);
    g.current.dragging = false;
    if (i >= 0 && i !== active) navigate(items[i].to);
  };

  const w = box?.w ?? 0;
  const lens = drag !== null;
  const pillStyle = box ? { width: w, transform: `translateX(${lens ? Math.min(Math.max(drag! - w / 2, 0), (navRef.current?.clientWidth ?? 0) - w) : box.x}px)` } : { opacity: 0 };
  return (
    <div className="pnav">
      <div className="pnav-inner">
        <nav ref={navRef} className="pill" aria-label={L("التنقل", "Navigation")}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { setDrag(null); g.current.dragging = false; }}
          onClickCapture={(e) => { if (g.current.suppress) { e.preventDefault(); e.stopPropagation(); g.current.suppress = false; } }}>
          {items.map((i, n) => <NavLink key={i.to} to={i.to} end={i.end} aria-label={i.label} title={i.label} draggable={false}
            className={lens && g.current.over === n ? "hover" : undefined} onClick={() => n !== active && tick()}>
            <span className="ic">{i.icon}</span><span className="lbl">{i.label}</span>{i.dot && <span className="nb" />}</NavLink>)}
          <span className={`pnav-glide ${moving ? "moving" : ""} ${lens ? "lens" : ""}`} style={pillStyle} aria-hidden />
        </nav>
        {onFab && <button className="fab" onClick={onFab} aria-label={fabLabel} title={fabLabel}>{fabIcon ?? <Plus size={28} strokeWidth={2.4} />}</button>}
      </div>
    </div>
  );
}

/**
 * Swipe back from anywhere on the screen, not only the edge (right-to-left in Arabic, left-to-right in English): the page
 * follows the finger, and past a third of the width (or with a quick flick) it slides away and the previous screen
 * glides in. It does what the screen's own back button does; tab screens and sheets ignore it, and so does anything that
 * scrolls sideways (carousels, maps, sliders) or takes text.
 */
export function SwipeBack({ roots }: { roots: string[] }) {
  const navigate = useNavigate();
  useEffect(() => {
    let sx = 0, sy = 0, st = 0, dx = 0, lock: "x" | "y" | null = null, on = false, dir = 1;
    let page: HTMLElement | null = null;
    const sideways = (el: Element | null) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.matches("input, textarea, select, [contenteditable], .leaflet-container, .overlay, [data-noswipe]")) return true;
        const cs = getComputedStyle(n);
        if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 2) return true;
      }
      return false;
    };
    const backBtn = () => Array.from(document.querySelectorAll<HTMLElement>("[data-back]")).find((b) => b.offsetParent !== null);
    const start = (e: TouchEvent) => {
      on = false;
      if (e.touches.length !== 1 || roots.includes(location.pathname) || document.querySelector(".overlay")) return;
      if (!backBtn() && !((history.state?.idx ?? 0) > 0)) return;
      if (sideways(e.target as Element)) return;
      const t = e.touches[0];
      sx = t.clientX; sy = t.clientY; st = performance.now(); dx = 0; lock = null; on = true;
      dir = document.documentElement.dir === "rtl" ? -1 : 1;
    };
    const move = (e: TouchEvent) => {
      if (!on) return;
      const t = e.touches[0];
      const ddx = (t.clientX - sx) * dir, ddy = t.clientY - sy;
      if (!lock) {
        if (Math.abs(ddx) < 10 && Math.abs(ddy) < 10) return;
        lock = ddx > 0 && Math.abs(ddx) > Math.abs(ddy) * 1.4 ? "x" : "y";
        if (lock === "y") { on = false; return; }
        page = document.querySelector<HTMLElement>("#root .app");
        if (!page) { on = false; return; }
        page.classList.add("swiping");
        page.style.transition = "none";
      }
      e.preventDefault();
      dx = Math.max(0, ddx);
      page!.style.transform = `translate3d(${dx * dir}px,0,0)`;
    };
    const end = () => {
      if (!on || lock !== "x" || !page) { on = false; return; }
      on = false;
      const p = page, w = window.innerWidth, v = dx / Math.max(1, performance.now() - st);
      const go = dx > w * 0.33 || (v > 0.45 && dx > 40);
      p.style.transition = "transform .26s cubic-bezier(.2,.8,.2,1)";
      p.style.transform = go ? `translate3d(${w * dir}px,0,0)` : "translate3d(0,0,0)";
      setTimeout(() => {
        if (go) {
          const b = backBtn();
          if (b) b.click(); else navigate(-1);
          document.documentElement.style.setProperty("--swipe-dir", String(dir));
          document.documentElement.classList.add("swipe-enter");
          setTimeout(() => document.documentElement.classList.remove("swipe-enter"), 320);
          tick();
        }
        requestAnimationFrame(() => { p.classList.remove("swiping"); p.style.transition = ""; p.style.transform = ""; });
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
  return null;
}

/** Starts every screen at the top (SPA navigation would otherwise keep the previous scroll position). */
export function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
