import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import { L } from "../shared/i18n";
import { Bubbles, Sticker, STICKERS, stickerName } from "../shared/thanks";
import { Avatar, Button, useToast } from "../shared/ui";
import { api } from "./ctx";

/** After a 4 or 5 star rating: pick a sticker, and it flies onto the captain's picture. */
export function ThankCaptain({ order, onClose, onSent }: { order: any; onClose: () => void; onSent: (sticker: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const cells = useRef<Record<string, HTMLButtonElement | null>>({});
  const face = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();   // the panel keeps its size, so the captain's picture stays put
  const toast = useToast();

  const send = async () => {
    if (!picked) return;
    setBusy(true);
    try { await api.post(`/customer/orders/${order.id}/thanks`, { sticker: picked }); }
    catch (e: any) { toast.error(e.message); setBusy(false); return; }
    const from = cells.current[picked]?.querySelector("svg"), to = face.current;
    if (from?.animate && to && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const dx = b.right - 12 - (a.left + a.width / 2), dy = b.top + (innerHeight <= 700 ? 46 : 22) - (a.top + a.height / 2);
      await from.animate([
        { transform: "none" },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.62 - 40}px) scale(1.35) rotate(-10deg)`, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) scale(.72)` },
      ], { duration: 720, easing: "cubic-bezier(.4,0,.3,1)", fill: "forwards" }).finished.catch(() => {});
    }
    setHeight(panel.current?.offsetHeight); setSent(true); setBusy(false); onSent(picked);
  };

  return createPortal(
    <div className="thank" role="dialog" aria-modal="true" aria-label={L("اشكر كابتنك", "Thank your captain")}>
      {sent && <Bubbles />}
      <button className="thank-x" onClick={onClose} aria-label={L("إغلاق", "Close")}><X size={20} /></button>
      <div className="thank-top">
        <div ref={face} className={`thank-face ${sent ? "hop" : ""}`}>
          <Avatar src={order.captain_photo} name={order.captain_name || L("كابتن", "Captain")} />
          {sent && picked && <span className="thank-stuck"><Sticker name={picked} size={78} /></span>}
        </div>
        <b>{order.captain_name || L("كابتن مركار", "Your captain")}</b>
        <span>{L("كابتن مركار", "mrcar captain")}</span>
      </div>
      <div className="thank-panel" ref={panel} style={{ minHeight: height }}>
        {sent ? <div className="thank-done">
          <span className="ok"><Check size={34} strokeWidth={3.2} /></span>
          <h2>{L("وصل شكرك للكابتن", "The captain got your thanks")}</h2>
          <p>{L("كلمة حلوة تفرق بيومه", "A kind word makes their day")}</p>
        </div> : <>
          <h2>{L("اشكر كابتنك", "Thank your captain")}</h2>
          <p>{L("اختار ملصق ويوصله هسه", "Pick a sticker and it reaches them now")}</p>
          <div className="thank-grid">{STICKERS.map((s) =>
            <button key={s.key} ref={(el) => { cells.current[s.key] = el; }} className={picked === s.key ? "on" : ""} aria-pressed={picked === s.key} aria-label={stickerName(s.key)} disabled={busy} onClick={() => setPicked(s.key)}>
              <Sticker name={s.key} size={104} />
            </button>)}</div>
        </>}
        {sent ? <Button variant="primary" size="lg" block onClick={onClose}>{L("تم", "Done")}</Button>
          : <Button variant="primary" size="lg" block disabled={!picked} loading={busy} onClick={() => void send()}>{L("إرسال الشكر", "Send thanks")}</Button>}
      </div>
    </div>, document.body);
}
