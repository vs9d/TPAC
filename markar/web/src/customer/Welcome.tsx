import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LogIn, ShoppingBag, UserPlus } from "lucide-react";
import { PHOTOS } from "../shared/art";
import { L, useI18n } from "../shared/i18n";
import { OtpLogin } from "../shared/login";
import { Button, Logo } from "../shared/ui";
import { api } from "./ctx";

export const GUEST_KEY = "markar.customer.guest";
const SPLASH_KEY = "markar.splash.seen";

/** Brand moment on every cold start (once per app session): the icon pops in, then the wordmark. */
export function Splash() {
  const [phase, setPhase] = useState<"in" | "out" | "gone">(() => (sessionStorage.getItem(SPLASH_KEY) ? "gone" : "in"));
  useEffect(() => {
    if (phase !== "in") return;
    sessionStorage.setItem(SPLASH_KEY, "1");
    const a = setTimeout(() => setPhase("out"), 2500);
    const b = setTimeout(() => setPhase("gone"), 2950);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (phase === "gone") return null;
  return (
    <div className={`splash ${phase === "out" ? "out" : ""}`} aria-hidden onClick={() => setPhase("out")}>
      <svg className="splash-ribbons" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="sg-gold" x1="0" x2="1"><stop offset="0" stopColor="#ffe9a3" stopOpacity="0" /><stop offset=".45" stopColor="#ffd23f" /><stop offset="1" stopColor="#fff4cc" /></linearGradient>
          <linearGradient id="sg-aqua" x1="1" x2="0"><stop offset="0" stopColor="#9ff6ff" stopOpacity="0" /><stop offset=".5" stopColor="#1fd3e6" /><stop offset="1" stopColor="#c9fbff" /></linearGradient>
        </defs>
        <path className="rb gold" d="M-40 330 C 60 250, 150 420, 240 330 S 380 250, 450 300" />
        <path className="rb gold thin" d="M-40 345 C 70 275, 150 430, 245 345 S 380 265, 450 318" />
        <path className="rb aqua" d="M450 470 C 350 540, 270 400, 180 470 S 30 560, -40 500" />
        <path className="rb aqua thin" d="M450 455 C 345 520, 265 390, 175 455 S 30 545, -40 485" />
      </svg>
      <div className="splash-logo">
        <img src="/img/logo-icon-512.png" alt="" />
        <span className="shine" />
      </div>
      {SPARKS.map((p, i) => <i key={i} className="spark" style={{ left: `${p[0]}%`, top: `${p[1]}%`, animationDelay: `${p[2]}s` }} />)}
    </div>
  );
}

/** [left %, top %, delay s] of the little glints around the logo. */
const SPARKS: [number, number, number][] = [
  [22, 36, .5], [74, 33, .7], [64, 58, .9], [30, 61, 1.05], [82, 47, 1.2], [16, 50, .8], [55, 28, 1.3], [44, 66, 1.45],
];

/** First screen for someone not signed in: sign in, create an account, or just look around as a guest. */
export function Welcome({ onGuest }: { onGuest: () => void }) {
  const [view, setView] = useState<"home" | "login" | "register">("home");
  const { locale, setLocale } = useI18n();
  if (view !== "home") return <OtpLogin api={api} audience="customer" referral mode={view} onBack={() => setView("home")}
    title="" subtitle="" />;
  return (
    <div className="app welcome">
      <div className="welcome-art">
        <img className="photo" src={PHOTOS.hero} alt="" />
        <button className="btn sm glass welcome-lang" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "English" : "العربية"}</button>
      </div>
      <div className="welcome-body">
        <div className="rise"><Logo size={46} /></div>
        <h1 className="rise d1">{L("سيارتك تلمع… وأنت مكانك", "Your car shines. You stay put.")}</h1>
        <p className="muted rise d1">{L("غسيل سيارات متنقل يصل إليك أينما كنت في العراق", "Mobile car wash that comes to you, anywhere in Iraq")}</p>
        <div className="stack rise d2" style={{ width: "100%", marginTop: 8 }}>
          <Button variant="dark" size="lg" block icon={<LogIn size={18} />} onClick={() => setView("login")}>{L("تسجيل الدخول", "Sign in")}</Button>
          <Button variant="secondary" size="lg" block icon={<UserPlus size={18} />} onClick={() => setView("register")}>{L("إنشاء حساب", "Create account")}</Button>
          <button className="link bold guest-link" onClick={onGuest}><ShoppingBag size={16} />{L("المتابعة كضيف", "Continue as a guest")}</button>
        </div>
      </div>
    </div>
  );
}

/** Sign-in page reached from inside the app (`/signin?next=…&mode=login|register`). */
export function SignInPage() {
  const nav = useNavigate();
  const q = new URLSearchParams(useLocation().search);
  const next = q.get("next") || "/";
  useEffect(() => api.onAuthChange(() => { if (api.loggedIn) nav(next, { replace: true }); }), [next]);
  return <OtpLogin api={api} audience="customer" referral mode={q.get("mode") === "login" ? "login" : "register"}
    onBack={() => (history.length > 1 ? nav(-1) : nav("/"))} title="" subtitle="" />;
}

/** Screens that need an account (ordering, wallet, tracking…): a guest signs up right here, then lands on the screen. */
export function NeedAccount({ children, note }: { children: React.ReactNode; note?: string }) {
  const nav = useNavigate();
  if (api.loggedIn) return <>{children}</>;
  return <OtpLogin api={api} audience="customer" referral mode="register" note={note ?? L("سجّل برقم هاتفك لإكمال طلبك — يستغرق أقل من دقيقة.", "Sign up with your phone number to complete your order — it takes less than a minute.")}
    onBack={() => (history.length > 1 ? nav(-1) : nav("/"))} title="" subtitle="" />;
}

/** Tab screens for guests: what they get by signing in, with the two buttons. */
export function GuestTab({ title, text, icon }: { title: string; text: string; icon: React.ReactNode }) {
  const nav = useNavigate();
  const here = useLocation().pathname;
  return (
    <>
      <div className="topbar"><h1 style={{ fontSize: 22 }}>{title}</h1></div>
      <main className="app-main">
        <div className="card guest-card rise">
          <div className="icon-tile sun" style={{ width: 64, height: 64, borderRadius: 22 }}>{icon}</div>
          <p className="muted" style={{ margin: 0 }}>{text}</p>
          <Button variant="dark" size="lg" block onClick={() => nav(`/signin?mode=login&next=${encodeURIComponent(here)}`)}>{L("تسجيل الدخول", "Sign in")}</Button>
          <Button variant="secondary" size="lg" block onClick={() => nav(`/signin?mode=register&next=${encodeURIComponent(here)}`)}>{L("إنشاء حساب", "Create account")}</Button>
        </div>
      </main>
    </>
  );
}
