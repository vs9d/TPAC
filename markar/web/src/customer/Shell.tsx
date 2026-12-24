import { createContext, useContext } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { CalendarCheck, ChevronLeft, ChevronRight, Gift, Home as HomeIcon, ReceiptText, User } from "lucide-react";
import { isRtl, L } from "../shared/i18n";
import { PillNav } from "../shared/nav";
import { useOnline, useSocketEvent } from "../shared/socket";
import { useToast } from "../shared/ui";
import { useSupportUnread } from "../shared/support";
import { api, sock } from "./ctx";

/** True for screens rendered inside the tab shell (bottom navigation visible). */
const InShell = createContext(false);

export function Shell() {
  const online = useOnline();
  const toast = useToast();
  const nav = useNavigate();
  const supportUnread = useSupportUnread(api, sock, api.loggedIn ? "/customer/support/unread" : null);
  // Live notifications while the app is open.
  useSocketEvent(sock, "notification", (n: any) => {
    if (n.kind === "order_status" && location.pathname.startsWith("/orders/")) return;
    toast.info(n.body, n.title);
    if (n.data?.rate && n.data?.order_id) nav(`/orders/${n.data.order_id}`);
  });
  return (
    <div className="app">
      {!online && <div className="offline-bar">{L("لا يوجد اتصال بالإنترنت — ستتحدث البيانات عند عودة الاتصال", "You're offline — data will refresh when you reconnect")}</div>}
      <InShell.Provider value={true}><Outlet /></InShell.Provider>
      <PillNav items={[
        { to: "/", end: true, icon: <HomeIcon size={21} />, label: L("الرئيسية", "Home") },
        { to: "/orders", icon: <ReceiptText size={21} />, label: L("طلباتي", "Orders") },
        { to: "/subscriptions", icon: <CalendarCheck size={21} />, label: L("اشتراكات", "Plans") },
        { to: "/gifts", icon: <Gift size={21} />, label: L("هدايا", "Gifts") },
        { to: "/profile", icon: <User size={21} />, label: L("حسابي", "Account"), dot: supportUnread > 0 },
      ]} />
    </div>
  );
}

export function Page({ title, back = true, children, action, flush }: { title: string; back?: boolean; children: React.ReactNode; action?: React.ReactNode; flush?: boolean }) {
  const nav = useNavigate();
  const tab = useContext(InShell);
  if (tab) return (
    <>
      <div className="topbar"><h1 style={{ fontSize: 22 }}>{title}</h1>{action}</div>
      <main className={`app-main ${flush ? "flush" : ""}`}>{children}</main>
    </>
  );
  return (
    <div className="app">
      <div className="topbar">
        {back && <button className="btn ghost icon" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} aria-label={L("رجوع", "Back")} data-back>
          {isRtl() ? <ChevronRight size={22} /> : <ChevronLeft size={22} />}</button>}
        <h1>{title}</h1>
        {action}
      </div>
      <main className={`app-main ${flush ? "flush" : ""}`} style={{ paddingBottom: 40 }}>{children}</main>
    </div>
  );
}

