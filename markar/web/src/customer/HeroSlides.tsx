import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PHOTOS } from "../shared/art";
import { isRtl, L, pick } from "../shared/i18n";
import type { Config } from "./ctx";

/** The big picture on the home page: one, or several that take turns. Swipe or tap the dots to move, tap the picture to go. */
export function HeroSlides({ hero, orderLink }: { hero: Config["home_hero"]; orderLink: string }) {
  const nav = useNavigate();
  const slides = [
    { image_url: hero?.image_url || PHOTOS.book, title: (hero && pick(hero, "title")) || L("احجز غسلة بمكانك", "Book a wash where you are"),
      sub: (hero && pick(hero, "subtitle")) || L("كابتن مركار يوصلك وين ما تكون", "An mrcar captain comes to you"), link: "/order" },
    ...(hero?.slides ?? []).map((s) => ({ image_url: s.image_url, title: pick(s, "title"), sub: pick(s, "subtitle"), link: s.link || "/order" })),
  ];
  const n = slides.length;
  const [at, setAt] = useState(0);
  const [touched, setTouched] = useState(0); // a swipe or a tap on a dot starts the wait over
  const [reach, setReach] = useState(0); // pictures load one ahead, not all while the app opens
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const i = Math.min(at, n - 1);
  useEffect(() => { setReach((r) => Math.max(r, i)); const t = setTimeout(() => setReach((r) => Math.max(r, i + 1)), 1200); return () => clearTimeout(t); }, [i]);
  useEffect(() => {
    if (n < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden && !start.current) setAt((x) => (Math.min(x, n - 1) + 1) % n); }, Math.max(3, hero?.seconds || 5) * 1000);
    return () => clearInterval(t);
  }, [n, hero?.seconds, touched]);
  const go = (to: number) => { setAt((to + n) % n); setTouched((x) => x + 1); };
  const Arrow = isRtl() ? ArrowLeft : ArrowRight;
  return (
    <div className="hero-slides rise" style={{ marginTop: 14 }}
      onTouchStart={(e) => { swiped.current = false; start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchCancel={() => { start.current = null; }}
      onTouchEnd={(e) => {
        const s = start.current; start.current = null;
        if (!s || n < 2) return;
        const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        swiped.current = true;
        go(i + ((dx > 0) === isRtl() ? 1 : -1));
      }}>
      {slides.map((s, k) => (
        <button key={k} className={`book-hero ${k === i ? "on" : ""}`} aria-hidden={k !== i} tabIndex={k === i ? 0 : -1}
          onClick={() => { if (swiped.current) { swiped.current = false; return; } nav(s.link === "/order" ? orderLink : s.link); }}>
          {k <= reach && <img className="photo" src={s.image_url} alt="" draggable={false} style={s.image_url === PHOTOS.rider ? { objectPosition: "50% 6%" } : undefined} />}
          <span className="copy">
            {s.title && <b>{s.title}</b>}
            {s.sub && <span className="small" style={{ opacity: .9 }}>{s.sub}</span>}
            <span className="go"><Arrow size={22} /></span>
          </span>
        </button>
      ))}
      {n > 1 && <div className="dots">{slides.map((_, k) => <button key={k} className={k === i ? "on" : ""} onClick={() => go(k)} aria-label={L(`الصورة ${k + 1}`, `Picture ${k + 1}`)} aria-current={k === i} />)}</div>}
    </div>
  );
}
