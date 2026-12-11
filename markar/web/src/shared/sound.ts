import { chime } from "./push";

/** Built-in alert tones (files in /sounds, also bundled in the native apps for notification sounds). */
export const TONES: { id: string; ar: string; en: string }[] = [
  { id: "chime", ar: "رنين", en: "Chime" }, { id: "bell", ar: "جرس", en: "Bell" }, { id: "horn", ar: "بوق", en: "Horn" },
  { id: "alert", ar: "تنبيه عاجل", en: "Urgent alert" }, { id: "soft", ar: "هادئ", en: "Soft" },
];

export type SoundCfg = { enabled: boolean; new_order: string; important: string; new_order_url?: string; important_url?: string };

/** URL for a tone setting: an uploaded file wins over the built-in name. */
export function toneUrl(cfg: SoundCfg | null | undefined, which: "new_order" | "important") {
  if (!cfg) return "/sounds/chime.wav";
  const custom = which === "new_order" ? cfg.new_order_url : cfg.important_url;
  return custom || `/sounds/${(which === "new_order" ? cfg.new_order : cfg.important) || "chime"}.wav`;
}

let current: HTMLAudioElement | null = null;
/** Plays the operator's chosen tone (falls back to a generated chime when audio can't load or play yet). */
export function playTone(cfg: SoundCfg | null | undefined, which: "new_order" | "important" = "new_order", loop = false) {
  navigator.vibrate?.([300, 120, 300, 120, 300]);
  if (cfg && cfg.enabled === false) return;
  try {
    current?.pause();
    const a = new Audio(toneUrl(cfg, which));
    a.loop = loop; current = a;
    a.play().catch(() => chime());
  } catch { chime(); }
}
export function stopTone() { try { current?.pause(); current = null; } catch { /* ignore */ } }
/** Preview in the admin settings. */
export function previewUrl(url: string) { stopTone(); const a = new Audio(url); current = a; return a.play(); }
