import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Clover, Copy, Droplets, Gift, Info, Percent, Star, Wallet, X } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, isRtl, L, pick } from "../shared/i18n";
import { ErrorBox, Skeleton, useToast } from "../shared/ui";
import { api } from "./ctx";

type Prize = { id: number; label_ar: string; label_en: string; kind: string; color: string };
type State = { enabled: boolean; can_spin: boolean; next_spin_at: string; expiry_days: number; prizes: Prize[]; my_prizes: any[] };

const SIZE = 340, R = 150, C = SIZE / 2;
const SPIN_MS = 5200;
const ICONS: Record<string, typeof Gift> = { wash: Droplets, percent: Percent, wallet: Wallet, points: Star, none: Clover };
const iconOf = (kind: string) => ICONS[kind] ?? Gift;
const dark = (hex: string) => {
  const h = hex.replace("#", ""); if (h.length < 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};
const pt = (deg: number, r: number) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)];
/** "خصم 20%" → ["خصم", "20%"]: two short lines fit a slice; a single word stays on one line. */
const lines = (label: string) => { const w = label.trim().split(/\s+/); return w.length < 2 ? [label] : [w[0], w.slice(1).join(" ")]; };

/** Time left until `iso` as two-digit hours, minutes and seconds. */
function parts(iso: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0"));
}

function Countdown({ iso, now }: { iso: string; now: number }) {
  const [h, m, s] = parts(iso, now);
  const box = (v: string, label: string) => <span className="cd-box"><b className="num">{v}</b><small>{label}</small></span>;
  return (
    <div className="cd" dir="ltr" role="timer" aria-label={L(`الدورة الجاية بعد ${h}:${m}:${s}`, `Next spin in ${h}:${m}:${s}`)}>
      {box(h, L("ساعة", "hours"))}<i>:</i>{box(m, L("دقيقة", "min"))}<i>:</i>{box(s, L("ثانية", "sec"))}
    </div>
  );
}

/** The wheel: slices drawn clockwise from the top; the pointer sits at the top and never turns. */
function WheelSvg({ prizes, angle, spinning, onDone }: { prizes: Prize[]; angle: number; spinning: boolean; onDone: () => void }) {
  const seg = 360 / prizes.length;
  const fs = prizes.length > 8 ? 12 : 14;
  const bulbs = prizes.length * 2;
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={`wheel-svg ${spinning ? "spinning" : ""}`} role="img" aria-label={L("عجلة الحظ", "Wheel of fortune")}>
      <defs>
        <radialGradient id="wsh" cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#fff" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity=".18" />
        </radialGradient>
        <linearGradient id="wrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b3a42" /><stop offset="1" stopColor="#121a1f" /></linearGradient>
      </defs>
      <circle cx={C} cy={C} r={R + 16} fill="url(#wrim)" />
      <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: "50% 50%", transformBox: "view-box",
        transition: spinning ? `transform ${SPIN_MS}ms cubic-bezier(.15,.85,.1,1)` : "none" }} onTransitionEnd={onDone}>
        {prizes.map((p, i) => {
          const a0 = i * seg, a1 = (i + 1) * seg;
          const [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R);
          const ink = dark(p.color) ? "#fff" : "#1F2A30";
          const Icon = iconOf(p.kind);
          const [l1, l2] = lines(pick(p, "label"));
          return (
            <g key={p.id}>
              <path d={`M${C},${C} L${x0},${y0} A${R},${R} 0 ${seg > 180 ? 1 : 0} 1 ${x1},${y1} Z`} fill={p.color} stroke="rgba(255,255,255,.9)" strokeWidth="2" />
              <g transform={`rotate(${a0 + seg / 2} ${C} ${C})`} fill={ink}>
                <Icon x={C - 13} y={C - R + 14} width={26} height={26} color={ink} strokeWidth={2.4} />
                <text x={C} y={C - R * 0.56} textAnchor="middle" fontSize={fs + 3} fontWeight={800} direction={isRtl() ? "rtl" : "ltr"}>{l1}</text>
                {l2 && <text x={C} y={C - R * 0.56 + fs + 2} textAnchor="middle" fontSize={fs - 2} fontWeight={700} opacity={.85} direction={isRtl() ? "rtl" : "ltr"}>{l2}</text>}
              </g>
            </g>
          );
        })}
        <circle cx={C} cy={C} r={R} fill="url(#wsh)" pointerEvents="none" />
      </g>
      {Array.from({ length: bulbs }, (_, i) => { const [x, y] = pt(i * (360 / bulbs), R + 8); return <circle key={i} className={`bulb ${i % 2 ? "b" : "a"}`} cx={x} cy={y} r="3.6" />; })}
    </svg>
  );
}

export function Wheel() {
  const { data, loading, error, reload, setData } = useLoad<State>(api, "/customer/wheel");
  const toast = useToast();
  const nav = useNavigate();
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
  const pending = useRef<any>(null);
  const fallback = useRef<number | undefined>(undefined);
  const rules = useRef<HTMLDetailsElement>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => () => window.clearTimeout(fallback.current), []);
  // A new Baghdad day opened while the page was open: fetch the fresh spin.
  useEffect(() => { if (data && !data.can_spin && !spinning && new Date(data.next_spin_at).getTime() <= now) void reload(); }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  const prizes = data?.prizes ?? [];
  const seg = prizes.length ? 360 / prizes.length : 0;
  const winnable = useMemo(() => {
    const seen = new Set<string>();
    return prizes.filter((p) => p.kind !== "none" && !seen.has(p.label_ar) && (seen.add(p.label_ar), true));
  }, [prizes]);

  const done = () => {
    window.clearTimeout(fallback.current);
    const r = pending.current; pending.current = null;
    setSpinning(false);
    if (!r) return;
    setResult(r);
    setData((d) => (d ? { ...d, can_spin: false, next_spin_at: r.next_spin_at, my_prizes: r.my_prizes } : d));
    if (navigator.vibrate) navigator.vibrate(r.won ? [60, 40, 60] : 40);
  };
  const go = async () => {
    if (spinning || !data?.can_spin) return;
    setResult(null);
    try {
      const r = await api.post<any>("/customer/wheel/spin");
      const i = Math.max(0, prizes.findIndex((p) => p.id === r.prize.id));
      // Bring slice i under the pointer after six full turns, a little off its centre so it doesn't look staged.
      const jitter = (Math.random() - 0.5) * seg * 0.5;
      const target = (((-(i * seg + seg / 2) + jitter) % 360) + 360) % 360;
      const base = angle - (angle % 360);
      pending.current = r;
      setSpinning(true);
      setAngle(base + 360 * 6 + target);
      // If the transition end never arrives (app sent to the background mid-spin), still show the prize.
      fallback.current = window.setTimeout(done, SPIN_MS + 400);
    } catch (e: any) { toast.error(e?.message ?? L("تعذّر التدوير", "Couldn't spin")); void reload(); }
  };
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); toast.success(L("نُسخ الكود", "Code copied")); } catch { /* ignore */ } };
  const showRules = () => { const d = rules.current; if (!d) return; d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const close = () => (history.length > 1 ? nav(-1) : nav("/"));

  const prizeNote = (p: any) => {
    if (p.kind === "percent") return p.code ? L("اكتب الكود بخانة كود الخصم عند الطلب", "Enter the code at checkout") : "";
    if (p.kind === "wash") return L("تلگاها بخيارات الدفع عند الطلب: «غسلة مجانية»", "Pick it at checkout as a free wash");
    if (p.kind === "wallet") return L("انضاف لمحفظتك", "Added to your wallet");
    if (p.kind === "points") return L("انضافت لنقاطك", "Added to your points");
    return "";
  };
  const status = (p: any) => {
    if (p.promo_used || p.credit_status === "used") return { t: L("مستخدمة", "Used"), c: "used" };
    const exp = p.promo_expires_at ?? p.credit_expires_at;
    if (exp && new Date(exp).getTime() < now) return { t: L("منتهية", "Expired"), c: "used" };
    return { t: exp ? L(`صالحة لحد ${date(exp)}`, `Valid until ${date(exp)}`) : L("صالحة", "Valid"), c: "ok" };
  };

  const locked = !!data && !data.can_spin && !spinning && !result;
  return (
    <div className="wheel-page">
      <header className="wp-top">
        <button className="wp-round" onClick={close} aria-label={L("إغلاق", "Close")}><X size={20} /></button>
        <div className="wp-title"><b>{L("عجلة الحظ", "Lucky wheel")}</b><small>mrcar</small></div>
        <button className="wp-round" onClick={showRules} aria-label={L("الشروط", "Rules")}><Info size={20} /></button>
      </header>

      {error ? <div className="wp-body"><ErrorBox message={error} onRetry={reload} /></div>
        : loading && !data ? <div className="wp-body"><Skeleton h={360} /></div>
        : !data?.enabled ? (
          <div className="wp-body"><div className="wp-card center"><Clover size={34} /><p>{L("عجلة الحظ متوقفة حالياً، ترجع قريباً.", "The wheel is paused for now. Check back soon.")}</p></div></div>
        ) : (
          <div className="wp-body">
            <div className="wp-status">
              {data.can_spin || spinning
                ? <span className="wp-pill">🎁 {L("عندك دورة مجانية اليوم", "You have a free spin today")}</span>
                : <span className="wp-pill dim">{L("استخدمت دورة اليوم", "Today's spin is used")}</span>}
            </div>

            <div className={`wp-stage ${locked ? "locked" : ""}`}>
              <span className="spark s1" aria-hidden>✦</span><span className="spark s2" aria-hidden>✦</span><span className="spark s3" aria-hidden>✦</span>
              <div className="wp-wheel">
                <svg className={`wp-pointer ${spinning ? "tick" : ""}`} viewBox="0 0 40 52" aria-hidden>
                  <path d="M20 50 C8 34 2 26 2 18 A18 18 0 0 1 38 18 C38 26 32 34 20 50Z" fill="#E11D48" stroke="#fff" strokeWidth="3" />
                  <circle cx="20" cy="18" r="6" fill="#fff" />
                </svg>
                <WheelSvg prizes={prizes} angle={angle} spinning={spinning} onDone={done} />
                <button className="wp-hub" onClick={() => void go()} disabled={!data.can_spin || spinning} aria-label={L("دوّر العجلة", "Spin the wheel")}>
                  {data.can_spin && !spinning ? L("دوّر", "SPIN") : <img src="/img/wm/smile.png" alt="" />}
                </button>
              </div>
              {locked && (
                <div className="wp-band">
                  <b>{L("دورتك الجاية بعد", "Your next spin in")}</b>
                  <Countdown iso={data.next_spin_at} now={now} />
                </div>
              )}
            </div>

            {data.can_spin || spinning
              ? <button className="wp-spin" onClick={() => void go()} disabled={spinning}>{spinning ? L("العجلة تدور…", "Spinning…") : L("دوّر العجلة", "Spin the wheel")}</button>
              : <p className="wp-hint">{L("تتجدد الدورة كل يوم الساعة 12 بالليل", "A new spin opens every midnight")}</p>}

            {winnable.length > 0 && (
              <section className="wp-card">
                <h3>{L("جوائز تكدر تربحها", "Prizes you can win")}</h3>
                <div className="wp-prizes">
                  {winnable.map((p) => { const Icon = iconOf(p.kind); return (
                    <div key={p.id} className="wp-prize">
                      <span className="ic" style={{ background: p.color, color: dark(p.color) ? "#fff" : "#1F2A30" }}><Icon size={24} /></span>
                      <span>{pick(p, "label")}</span>
                    </div>); })}
                </div>
              </section>
            )}

            {data.my_prizes.length > 0 && (
              <section className="wp-card">
                <h3><Gift size={18} /> {L("جوائزي", "My prizes")}</h3>
                <div className="wp-tickets">
                  {data.my_prizes.map((p) => { const Icon = iconOf(p.kind); const st = status(p); return (
                    <div key={p.id} className={`wp-ticket ${st.c}`}>
                      <span className="ic"><Icon size={20} /></span>
                      <div className="grow">
                        <b>{pick(p, "label")}</b>
                        <div className="xs">{prizeNote(p)}</div>
                        {p.code && <button className="wheel-code sm num" onClick={() => void copy(p.code)}>{p.code} <Copy size={12} /></button>}
                      </div>
                      <span className={`tag ${st.c}`}>{st.t}</span>
                    </div>); })}
                </div>
              </section>
            )}

            <details className="wp-card wp-rules" ref={rules}>
              <summary>{L("الشروط والأحكام", "Terms")}</summary>
              <ul>
                <li>{L("التدوير مجاني ولا يحتاج أي شراء أو دفع.", "Spinning is free and needs no purchase or payment.")}</li>
                <li>{L("دورة وحدة يومياً لكل حساب، وتتجدد منتصف الليل بتوقيت بغداد.", "One spin per account per day, renewed at midnight Baghdad time.")}</li>
                <li>{L(`الجوائز صالحة ${data.expiry_days} أيام، ولا تتحول لفلوس.`, `Prizes are valid for ${data.expiry_days} days and can't be exchanged for cash.`)}</li>
                <li>{L("كوبون الخصم لصاحب الحساب بس، ويُستخدم مرة وحدة.", "A discount code works only for your account, once.")}</li>
                <li>{L("مركار تكدر تغير الجوائز أو توقف العجلة بأي وقت.", "mrcar may change the prizes or pause the wheel at any time.")}</li>
                <li>{L("Apple ليست راعية لهذه المسابقة ولا علاقة لها بها.", "Apple is not a sponsor of, and is not involved in, this promotion.")}</li>
              </ul>
            </details>
          </div>
        )}

      {result && (
        <div className="wp-modal" role="dialog" aria-modal="true" onClick={() => setResult(null)}>
          {result.won && <div className="confetti" aria-hidden>{Array.from({ length: 28 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, background: ["#FECA02", "#14B8A6", "#E11D48", "#fff"][i % 4],
              animationDelay: `${(i % 7) * 0.12}s`, animationDuration: `${2.2 + (i % 5) * 0.3}s` }} />))}</div>}
          <div className={`wp-result ${result.won ? "won" : ""}`} onClick={(e) => e.stopPropagation()}>
            {(() => { const Icon = iconOf(result.prize.kind); return (
              <span className="big-ic" style={{ background: result.won ? result.prize.color : "#E7ECEE", color: result.won && dark(result.prize.color) ? "#fff" : "#1F2A30" }}><Icon size={40} /></span>); })()}
            <h2>{result.won ? L("مبروك! 🎉", "Congrats! 🎉") : L("حظ أوفر المرة الجاية", "Better luck next time")}</h2>
            <p className="prize">{result.won ? L(`ربحت ${result.prize.label_ar}`, `You won ${result.prize.label_en}`) : L("ارجع باجر ودوّرها مرة ثانية", "Come back tomorrow for another spin")}</p>
            {result.won && <p className="small muted">{prizeNote({ kind: result.prize.kind, code: result.reward?.code })}</p>}
            {result.reward?.code && <button className="wheel-code num" onClick={() => void copy(result.reward.code)}>{result.reward.code} <Copy size={15} /></button>}
            {result.won && <Link to="/order" className="btn primary block">{L("احجز غسلة هسه", "Book a wash now")}</Link>}
            <button className="btn ghost block" onClick={() => setResult(null)}>{L("تمام", "OK")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
