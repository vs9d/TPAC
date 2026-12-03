"use client";
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { seasonGreeting, type SeasonSettings } from "@/lib/season";

interface Ctx { s: SeasonSettings; snowOn: boolean; setSnowOn: (v: boolean) => void }
const SeasonCtx = createContext<Ctx | null>(null);
const SNOW_KEY = "tpac:snow-off";

/** The Christmas look, when the admin has it on. Everything below renders nothing otherwise. */
export function SeasonProvider({ season, children }: { season: SeasonSettings | null; children: React.ReactNode }) {
  const [snowOn, setSnow] = useState(true);
  useEffect(() => {
    try { if (localStorage.getItem(SNOW_KEY) === "1") setSnow(false); } catch { /* private mode */ }
  }, []);
  const value = useMemo<Ctx | null>(() => season && {
    s: season, snowOn: season.snow && snowOn,
    setSnowOn: (v: boolean) => { setSnow(v); try { if (v) localStorage.removeItem(SNOW_KEY); else localStorage.setItem(SNOW_KEY, "1"); } catch { /* ignore */ } },
  }, [season, snowOn]);
  return <SeasonCtx.Provider value={value}>{children}</SeasonCtx.Provider>;
}
export const useSeason = () => useContext(SeasonCtx);

/* ------------------------------------------------------------------ the festive bar */
export function FestiveBar() {
  const c = useSeason();
  const { locale } = useI18n();
  const [greet, setGreet] = useState("");
  useEffect(() => setGreet(seasonGreeting(new Date(), locale === "ar")), [locale]);
  if (!c) return null;
  const ar = locale === "ar";
  const text = ar ? c.s.banner_ar : c.s.banner_en;
  const href = c.s.link ? (c.s.link.startsWith("/") ? `/${locale}${c.s.link}` : c.s.link) : null;
  return (
    <div className="season-bar relative overflow-hidden text-white" data-season="christmas">
      <div className="container-x relative flex min-h-10 items-center justify-center gap-3 py-1.5 pe-10 ps-10 text-center text-[0.8rem] font-semibold md:pe-16 md:ps-16">
        {greet && <span className="hidden shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[0.72rem] md:inline">{greet}</span>}
        {text && (href ? <Link href={href} className="underline-offset-4 hover:underline">{text}</Link> : <span>{text}</span>)}
        {c.s.snow && (
          <button type="button" onClick={() => c.setSnowOn(!c.snowOn)} aria-pressed={c.snowOn}
            aria-label={ar ? (c.snowOn ? "إيقاف الثلج" : "تشغيل الثلج") : (c.snowOn ? "Stop the snow" : "Let it snow")}
            className="absolute end-2 grid size-9 place-items-center rounded-full text-base transition-opacity hover:bg-white/15 md:end-4" title={ar ? "الثلج" : "Snow"}>
            <span className={c.snowOn ? "" : "opacity-50 grayscale"} aria-hidden>❄️</span>
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ snow */
/**
 * Light snowfall over the page (never blocks a tap). A white flake with a faint blue-grey halo, so it
 * shows on the light theme as well as the dark one. Few flakes, paused when the tab is hidden, and off
 * for anyone who asked their phone for reduced motion.
 */
export function Snowfall() {
  const c = useSeason();
  const ref = useRef<HTMLCanvasElement>(null);
  const on = !!c?.snowOn;
  useEffect(() => {
    if (!on || !ref.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // one pre-drawn flake, scaled per flake (cheap on phones)
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 32;
    const sg = sprite.getContext("2d")!;
    const g = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,.95)");
    g.addColorStop(0.62, "rgba(150,178,206,.55)");
    g.addColorStop(1, "rgba(150,178,206,0)");
    sg.fillStyle = g;
    sg.fillRect(0, 0, 32, 32);
    let W = 0, H = 0;
    type Flake = { x: number; y: number; r: number; vy: number; ph: number; sw: number; a: number };
    let flakes: Flake[] = [];
    const make = (top: boolean): Flake => ({ x: Math.random() * W, y: top ? -10 : Math.random() * H, r: 2 + Math.random() * 4.5, vy: 18 + Math.random() * 38, ph: Math.random() * Math.PI * 2, sw: 0.6 + Math.random() * 1.2, a: 0.55 + Math.random() * 0.45 });
    const resize = () => {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(28, Math.min(80, Math.round((W * H) / 16000)));
      flakes = Array.from({ length: n }, () => make(false));
    };
    resize();
    let raf = 0, last = performance.now();
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i]!;
        f.ph += dt * f.sw;
        f.y += f.vy * dt * (0.6 + f.r / 8);
        f.x += Math.sin(f.ph) * 14 * dt;
        if (f.y > H + 10) flakes[i] = make(true);
        ctx.globalAlpha = f.a;
        ctx.drawImage(sprite, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
    };
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); document.removeEventListener("visibilitychange", vis); ctx.clearRect(0, 0, W, H); };
  }, [on]);
  if (!on) return null;
  return <canvas ref={ref} aria-hidden="true" data-season-snow className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />;
}

/* ------------------------------------------------------------------ lights under the header */
const BULBS = ["#e5383b", "#f6c344", "#2fb36b", "#3d8bfd", "#f472b6"];
export function HeaderLights() {
  const c = useSeason();
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!c?.s.lights || !ref.current) return;
    const el = ref.current;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [c?.s.lights]);
  if (!c?.s.lights) return null;
  const gap = w < 640 ? 46 : 58;
  const n = Math.max(1, Math.floor(w / gap));
  const step = w / n;
  // the wire: a gentle sag between hooks; one bulb hangs from the bottom of each sag
  const wire = Array.from({ length: n }, (_, i) => `Q ${(i + 0.5) * step} 11 ${(i + 1) * step} 2`).join(" ");
  return (
    <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full h-6 overflow-visible" data-season-lights>
      {w > 0 && (
        <svg width={w} height={26} viewBox={`0 0 ${w} 26`} className="block">
          <path d={`M 0 2 ${wire}`} fill="none" stroke="currentColor" strokeWidth={1.2} className="text-ink/45" />
          {Array.from({ length: n }, (_, i) => {
            const x = (i + 0.5) * step;
            const col = BULBS[i % BULBS.length]!;
            return (
              <g key={i} className="season-bulb" style={{ animationDelay: `${(i * 0.37) % 2.4}s` }}>
                <circle cx={x} cy={15} r={7} fill={col} opacity={0.28} />
                <rect x={x - 2} y={6.5} width={4} height={3.5} rx={1} className="fill-ink/60" />
                <ellipse cx={x} cy={14.5} rx={3.3} ry={4.6} fill={col} />
                <ellipse cx={x - 1} cy={13} rx={1} ry={1.6} fill="#fff" opacity={0.7} />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ santa hat on the logo */
export function SantaHat() {
  const c = useSeason();
  if (!c?.s.hat) return null;
  // sits on the right end of the T's bar, tipped to the side
  return (
    <svg aria-hidden="true" viewBox="0 0 40 34" className="pointer-events-none absolute -right-[9px] -top-[13px] w-[26px] rotate-[18deg] md:-top-[14px] md:w-[29px]" data-season-hat>
      <path d="M5 27 C 9 13, 17 4, 28 5 C 33 6, 36 11, 35 17 C 31 13, 26 12, 23 15 C 20 18, 19 23, 19 27 Z" fill="#d62f3a" />
      <path d="M23 15 C 26 12, 31 13, 35 17" fill="none" stroke="#a51d27" strokeWidth={1.2} />
      <rect x={2} y={25} width={22} height={7} rx={3.5} fill="#fff" stroke="#e5e7eb" strokeWidth={0.8} />
      <circle cx={35} cy={18.5} r={4} fill="#fff" stroke="#e5e7eb" strokeWidth={0.8} />
    </svg>
  );
}

/* ------------------------------------------------------------------ snow on the footer */
export function FooterSnow() {
  const c = useSeason();
  if (!c) return null;
  return (
    <svg aria-hidden="true" viewBox="0 0 1200 40" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-8 top-1.5 h-5 w-[calc(100%-4rem)] drop-shadow-[0_2px_2px_rgba(0,0,0,.45)] md:inset-x-14 md:top-2 md:h-7 md:w-[calc(100%-7rem)]" data-season-footer>
      <path fill="#ffffff" d="M0 12 C0 4 5 0 16 0 H1184 C1195 0 1200 4 1200 12 C1170 22 1150 12 1128 18 C1100 27 1082 10 1052 15 C1020 22 1004 34 976 24 C952 15 930 12 904 18 C872 26 860 14 828 16 C796 18 780 30 752 26 C724 22 712 10 684 12 C652 14 640 28 612 26 C584 24 568 12 540 14 C508 16 492 30 464 28 C436 26 424 12 396 12 C364 12 352 26 324 24 C296 22 280 10 252 12 C220 14 208 30 180 26 C152 22 140 10 112 12 C82 14 66 28 40 22 C22 18 10 18 0 12 Z" />
    </svg>
  );
}
