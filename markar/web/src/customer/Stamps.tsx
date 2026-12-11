import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Droplets, Gift, Sparkles } from "lucide-react";
import { L, num, pick } from "../shared/i18n";

export type StampInfo = { needed: number; have: number; ready: number; service_name_ar?: string; service_name_en?: string };

/**
 * Loyalty stamp card: one stamp per paid wash; after `needed` stamps the next wash is free.
 * The newest stamp lands with a «thump» the first time the customer sees it; tapping a stamp wiggles it;
 * a ready free wash makes the gift slot glow and offers to book it.
 */
export function StampCard({ s }: { s: StampInfo | null | undefined }) {
  const nav = useNavigate();
  const [fresh, setFresh] = useState<number | null>(null);
  const [poke, setPoke] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShown(true), 80); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!s) return;
    const key = "mrcar.stamps.seen";
    const prev = Number(localStorage.getItem(key) ?? s.have);
    if (s.have > prev) setFresh(s.have - 1);
    localStorage.setItem(key, String(s.have));
  }, [s?.have]);
  if (!s) return null;
  const left = Math.max(0, s.needed - s.have);
  const ready = s.ready > 0;
  const tap = (i: number) => { setPoke(i); setTimeout(() => setPoke(null), 500); };
  return (
    <div className={`stamp-card rise ${ready ? "ready" : ""}`}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <div className="stamp-kicker"><Sparkles size={13} /> {L("بطاقة الولاء", "Loyalty card")}</div>
          <b className="stamp-title">{L(`كل ${num(s.needed)} غسلات، الغسلة ${ordinal(s.needed + 1)} علينا 🎁`, `Every ${s.needed} washes, the next one is on us 🎁`)}</b>
        </div>
        <span className="stamp-count num">{num(s.have)}/{num(s.needed)}</span>
      </div>
      <div className="stamp-row" style={{ gridTemplateColumns: `repeat(${s.needed + 1}, 1fr)` }}>
        {Array.from({ length: s.needed }, (_, i) => {
          const on = i < s.have;
          return (
            <button key={i} type="button" onClick={() => tap(i)} aria-label={on ? L("ختم", "Stamp") : L("فارغ", "Empty")}
              className={`stamp ${on ? "on" : ""} ${shown && on ? "in" : ""} ${fresh === i ? "fresh" : ""} ${poke === i ? "poke" : ""}`}
              style={{ animationDelay: shown && on && fresh !== i ? `${i * 90}ms` : undefined }}>
              {on ? <Droplets size={20} /> : <span className="num">{num(i + 1)}</span>}
            </button>
          );
        })}
        <button type="button" className={`stamp gift ${ready ? "on" : ""} ${poke === s.needed ? "poke" : ""}`} onClick={() => ready ? nav("/order") : tap(s.needed)}
          aria-label={L("الغسلة المجانية", "Free wash")}><Gift size={22} /></button>
      </div>
      <div className="stamp-bar"><span style={{ width: `${(Math.min(s.have, s.needed) / s.needed) * 100}%` }} /></div>
      {ready ? <button type="button" className="stamp-cta" onClick={() => nav("/order")}>
        {L(`غسلتك المجانية جاهزة${s.service_name_ar ? ` (${pick(s, "service_name")})` : ""} — احجزها هسه`, "Your free wash is ready — book it now")}</button>
        : <div className="xs stamp-sub">{left === 1 ? L("باقيلك غسلة وحدة وتاخذ الجاية مجاناً 🔥", "One more wash and the next is free 🔥")
          : L(`باقيلك ${num(left)} غسلات وتاخذ غسلة مجانية`, `${left} more washes to a free one`)}</div>}
    </div>
  );
}

function ordinal(n: number) {
  return ({ 2: "الثانية", 3: "الثالثة", 4: "الرابعة", 5: "الخامسة", 6: "السادسة", 7: "السابعة", 8: "الثامنة", 9: "التاسعة", 10: "العاشرة", 11: "الحادية عشر" } as Record<number, string>)[n] ?? `رقم ${n}`;
}
