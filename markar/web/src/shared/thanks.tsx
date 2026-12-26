import type { CSSProperties } from "react";
import { L } from "./i18n";

/** The thank-you stickers a customer sends the captain. The keys match server/src/services/thanks.ts. */
export const STICKERS: { key: string; lines: [string, string]; en: string; bg: string; tilt: number; art: string }[] = [
  { key: "hand", lines: ["عاشت إيدك", "كابتن"], en: "Bless your hands, captain", bg: "#feca02", tilt: -5,
    art: `<g transform="translate(60 47) scale(1.08)" fill="#fff" stroke="#151517" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"><path d="M-22 -4h11v25h-11z"/><path d="M-11 0C-4 -4 0 -12 0 -23c8 -2 12 5 8 17h11c6 0 7 5 5 9 2 3 1 7 -2 8 1 4 -1 7 -4 8 0 4 -3 5 -7 5h-12c-4 0 -7 -2 -10 -3z"/></g>` },
  { key: "star", lines: ["كفو منك", "يا بطل"], en: "Well done, champ", bg: "#0aa7b8", tilt: 4,
    art: `<path d="M60 13l10.500 21.500 23.500 3.400-17 16.600 4 23.500-21-11.100-21 11.100 4-23.500-17-16.600 23.500-3.400z" fill="#feca02" stroke="#151517" stroke-width="3.6" stroke-linejoin="round"/><ellipse fill="#151517" cx="53" cy="44" rx="2.800" ry="4.200"/><ellipse fill="#151517" cx="67" cy="44" rx="2.800" ry="4.200"/><path d="M51 53c4 6 14 6 18 0" fill="none" stroke="#151517" stroke-width="3.6" stroke-linecap="round"/>` },
  { key: "crown", lines: ["ملك", "الغسيل"], en: "King of the wash", bg: "#2a2b30", tilt: -3,
    art: `<path d="M32 68l-4-36 17 13 15-23 15 23 17-13-4 36z" fill="#feca02" stroke="#151517" stroke-width="3.6" stroke-linejoin="round"/><circle cx="60" cy="55" r="4.500" fill="#151517"/>` },
  { key: "spark", lines: ["سيارتي تلمع", "بسببك"], en: "My car shines because of you", bg: "#0aa7b8", tilt: 4,
    art: `<g fill="#fff" stroke="#151517" stroke-width="3.4" stroke-linejoin="round"><path d="M56 17c3 18 9 24 27 28-18 4-24 10-27 28-3-18-9-24-27-28 18-4 24-10 27-28z"/><path d="M84 15c1 7 4 10 11 11-7 1-10 4-11 11-1-7-4-10-11-11 7-1 10-4 11-11z"/></g>` },
  { key: "clean", lines: ["شغل مرتب", "ونظيف"], en: "Neat, clean work", bg: "#feca02", tilt: -4,
    art: `<circle cx="57" cy="48" r="27" fill="#fff" stroke="#151517" stroke-width="3.6" stroke-linejoin="round"/><path d="M45 48l9 9 17-18" fill="none" stroke="#13a35b" stroke-width="7.500" stroke-linecap="round" stroke-linejoin="round"/><circle cx="87" cy="27" r="7.500" fill="#fff" stroke="#151517" stroke-width="3"/><circle cx="91" cy="46" r="4.500" fill="#fff" stroke="#151517" stroke-width="2.800"/>` },
  { key: "one", lines: ["كابتن", "نمبر ون"], en: "Captain number one", bg: "#e2f6f8", tilt: 4,
    art: `<path d="M41 14h15l8 20-14 5zM79 14H64l-8 20 14 5z" fill="#0aa7b8" stroke="#151517" stroke-width="3.6" stroke-linejoin="round"/><circle cx="60" cy="53" r="23" fill="#feca02" stroke="#151517" stroke-width="3.6" stroke-linejoin="round"/><path d="M53.500 47.500l8-6.500v24" fill="none" stroke="#151517" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` },
];
export const stickerName = (key: string) => { const s = STICKERS.find((x) => x.key === key); return s ? L(s.lines.join(" "), s.en) : key; };

export function Sticker({ name, size, style }: { name: string; size: number; style?: CSSProperties }) {
  const s = STICKERS.find((x) => x.key === name);
  if (!s) return null;
  return (
    <svg className="sticker" width={size} height={size * 1.09} viewBox="0 0 120 131" role="img" aria-label={stickerName(name)} style={{ rotate: `${s.tilt}deg`, ...style }}>
      <g fill="#fff" stroke="#fff" strokeWidth="12" strokeLinejoin="round"><circle cx="60" cy="48" r="42" /><rect x="11" y="78" width="98" height="46" rx="15" /></g>
      <circle cx="60" cy="48" r="42" fill={s.bg} />
      <g dangerouslySetInnerHTML={{ __html: s.art }} />
      <rect x="11" y="78" width="98" height="46" rx="15" fill="#151517" />
      {s.lines.map((t, i) => <text key={t} x="60" y={94 + i * 21} textAnchor="middle" fontSize="14" fontWeight="700" fill={i ? "#feca02" : "#fff"}>{t}</text>)}
    </svg>
  );
}

/** Soap bubbles rising behind the content. */
const BUBBLES = Array.from({ length: 18 }, (_, i) => ({ x: (i * 37 + 11) % 97, d: 16 + ((i * 29) % 40), delay: ((i * 13) % 20) / 10, t: 2.8 + ((i * 7) % 16) / 10 }));
export const Bubbles = () => <div className="soap" aria-hidden>{BUBBLES.map((b, i) =>
  <i key={i} style={{ insetInlineStart: `${b.x}%`, width: b.d, height: b.d, animationDelay: `${b.delay}s`, animationDuration: `${b.t}s` }} />)}</div>;
