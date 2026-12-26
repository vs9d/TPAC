import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { L } from "../shared/i18n";
import { OtpLogin } from "../shared/login";
import { Button } from "../shared/ui";
import { api } from "./ctx";
import { screenOf, track } from "../shared/track";

export { Splash } from "../shared/splash";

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
  const here = useLocation().pathname;
  useEffect(() => { if (!api.loggedIn) track("signin_prompt", { screen: screenOf(here) }); }, [here]);
  if (api.loggedIn) return <>{children}</>;
  return <OtpLogin api={api} audience="customer" referral mode="register" note={note ?? L("سجّل برقم هاتفك لإكمال طلبك — يستغرق أقل من دقيقة.", "Sign up with your phone number to complete your order — it takes less than a minute.")}
    onBack={() => (history.length > 1 ? nav(-1) : nav("/"))} title="" subtitle="" />;
}

/** Tab screens for guests: what they get by signing in, with the two buttons. */
export function GuestTab({ title, text, icon }: { title: string; text: string; icon: React.ReactNode }) {
  const nav = useNavigate();
  const here = useLocation().pathname;
  useEffect(() => { track("signin_prompt", { screen: screenOf(here) }); }, [here]);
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
