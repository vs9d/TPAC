import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, FerrisWheel, Gift, PartyPopper } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, L, pick } from "../shared/i18n";
import { Button, ErrorBox, Skeleton, useToast } from "../shared/ui";
import { api } from "./ctx";
import { Page } from "./Shell";

type Prize = { id: number; label_ar: string; label_en: string; kind: string; color: string };
type State = { enabled: boolean; can_spin: boolean; next_spin_at: string; expiry_days: number; prizes: Prize[]; my_prizes: any[] };

const SIZE = 300, R = 140, C = SIZE / 2;
const dark = (hex: string) => {
  const h = hex.replace("#", ""); if (h.length < 6) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
};
const pt = (deg: number, r: number) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)];

function untilText(iso: string, now: number) {
  const ms = Math.max(0, new Date(iso).getTime() - now);
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60_000);
  return h > 0 ? L(`${h} س ${m} د`, `${h}h ${m}m`) : L(`${m} د`, `${m}m`);
}

/** The wheel: slices drawn clockwise from the top; the pointer sits at the top. */
function WheelSvg({ prizes, angle, spinning, onDone }: { prizes: Prize[]; angle: number; spinning: boolean; onDone: () => void }) {
  const seg = 360 / prizes.length;
  return (
    <div className="wheel-wrap">
      <div className="wheel-pointer" aria-hidden />
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="wheel-svg" role="img" aria-label={L("عجلة الحظ", "Wheel of fortune")}
        style={{ transform: `rotate(${angle}deg)`, transition: spinning ? "transform 4.8s cubic-bezier(.12,.72,.08,1)" : "none" }}
        onTransitionEnd={onDone}>
        <circle cx={C} cy={C} r={R + 8} fill="#1F2A30" />
        {prizes.map((p, i) => {
          const a0 = i * seg, a1 = (i + 1) * seg;
          const [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R);
          const mid = a0 + seg / 2;
          return (
            <g key={p.id}>
              <path d={`M${C},${C} L${x0},${y0} A${R},${R} 0 ${seg > 180 ? 1 : 0} 1 ${x1},${y1} Z`} fill={p.color} stroke="#fff" strokeWidth="2" />
              <text transform={`rotate(${mid} ${C} ${C}) translate(${C} ${C - R * 0.62})`} textAnchor="middle" dominantBaseline="middle"
                fill={dark(p.color) ? "#fff" : "#1F2A30"} fontSize={prizes.length > 8 ? 11 : 13} fontWeight={700}>{pick(p, "label")}</text>
            </g>
          );
        })}
        {Array.from({ length: prizes.length }, (_, i) => { const [x, y] = pt(i * seg, R + 4); return <circle key={i} cx={x} cy={y} r="3" fill="#FECA02" />; })}
        <circle cx={C} cy={C} r="26" fill="#fff" stroke="#1F2A30" strokeWidth="4" />
        <text x={C} y={C + 1} textAnchor="middle" dominantBaseline="middle" fontSize="12" fontWeight="800" fill="#1F2A30">mrcar</text>
      </svg>
    </div>
  );
}

export function Wheel() {
  const { data, loading, error, reload, setData } = useLoad<State>(api, "/customer/wheel");
  const toast = useToast();
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [shown, setShown] = useState(false);
  const [now, setNow] = useState(Date.now());
  const pending = useRef<any>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const prizes = data?.prizes ?? [];
  const seg = prizes.length ? 360 / prizes.length : 0;

  const go = async () => {
    if (spinning || !data?.can_spin) return;
    setResult(null); setShown(false);
    try {
      const r = await api.post<any>("/customer/wheel/spin");
      const i = Math.max(0, prizes.findIndex((p) => p.id === r.prize.id));
      // Bring the middle of slice i under the pointer, after a few full turns, landing a little off-centre.
      const jitter = (Math.random() - 0.5) * seg * 0.6;
      const target = -(i * seg + seg / 2) + jitter;
      const base = angle - (angle % 360);
      pending.current = r;
      setSpinning(true);
      setAngle(base + 360 * 6 + ((target % 360) + 360) % 360);
    } catch (e: any) { toast.error(e?.message ?? L("تعذّر التدوير", "Couldn't spin")); void reload(); }
  };
  const done = () => {
    if (!spinning) return;
    setSpinning(false);
    const r = pending.current; pending.current = null;
    if (!r) return;
    setResult(r); setShown(true);
    setData((d) => (d ? { ...d, can_spin: false, next_spin_at: r.next_spin_at, my_prizes: r.my_prizes } : d));
    if (navigator.vibrate) navigator.vibrate(r.won ? [60, 40, 60] : 40);
  };
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); toast.success(L("نُسخ الكود", "Code copied")); } catch { /* ignore */ } };

  const prizeNote = (p: any) => {
    if (p.kind === "percent") return p.code ? L(`كود ${p.code} — اكتبه بخانة كود الخصم عند الطلب`, `Code ${p.code} — enter it at checkout`) : "";
    if (p.kind === "wash") return L("تلگاها بخيارات الدفع عند الطلب: «غسلة مجانية»", "Pick it at checkout as a free wash");
    if (p.kind === "wallet") return L("انضاف لمحفظتك", "Added to your wallet");
    if (p.kind === "points") return L("انضافت لنقاطك", "Added to your points");
    return "";
  };
  const status = (p: any) => {
    if (p.promo_used || p.credit_status === "used") return L("مستخدمة", "Used");
    const exp = p.promo_expires_at ?? p.credit_expires_at;
    if (exp && new Date(exp).getTime() < now) return L("منتهية", "Expired");
    return exp ? L(`صالحة لحد ${date(exp)}`, `Valid until ${date(exp)}`) : "";
  };

  if (error) return <Page title={L("عجلة الحظ", "Wheel of fortune")}><ErrorBox message={error} onRetry={reload} /></Page>;
  return (
    <Page title={L("عجلة الحظ", "Wheel of fortune")}>
      {loading && !data ? <Skeleton h={320} /> : !data?.enabled ? (
        <div className="card pad-lg center"><FerrisWheel size={34} /><p className="muted">{L("عجلة الحظ متوقفة حالياً، ترجع قريباً.", "The wheel is paused for now. Check back soon.")}</p></div>
      ) : (
        <>
          <div className="wheel-card card pad-lg">
            <div className="center">
              <h2 style={{ margin: 0 }}>{L("جرّب حظك اليوم 🎡", "Try your luck today 🎡")}</h2>
              <p className="muted small" style={{ margin: "4px 0 0" }}>{L("دورة مجانية وحدة كل يوم", "One free spin every day")}</p>
            </div>
            <WheelSvg prizes={prizes} angle={angle} spinning={spinning} onDone={done} />
            {data.can_spin || spinning
              ? <Button variant="primary" block onClick={() => void go()} disabled={spinning}>{spinning ? L("تدور…", "Spinning…") : L("دوّر العجلة", "Spin the wheel")}</Button>
              : <div className="wheel-next">{L("دورتك الجاية بعد", "Your next spin in")} <b className="num">{untilText(data.next_spin_at, now)}</b></div>}
          </div>

          {shown && result && (
            <div className={`card pad-lg wheel-result rise ${result.won ? "won" : ""}`}>
              {result.won ? <PartyPopper size={34} /> : <FerrisWheel size={30} />}
              <h3>{result.won ? L(`مبروك! ربحت ${result.prize.label_ar}`, `You won ${result.prize.label_en}!`) : L("حظ أوفر المرة الجاية", "Better luck next time")}</h3>
              {result.won && <p className="small muted">{prizeNote({ kind: result.prize.kind, code: result.reward?.code })}</p>}
              {result.reward?.code && <button className="wheel-code num" onClick={() => void copy(result.reward.code)}>{result.reward.code} <Copy size={15} /></button>}
              {!result.won && <p className="small muted">{L("ارجع باجر ودوّرها مرة ثانية", "Come back tomorrow for another spin")}</p>}
              {result.won && <Link to="/order" className="btn primary" style={{ marginTop: 8 }}>{L("احجز غسلة هسه", "Book a wash now")}</Link>}
            </div>
          )}

          {data.my_prizes.length > 0 && (
            <div className="card pad">
              <h3 style={{ marginTop: 0 }}><Gift size={17} /> {L("جوائزي", "My prizes")}</h3>
              <div className="stack">
                {data.my_prizes.map((p) => (
                  <div key={p.id} className="wheel-prize">
                    <div className="grow">
                      <b>{pick(p, "label")}</b>
                      <div className="xs muted">{prizeNote(p)}</div>
                    </div>
                    <div className="xs muted" style={{ textAlign: "end" }}>
                      {p.code && <button className="wheel-code sm num" onClick={() => void copy(p.code)}>{p.code} <Copy size={12} /></button>}
                      <div>{status(p)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card pad xs muted wheel-rules">
            <b>{L("الشروط", "Rules")}</b>
            <ul>
              <li>{L("التدوير مجاني ولا يحتاج أي شراء أو دفع.", "Spinning is free and needs no purchase or payment.")}</li>
              <li>{L("دورة وحدة يومياً لكل حساب، وتتجدد منتصف الليل بتوقيت بغداد.", "One spin per account per day, renewed at midnight Baghdad time.")}</li>
              <li>{L(`الجوائز صالحة ${data.expiry_days} أيام، ولا تتحول لفلوس.`, `Prizes are valid for ${data.expiry_days} days and can't be exchanged for cash.`)}</li>
              <li>{L("كوبون الخصم لصاحب الحساب بس، ويُستخدم مرة وحدة.", "A discount code works only for your account, once.")}</li>
              <li>{L("مركار تكدر تغير الجوائز أو توقف العجلة بأي وقت.", "mrcar may change the prizes or pause the wheel at any time.")}</li>
              <li>{L("Apple ليست راعية لهذه المسابقة ولا علاقة لها بها.", "Apple is not a sponsor of, and is not involved in, this promotion.")}</li>
            </ul>
          </div>
        </>
      )}
    </Page>
  );
}
