import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, MessageCircle, Phone, RotateCcw, Search } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { ago, isRtl, L } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { StatusBadge } from "../shared/status";
import { SupportThread, type SupportMessage } from "../shared/support";
import { Badge, Button, Empty, ErrorBox, Segmented, SkeletonCards, useToast } from "../shared/ui";
import { api, sock, useAdmin } from "./ctx";
import { PageHead } from "./kit";

type Thread = { customer: any; status: "open" | "closed" | null; orders: any[]; items: SupportMessage[] };
const REPLIES = ["هلا بيك، شلون نكدر نساعدك؟", "وصلتنا رسالتك، ونراجعها هسه.", "نعتذر منك، راح نحلها بأقرب وقت.", "تم الحل، تحتاج شي ثاني؟"];

/** «محادثات الزبائن»: customers writing from the app, and staff's answers. */
export function SupportInbox() {
  const { userId } = useParams();
  const [filter, setFilter] = useState<"open" | "unread" | "closed">("open");
  const [find, setFind] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ(find.trim()), 300); return () => clearTimeout(t); }, [find]);
  const { data, error, reload } = useLoad<any[]>(api, `/admin/support?filter=${filter}&q=${encodeURIComponent(q)}`, [filter, q]);
  useSocketEvent(sock, "support:update", () => void reload());
  useSocketEvent(sock, "connect", () => void reload());
  return (
    <>
      <div className={userId ? "hide-phone" : ""}><PageHead title={L("محادثات الزبائن", "Customer messages")} sub={L("رسائل الزبائن من التطبيق — ردك يوصلهم إشعار", "Messages from the app. Your reply reaches the customer as a notification")} /></div>
      <div className={`inbox ${userId ? "has-open" : ""}`}>
        <div className="inbox-list">
          <Segmented value={filter} onChange={setFilter} options={[{ value: "open", label: L("مفتوحة", "Open") }, { value: "unread", label: L("غير مقروءة", "Unread") }, { value: "closed", label: L("منتهية", "Closed") }]} />
          <div className="inbox-find"><Search size={16} /><input className="input" value={find} onChange={(e) => setFind(e.target.value)} placeholder={L("اسم الزبون أو رقمه", "Customer name or phone")} /></div>
          {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <SkeletonCards n={4} h={58} /> : !data.length ? <Empty icon={<MessageCircle size={26} />} title={L("لا توجد محادثات", "No conversations")} /> :
            data.map((t) => (
              <NavLink key={t.user_id} to={`/support/${t.user_id}`} className="inbox-row">
                <span className="avatar">{t.avatar_url ? <img src={t.avatar_url} alt="" /> : (t.customer_name || "؟").slice(0, 1)}</span>
                <span className="grow"><span className="row between"><b className="small">{t.customer_name || <bdi>{t.customer_phone}</bdi>}</b><span className="xs faint">{ago(t.last_at)}</span></span>
                  <span className={`xs inbox-last ${t.unread ? "bold" : "muted"}`}>{t.last_sender === "admin" ? `${L("انت", "You")}: ` : ""}{t.last_kind === "photo" ? L("📷 صورة", "📷 Photo") : t.last_body}</span></span>
                {t.unread > 0 && <span className="chat-count num" style={{ position: "static" }}>{t.unread}</span>}
              </NavLink>))}
        </div>
        <div className="inbox-open">{userId ? <Conversation key={userId} userId={userId} onChange={reload} /> : <Empty icon={<MessageCircle size={28} />} title={L("اختار محادثة من القائمة", "Pick a conversation")} />}</div>
      </div>
    </>
  );
}

function Conversation({ userId, onChange }: { userId: string; onChange: () => void }) {
  const { can } = useAdmin();
  const nav = useNavigate();
  const toast = useToast();
  const [t, setT] = useState<Thread | null>(null);
  const [busy, setBusy] = useState(false);
  const c = t?.customer;
  const setStatus = async (status: "open" | "closed") => {
    setBusy(true);
    try {
      await api.post(`/admin/support/${userId}/status`, { status });
      setT((x) => x && { ...x, status }); onChange();
      toast.success(status === "closed" ? L("انتهت المحادثة. تنفتح وحدها إذا راسلك الزبون", "Closed. It reopens if the customer writes") : L("انفتحت المحادثة", "Reopened"));
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="inbox-head">
        <button className="btn ghost icon show-phone" onClick={() => nav("/support")} aria-label={L("رجوع", "Back")}>{isRtl() ? <ArrowRight size={20} /> : <ArrowLeft size={20} />}</button>
        <div className="grow">
          <div className="bold">{!c ? "…" : can("customers.view") ? <Link className="link" to={`/customers/${userId}`}>{c.name || c.phone}</Link> : c.name || c.phone}{t?.status === "closed" && <> <Badge>{L("منتهية", "Closed")}</Badge></>}</div>
          {c && <div className="xs muted"><bdi>{c.phone}</bdi></div>}
        </div>
        {c?.phone && c.status !== "deleted" && <a className="btn secondary icon" href={`tel:${c.phone}`} aria-label={L("اتصال", "Call")}><Phone size={17} /></a>}
        {t?.status === "open" && <Button size="sm" variant="secondary" loading={busy} icon={<CheckCircle2 size={15} />} onClick={() => void setStatus("closed")}>{L("إنهاء", "Close")}</Button>}
        {t?.status === "closed" && <Button size="sm" variant="secondary" loading={busy} icon={<RotateCcw size={15} />} onClick={() => void setStatus("open")}>{L("فتح", "Reopen")}</Button>}
      </div>
      {!!t?.orders.length && <div className="inbox-orders">{t.orders.map((o) => <Link key={o.id} to={`/orders/${o.id}`} className="chip"><bdi>{o.order_no}</bdi> <StatusBadge status={o.status} /></Link>)}</div>}
      <SupportThread<Thread> api={api} sock={sock} path={`/admin/support/${userId}`} side="admin" userId={userId} onData={setT}
        quick={REPLIES} closed={c?.status === "deleted" ? <div className="chat-blocked small muted">{L("الزبون حذف حسابه", "The customer deleted their account")}</div> : undefined}
        orderLink={(m) => <Link className="support-about xs" to={`/orders/${m.order_id}`}>{L("بخصوص الطلب", "About order")} <bdi>{m.order_no}</bdi></Link>} />
    </>
  );
}
