import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Home as HomeIcon, ReceiptText, User, Wallet as WalletIcon } from "lucide-react";
import { isRtl, L } from "../shared/i18n";
import { useOnline, useSocketEvent } from "../shared/socket";
import { useToast } from "../shared/ui";
import { sock } from "./ctx";

export function Shell() {
  const online = useOnline();
  const toast = useToast();
  const nav = useNavigate();
  // Live notifications while the app is open.
  useSocketEvent(sock, "notification", (n: any) => {
    if (n.kind === "order_status" && location.pathname.startsWith("/orders/")) return;
    toast.info(n.body, n.title);
    if (n.data?.rate && n.data?.order_id) nav(`/orders/${n.data.order_id}`);
  });
  return (
    <div className="app">
      {!online && <div className="offline-bar">{L("لا يوجد اتصال بالإنترنت — ستتحدث البيانات عند عودة الاتصال", "You're offline — data will refresh when you reconnect")}</div>}
      <Outlet />
      <div className="tabbar">
        <nav>
          <NavLink to="/" end><HomeIcon size={22} />{L("الرئيسية", "Home")}</NavLink>
          <NavLink to="/orders"><ReceiptText size={22} />{L("طلباتي", "Orders")}</NavLink>
          <NavLink to="/wallet"><WalletIcon size={22} />{L("المحفظة", "Wallet")}</NavLink>
          <NavLink to="/profile"><User size={22} />{L("حسابي", "Account")}</NavLink>
        </nav>
      </div>
    </div>
  );
}

export function Page({ title, back = true, children, action, flush }: { title: string; back?: boolean; children: React.ReactNode; action?: React.ReactNode; flush?: boolean }) {
  const nav = useNavigate();
  return (
    <div className="app">
      <div className="topbar">
        {back && <button className="btn ghost icon" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} aria-label={L("رجوع", "Back")}>
          {isRtl() ? <ChevronRight size={22} /> : <ChevronLeft size={22} />}</button>}
        <h1>{title}</h1>
        {action}
      </div>
      <main className={`app-main ${flush ? "flush" : ""}`} style={{ paddingBottom: 40 }}>{children}</main>
    </div>
  );
}
