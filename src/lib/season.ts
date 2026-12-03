/** Seasonal look (Admin → Settings → Christmas theme). On for this season; it switches itself off after `until`. */
export interface SeasonSettings {
  christmas: boolean;
  snow: boolean;
  lights: boolean;
  hat: boolean;
  banner_ar: string;
  banner_en: string;
  link: string;
  /** last day shown (YYYY-MM-DD, Baghdad time); empty = no end */
  until: string;
}

export const DEFAULT_SEASON: SeasonSettings = {
  christmas: true,
  snow: true,
  lights: true,
  hat: true,
  banner_ar: "🎄 هدية الأعياد؟ اطبعها خاصة لأحبابك 🎁",
  banner_en: "🎄 Holiday gift? Print one made just for them 🎁",
  link: "/design",
  until: "2027-01-07",
};

/** Today in Baghdad as YYYY-MM-DD. */
export const baghdadToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(now);

/** The settings to use now, or null when the theme is off or its last day has passed. */
export function activeSeason(s: Partial<SeasonSettings> | undefined, now = new Date()): SeasonSettings | null {
  const v = { ...DEFAULT_SEASON, ...(s ?? {}) };
  if (!v.christmas) return null;
  if (v.until && /^\d{4}-\d{2}-\d{2}$/.test(v.until) && baghdadToday(now) > v.until) return null;
  return v;
}

/** The small line next to the banner: days to Christmas, then the greeting, then New Year. */
export function seasonGreeting(now: Date, ar: boolean): string {
  const [y, m, d] = baghdadToday(now).split("-").map(Number) as [number, number, number];
  if (m === 12 && d < 25) {
    const left = 25 - d;
    return ar ? (left === 1 ? "باجر الكريسمس 🎅" : `باقي ${left} يوم على الكريسمس 🎅`) : (left === 1 ? "Christmas is tomorrow 🎅" : `${left} days to Christmas 🎅`);
  }
  if (m === 12 && d <= 31) return ar ? (d === 31 ? "سنة حلوة تنتظرك ✨" : "عيد ميلاد مجيد 🎄") : (d === 31 ? "A sweet new year awaits ✨" : "Merry Christmas 🎄");
  return ar ? `سنة ${y} حلوة عليك ✨` : `Happy ${y} ✨`;
}
