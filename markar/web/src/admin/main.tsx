import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Award, BarChart3, Bell, Car, ClipboardList, Crown, FileText, Gift, Landmark, ArrowLeft, ArrowRight, LayoutDashboard, LogOut, Map, MapPinned, Megaphone, Menu, Settings as SettingsIcon, ShieldCheck, Tag, Ticket, Users, UserCog, Wallet } from "lucide-react";
import "../shared/styles.css";
import { I18nProvider, isRtl, L, useI18n } from "../shared/i18n";
import { chime } from "../shared/push";
import { NotificationsSheet } from "../shared/notifications";
import { useConnected, useOnline, useSocketEvent } from "../shared/socket";
import { Button, ErrorBox, Field, Logo, ToastProvider, useToast } from "../shared/ui";
import { AdminProvider, api, sock, useAdmin } from "./ctx";
import { Dashboard } from "./Dashboard";
import { LiveMap } from "./LiveMap";
import { OrderDetail, Orders } from "./Orders";
import { CustomerDetail, Customers } from "./Customers";
import { CaptainDetail, Captains } from "./Captains";
import { Zones } from "./Zones";
import { Banners, Faqs, Prices, PromoCodes, Services, VehicleTypes } from "./Catalog";
import { Plans, SoldSubscriptions, Gifts, LoyaltyRewards, LoyaltyTiers, RewardRules } from "./Programs";
import { Finance, Gateways, Payments, Transactions, Withdrawals } from "./Finance";
import { Campaigns } from "./Campaigns";
import { Audit, ContentPages, Settings, Staff } from "./System";

type Item = { to: string; icon: any; ar: string; en: string; perm: string };
const NAV: { group: [string, string]; items: Item[] }[] = [
  { group: ["العمليات", "Operations"], items: [
    { to: "/", icon: LayoutDashboard, ar: "لوحة المعلومات", en: "Dashboard", perm: "dashboard.view" },
    { to: "/map", icon: Map, ar: "الخريطة الحية", en: "Live map", perm: "map.view" },
    { to: "/orders", icon: ClipboardList, ar: "الطلبات", en: "Orders", perm: "orders.view" },
    { to: "/customers", icon: Users, ar: "الزبائن", en: "Customers", perm: "customers.view" },
    { to: "/captains", icon: Car, ar: "الكباتن", en: "Captains", perm: "captains.view" },
    { to: "/zones", icon: MapPinned, ar: "المناطق", en: "Zones", perm: "zones.manage" },
  ] },
  { group: ["الخدمات والعروض", "Catalog & offers"], items: [
    { to: "/services", icon: Tag, ar: "الخدمات", en: "Services", perm: "catalog.manage" },
    { to: "/prices", icon: BarChart3, ar: "الأسعار", en: "Prices", perm: "catalog.manage" },
    { to: "/vehicle-types", icon: Car, ar: "أنواع السيارات", en: "Vehicle types", perm: "catalog.manage" },
    { to: "/promo-codes", icon: Ticket, ar: "أكواد الخصم", en: "Promo codes", perm: "catalog.manage" },
    { to: "/plans", icon: Ticket, ar: "باقات الاشتراك", en: "Plans", perm: "subscriptions.manage" },
    { to: "/subscriptions", icon: ClipboardList, ar: "الاشتراكات المباعة", en: "Subscriptions sold", perm: "subscriptions.manage" },
    { to: "/gifts", icon: Gift, ar: "الهدايا", en: "Gifts", perm: "customers.view" },
    { to: "/loyalty-tiers", icon: Crown, ar: "مستويات الولاء", en: "Loyalty tiers", perm: "loyalty.manage" },
    { to: "/loyalty-rewards", icon: Award, ar: "مكافآت النقاط", en: "Point rewards", perm: "loyalty.manage" },
    { to: "/reward-rules", icon: Award, ar: "مكافآت الكباتن", en: "Captain bonuses", perm: "rewards.manage" },
  ] },
  { group: ["المالية", "Finance"], items: [
    { to: "/finance", icon: Landmark, ar: "الملخص المالي", en: "Finance", perm: "finance.view" },
    { to: "/transactions", icon: FileText, ar: "سجل المعاملات", en: "Ledger", perm: "finance.view" },
    { to: "/payments", icon: Wallet, ar: "المدفوعات", en: "Payments", perm: "finance.view" },
    { to: "/withdrawals", icon: Wallet, ar: "سحوبات الكباتن", en: "Withdrawals", perm: "captains.finance" },
    { to: "/gateways", icon: ShieldCheck, ar: "بوابات الدفع", en: "Gateways", perm: "payments.manage" },
  ] },
  { group: ["المحتوى والنظام", "Content & system"], items: [
    { to: "/campaigns", icon: Megaphone, ar: "الإشعارات", en: "Campaigns", perm: "notifications.send" },
    { to: "/banners", icon: FileText, ar: "البنرات", en: "Banners", perm: "content.manage" },
    { to: "/pages", icon: FileText, ar: "الصفحات", en: "Pages", perm: "content.manage" },
    { to: "/faqs", icon: FileText, ar: "الأسئلة الشائعة", en: "FAQ", perm: "content.manage" },
    { to: "/settings", icon: SettingsIcon, ar: "الإعدادات", en: "Settings", perm: "settings.manage" },
    { to: "/staff", icon: UserCog, ar: "الموظفون والصلاحيات", en: "Staff & roles", perm: "staff.manage" },
    { to: "/audit", icon: ShieldCheck, ar: "سجل التدقيق", en: "Audit log", perm: "audit.view" },
  ] },
];

const ALERT_KINDS: Record<string, "info" | "error"> = { order_new: "info", order_accepted: "info", offer_declined: "info", offer_expired: "error", order_arrived: "info",
  order_completed: "info", order_cancelled: "error", order_issue: "error", no_captain: "error", captain_signup: "info", captain_document: "info", withdrawal: "info" };

/** Opened from inside the mrcar customer app (see customer Profile): offer a way back and return there on sign-out. */
const fromApp = () => new URLSearchParams(location.search).get("from") === "app" || sessionStorage.getItem("markar.ctl.from") === "app";
const backToApp = () => { sessionStorage.removeItem("markar.ctl.from"); location.href = "/profile"; };

function Shell() {
  const { me, can } = useAdmin();
  const { locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const [notif, setNotif] = useState(false);
  const [unread, setUnread] = useState(0);
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const online = useOnline();
  const connected = useConnected(sock);
  const inApp = fromApp();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => { api.get("/admin/notifications").then((r) => setUnread(r.unread)).catch(() => {}); }, []);
  useSocketEvent(sock, "notification", (n: any) => {
    setUnread((u) => u + 1);
    const tone = ALERT_KINDS[n.kind] ?? "info";
    if (tone === "error") { toast.error(`${n.title} — ${n.body}`); chime(); } else toast.info(n.body, n.title);
  });
  const title = NAV.flatMap((g) => g.items).find((i) => i.to !== "/" && loc.pathname.startsWith(i.to)) ?? NAV[0].items[0];

  return (
    <div className="admin">
      <aside className={`side ${open ? "open" : ""}`}>
        <Logo light size={30} />
        {NAV.map((g) => {
          const items = g.items.filter((i) => can(i.perm));
          if (!items.length) return null;
          return <div key={g.group[0]}><div className="group">{L(g.group[0], g.group[1])}</div>
            {items.map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"}><i.icon size={18} />{L(i.ar, i.en)}</NavLink>)}</div>;
        })}
        <div style={{ marginTop: "auto", padding: "16px 10px 4px", fontSize: 12 }}>
          <div style={{ color: "#fff" }}>{me!.name}</div><div>{L(me!.role_name_ar, me!.role_name_en)}</div>
        </div>
      </aside>
      {open && <div className="overlay" style={{ zIndex: 800 }} onClick={() => setOpen(false)} />}
      <div className="admin-main">
        <header className="admin-top">
          <button className="btn ghost icon mobile-only" onClick={() => setOpen(true)} aria-label="menu"><Menu size={20} /></button>
          {inApp && <button className="btn secondary sm back-app" onClick={backToApp}>{isRtl() ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}{L("مركار", "mrcar")}</button>}
          <h1>{L(title.ar, title.en)}</h1>
          {(!online || !connected) && <span className="stale-note">{L("غير متصل بالتحديثات الحية", "Live updates disconnected")}</span>}
          <button className="btn ghost sm" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "EN" : "ع"}</button>
          <button className="btn ghost icon" style={{ position: "relative" }} onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
            <Bell size={20} />{unread > 0 && <span className="badge ink" style={{ position: "absolute", top: -2, insetInlineEnd: -4, padding: "1px 6px", fontSize: 10 }}>{unread > 99 ? "99+" : unread}</span>}
          </button>
          <button className="btn ghost icon" aria-label={L("خروج", "Sign out")} onClick={async () => { await api.post("/admin/logout").catch(() => {}); api.setTokens(null); if (inApp) backToApp(); }}><LogOut size={18} /></button>
        </header>
        <div className="admin-body"><Outlet /></div>
      </div>
      <NotificationsSheet api={api} base="/admin" open={notif} onClose={() => { setNotif(false); setUnread(0); }}
        onOpenItem={(n) => { setNotif(false); if (n.data?.order_id) nav(`/orders/${n.data.order_id}`); else if (n.data?.captain_id) nav(`/captains/${n.data.captain_id}`); }} />
    </div>
  );
}

function Guard({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { can } = useAdmin();
  return can(perm) ? <>{children}</> : <ErrorBox message={L("ليس لديك صلاحية الوصول لهذه الصفحة", "You don't have access to this page")} />;
}

function Home() {
  const { can } = useAdmin();
  if (can("dashboard.view")) return <Dashboard />;
  const first = NAV.flatMap((g) => g.items).find((i) => can(i.perm));
  return first ? <Navigate to={first.to} replace /> : <ErrorBox message={L("لا توجد صلاحيات لحسابك", "Your account has no permissions")} />;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { locale, setLocale } = useI18n();
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--ink-950)", padding: 20 }}>
      <form className="card pad-lg stack" style={{ width: "min(420px, 100%)" }} onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { api.setTokens(await api.post("/admin/auth/login", { email, password })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
      }}>
        <div className="row between"><Logo size={34} /><button type="button" className="btn ghost sm" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "English" : "العربية"}</button></div>
        <div><h2>{L("لوحة الإدارة", "Admin dashboard")}</h2><p className="small muted">{L("سجّل الدخول بحساب الموظف", "Sign in with your staff account")}</p></div>
        <Field label={L("البريد الإلكتروني", "Email")}><input className="input ltr" type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
        <Field label={L("كلمة المرور", "Password")}><input className="input ltr" type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        {err && <div className="small" style={{ color: "var(--danger)" }}>{err}</div>}
        <Button type="submit" variant="primary" size="lg" block loading={busy}>{L("دخول", "Sign in")}</Button>
      </form>
    </div>
  );
}

function App() {
  const [authed, setAuthed] = useState(api.loggedIn);
  useEffect(() => api.onAuthChange(() => setAuthed(api.loggedIn)), []);
  if (!authed && fromApp()) { backToApp(); return null; }
  if (!authed) return <Login />;
  const g = (perm: string, el: React.ReactNode) => <Guard perm={perm}>{el}</Guard>;
  return (
    <AdminProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="map" element={g("map.view", <LiveMap />)} />
          <Route path="orders" element={g("orders.view", <Orders />)} />
          <Route path="orders/:id" element={g("orders.view", <OrderDetail />)} />
          <Route path="customers" element={g("customers.view", <Customers />)} />
          <Route path="customers/:id" element={g("customers.view", <CustomerDetail />)} />
          <Route path="captains" element={g("captains.view", <Captains />)} />
          <Route path="captains/:id" element={g("captains.view", <CaptainDetail />)} />
          <Route path="zones" element={g("zones.manage", <Zones />)} />
          <Route path="services" element={g("catalog.manage", <Services />)} />
          <Route path="prices" element={g("catalog.manage", <Prices />)} />
          <Route path="vehicle-types" element={g("catalog.manage", <VehicleTypes />)} />
          <Route path="promo-codes" element={g("catalog.manage", <PromoCodes />)} />
          <Route path="plans" element={g("subscriptions.manage", <Plans />)} />
          <Route path="subscriptions" element={g("subscriptions.manage", <SoldSubscriptions />)} />
          <Route path="gifts" element={g("customers.view", <Gifts />)} />
          <Route path="loyalty-tiers" element={g("loyalty.manage", <LoyaltyTiers />)} />
          <Route path="loyalty-rewards" element={g("loyalty.manage", <LoyaltyRewards />)} />
          <Route path="reward-rules" element={g("rewards.manage", <RewardRules />)} />
          <Route path="finance" element={g("finance.view", <Finance />)} />
          <Route path="transactions" element={g("finance.view", <Transactions />)} />
          <Route path="payments" element={g("finance.view", <Payments />)} />
          <Route path="withdrawals" element={g("captains.finance", <Withdrawals />)} />
          <Route path="gateways" element={g("payments.manage", <Gateways />)} />
          <Route path="campaigns" element={g("notifications.send", <Campaigns />)} />
          <Route path="banners" element={g("content.manage", <Banners />)} />
          <Route path="pages" element={g("content.manage", <ContentPages />)} />
          <Route path="faqs" element={g("content.manage", <Faqs />)} />
          <Route path="settings" element={g("settings.manage", <Settings />)} />
          <Route path="staff" element={g("staff.manage", <Staff />)} />
          <Route path="audit" element={g("audit.view", <Audit />)} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </AdminProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><I18nProvider><ToastProvider><BrowserRouter basename="/admin"><App /></BrowserRouter></ToastProvider></I18nProvider></StrictMode>,
);
