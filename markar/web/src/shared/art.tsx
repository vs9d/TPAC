import { useId } from "react";

/**
 * Markar illustration kit: soft pastel car-care scenes drawn in SVG (no stock photos, works offline,
 * scales to any card size). Every service gets a stable tone + motif from its key.
 */
export type Tone = "sky" | "lav" | "peach" | "lime" | "pink" | "gold";
export type Motif = "bubbles" | "sparkle" | "wheel" | "gear" | "shine" | "mist" | "gift" | "plan" | "seat";

const TONES: Record<Tone, { a: string; b: string; c: string; ink: string }> = {
  sky: { a: "#e3f8fb", b: "#b5ebf2", c: "#12b5cb", ink: "#0b7f90" },
  lav: { a: "#efecff", b: "#d4ccff", c: "#7c6cf2", ink: "#5546c9" },
  peach: { a: "#fff0e6", b: "#ffd3b8", c: "#ff8a4c", ink: "#d0602a" },
  lime: { a: "#f1f8de", b: "#d6ec9f", c: "#78a71c", ink: "#557a0f" },
  pink: { a: "#ffeaf3", b: "#ffc6dd", c: "#ec5b9c", ink: "#c03a78" },
  gold: { a: "#fff6dc", b: "#f8df98", c: "#d4a82f", ink: "#9c7a14" },
};

const BY_KEY: Record<string, [Tone, Motif]> = {
  exterior: ["sky", "bubbles"], full: ["lav", "seat"], tyre_shine: ["peach", "wheel"], engine: ["lime", "gear"],
  wax: ["gold", "shine"], fragrance: ["pink", "mist"], interior: ["lav", "seat"], polish: ["gold", "shine"],
};
const ORDER: [Tone, Motif][] = [["sky", "bubbles"], ["lav", "sparkle"], ["peach", "shine"], ["lime", "bubbles"], ["pink", "sparkle"], ["gold", "shine"]];

export function artFor(key?: string | null, fallbackIndex = 0): [Tone, Motif] {
  if (key && BY_KEY[key]) return BY_KEY[key];
  let h = fallbackIndex;
  for (const ch of key ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ORDER[h % ORDER.length];
}
export const toneOf = (t: Tone) => TONES[t];

const star = (x: number, y: number, s: number) => `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`;
const drop = (x: number, y: number, s: number) =>
  `M${x} ${y - 1.6 * s}C${x + 1.05 * s} ${y - 0.3 * s} ${x + s} ${y + s} ${x} ${y + s}C${x - s} ${y + s} ${x - 1.05 * s} ${y - 0.3 * s} ${x} ${y - 1.6 * s}Z`;

function Car({ id, x = 0, y = 0, scale = 1, tone }: { id: string; x?: number; y?: number; scale?: number; tone: { c: string; ink: string } }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="165" cy="200" rx="128" ry="9" fill="rgba(17,27,51,.13)" />
      <path d="M40 168Q40 150 58 146L96 140L128 108Q136 100 148 100L206 100Q220 100 230 110L256 138L276 143Q290 147 290 162L290 170Q290 178 282 178L48 178Q40 178 40 170Z" fill={`url(#${id}body)`} />
      <path d="M134 138L150 114Q154 110 160 110L182 110L182 138Z" fill={`url(#${id}glass)`} />
      <path d="M190 138L190 110L206 110Q214 110 220 117L240 138Z" fill={`url(#${id}glass)`} />
      <path d="M58 153L282 153" stroke="#fff" strokeOpacity=".9" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M186 141L186 175" stroke="rgba(17,27,51,.10)" strokeWidth="2" />
      <rect x="276" y="150" width="12" height="7" rx="3.5" fill="#ffe9a8" />
      <rect x="41" y="152" width="9" height="7" rx="3.5" fill="#ff8a8a" />
      <rect x="196" y="146" width="14" height="3.5" rx="1.75" fill="rgba(17,27,51,.18)" />
      {[94, 240].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="178" r="24" fill="#1a2236" />
          <circle cx={cx} cy="178" r="12.5" fill="#e3e9f1" />
          <circle cx={cx} cy="178" r="12.5" fill="none" stroke={tone.c} strokeOpacity=".55" strokeWidth="3" />
          <circle cx={cx} cy="178" r="4" fill="#8a96ab" />
        </g>
      ))}
    </g>
  );
}

function Defs({ id, t }: { id: string; t: (typeof TONES)[Tone] }) {
  return (
    <defs>
      <linearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t.a} /><stop offset="1" stopColor={t.b} /></linearGradient>
      <linearGradient id={`${id}body`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".65" stopColor="#f1f4f9" /><stop offset="1" stopColor="#d9e0ea" /></linearGradient>
      <linearGradient id={`${id}glass`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2b3a5c" /><stop offset="1" stopColor={t.ink} /></linearGradient>
      <radialGradient id={`${id}glow`} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff" stopOpacity=".85" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
    </defs>
  );
}

function MotifLayer({ m, t }: { m: Motif; t: (typeof TONES)[Tone] }) {
  switch (m) {
    case "bubbles":
      return <g>
        {[[150, 98, 13], [170, 92, 17], [193, 96, 12], [210, 102, 9], [132, 104, 8], [228, 72, 7], [116, 70, 10], [262, 92, 6], [92, 96, 5]].map(([x, y, r], i) =>
          <circle key={i} cx={x} cy={y} r={r} fill="#fff" fillOpacity={i < 5 ? 0.92 : 0.6} stroke="#fff" strokeWidth="1.5" />)}
        {[[176, 86, 4], [154, 92, 3]].map(([x, y, r], i) => <circle key={`h${i}`} cx={x} cy={y} r={r} fill={t.c} fillOpacity=".25" />)}
        <path d={drop(60, 60, 7)} fill={t.c} fillOpacity=".55" /><path d={drop(282, 52, 5)} fill={t.c} fillOpacity=".45" />
      </g>;
    case "sparkle":
    case "seat":
      return <g>
        <path d={star(250, 62, 16)} fill="#fff" /><path d={star(78, 76, 10)} fill="#fff" fillOpacity=".9" /><path d={star(285, 110, 7)} fill={t.c} fillOpacity=".6" />
        {m === "seat" && <g transform="translate(150 28)" opacity=".95">
          <rect x="0" y="0" width="34" height="46" rx="12" fill="#fff" /><rect x="-4" y="40" width="48" height="16" rx="8" fill="#fff" />
          <rect x="8" y="8" width="18" height="26" rx="7" fill={t.c} fillOpacity=".25" />
        </g>}
      </g>;
    case "shine":
      return <g>
        <path d="M120 100L160 100L112 178L72 178Z" fill="#fff" fillOpacity=".55" />
        <path d="M176 100L192 100L144 178L128 178Z" fill="#fff" fillOpacity=".45" />
        <path d={star(254, 66, 15)} fill="#fff" /><path d={star(222, 90, 7)} fill={t.c} fillOpacity=".7" /><path d={star(76, 84, 9)} fill="#fff" />
      </g>;
    case "mist":
      return <g transform="translate(222 24)">
        <rect x="18" y="20" width="34" height="50" rx="11" fill="#fff" /><rect x="26" y="8" width="18" height="14" rx="4" fill="#fff" />
        <rect x="8" y="10" width="20" height="7" rx="3.5" fill={t.c} fillOpacity=".7" /><rect x="24" y="34" width="22" height="18" rx="6" fill={t.c} fillOpacity=".25" />
        {[[-4, 8, 3], [-14, 2, 2.5], [-12, 16, 2.5], [-24, 8, 2], [-26, 20, 1.8], [-34, 0, 1.6]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#fff" fillOpacity={0.95 - i * 0.12} />)}
      </g>;
    case "gear":
      return <g transform="translate(250 62)">
        <circle r="24" fill="#fff" />
        {Array.from({ length: 8 }).map((_, i) => <rect key={i} x="-5" y="-33" width="10" height="14" rx="3" fill="#fff" transform={`rotate(${i * 45})`} />)}
        <circle r="10" fill={t.c} fillOpacity=".45" /><path d={star(-176, 16, 9)} fill="#fff" />
      </g>;
    case "gift":
      return <g transform="translate(222 30)">
        <rect x="0" y="22" width="64" height="48" rx="10" fill="#fff" /><rect x="-4" y="12" width="72" height="16" rx="7" fill="#fff" />
        <rect x="28" y="12" width="8" height="58" fill={t.c} fillOpacity=".7" />
        <path d="M32 12C20 -4 6 4 14 12M32 12C44 -4 58 4 50 12" stroke={t.c} strokeOpacity=".8" strokeWidth="5" fill="none" strokeLinecap="round" />
      </g>;
    case "plan":
      return <g transform="translate(220 26)">
        <rect x="0" y="6" width="66" height="60" rx="12" fill="#fff" /><rect x="0" y="6" width="66" height="18" rx="9" fill={t.c} fillOpacity=".75" />
        {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={15 + c * 18} cy={36 + r * 10} r="3.2" fill={r * 3 + c < 5 ? t.c : "#dfe5ee"} />))}
      </g>;
    default:
      return null;
  }
}

/** A service / plan scene. Fills its box (use inside .art-card, .detail-hero or .thumb). */
export function ServiceArt({ k, index = 0, tone, motif, carless }: { k?: string | null; index?: number; tone?: Tone; motif?: Motif; carless?: boolean }) {
  const id = useId().replace(/:/g, "");
  const [t0, m0] = artFor(k, index);
  const t = TONES[tone ?? t0];
  const m = motif ?? m0;
  return (
    <svg viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Defs id={id} t={t} />
      <rect width="320" height="240" fill={`url(#${id}bg)`} />
      <circle cx="270" cy="30" r="96" fill={`url(#${id}glow)`} />
      <circle cx="20" cy="232" r="90" fill={t.c} fillOpacity=".10" />
      {m === "wheel" ? (
        <g transform="translate(160 128)">
          <circle r="86" fill="#1a2236" />
          <circle r="50" fill="#e3e9f1" />
          {Array.from({ length: 5 }).map((_, i) => <rect key={i} x="-6" y="-46" width="12" height="40" rx="6" fill="#b9c3d2" transform={`rotate(${i * 72})`} />)}
          <circle r="13" fill="#8a96ab" />
          <path d="M-70 -30A76 76 0 0 1 -20 -74" stroke="#fff" strokeOpacity=".55" strokeWidth="7" fill="none" strokeLinecap="round" />
          <path d={star(70, -70, 15)} fill="#fff" /><path d={star(92, -34, 7)} fill={t.c} />
        </g>
      ) : (
        <>
          {!carless && <Car id={id} tone={t} y={4} />}
          <MotifLayer m={m} t={t} />
        </>
      )}
    </svg>
  );
}

/** Big welcome scene for sign-in / onboarding. */
export function HeroArt({ tone = "sky" }: { tone?: Tone }) {
  const id = useId().replace(/:/g, "");
  const t = TONES[tone];
  return (
    <svg viewBox="0 0 400 360" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Defs id={id} t={t} />
      <linearGradient id={`${id}sky`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#dff6fa" /><stop offset=".55" stopColor="#c9effa" /><stop offset="1" stopColor="#ddd8ff" /></linearGradient>
      <rect width="400" height="360" fill={`url(#${id}sky)`} />
      <circle cx="330" cy="40" r="140" fill={`url(#${id}glow)`} />
      <circle cx="40" cy="330" r="120" fill="#7c6cf2" fillOpacity=".10" />
      <circle cx="200" cy="250" r="150" fill="#fff" fillOpacity=".35" />
      <Car id={id} tone={t} x={22} y={88} scale={1.1} />
      {[[190, 196, 16], [214, 188, 21], [242, 193, 15], [262, 200, 11], [168, 202, 10], [290, 168, 8], [140, 150, 12], [320, 196, 6], [116, 184, 6]].map(([x, y, r], i) =>
        <circle key={i} cx={x} cy={y} r={r} fill="#fff" fillOpacity={i < 5 ? 0.95 : 0.7} stroke="#fff" strokeWidth="1.5" />)}
      <path d={drop(80, 120, 9)} fill={t.c} fillOpacity=".55" /><path d={drop(350, 130, 7)} fill={t.c} fillOpacity=".45" /><path d={drop(110, 78, 5)} fill="#7c6cf2" fillOpacity=".4" />
      <path d={star(330, 236, 13)} fill="#fff" /><path d={star(66, 210, 9)} fill="#fff" />
    </svg>
  );
}
