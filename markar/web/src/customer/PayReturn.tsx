import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { L, money } from "../shared/i18n";
import { Button, Spinner } from "../shared/ui";
import { api } from "./ctx";
import { Page } from "./Shell";

/**
 * Landing page after the gateway redirects back. The page never trusts the redirect itself:
 * it asks the server, which only marks the payment succeeded after verifying it with the gateway.
 */
export function PayReturn() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const id = params.get("payment");
  const [p, setP] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!id) return;
    let stop = false;
    const tick = async (n: number) => {
      try {
        const r = await api.get(`/customer/payments/${id}`);
        if (stop) return;
        setP(r); setTries(n);
        if (["created", "pending"].includes(r.status) && n < 40) setTimeout(() => tick(n + 1), 1500);
      } catch (e: any) { if (!stop) setErr(e.message); }
    };
    void tick(0);
    return () => { stop = true; };
  }, [id]);

  const next = () => {
    if (!p) return nav("/");
    if (p.purpose === "order") return nav(`/orders/${p.ref_id}`, { replace: true });
    if (p.purpose === "subscription") return nav("/subscriptions", { replace: true });
    if (p.purpose === "gift") return nav("/gifts", { replace: true });
    const back = sessionStorage.getItem("markar.afterTopup");
    sessionStorage.removeItem("markar.afterTopup");
    return nav(back || "/wallet", { replace: true });
  };
  useEffect(() => { if (p?.status === "succeeded") { const t = setTimeout(next, 1800); return () => clearTimeout(t); } }, [p?.status]);

  const status = p?.status;
  return (
    <Page title={L("نتيجة الدفع", "Payment result")} back={false}>
      <div className="card pad-lg center stack" style={{ marginTop: 30 }}>
        {!id || err ? <>
          <XCircle size={54} color="var(--danger)" style={{ margin: "0 auto" }} />
          <h2>{L("تعذر العثور على العملية", "Payment not found")}</h2><p className="muted">{err}</p>
        </> : !p || ["created", "pending"].includes(status) ? <>
          {tries >= 40 ? <Clock size={54} color="var(--warning)" style={{ margin: "0 auto" }} /> : <div style={{ display: "flex", justifyContent: "center" }}><Spinner size={46} /></div>}
          <h2>{tries >= 40 ? L("لم يصل تأكيد البوابة بعد", "Still waiting for the gateway") : L("نتحقق من الدفع مع البوابة…", "Verifying with the gateway…")}</h2>
          <p className="muted small">{L("لن يُعتمد الدفع إلا بعد تأكيده من بوابة الدفع. لن يتم خصم المبلغ مرتين.", "A payment counts only once the gateway confirms it. You will never be charged twice.")}</p>
        </> : status === "succeeded" ? <>
          <CheckCircle2 size={58} color="var(--success)" style={{ margin: "0 auto" }} />
          <h2>{L("تم الدفع بنجاح", "Payment successful")}</h2>
          <p className="muted num">{money(p.amount)}</p>
        </> : <>
          <XCircle size={54} color="var(--danger)" style={{ margin: "0 auto" }} />
          <h2>{status === "cancelled" ? L("أُلغيت عملية الدفع", "Payment cancelled") : L("فشلت عملية الدفع", "Payment failed")}</h2>
          <p className="muted small">{L("لم يُخصم أي مبلغ. يمكنك المحاولة مجدداً أو اختيار طريقة دفع أخرى.", "Nothing was charged. Try again or pick another method.")}</p>
        </>}
        <Button variant={status === "succeeded" ? "primary" : "dark"} block onClick={next}>{L("متابعة", "Continue")}</Button>
      </div>
    </Page>
  );
}
