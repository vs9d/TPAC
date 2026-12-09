import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { L } from "../shared/i18n";
import { OtpLogin } from "../shared/login";
import { Button } from "../shared/ui";
import { api } from "./ctx";

const SPLASH_KEY = "markar.splash.seen";

/** Opening screen, once per app session, on mrcar yellow (the same as the launch screen): the letters of "mrcar" arrive one by
 *  one and gather into the word, then the smile draws itself underneath — then it fades into the home page. Tap to skip. */
export function Splash() {
  const [phase, setPhase] = useState<"in" | "out" | "gone">(() => (sessionStorage.getItem(SPLASH_KEY) ? "gone" : "in"));
  useEffect(() => {
    if (phase !== "in") return;
    sessionStorage.setItem(SPLASH_KEY, "1");
    document.documentElement.classList.add("seen");
    const a = setTimeout(() => setPhase("out"), 3000);
    return () => clearTimeout(a);
  }, []);
  useEffect(() => {
    if (phase !== "out") return;
    const b = setTimeout(() => setPhase("gone"), 400);
    return () => clearTimeout(b);
  }, [phase]);
  if (phase === "gone") return null;
  return (
    <div className={`splash ${phase === "out" ? "out" : ""}`} aria-hidden onClick={() => setPhase("out")}>
      <div className="splash-wm" dir="ltr">
        {["m", "r1", "c", "a", "r2"].map((n, i) => <img key={n} className={`l l${i}`} src={`/img/wm/${n}.png`} alt="" />)}
        <img className="smile" src="/img/wm/smile.png" alt="" />
      </div>
    </div>
  );
}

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
