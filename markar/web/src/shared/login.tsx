import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Phone, ShieldCheck } from "lucide-react";
import { PHOTOS } from "./art";
import type { Api } from "./api";
import { isRtl, L, useI18n } from "./i18n";
import { Button, ErrorBox, Field, Logo } from "./ui";

/** Arabic keyboards type ٠-٩ / ۰-۹: treat them as 0-9. */
const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** Phone + OTP sign-in shared by the customer and captain apps.
 *  With `onBack` it renders the plain sign-in / sign-up page (customer app: from the welcome screen or when an
 *  action needs an account); without it, the captain app's full-screen photo onboarding. */
export function OtpLogin({ api, audience, title, subtitle, askName = true, referral = false, mode: initialMode = "register", onBack, note }:
  { api: Api; audience: "customer" | "captain"; title: string; subtitle: string; askName?: boolean; referral?: boolean;
    mode?: "login" | "register"; onBack?: () => void; note?: string }) {
  const [mode, setMode] = useState(initialMode);
  if (onBack && mode === "login") { askName = false; referral = false; }
  const { locale, setLocale } = useI18n();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [normalized, setNormalized] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [ref, setRef] = useState(new URLSearchParams(location.search).get("ref") ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  const request = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post("/auth/otp/request", { phone, audience });
      setNormalized(r.phone); setDevCode(r.devCode ?? null); setStep("code"); setWait(60);
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const verify = async (c = code) => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post("/auth/otp/verify", { phone, audience, code: c, name: name || undefined, referralCode: ref || undefined, device: navigator.userAgent.slice(0, 60) });
      api.setTokens({ accessToken: r.accessToken, refreshToken: r.refreshToken });
    } catch (e: any) { setErr(e.message); setCode(""); } finally { setBusy(false); }
  };
  const Back = isRtl() ? ArrowRight : ArrowLeft;
  const slides = audience === "captain" ? [
    { t: title, s: subtitle },
    { t: L("أقرب الطلبات تصلك أولاً", "Nearest jobs come to you first"), s: L("نظام إسناد ذكي حسب موقعك ووقت الوصول الفعلي", "Smart dispatch by your location and real drive time") },
    { t: L("أرباحك واضحة كل يوم", "Clear earnings every day"), s: L("محفظة وسجل حركات ومكافآت وطلب سحب بضغطة", "Wallet, statement, bonuses and one-tap withdrawals") },
  ] : [
    { t: title, s: subtitle },
    { t: L("تابع الكابتن لحظة بلحظة", "Follow your captain live"), s: L("موقع حي ووقت وصول دقيق حتى يصل إلى سيارتك", "Live location and ETA until they reach your car") },
    { t: L("ادفع بالطريقة التي تناسبك", "Pay the way you like"), s: L("نقداً، من المحفظة، إلكترونياً أو باشتراك شهري", "Cash, wallet, online or a monthly plan") },
  ];
  const [slide, setSlide] = useState(0);
  useEffect(() => { const t = setInterval(() => setSlide((x) => (x + 1) % 3), 5000); return () => clearInterval(t); }, []);
  // Real mrcar photography, one per slide (cross-faded).
  const photos = audience === "captain" ? [PHOTOS.gift, PHOTOS.rider, PHOTOS.interior] : [PHOTOS.hero, PHOTOS.rider, PHOTOS.foam];

  const form = step === "phone" ? (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void request(); }}>
      <Field label={L("رقم الهاتف", "Phone number")} hint={L("سنرسل لك رمز تحقق على واتساب أو برسالة نصية", "We'll send a code by WhatsApp or SMS")}>
        <div className="input-group">
          <span className="addon ltr">+964</span>
          <input className="input lg ltr" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXXX" value={phone} onChange={(e) => setPhone(latin(e.target.value))} autoFocus={!onBack} />
        </div>
      </Field>
      {askName && <Field label={onBack ? L("الاسم", "Name") : L("الاسم (للحسابات الجديدة)", "Name (new accounts)")}><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>}
      {referral && <Field label={L("كود دعوة (اختياري)", "Invite code (optional)")}><input className="input ltr" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} /></Field>}
      {err && <ErrorBox message={err} />}
      <Button variant="primary" size="lg" block loading={busy} disabled={phone.replace(/\D/g, "").length < 10} icon={<Phone size={18} />}>
        {onBack ? (mode === "login" ? L("تسجيل الدخول", "Sign in") : L("إنشاء الحساب", "Create account")) : L("إرسال الرمز", "Send code")}</Button>
    </form>
  ) : (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
      <button type="button" className="row link" onClick={() => setStep("phone")}><Back size={16} />{L("تغيير الرقم", "Change number")}</button>
      <div><h2>{L("أدخل رمز التحقق", "Enter the code")}</h2><p className="muted small">{L("أرسلنا رمزاً من 6 أرقام على واتساب أو برسالة نصية إلى", "We sent a 6-digit code by WhatsApp or SMS to")} <span className="ltr bold">{normalized}</span></p></div>
      <input ref={codeRef} className="input otp lg" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
        onChange={(e) => { const v = latin(e.target.value).replace(/\D/g, "").slice(0, 6); setCode(v); if (v.length === 6) void verify(v); }} />
      {devCode && <div className="badge warning" style={{ alignSelf: "center" }}>{L("بيئة التطوير — الرمز:", "Dev environment — code:")} <span className="ltr">{devCode}</span></div>}
      {err && <ErrorBox message={err} />}
      <Button variant="primary" size="lg" block loading={busy} disabled={code.length !== 6} icon={<ShieldCheck size={18} />}>{L("تأكيد الدخول", "Verify")}</Button>
      <Button type="button" variant="ghost" block disabled={wait > 0 || busy} onClick={request}>{wait > 0 ? L(`إعادة الإرسال بعد ${wait} ث`, `Resend in ${wait}s`) : L("إعادة إرسال الرمز", "Resend code")}</Button>
    </form>
  );

  if (onBack) return (
    <div className="app auth-page">
      <div className="auth-top">
        <button className="btn round" onClick={onBack} aria-label={L("رجوع", "Back")} data-back><Back size={20} /></button>
        <button className="btn ghost sm" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "English" : "العربية"}</button>
      </div>
      <main className="auth-body">
        <h1 className="rise">{mode === "login" ? L("أهلاً بعودتك! سعداء برؤيتك من جديد", "Welcome back! Glad to see you again") : L("أهلاً بك! أنشئ حسابك لتبدأ", "Hello! Create your account to get started")}</h1>
        {note && <p className="auth-note rise d1">{note}</p>}
        <div className="rise d1">{form}</div>
        {step === "phone" && (
          <p className="auth-switch">
            {mode === "login" ? L("ليس لديك حساب؟", "Don't have an account?") : L("لديك حساب؟", "Already have an account?")}{" "}
            <button type="button" className="link bold" onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(null); }}>
              {mode === "login" ? L("أنشئ حساباً", "Register now") : L("سجّل دخولك", "Sign in")}</button>
          </p>
        )}
      </main>
    </div>
  );

  return (
    <div className="app onb">
      <div className="onb-art">
        {photos.map((src, i) => <img key={src} className="photo" src={src} alt="" style={{ opacity: i === slide ? 1 : 0, transition: "opacity .8s ease", transform: i === slide ? "scale(1.04)" : "scale(1)", transitionProperty: "opacity, transform", transitionDuration: ".8s, 6s" }} />)}
        <div className="onb-top">
          <span className="glass" style={{ borderRadius: 18, padding: "6px 10px 6px 6px", display: "inline-flex", alignItems: "center", gap: 8 }}><Logo size={30} />{audience === "captain" && <b className="captain-tag" dir="ltr">CAPTAIN</b>}</span>
          <button className="btn sm glass" style={{ borderRadius: 999, color: "var(--text)" }} onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "English" : "العربية"}</button>
        </div>
      </div>
      <div className="onb-copy" aria-live="polite">
        <h1 key={`t${slide}`} className="rise">{slides[slide].t}</h1>
        <p key={`s${slide}`} className="rise d1">{slides[slide].s}</p>
        <div className="dots">{slides.map((_, i) => <i key={i} className={i === slide ? "on" : ""} onClick={() => setSlide(i)} />)}</div>
      </div>
      <div className="onb-form">
       <div className="panel">
        {form}
       </div>
      </div>
    </div>
  );
}
