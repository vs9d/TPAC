import type { ReactNode } from "react";
import { L } from "../shared/i18n";

/** The designed gift cards. Keys match GIFT_DESIGNS on the server. Art is drawn on the end side (left in Arabic). */
export type GiftDesign = {
  key: string; name: [string, string]; title: [string, string]; sub: [string, string];
  bg: string; fg: "light" | "dark"; chip: string; chipFg: string; art: ReactNode; messages: [string, string][];
};

const SUN = "#feca02", AQUA = "#05a4b5", GOLD = "#f5c542";

function Ribbon({ color, shade }: { color: string; shade: string }) {
  return <g>
    <rect x="78" y="0" width="24" height="200" fill={color} />
    <path d="M0 120h168l-10 11 10 11H0z" fill={color} />
    <rect x="78" y="0" width="5" height="200" fill="#fff" opacity=".22" />
    <path d="M90 131c-26-30-58-34-60-14-2 16 30 18 60 14z" fill={color} stroke={shade} strokeWidth="2" />
    <path d="M90 131c26-30 58-34 60-14 2 16-30 18-60 14z" fill={color} stroke={shade} strokeWidth="2" />
    <path d="M86 134l-20 40 10-3 6 10 14-45z" fill={shade} />
    <path d="M94 134l20 40-10-3-6 10-14-45z" fill={color} />
    <ellipse cx="90" cy="131" rx="11" ry="9" fill={shade} />
    <ellipse cx="87" cy="128" rx="4" ry="3" fill="#fff" opacity=".35" />
  </g>;
}

function Balloon({ x, y, r, c }: { x: number; y: number; r: number; c: string }) {
  return <g>
    <path d={`M${x} ${y + r * 1.2} q -8 ${r * 0.9} 4 ${r * 1.8} q 10 ${r * 0.8} -2 ${r * 1.6}`} stroke="#fff" strokeWidth="1.4" fill="none" opacity=".85" />
    <ellipse cx={x} cy={y} rx={r} ry={r * 1.2} fill={c} />
    <path d={`M${x - 4} ${y + r * 1.2} h8 l-4 6z`} fill={c} />
    <ellipse cx={x - r * 0.38} cy={y - r * 0.45} rx={r * 0.22} ry={r * 0.36} fill="#fff" opacity=".45" transform={`rotate(25 ${x} ${y})`} />
  </g>;
}

const heart = (x: number, y: number, s: number) =>
  `M${x} ${y + s * 0.9} C ${x - s * 1.4} ${y - s * 0.1}, ${x - s * 0.7} ${y - s * 1.1}, ${x} ${y - s * 0.35} C ${x + s * 0.7} ${y - s * 1.1}, ${x + s * 1.4} ${y - s * 0.1}, ${x} ${y + s * 0.9} Z`;

function Lantern({ x, len, c }: { x: number; len: number; c: string }) {
  return <g>
    <line x1={x} y1="0" x2={x} y2={len} stroke={c} strokeWidth="1.5" />
    <path d={`M${x - 7} ${len + 6} l7 -7 l7 7z`} fill={c} />
    <rect x={x - 10} y={len + 6} width="20" height="28" rx="6" fill={c} />
    <rect x={x - 5} y={len + 11} width="10" height="18" rx="4" fill="#fff6c8" opacity=".9" />
    <path d={`M${x - 8} ${len + 34} h16 l-8 8z`} fill={c} />
  </g>;
}

const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3}Z`;

const CONFETTI = [[18, 22, "#ff5d73", 20], [52, 14, SUN, -30], [96, 30, "#5ad1e0", 45], [130, 12, "#fff", 10], [150, 46, "#ff9f1c", -20], [28, 64, "#a77bff", 60],
  [70, 58, "#fff", -45], [118, 72, SUN, 30], [20, 110, "#5ad1e0", -10], [60, 100, "#ff5d73", 35], [104, 112, "#fff", 70], [146, 96, "#a77bff", -40],
  [34, 150, SUN, 15], [82, 146, "#ff9f1c", -60], [126, 156, "#5ad1e0", 25], [16, 184, "#fff", -25], [58, 180, "#a77bff", 50], [104, 188, "#ff5d73", -15], [150, 176, SUN, 40]] as const;

export const GIFT_DESIGNS: GiftDesign[] = [
  { key: "classic", name: ["كلاسيك", "Classic"], title: ["هدية من القلب", "A gift from the heart"], sub: ["لأنك تستاهل تلمع", "Because you deserve to shine"],
    bg: `linear-gradient(135deg, #ffd83d 0%, ${SUN} 55%, #f2b800 100%)`, fg: "dark", chip: "#0c0c0e", chipFg: "#fff",
    art: <Ribbon color={AQUA} shade="#047e8c" />,
    messages: [["هدية بسيطة إلك، سيارتك علينا 🚗✨", "A little gift — your car is on us 🚗✨"], ["لأنك غالي علينا", "Because you mean a lot to us"]] },
  { key: "thanks", name: ["شكر", "Thanks"], title: ["شكراً لك", "Thank you"], sub: ["على تعبك وجهودك", "For all your effort"],
    bg: `linear-gradient(135deg, #0aa9ba 0%, ${AQUA} 45%, #04707c 100%)`, fg: "light", chip: SUN, chipFg: "#0c0c0e",
    art: <Ribbon color={SUN} shade="#d9a800" />,
    messages: [["شكراً على كل شي سويته", "Thank you for everything"], ["تعبك ما يروح، هاي إلك 💛", "Your effort counts — this is for you 💛"]] },
  { key: "birthday", name: ["عيد ميلاد", "Birthday"], title: ["عيد ميلاد سعيد", "Happy birthday"], sub: ["كل عام وأنت بخير", "Many happy returns"],
    bg: "linear-gradient(135deg, #8fd3f4 0%, #6cc2ec 50%, #4aa8dc 100%)", fg: "dark", chip: "#0c0c0e", chipFg: "#fff",
    art: <g><Balloon x={44} y={62} r={20} c={SUN} /><Balloon x={86} y={46} r={24} c="#ffb347" /><Balloon x={124} y={78} r={18} c="#ff6b8b" />
      {[[30, 150], [70, 168], [120, 150], [150, 176]].map(([x, y], i) => <path key={i} d={star(x, y, 5)} fill="#fff" opacity=".8" />)}</g>,
    messages: [["كل عام وأنت بخير، عيد ميلاد سعيد 🎂", "Happy birthday, many happy returns 🎂"], ["عساها سنة حلوة عليك", "Wishing you a lovely year"]] },
  { key: "love", name: ["حب", "Love"], title: ["مع حبي", "With love"], sub: ["هدية صغيرة لشخص كبير", "A small gift for someone special"],
    bg: "linear-gradient(135deg, #fff1b8 0%, #ffe066 55%, #ffd23f 100%)", fg: "dark", chip: "#e63946", chipFg: "#fff",
    art: <g><path d={heart(82, 104, 46)} fill="#e63946" /><path d={heart(70, 86, 14)} fill="#fff" opacity=".28" />
      <path d={heart(30, 40, 10)} fill="#e63946" opacity=".6" /><path d={heart(140, 46, 8)} fill="#e63946" opacity=".5" /><path d={heart(144, 168, 11)} fill="#e63946" opacity=".55" /></g>,
    messages: [["إلك مني بكل حب ❤️", "From me, with love ❤️"], ["بس حبيت أفرحك", "Just wanted to make you smile"]] },
  { key: "congrats", name: ["مبروك", "Congrats"], title: ["ألف مبروك", "Congratulations"], sub: ["تستاهل كل خير", "You deserve the best"],
    bg: "linear-gradient(135deg, #1d2b33 0%, #0c0c0e 70%)", fg: "light", chip: SUN, chipFg: "#0c0c0e",
    art: <g>{CONFETTI.map(([x, y, c, r], i) => <rect key={i} x={x} y={y} width="9" height="4" rx="1.5" fill={c} transform={`rotate(${r} ${x} ${y})`} />)}
      <path d="M40 200 C 60 150, 20 120, 70 90 S 120 40, 110 0" stroke={SUN} strokeWidth="3" fill="none" opacity=".7" />
      <path d="M130 200 C 110 160, 160 130, 120 100" stroke="#5ad1e0" strokeWidth="3" fill="none" opacity=".7" /></g>,
    messages: [["ألف مبروك، تستاهل 🎉", "Congratulations, well deserved 🎉"], ["فرحتلك من كل قلبي", "So happy for you"]] },
  { key: "eid", name: ["عيد", "Eid"], title: ["عيد مبارك", "Eid Mubarak"], sub: ["عساكم من عواده", "Many happy returns"],
    bg: "linear-gradient(135deg, #0f6b52 0%, #0b5a45 50%, #073b2e 100%)", fg: "light", chip: GOLD, chipFg: "#0c0c0e",
    art: <g><mask id="gc-eid"><rect width="320" height="200" fill="#fff" /><circle cx="104" cy="86" r="38" fill="#000" /></mask><circle cx="86" cy="100" r="44" fill={GOLD} mask="url(#gc-eid)" />
      <path d={star(120, 120, 9)} fill={GOLD} /><Lantern x={30} len={40} c={GOLD} /><Lantern x={150} len={22} c={GOLD} />
      {[[60, 30], [130, 150], [40, 170]].map(([x, y], i) => <path key={i} d={star(x, y, 4)} fill="#fff" opacity=".7" />)}</g>,
    messages: [["عيد مبارك وعساكم من عواده 🌙", "Eid Mubarak 🌙"], ["عيدية صغيرة من القلب", "A little Eidiya from the heart"]] },
  { key: "ramadan", name: ["رمضان", "Ramadan"], title: ["رمضان كريم", "Ramadan Kareem"], sub: ["أعاده الله علينا وعليكم بالخير", "Blessings to you and yours"],
    bg: "linear-gradient(135deg, #24345e 0%, #14213d 60%, #0b1428 100%)", fg: "light", chip: GOLD, chipFg: "#0c0c0e",
    art: <g><mask id="gc-ram"><rect width="320" height="200" fill="#fff" /><circle cx="84" cy="60" r="30" fill="#000" /></mask><circle cx="70" cy="70" r="34" fill={GOLD} mask="url(#gc-ram)" />
      <Lantern x={124} len={52} c={GOLD} /><Lantern x={30} len={110} c="#e0a92e" />
      {[[20, 30], [110, 20], [150, 130], [70, 160], [100, 185]].map(([x, y], i) => <path key={i} d={star(x, y, i % 2 ? 4 : 6)} fill="#fff" opacity=".75" />)}</g>,
    messages: [["رمضان كريم، تقبل الله طاعتكم 🌙", "Ramadan Kareem 🌙"], ["هدية رمضانية إلك", "A Ramadan gift for you"]] },
  { key: "graduation", name: ["تخرج", "Graduation"], title: ["مبروك التخرج", "Happy graduation"], sub: ["والعقبى للأعلى", "On to bigger things"],
    bg: "linear-gradient(135deg, #5b3aa8 0%, #43287f 55%, #2b1a55 100%)", fg: "light", chip: SUN, chipFg: "#0c0c0e",
    art: <g><path d="M84 66 L150 92 L84 118 L18 92 Z" fill="#0c0c0e" /><path d="M48 104 v26 c0 12 72 12 72 0 v-26 l-36 14z" fill="#1d1d22" />
      <path d="M84 92 L132 104 V140" stroke={SUN} strokeWidth="3" fill="none" /><rect x="127" y="138" width="10" height="16" rx="3" fill={SUN} />
      {[[30, 40], [130, 40], [40, 170], [150, 170]].map(([x, y], i) => <path key={i} d={star(x, y, 6)} fill={SUN} opacity=".85" />)}</g>,
    messages: [["مبروك التخرج يا دكتور/ة 🎓", "Congrats, graduate 🎓"], ["فخورين بيك، والعقبى للأعلى", "So proud of you"]] },
];

export const designOf = (key?: string | null) => GIFT_DESIGNS.find((d) => d.key === key) ?? GIFT_DESIGNS[0];

/** A designed gift card: wordmark, occasion title, optional message and the gift chip. */
export function GiftCard({ design, chip, message, size = "md" }: { design?: string | null; chip?: ReactNode; message?: string | null; size?: "sm" | "md" }) {
  const d = designOf(design);
  return (
    <div className={`gcard ${d.fg} ${size}`} style={{ background: d.bg }}>
      <svg className="gcard-art" viewBox="0 0 320 200" preserveAspectRatio="xMinYMid slice" aria-hidden>{d.art}</svg>
      <div className="gcard-body">
        <img className="gcard-logo" src={d.fg === "light" ? "/img/wordmark-white.png" : "/img/wordmark.png"} alt="mrcar" />
        <div className="gcard-text">
          <b className="display">{L(d.title[0], d.title[1])}</b>
          {size === "md" && <span>{message || L(d.sub[0], d.sub[1])}</span>}
        </div>
        {chip != null && chip !== "" && <span className="gcard-chip num" style={{ background: d.chip, color: d.chipFg }}>{chip}</span>}
      </div>
    </div>
  );
}
