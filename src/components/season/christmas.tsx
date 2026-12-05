"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { seasonGreeting, type SeasonSettings } from "@/lib/season";
import { useInstallOffer, InstallOfferLine } from "@/components/pwa/install";

/*
 * "كريسمس بغدادي" — the store's Christmas look with an Iraqi soul:
 * the eight-pointed star of Iraqi geometric art (the khatam) as gold stars, shanasheel lattice on the
 * bar, a palm tree dressed as a Christmas tree, Baghdad's skyline under snow, pine garlands on the menus.
 * Everything here renders nothing unless the admin has the theme on. The decorations themselves (snow,
 * lights, the hat, the edge ornaments, the festive styling) are the visitor's choice: "Christmas Mode",
 * switched on with one tap and remembered for this visit only (sessionStorage).
 */

interface Ctx { s: SeasonSettings; mode: boolean; setMode: (v: boolean) => void; snowOn: boolean; setSnowOn: (v: boolean) => void }
const SeasonCtx = createContext<Ctx | null>(null);
const SNOW_KEY = "tpac:snow-off";
export const MODE_KEY = "tpac:xmas-mode";

export function SeasonProvider({ season, children }: { season: SeasonSettings | null; children: React.ReactNode }) {
  const [snowOn, setSnow] = useState(true);
  const [mode, setModeState] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem(SNOW_KEY) === "1") setSnow(false); } catch { /* private mode */ }
    try { if (sessionStorage.getItem(MODE_KEY) === "1") setModeState(true); } catch { /* private mode */ }
  }, []);
  const value = useMemo<Ctx | null>(() => season && {
    s: season, mode,
    setMode: (v: boolean) => { setModeState(v); try { if (v) sessionStorage.setItem(MODE_KEY, "1"); else sessionStorage.removeItem(MODE_KEY); } catch { /* ignore */ } },
    snowOn: mode && season.snow && snowOn,
    setSnowOn: (v: boolean) => { setSnow(v); try { if (v) localStorage.removeItem(SNOW_KEY); else localStorage.setItem(SNOW_KEY, "1"); } catch { /* ignore */ } },
  }, [season, snowOn, mode]);
  // `contents`: no box of its own, so the sticky header and the layout behave exactly as before
  return <SeasonCtx.Provider value={value}><div className={season && mode ? "xmas contents" : "contents"}>{children}</div></SeasonCtx.Provider>;
}
export const useSeason = () => useContext(SeasonCtx);

/* ------------------------------------------------------------------ shared art */
/** The eight-pointed star of Iraqi geometric art: two squares, one turned 45°. */
export function khatamPath(cx: number, cy: number, R: number) {
  const r = (R * Math.cos(Math.PI / 4)) / Math.cos(Math.PI / 8);
  let d = "";
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8 - Math.PI / 2;
    const rad = k % 2 === 0 ? R : r;
    d += `${k ? "L" : "M"}${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)} `;
  }
  return `${d}Z`;
}
const GOLD = "#e8b84a";
const BULBS = ["#ff4d4f", "#ffd25a", "#3ddc84", "#4aa8ff", "#ff7ac6"];
/** a fixed "random", so the server and the phone draw the same thing */
const rnd = (k: number) => { const x = Math.sin(k * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

/** A palm tree dressed for Christmas: lights round the trunk, baubles in the fronds, a gold star on top, gifts below. */
export function ChristmasPalm({ className }: { className?: string }) {
  const trunk = (y: number) => 100 + Math.sin((250 - y) / 60) * 6; // a gentle lean
  const cx = trunk(96), cy = 92;
  const fronds: [number, number, number, number][] = [
    [40, 118, 62, 84], [52, 72, 72, 66], [84, 44, 92, 58], [124, 42, 116, 56], [160, 62, 136, 64], [174, 104, 146, 84], [150, 132, 132, 102], [64, 136, 78, 104],
  ];
  const spiral = Array.from({ length: 15 }, (_, i) => { const y = 240 - i * 10; return [trunk(y) + Math.sin(i * 1.25) * 9, y] as const; });
  const baubles: [number, number, string][] = [[52, 114, "#e5383b"], [68, 76, GOLD], [148, 72, "#e5383b"], [160, 108, GOLD], [134, 122, "#3d8bfd"], [76, 124, GOLD]];
  return (
    <svg viewBox="0 0 200 270" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="xm-glow"><stop offset="0" stopColor="#ffe08a" stopOpacity=".9" /><stop offset="1" stopColor="#ffe08a" stopOpacity="0" /></radialGradient>
      </defs>
      {/* the trunk with its diamond bark */}
      <path d={`M${trunk(250) - 10} 252 Q ${trunk(170) - 9} 170 ${cx - 6} ${cy + 4} L ${cx + 6} ${cy + 4} Q ${trunk(170) + 9} 170 ${trunk(250) + 10} 252 Z`} fill="#8a5a33" />
      {Array.from({ length: 13 }, (_, i) => { const y = 244 - i * 12; const x = trunk(y); return <path key={i} d={`M${x - 8} ${y} L${x} ${y - 6} L${x + 8} ${y}`} fill="none" stroke="#5f3b1f" strokeWidth={2} strokeLinecap="round" />; })}
      <polyline points={spiral.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#1b2b22" strokeWidth={1} opacity={0.7} />
      {spiral.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3} fill={BULBS[i % BULBS.length]} className="season-bulb" style={{ animationDelay: `${(i * 0.31) % 2.4}s` }} />)}
      {/* fronds, with snow on them */}
      {fronds.map(([tx, ty, qx, qy], i) => (
        <g key={i}>
          <path d={`M${cx} ${cy} Q ${qx} ${qy} ${tx} ${ty}`} fill="none" stroke={i % 2 ? "#2e8a4e" : "#237241"} strokeWidth={11} strokeLinecap="round" />
          <path d={`M${cx} ${cy} Q ${qx} ${qy} ${tx} ${ty}`} fill="none" stroke="#5cc07a" strokeWidth={1.6} strokeLinecap="round" opacity={0.8} />
          <ellipse cx={(qx + tx) / 2} cy={(qy + ty) / 2 - 5} rx={5} ry={2.2} fill="#fff" opacity={0.95} />
        </g>
      ))}
      {/* dates, then baubles hanging from the fronds */}
      {[[-8, 8], [0, 12], [8, 8], [-3, 16], [5, 16]].map(([dx, dy], i) => <circle key={i} cx={cx + dx!} cy={cy + dy!} r={3.4} fill="#c7772a" />)}
      {baubles.map(([x, y, c], i) => (
        <g key={i}><line x1={x} y1={y - 6} x2={x} y2={y - 1} stroke="#d9c38a" strokeWidth={1} /><circle cx={x} cy={y + 4} r={5.5} fill={c} /><circle cx={x - 1.8} cy={y + 2.2} r={1.6} fill="#fff" opacity={0.7} /></g>
      ))}
      {/* the star */}
      <circle cx={cx} cy={34} r={22} fill="url(#xm-glow)" className="season-twinkle" />
      <path d={khatamPath(cx, 34, 15)} fill={GOLD} stroke="#fff3c4" strokeWidth={1.2} />
      <path d={khatamPath(cx, 34, 6)} fill="#fff3c4" />
      {/* gifts */}
      <g transform="translate(44 228)"><rect width={34} height={26} rx={3} fill="#c62832" /><rect x={14} width={6} height={26} fill={GOLD} /><rect y={9} width={34} height={6} fill={GOLD} /><path d="M17 0 C 9 -10, 4 -2, 17 0 C 30 -2, 25 -10, 17 0Z" fill={GOLD} /></g>
      <g transform="translate(120 234)"><rect width={30} height={20} rx={3} fill="#1f7a46" /><rect x={12} width={6} height={20} fill="#e5383b" /><path d="M15 0 C 8 -8, 4 -1, 15 0 C 26 -1, 22 -8, 15 0Z" fill="#e5383b" /></g>
      <ellipse cx={100} cy={256} rx={92} ry={8} fill="#fff" opacity={0.95} />
    </svg>
  );
}

/** Baghdad under snow: shanasheel houses, a dome and minaret, a church tower, palms with lights. */
export function BaghdadSkyline({ className }: { className?: string }) {
  const night = "currentColor";
  const win = "#f6c860";
  const palm = (x: number, h: number, k: number) => (
    <g key={`p${x}`}>
      <path d={`M${x - 3} 120 Q ${x - 1} ${120 - h / 2} ${x + 2} ${120 - h} L ${x + 5} ${120 - h} Q ${x + 3} ${120 - h / 2} ${x + 4} 120 Z`} fill={night} />
      {[-1, -0.55, -0.15, 0.25, 0.65, 1].map((s, i) => <path key={i} d={`M${x + 3} ${120 - h} q ${s * 16} ${-10 + Math.abs(s) * 6} ${s * 28} ${4 + Math.abs(s) * 8}`} fill="none" stroke={night} strokeWidth={5} strokeLinecap="round" />)}
      {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={x + 1 + Math.sin(i * 1.6 + k) * 3} cy={120 - h + 10 + (i * (h - 14)) / 6} r={1.7} fill={BULBS[(i + k) % BULBS.length]} className="season-bulb" style={{ animationDelay: `${((i + k) * 0.4) % 2.4}s` }} />)}
    </g>
  );
  const house = (x: number, w: number, h: number, k: number) => (
    <g key={`h${x}`}>
      <rect x={x} y={120 - h} width={w} height={h} fill={night} />
      {/* the shanasheel: a wooden bay window on the upper floor */}
      <rect x={x + w * 0.18} y={120 - h + 8} width={w * 0.64} height={h * 0.34} rx={1.5} fill={night} stroke="#2c3b34" strokeWidth={1} />
      {Array.from({ length: 4 }, (_, i) => <rect key={i} x={x + w * 0.22 + i * w * 0.15} y={120 - h + 11} width={w * 0.1} height={h * 0.26} fill={rnd(x + i + k) > 0.35 ? win : "#24332c"} opacity={0.9} />)}
      <rect x={x + w * 0.4} y={120 - h * 0.38} width={w * 0.2} height={h * 0.38} rx={w * 0.1} fill="#24332c" />
      <path d={`M${x - 2} ${120 - h + 1} q ${w / 4} -5 ${w / 2} -1 t ${w / 2 + 4} 0 v 3 h ${-w - 4} z`} fill="#fff" />
    </g>
  );
  const stars: [number, number][] = [[90, 20], [260, 34], [470, 14], [640, 30], [880, 18], [1060, 36], [1150, 12]];
  const strung: [number, number][] = [[170, 73], [190, 79], [210, 83], [230, 85], [540, 79], [560, 82], [580, 82], [828, 76], [850, 76], [866, 73]];
  return (
    <svg viewBox="0 0 1200 120" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      {stars.map(([x, y], i) => <path key={i} d={khatamPath(x, y, 4 + (i % 3))} fill={GOLD} className="season-twinkle" style={{ animationDelay: `${i * 0.5}s` }} />)}
      {palm(40, 80, 0)}
      {house(80, 70, 56, 1)}
      {house(160, 54, 44, 2)}
      {/* dome and minaret */}
      <path d="M250 120 V 84 H 330 V 120 Z" fill={night} />
      <path d="M254 86 Q 254 46 290 40 Q 326 46 326 86 Z" fill={night} />
      <path d="M266 58 Q 276 45 290 42 Q 304 45 314 58 Q 300 51 290 52 Q 280 51 266 58 Z" fill="#fff" />
      <rect x={288} y={28} width={4} height={14} fill={night} />
      <rect x={346} y={30} width={14} height={90} fill={night} />
      <rect x={342} y={50} width={22} height={5} rx={2} fill={night} />
      <path d="M346 30 L353 14 L360 30 Z" fill={night} />
      <path d="M344 49 h 18 v 2 h -18 z M347 29 l 6 -3 l 6 3 z" fill="#fff" />
      {palm(395, 92, 2)}
      {house(430, 84, 62, 3)}
      {house(520, 60, 48, 4)}
      {palm(600, 70, 3)}
      {/* the Christmas palm in the middle, with its star */}
      {palm(700, 104, 1)}
      <path d={khatamPath(703, 10, 7)} fill={GOLD} />
      {house(740, 70, 54, 5)}
      {/* church tower with its cross */}
      <rect x={830} y={46} width={34} height={74} fill={night} />
      <path d="M826 48 L847 22 L868 48 Z" fill={night} />
      <rect x={845.5} y={6} width={3} height={18} fill={night} />
      <rect x={840} y={11} width={14} height={3} fill={night} />
      <rect x={840} y={62} width={14} height={20} rx={7} fill={win} opacity={0.9} />
      <path d="M826 48 L847 22 L851 27 L834 48 Z" fill="#fff" />
      {house(880, 66, 50, 6)}
      {palm(975, 84, 4)}
      {house(1010, 76, 60, 7)}
      {house(1094, 54, 42, 8)}
      {palm(1165, 74, 0)}
      {/* lights strung between the rooftops */}
      <path d="M150 66 Q 200 84 250 86 M520 72 Q 560 86 600 80 M810 70 Q 840 80 880 70" fill="none" stroke="#3a4a43" strokeWidth={1} />
      {strung.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2} fill={BULBS[i % BULBS.length]} className="season-bulb" style={{ animationDelay: `${(i * 0.35) % 2.4}s` }} />)}
      {/* snow on the ground */}
      <path d="M0 116 Q 60 110 120 115 T 240 114 T 360 116 T 480 113 T 600 116 T 720 113 T 840 116 T 960 113 T 1080 116 T 1200 114 V 120 H 0 Z" fill="#fff" />
    </svg>
  );
}

/* ------------------------------------------------------------------ the festive bar */
export function FestiveBar() {
  const c = useSeason();
  const { locale } = useI18n();
  const offer = useInstallOffer();
  const [greet, setGreet] = useState("");
  useEffect(() => setGreet(seasonGreeting(new Date(), locale === "ar")), [locale]);
  const ar = locale === "ar";
  // while the app can be installed on this phone, the top bar offers it (festive in season, dark otherwise)
  if (offer.show) {
    return (
      <div className={c ? "season-bar relative overflow-hidden text-white" : "relative bg-night text-white"} data-season={c ? "christmas" : undefined} data-install-bar>
        <InstallOfferLine ar={ar} onOpen={offer.open} onClose={offer.close} />
      </div>
    );
  }
  if (!c) return null;
  const text = ar ? c.s.banner_ar : c.s.banner_en;
  const href = c.s.link ? (c.s.link.startsWith("/") ? `/${locale}${c.s.link}` : c.s.link) : null;
  return (
    <div className="season-bar relative overflow-hidden text-white" data-season="christmas">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="season-twinkle absolute start-4 top-1/2 hidden size-4 -translate-y-1/2 md:block"><path d={khatamPath(10, 10, 10)} fill={GOLD} /></svg>
      <div className="container-x relative flex min-h-10 items-center justify-center gap-3 py-1.5 pe-10 ps-10 text-center text-[0.8rem] font-semibold md:pe-16 md:ps-16">
        {greet && <span className="hidden shrink-0 rounded-full bg-[#e8b84a] px-2.5 py-0.5 text-[0.72rem] font-bold text-[#3a0a10] md:inline">{greet}</span>}
        {text && (href ? <Link href={href} className="underline-offset-4 hover:underline">{text}</Link> : <span>{text}</span>)}
        {c.mode && c.s.snow && (
          <button type="button" onClick={() => c.setSnowOn(!c.snowOn)} aria-pressed={c.snowOn}
            aria-label={ar ? (c.snowOn ? "إيقاف الثلج" : "تشغيل الثلج") : (c.snowOn ? "Stop the snow" : "Let it snow")}
            className="absolute end-1 grid size-9 place-items-center rounded-full text-base transition-opacity hover:bg-white/15 md:end-4" title={ar ? "الثلج" : "Snow"}>
            <span className={c.snowOn ? "" : "opacity-50 grayscale"} aria-hidden>❄️</span>
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ snow (and gold stars) */
/**
 * Snow over the page, with a few gold eight-pointed stars drifting among the flakes. Never blocks a tap,
 * paused in a hidden tab, off for anyone who asked their phone for reduced motion; customers can stop it.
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
    const flake = document.createElement("canvas");
    flake.width = flake.height = 32;
    const fg = flake.getContext("2d")!;
    const g = fg.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,.95)");
    g.addColorStop(0.62, "rgba(150,178,206,.55)");
    g.addColorStop(1, "rgba(150,178,206,0)");
    fg.fillStyle = g;
    fg.fillRect(0, 0, 32, 32);
    const star = document.createElement("canvas");
    star.width = star.height = 40;
    const sg = star.getContext("2d")!;
    sg.shadowColor = "rgba(255,210,110,.9)";
    sg.shadowBlur = 6;
    sg.fillStyle = GOLD;
    sg.fill(new Path2D(khatamPath(20, 20, 13)));
    let W = 0, H = 0;
    type P = { x: number; y: number; r: number; vy: number; ph: number; sw: number; a: number; gold: boolean; rot: number; vr: number };
    let ps: P[] = [];
    const make = (top: boolean): P => {
      const gold = Math.random() < 0.12;
      return { x: Math.random() * W, y: top ? -12 : Math.random() * H, r: gold ? 5 + Math.random() * 3 : 2 + Math.random() * 4.5, vy: gold ? 14 + Math.random() * 14 : 18 + Math.random() * 38, ph: Math.random() * 6.28, sw: 0.6 + Math.random() * 1.2, a: gold ? 0.85 : 0.55 + Math.random() * 0.45, gold, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 1.2 };
    };
    const resize = () => {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      // light snow: a few dozen flakes, never more than 60
      const n = Math.max(24, Math.min(60, Math.round((W * H) / 22000)));
      ps = Array.from({ length: n }, () => make(false));
    };
    resize();
    let raf = 0, last = performance.now();
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]!;
        p.ph += dt * p.sw;
        p.y += p.vy * dt * (0.6 + p.r / 8);
        p.x += Math.sin(p.ph) * 14 * dt;
        if (p.y > H + 12) ps[i] = make(true);
        if (p.gold) {
          p.rot += p.vr * dt;
          ctx.globalAlpha = p.a * (0.7 + 0.3 * Math.sin(p.ph * 3));
          const cos = Math.cos(p.rot) * dpr, sin = Math.sin(p.rot) * dpr;
          ctx.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr);
          ctx.drawImage(star, -p.r * 1.5, -p.r * 1.5, p.r * 3, p.r * 3);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else {
          ctx.globalAlpha = p.a;
          ctx.drawImage(flake, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
        }
      }
    };
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); document.removeEventListener("visibilitychange", vis); ctx.clearRect(0, 0, canvas.width, canvas.height); };
  }, [on]);
  if (!on) return null;
  return <canvas ref={ref} aria-hidden="true" data-season-snow className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />;
}

/* ------------------------------------------------------------------ the pine garland */
/** A pine garland with snow on it, baubles, gold stars and twinkling lights, drawn to the width it hangs across. */
function Garland({ width, sag = 12 }: { width: number; sag?: number }) {
  const gap = width < 640 ? 66 : 86;
  const n = Math.max(1, Math.round(width / gap));
  const step = width / n;
  const at = (i: number, t: number): [number, number] => {
    const x0 = i * step, x2 = (i + 1) * step, x1 = (x0 + x2) / 2;
    const y0 = 6, y1 = 6 + sag * 2;
    return [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t ** 2 * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t ** 2 * y0];
  };
  const tufts: React.ReactNode[] = [], snow: React.ReactNode[] = [], lights: React.ReactNode[] = [], hangs: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= 15; j++) {
      const [x, y] = at(i, j / 15);
      const k = i * 100 + j;
      tufts.push(<circle key={`t${k}`} cx={x + (rnd(k) - 0.5) * 4} cy={y + (rnd(k + 1) - 0.5) * 4} r={4.6 + rnd(k + 2) * 2} fill={["#1c5a36", "#25703f", "#174a2c", "#2f8a4c"][Math.floor(rnd(k + 3) * 4)]} />);
    }
    [0.12, 0.42, 0.78].forEach((t, j) => { const [x, y] = at(i, t); snow.push(<ellipse key={`s${i}-${j}`} cx={x} cy={y - 4.5} rx={5 + rnd(i * 7 + j) * 3} ry={2.2} fill="#fff" />); });
    [0.27, 0.62, 0.93].forEach((t, j) => {
      const [x, y] = at(i, t);
      const c = BULBS[(i * 3 + j) % BULBS.length]!;
      lights.push(<g key={`l${i}-${j}`} className="season-bulb" style={{ animationDelay: `${((i * 3 + j) * 0.29) % 2.4}s` }}><circle cx={x} cy={y + 3} r={5.5} fill={c} opacity={0.3} /><circle cx={x} cy={y + 3} r={2.6} fill={c} /></g>);
    });
    const [hx, hy] = at(i, 0.5);
    const kind = i % 3;
    hangs.push(
      <g key={`h${i}`} className="season-swing" style={{ transformOrigin: `${hx}px ${hy}px`, animationDelay: `${(i * 0.45) % 3}s` }}>
        <line x1={hx} y1={hy} x2={hx} y2={hy + 7} stroke="#d9c38a" strokeWidth={1} />
        {kind === 2
          ? <path d={khatamPath(hx, hy + 14, 7.5)} fill={GOLD} stroke="#fff3c4" strokeWidth={0.8} />
          : <><rect x={hx - 2} y={hy + 6} width={4} height={3} rx={1} fill="#c9a24a" /><circle cx={hx} cy={hy + 14.5} r={6.2} fill={kind ? GOLD : "#d62f3a"} /><circle cx={hx - 2} cy={hy + 12.4} r={1.8} fill="#fff" opacity={0.75} /></>}
      </g>,
    );
  }
  return (
    <svg width={width} height={sag + 34} viewBox={`0 0 ${width} ${sag + 34}`} className="block overflow-visible">
      {hangs}{tufts}{snow}{lights}
    </svg>
  );
}

function GarlandStrip({ className, sag }: { className: string; sag?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} aria-hidden="true" className={`pointer-events-none ${className}`} data-season-lights>{w > 0 && <Garland width={w} sag={sag} />}</div>;
}

/** The garland hanging under the header. */
export function HeaderLights() {
  const c = useSeason();
  if (!c?.mode || !c.s.lights) return null;
  return <GarlandStrip className="absolute inset-x-0 top-full -mt-2" />;
}

/* ------------------------------------------------------------------ menus */
/** Garland across the top of the phone menu. */
export function MenuGarland() {
  const c = useSeason();
  if (!c?.mode || !c.s.lights) return null;
  return <GarlandStrip className="relative -mb-4 -mt-2 h-10" sag={9} />;
}

/** The phone menu's Christmas card: the palm tree, the greeting, and a way to the gift designer. */
export function MenuSeasonCard() {
  const c = useSeason();
  const { locale } = useI18n();
  if (!c) return null;
  const ar = locale === "ar";
  return (
    <div className="season-night relative overflow-hidden rounded-3xl p-4 text-white" data-season-menu>
      <div className="relative z-10 max-w-[64%]">
        <p className="text-[0.72rem] font-bold text-[#e8b84a]">{ar ? "كريسمس بغدادي 🎄" : "A Baghdad Christmas 🎄"}</p>
        <p className="mt-1 font-[family-name:var(--font-display)] text-lg font-extrabold leading-snug">{ar ? "عيد ميلاد مجيد وسنة حلوة من TPAC" : "Merry Christmas & a sweet new year from TPAC"}</p>
        <Link href={`/${locale}/design`} className="mt-3 inline-flex h-10 items-center rounded-full bg-[#e8b84a] px-4 text-sm font-bold text-[#3a0a10]">{ar ? "صمم هديتك 🎁" : "Design a gift 🎁"}</Link>
      </div>
      <ChristmasPalm className="absolute -bottom-1 end-1 h-[150px] w-auto" />
    </div>
  );
}

/* ------------------------------------------------------------------ santa hat on the logo */
export function SantaHat() {
  const c = useSeason();
  if (!c?.mode || !c.s.hat) return null;
  return (
    <svg aria-hidden="true" viewBox="0 0 40 34" className="pointer-events-none absolute -right-[9px] -top-[13px] w-[26px] rotate-[18deg] md:-top-[14px] md:w-[29px]" data-season-hat>
      <path d="M5 27 C 9 13, 17 4, 28 5 C 33 6, 36 11, 35 17 C 31 13, 26 12, 23 15 C 20 18, 19 23, 19 27 Z" fill="#d62f3a" />
      <path d="M23 15 C 26 12, 31 13, 35 17" fill="none" stroke="#a51d27" strokeWidth={1.2} />
      <rect x={2} y={25} width={22} height={7} rx={3.5} fill="#fff" stroke="#e5e7eb" strokeWidth={0.8} />
      <circle cx={35} cy={18.5} r={4} fill="#fff" stroke="#e5e7eb" strokeWidth={0.8} />
    </svg>
  );
}

/* ------------------------------------------------------------------ footer */
/** Baghdad's skyline under snow, standing on the footer. */
export function FooterSnow() {
  const c = useSeason();
  if (!c?.mode) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 bottom-full h-[64px] text-night md:inset-x-14 md:h-[104px]" data-season-footer>
      <BaghdadSkyline className="h-full w-full" />
    </div>
  );
}

/* ------------------------------------------------------------------ homepage */
/** Under the hero: a night over Baghdad, the Christmas palm, and the gift designer. */
export function SeasonHomeBanner() {
  const c = useSeason();
  const { locale } = useI18n();
  const [greet, setGreet] = useState("");
  useEffect(() => setGreet(seasonGreeting(new Date(), locale === "ar")), [locale]);
  if (!c) return null;
  const ar = locale === "ar";
  const stars: [number, number][] = [[8, 14], [22, 40], [36, 10], [55, 28], [70, 12], [86, 34], [94, 8], [48, 6]];
  return (
    <section className="container-x mt-8 md:mt-12" data-season-home>
      <div className="season-night relative isolate overflow-hidden rounded-[2rem] px-6 pb-28 pt-8 text-white md:rounded-[2.75rem] md:px-12 md:pb-36 md:pt-12">
        {stars.map(([x, y], i) => (
          <svg key={i} aria-hidden="true" viewBox="0 0 20 20" className="season-twinkle absolute -z-10" style={{ left: `${x}%`, top: `${y}%`, width: 8 + (i % 3) * 5, animationDelay: `${i * 0.4}s` }}><path d={khatamPath(10, 10, 10)} fill={GOLD} /></svg>
        ))}
        <div className="relative z-10 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#e8b84a]/60 px-3 py-1 text-xs font-bold text-[#e8b84a]">{ar ? "كريسمس بغدادي 🎄" : "A Baghdad Christmas 🎄"}</span>
            {greet && <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">{greet}</span>}
          </div>
          <h2 className="mt-4 font-[family-name:var(--font-display)] text-3xl font-extrabold leading-tight md:text-5xl">{ar ? "هديتك هالعيد… مطبوعة باسمه" : "This Christmas, a gift with their name on it"}</h2>
          <p className="mt-3 max-w-md text-white/80 md:text-lg">{ar ? "صمم هودي أو تيشيرت خاص لأحبابك — بالاسم، بالصورة، بالتاريخ اللي يعنيلكم. يوصل لكل المحافظات." : "Design a hoodie or tee just for them — their name, your photo, your date. Delivered across Iraq."}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/${locale}/design`} className="inline-flex h-12 items-center rounded-full bg-[#e8b84a] px-6 font-[family-name:var(--font-display)] font-bold text-[#3a0a10] transition-transform hover:scale-[1.03]">{ar ? "صمم هديتك 🎁" : "Design a gift 🎁"}</Link>
            <Link href={`/${locale}/couples`} className="inline-flex h-12 items-center rounded-full border border-white/40 px-6 font-[family-name:var(--font-display)] font-bold hover:bg-white/10">{ar ? "هدايا للمرتبطين 💞" : "Gifts for couples 💞"}</Link>
          </div>
        </div>
        <BaghdadSkyline className="pointer-events-none absolute inset-x-0 bottom-0 h-[70px] w-full text-[#081320] md:h-[120px]" />
        <ChristmasPalm className="pointer-events-none absolute -bottom-1 end-3 h-[190px] w-auto md:end-14 md:h-[330px]" />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Christmas Mode switch + edge ornaments */
/** One string of ornaments hanging from a top corner: a gold khatam star, red and pine baubles. */
function Ornaments({ side }: { side: "left" | "right" }) {
  const items: { x: number; len: number; kind: "star" | "red" | "pine" | "gold"; r: number }[] = [
    { x: 14, len: 46, kind: "red", r: 9 }, { x: 40, len: 82, kind: "star", r: 11 }, { x: 64, len: 30, kind: "pine", r: 7 }, { x: 86, len: 58, kind: "gold", r: 8 },
  ];
  const fill = { red: "#c0272f", pine: "#2f6b4f", gold: GOLD, star: GOLD } as const;
  return (
    <svg aria-hidden="true" viewBox="0 0 100 120" className={`pointer-events-none fixed top-0 z-[44] h-[92px] w-[78px] md:h-[132px] md:w-[110px] ${side === "left" ? "left-0" : "right-0 -scale-x-100"}`} data-season-edge={side}>
      {items.map((o, i) => (
        <g key={i} className="season-swing" style={{ transformOrigin: `${o.x}px 0px`, animationDelay: `${i * 0.6}s` }}>
          <line x1={o.x} y1={0} x2={o.x} y2={o.len} stroke={GOLD} strokeOpacity={0.7} strokeWidth={0.8} />
          {o.kind === "star"
            ? <path d={khatamPath(o.x, o.len + o.r, o.r)} fill={GOLD} className="season-twinkle" />
            : <>
                <rect x={o.x - 2.2} y={o.len - 1} width={4.4} height={3.4} rx={0.8} fill={GOLD} />
                <circle cx={o.x} cy={o.len + o.r + 1.5} r={o.r} fill={fill[o.kind]} />
                <circle cx={o.x - o.r * 0.35} cy={o.len + o.r * 0.6 + 1.5} r={o.r * 0.28} fill="#fff" fillOpacity={0.55} />
              </>}
        </g>
      ))}
    </svg>
  );
}

/**
 * "Activate Christmas Mode 🎄" for visitors: a small pill opposite the WhatsApp button. On → snow, lights,
 * the hat on the logo and ornaments on the edges; the pill gives way to a small button that turns it off.
 * Remembered for this visit (sessionStorage); nothing extra runs until it's switched on.
 */
export function ChristmasModeToggle() {
  const c = useSeason();
  const { locale } = useI18n();
  const path = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!c || !ready) return null;
  const ar = locale === "ar";
  const onDesign = /\/design(\/|$)/.test(path);
  const onProduct = /\/product\//.test(path);
  const bottom = onDesign ? "bottom-28" : onProduct ? "bottom-24 md:bottom-6" : "bottom-5 sm:bottom-6";
  return (
    <>
      {c.mode && <><Ornaments side="left" /><Ornaments side="right" /></>}
      {c.mode ? (
        <button type="button" onClick={() => c.setMode(false)} data-xmas-off
          aria-label={ar ? "إيقاف وضع الكريسمس" : "Turn off Christmas Mode"} title={ar ? "إيقاف وضع الكريسمس" : "Turn off Christmas Mode"}
          className={`fixed right-4 z-30 grid size-11 place-items-center rounded-full border border-[#e8b84a]/70 bg-[#0b1b2e]/90 text-base text-white shadow-[0_10px_24px_-10px_rgba(11,27,46,.8)] backdrop-blur transition hover:scale-105 active:scale-95 sm:right-6 ${bottom}`}>
          <span aria-hidden className="relative">🎄<span className="absolute -bottom-1 -right-2 grid size-4 place-items-center rounded-full bg-white text-[10px] font-bold leading-none text-[#0b1b2e]">✕</span></span>
        </button>
      ) : (
        <button type="button" onClick={() => c.setMode(true)} data-xmas-on
          className={`group fixed right-4 z-30 inline-flex h-11 items-center gap-2 rounded-full border border-[#e8b84a]/70 bg-[linear-gradient(135deg,#0b1b2e,#12304b)] ps-3 pe-4 text-[0.8rem] font-bold text-white shadow-[0_12px_28px_-10px_rgba(11,27,46,.8)] transition hover:scale-[1.03] active:scale-95 sm:right-6 ${bottom}`}>
          <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 transition-transform group-hover:rotate-45"><path d={khatamPath(10, 10, 10)} fill={GOLD} /></svg>
          {ar ? "فعّل وضع الكريسمس 🎄" : "Activate Christmas Mode 🎄"}
        </button>
      )}
    </>
  );
}
