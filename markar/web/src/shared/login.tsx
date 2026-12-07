import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Phone, ShieldCheck } from "lucide-react";
import type { Api } from "./api";
import { isRtl, L, useI18n } from "./i18n";
import { Button, ErrorBox, Field, Logo } from "./ui";

/** Phone + OTP sign-in shared by the customer and captain apps. */
export function OtpLogin({ api, audience, title, subtitle, askName = true, referral = false }:
  { api: Api; audience: "customer" | "captain"; title: string; subtitle: string; askName?: boolean; referral?: boolean }) {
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

  return (
    <div className="app" style={{ background: "var(--ink-950)", color: "#fff", minHeight: "100vh" }}>
      <div style={{ padding: "calc(22px + var(--safe-t)) 22px 0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Logo light size={38} />
        <button className="btn ghost sm" style={{ color: "#fff" }} onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "English" : "العربية"}</button>
      </div>
      <div style={{ padding: "48px 22px 20px" }}>
        <h1 style={{ fontSize: 32, fontWeight: 700 }}>{title}</h1>
        <p style={{ color: "var(--ink-300)", marginTop: 8 }}>{subtitle}</p>
      </div>
      <div className="sheet" style={{ marginTop: "auto", animation: "none", color: "var(--text)", padding: "26px 22px calc(26px + var(--safe-b))" }}>
        {step === "phone" ? (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void request(); }}>
            <Field label={L("رقم الهاتف", "Phone number")} hint={L("سنرسل لك رمز تحقق برسالة نصية", "We'll text you a verification code")}>
              <div className="input-group">
                <span className="addon ltr">+964</span>
                <input className="input lg ltr" inputMode="tel" autoComplete="tel" placeholder="07XX XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
              </div>
            </Field>
            {askName && <Field label={L("الاسم (للحسابات الجديدة)", "Name (new accounts)")}><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>}
            {referral && <Field label={L("كود دعوة (اختياري)", "Invite code (optional)")}><input className="input ltr" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} /></Field>}
            {err && <ErrorBox message={err} />}
            <Button variant="primary" size="lg" block loading={busy} disabled={phone.replace(/\D/g, "").length < 10} icon={<Phone size={18} />}>{L("إرسال الرمز", "Send code")}</Button>
          </form>
        ) : (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
            <button type="button" className="row link" onClick={() => setStep("phone")}><Back size={16} />{L("تغيير الرقم", "Change number")}</button>
            <div><h2>{L("أدخل رمز التحقق", "Enter the code")}</h2><p className="muted small">{L("أرسلنا رمزاً من 6 أرقام إلى", "We sent a 6-digit code to")} <span className="ltr bold">{normalized}</span></p></div>
            <input ref={codeRef} className="input otp lg" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCode(v); if (v.length === 6) void verify(v); }} />
            {devCode && <div className="badge warning">{L("بيئة التطوير — الرمز:", "Dev environment — code:")} <span className="ltr">{devCode}</span></div>}
            {err && <ErrorBox message={err} />}
            <Button variant="primary" size="lg" block loading={busy} disabled={code.length !== 6} icon={<ShieldCheck size={18} />}>{L("تأكيد الدخول", "Verify")}</Button>
            <Button type="button" variant="ghost" block disabled={wait > 0 || busy} onClick={request}>{wait > 0 ? L(`إعادة الإرسال بعد ${wait} ث`, `Resend in ${wait}s`) : L("إعادة إرسال الرمز", "Resend code")}</Button>
          </form>
        )}
      </div>
    </div>
  );
}
