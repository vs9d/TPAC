import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { L, money, pick } from "../shared/i18n";
import { Button } from "../shared/ui";
import type { Config } from "./ctx";

const SEEN = "markar.welcome.day", PROMO = "markar.promo";
/** The code to apply at checkout. Kept on the phone so it survives signing up on the way. */
export const savedPromo = () => { try { return localStorage.getItem(PROMO); } catch { return null; } };
export const savePromo = (code: string | null) => { try { if (code) localStorage.setItem(PROMO, code); else localStorage.removeItem(PROMO); } catch { /* storage off */ } };
const today = () => new Date().toDateString();
const seenToday = () => { try { return localStorage.getItem(SEEN) === today(); } catch { return false; } };

/** «أول غسلة إلك بخصم»: once a day on opening the app, until the customer's first order. */
export function WelcomeOffer({ offer, first }: { offer: Config["welcome_offer"]; first: boolean }) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ready = !!offer && first;
  useEffect(() => {
    if (!ready || seenToday()) return;
    // After the opening screen has gone, and only if the customer is still on the home page.
    const t = setInterval(() => {
      if (document.querySelector(".splash, .overlay")) return;
      clearInterval(t);
      try { localStorage.setItem(SEEN, today()); } catch { /* storage off */ }
      setOpen(true);
    }, 500);
    return () => clearInterval(t);
  }, [ready]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open]);
  if (!open || !offer) return null;
  const percent = offer.kind === "percent";
  return (
    <div className="welcome-offer" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="box" role="dialog" aria-modal aria-label={pick(offer, "title")}>
        <button className="x" onClick={() => setOpen(false)} aria-label={L("إغلاق", "Close")}><X size={19} /></button>
        <div className="top">
          <img className="wm" src="/img/wordmark.png" alt="mrcar" />
          <h2>{pick(offer, "title")}</h2>
          <div className={`big num ${percent ? "" : "amount"}`} dir={percent ? "ltr" : undefined}>{percent ? `${offer.value}%` : money(offer.value)}</div>
          <div className="off">{L("خصم", "OFF")}</div>
        </div>
        <div className="body">
          {pick(offer, "text") && <div className="small">{pick(offer, "text")}</div>}
          <div className="code" dir="ltr">{offer.code}</div>
          <Button variant="primary" size="lg" block onClick={() => { savePromo(offer.code); setOpen(false); nav("/order"); }}>{L("احجز بالخصم", "Book with the discount")}</Button>
          <button className="link" style={{ background: "none", border: 0, padding: 4 }} onClick={() => setOpen(false)}>{L("بعدين", "Later")}</button>
        </div>
      </div>
    </div>
  );
}
