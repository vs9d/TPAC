import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Headset, MessageCircle, Phone } from "lucide-react";
import { isRtl, L, pick } from "../shared/i18n";
import { SupportThread } from "../shared/support";
import { api, sock, useData } from "./ctx";

const TOPICS = (): string[] => [L("مشكلة بالطلب", "A problem with my order"), L("الدفع والمحفظة", "Payment & wallet"), L("الاشتراك", "My plan"), L("اقتراح", "A suggestion"), L("سؤال", "A question")];

/** «راسل الإدارة»: the customer's conversation with the mrcar team. /support?order=<id>&no=<number> writes about an order. */
export function Support() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { config } = useData();
  const s = config?.support ?? {};
  const [about, setAbout] = useState(params.get("order") && params.get("no") ? { id: params.get("order")!, no: params.get("no")! } : null);
  // iPhone: the keyboard covers the page instead of shrinking it, so follow the visible part to keep the writing box in view.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const up = window.innerHeight - vv.height > 120 && vv.scale === 1;
      if (page.current) page.current.style.height = up ? `${vv.height}px` : "";
      if (up) { window.scrollTo(0, 0); const l = page.current?.querySelector(".support-list"); l?.scrollTo({ top: l.scrollHeight }); }
    };
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, []);
  return (
    <div className="app support-page" ref={page}>
      <div className="topbar">
        <button className="btn ghost icon" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} aria-label={L("رجوع", "Back")} data-back>{isRtl() ? <ChevronRight size={22} /> : <ChevronLeft size={22} />}</button>
        <span className="icon-tile sun"><Headset size={20} /></span>
        <div className="grow"><h1 style={{ fontSize: 17 }}>{L("إدارة مركار", "mrcar team")}</h1>{pick(s, "hours") && <div className="xs muted">{pick(s, "hours")}</div>}</div>
        {s.phone && <a className="btn ghost icon" href={`tel:${s.phone}`} aria-label={L("اتصل بالدعم", "Call support")}><Phone size={19} /></a>}
      </div>
      <SupportThread api={api} sock={sock} path="/customer/support" side="customer" about={about} onAboutUsed={() => setAbout(null)} quick={about ? [] : TOPICS()}
        welcome={pick(s, "chat_welcome") ? <div className="bubble theirs"><div className="chat-text">{pick(s, "chat_welcome")}</div></div> : undefined}
        closed={s.chat_enabled === false ? <div className="chat-blocked small muted">{L("المراسلة داخل التطبيق متوقفة حالياً.", "In-app messaging is off right now.")} <Link className="link" to="/page/contact">{L("تواصل معنا", "Contact us")}</Link></div> : undefined} />
    </div>
  );
}

/** The way in, from the account and contact pages. */
export function SupportCard({ unread = 0 }: { unread?: number }) {
  const { config } = useData();
  if (!config || config.support?.chat_enabled === false) return null;
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;
  return (
    <Link to="/support" className="card row tap">
      <div className="icon-tile sun"><MessageCircle size={20} /></div>
      <div className="grow"><div className="bold">{L("راسل الإدارة", "Message us")}</div><div className="xs muted">{L("اكتب لنا ونرد عليك هنا داخل التطبيق", "Write to us and we'll reply here in the app")}</div></div>
      {unread > 0 && <span className="chat-count num" style={{ position: "static" }}>{unread}</span>}
      <Chevron size={18} className="faint" />
    </Link>
  );
}
