import { StrictMode, useEffect, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Award, Building2, GitBranch, Store, FerrisWheel, BarChart3, LineChart, Bell, CalendarClock, Car, ClipboardList, Crown, FileText, Gift, Landmark, ArrowLeft, ArrowRight, LayoutDashboard, LogOut, Map, MapPinned, Megaphone, MessageCircle, Settings as SettingsIcon, ShieldAlert, ShieldCheck, Tag, Ticket, Users, UserCog, Wallet } from "lucide-react";
import "../shared/styles.css";
import { I18nProvider, isRtl, L, useI18n } from "../shared/i18n";
import { chime } from "../shared/push";
import { NotificationsSheet } from "../shared/notifications";
import { useConnected, useOnline, useSocketEvent } from "../shared/socket";
import { Button, ErrorBox, Field, Logo, Sheet, ToastProvider, useToast } from "../shared/ui";
import { AdminProvider, api, sock, useAdmin } from "./ctx";
import { Dashboard } from "./Dashboard";
import { MapPage } from "./BookingsMap";
import { OrderDetail, Orders } from "./Orders";
import { CustomerDetail, Customers } from "./Customers";
import { Companies, CompanyDetail } from "./Companies";
import { BranchDetail, Branches, MyBranch } from "./Branches";
import { CaptainDetail, Captains } from "./Captains";
import { Zones } from "./Zones";
import { Availability } from "./Availability";
import { Banners, Faqs, Prices, PromoCodes, Services, VehicleTypes } from "./Catalog";
import { Plans, SoldSubscriptions, Gifts, LoyaltyRewards, LoyaltyTiers, RewardRules, WheelAdmin } from "./Programs";
import { Cashbacks, Finance, Gateways, Payments, Transactions, Withdrawals } from "./Finance";
import { Campaigns } from "./Campaigns";
import { CaptainShare } from "./CaptainShare";
import { Audit, ContentPages, SecurityLog, Settings, Staff } from "./System";
import { SectionTitle } from "./kit";
import { Analytics } from "./Analytics";
import { SupportInbox } from "./Support";
import { useSupportUnread } from "../shared/support";

type Item = { to: string; icon: any; ar: string; en: string; perm: string };
const NAV: { group: [string, string]; items: Item[] }[] = [
  { group: ["العمليات", "Operations"], items: [
    { to: "/", icon: LayoutDashboard, ar: "لوحة المعلومات", en: "Dashboard", perm: "dashboard.view" },
    { to: "/map", icon: Map, ar: "الخريطة الحية", en: "Live map", perm: "map.view" },
    { to: "/analytics", icon: LineChart, ar: "الإحصائيات", en: "Analytics", perm: "dashboard.view" },
    { to: "/orders", icon: ClipboardList, ar: "الطلبات", en: "Orders", perm: "orders.view" },
    { to: "/availability", icon: CalendarClock, ar: "التوفر والمواعيد", en: "Availability", perm: "orders.view" },
    { to: "/customers", icon: Users, ar: "الزبائن", en: "Customers", perm: "customers.view" },
    { to: "/support", icon: MessageCircle, ar: "محادثات الزبائن", en: "Customer messages", perm: "orders.manage" },
    { to: "/companies", icon: Building2, ar: "الشركات", en: "Companies", perm: "companies.manage" },
    { to: "/captains", icon: Car, ar: "الكباتن", en: "Captains", perm: "captains.view" },
    { to: "/zones", icon: MapPinned, ar: "المناطق", en: "Zones", perm: "zones.manage" },
    { to: "/branches", icon: GitBranch, ar: "الفروع", en: "Branches", perm: "branches.manage" },
    { to: "/my-branch", icon: Store, ar: "فرعي", en: "My branch", perm: "branch.self" },
  ] },
  { group: ["الخدمات والعروض", "Catalog & offers"], items: [
    { to: "/services", icon: Tag, ar: "الخدمات", en: "Services", perm: "catalog.manage" },
    { to: "/prices", icon: BarChart3, ar: "الأسعار", en: "Prices", perm: "catalog.manage" },
    { to: "/vehicle-types", icon: Car, ar: "أنواع السيارات", en: "Vehicle types", perm: "catalog.manage" },
    { to: "/promo-codes", icon: Ticket, ar: "أكواد الخصم", en: "Promo codes", perm: "catalog.manage" },
    { to: "/cashbacks", icon: Wallet, ar: "الكاش باك", en: "Cashback", perm: "wallets.adjust" },
    { to: "/plans", icon: Ticket, ar: "باقات الاشتراك", en: "Plans", perm: "subscriptions.manage" },
    { to: "/subscriptions", icon: ClipboardList, ar: "الاشتراكات المباعة", en: "Subscriptions sold", perm: "subscriptions.manage" },
    { to: "/gifts", icon: Gift, ar: "الهدايا", en: "Gifts", perm: "customers.view" },
    { to: "/loyalty-tiers", icon: Crown, ar: "مستويات الولاء", en: "Loyalty tiers", perm: "loyalty.manage" },
    { to: "/loyalty-rewards", icon: Award, ar: "مكافآت النقاط", en: "Point rewards", perm: "loyalty.manage" },
    { to: "/wheel", icon: FerrisWheel, ar: "عجلة الحظ", en: "Wheel of fortune", perm: "loyalty.manage" },
    { to: "/reward-rules", icon: Award, ar: "مكافآت الكباتن", en: "Captain bonuses", perm: "rewards.manage" },
  ] },
  { group: ["المالية", "Finance"], items: [
    { to: "/finance", icon: Landmark, ar: "الملخص المالي", en: "Finance", perm: "finance.view" },
    { to: "/transactions", icon: FileText, ar: "سجل المعاملات", en: "Ledger", perm: "finance.view" },
    { to: "/payments", icon: Wallet, ar: "المدفوعات", en: "Payments", perm: "finance.view" },
    { to: "/captain-share", icon: BarChart3, ar: "حصة الكابتن", en: "Captain share", perm: "finance.view" },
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
    { to: "/security", icon: ShieldAlert, ar: "سجل الأمان", en: "Security log", perm: "audit.view" },
  ] },
];

/** Short names for the bottom bar. */
const TAB_LABEL: Record<string, [string, string]> = { "/": ["الرئيسية", "Home"], "/orders": ["الطلبات", "Orders"], "/captains": ["الكباتن", "Captains"],
  "/customers": ["الزبائن", "Customers"], "/map": ["الخريطة", "Map"], "/availability": ["المواعيد", "Bookings"], "/finance": ["المالية", "Finance"] };

const ALERT_KINDS: Record<string, "info" | "error"> = { order_new: "info", order_accepted: "info", offer_declined: "info", offer_expired: "error", order_arrived: "info",
  order_completed: "info", order_cancelled: "error", order_issue: "error", no_captain: "error", captain_signup: "info", captain_document: "info", withdrawal: "info", security: "error",
  order_unassigned: "error", order_late: "error", captain_rejects: "error", order_en_route: "info", booking_new: "info" };

/** Opened from inside the mrcar customer app (see customer Profile): offer a way back and return there on sign-out. */
const fromApp = () => new URLSearchParams(location.search).get("from") === "app" || sessionStorage.getItem("markar.ctl.from") === "app";
const backToApp = () => { sessionStorage.removeItem("markar.ctl.from"); location.href = "/profile"; };

/** Pages a branch account can open (the server enforces the same list). */
const BRANCH_PAGES = new Set(["/", "/map", "/orders", "/availability", "/customers", "/captains", "/zones", "/my-branch", "/withdrawals"]);

function Shell() {
  const { me, can: canPerm } = useAdmin();
  const can = (p: string, to?: string) => canPerm(p) && (!me!.branch_id || !to || BRANCH_PAGES.has(to));
  const { locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [notif, setNotif] = useState(false);
  const [unread, setUnread] = useState(0);
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const online = useOnline();
  const connected = useConnected(sock);
  const inApp = fromApp();
  const waiting = useSupportUnread(api, sock, can("orders.manage", "/support") ? "/admin/support/count" : null);
  const badge = (to: string) => (to === "/support" && waiting > 0 ? <span className="nav-count num">{waiting > 99 ? "99+" : waiting}</span> : null);
  useEffect(() => { setOpen(false); setMore(false); }, [loc.pathname]);
  useEffect(() => { api.get("/admin/notifications").then((r) => setUnread(r.unread)).catch(() => {}); }, []);
  useSocketEvent(sock, "notification", (n: any) => {
    setUnread((u) => u + 1);
    if (n.kind === "support_message") {
      if (location.pathname.endsWith(`/support/${n.data?.customer_id}`)) return; // already reading it
      toast.info(n.body, n.title); chime(); return;
    }
    const tone = ALERT_KINDS[n.kind] ?? "info";
    if (tone === "error") { toast.error(`${n.title} — ${n.body}`); chime(); } else toast.info(n.body, n.title);
  });
  const title = NAV.flatMap((g) => g.items).find((i) => i.to !== "/" && loc.pathname.startsWith(i.to)) ?? NAV[0].items[0];
  const signOut = async () => { await api.post("/admin/logout").catch(() => {}); api.setTokens(null); if (inApp) backToApp(); };
  // phone: the four main sections this staff member may open sit in a bottom bar; everything else is under "More"
  const allowed = NAV.flatMap((g) => g.items).filter((i) => can(i.perm, i.to));
  const tabs = ["/", "/orders", "/captains", "/customers", "/map", "/finance"].map((t) => allowed.find((i) => i.to === t)).filter(Boolean).slice(0, 4) as Item[];
  const inTabs = tabs.some((t) => (t.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(t.to)));

  return (
    <div className="admin">
      <aside className={`side ${open ? "open" : ""}`}>
        <Logo light size={30} />
        {NAV.map((g) => {
          const items = g.items.filter((i) => can(i.perm, i.to));
          if (!items.length) return null;
          return <div key={g.group[0]}><div className="group">{L(g.group[0], g.group[1])}</div>
            {items.map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"}><i.icon size={18} />{L(i.ar, i.en)}{badge(i.to)}</NavLink>)}</div>;
        })}
        <div style={{ marginTop: "auto", padding: "16px 10px 4px", fontSize: 12 }}>
          <div style={{ color: "#fff" }}>{me!.name}</div><div>{L(me!.role_name_ar, me!.role_name_en)}</div>
          {me!.branch_id && <div style={{ color: "#7FD8E6" }}>{L(me!.branch_name_ar ?? "", me!.branch_name_en ?? "")}</div>}
        </div>
      </aside>
      {open && <div className="overlay" style={{ zIndex: 800 }} onClick={() => setOpen(false)} />}
      <div className="admin-main">
        <header className="admin-top">
          {inApp && <button className="btn secondary sm back-app" onClick={backToApp}>{isRtl() ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}{L("مركار", "mrcar")}</button>}
          <h1>{L(title.ar, title.en)}</h1>
          {me!.branch_id && <span className="badge" style={{ background: "var(--sky-bg)", color: "var(--aqua-700)", fontWeight: 700 }}>
            <Store size={13} style={{ verticalAlign: -2 }} /> {L(me!.branch_name_ar ?? "", me!.branch_name_en ?? "")}</span>}
          {(!online || !connected) && <span className="stale-note">{L("غير متصل بالتحديثات الحية", "Live updates disconnected")}</span>}
          <button className="btn ghost sm hide-phone" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "EN" : "ع"}</button>
          <button className="btn ghost icon" style={{ position: "relative" }} onClick={() => setNotif(true)} aria-label={L("الإشعارات", "Notifications")}>
            <Bell size={20} />{unread > 0 && <span className="badge ink" style={{ position: "absolute", top: -2, insetInlineEnd: -4, padding: "1px 6px", fontSize: 10 }}>{unread > 99 ? "99+" : unread}</span>}
          </button>
          <button className="btn ghost icon hide-phone" aria-label={L("خروج", "Sign out")} onClick={signOut}><LogOut size={18} /></button>
        </header>
        <div className="admin-body"><SectionTitle.Provider value={L(title.ar, title.en)}><Outlet /></SectionTitle.Provider></div>
      </div>
      <nav className="admin-tabs" aria-label={L("الأقسام", "Sections")}>
        {tabs.map((t) => <NavLink key={t.to} to={t.to} end={t.to === "/"}><t.icon size={22} /><span>{L(TAB_LABEL[t.to]?.[0] ?? t.ar, TAB_LABEL[t.to]?.[1] ?? t.en)}</span></NavLink>)}
        <button className={more || !inTabs ? "active" : ""} onClick={() => setMore(true)}><MoreHorizontal size={22} /><span>{L("المزيد", "More")}</span>{badge("/support")}</button>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title={L("كل الأقسام", "All sections")}>
        <div className="stack admin-more">
          <div className="card row" style={{ gap: 12 }}>
            <span className="avatar">{(me!.name || "?").slice(0, 1)}</span>
            <div className="grow"><b>{me!.name}</b><div className="xs muted">{L(me!.role_name_ar, me!.role_name_en)}{me!.branch_id ? ` • ${L(me!.branch_name_ar ?? "", me!.branch_name_en ?? "")}` : ""}</div></div>
          </div>
          {NAV.map((g) => {
            const items = g.items.filter((i) => can(i.perm, i.to));
            if (!items.length) return null;
            return <div key={g.group[0]}>
              <div className="xs muted" style={{ fontWeight: 700, margin: "4px 2px 8px" }}>{L(g.group[0], g.group[1])}</div>
              <div className="more-grid">{items.map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"} className="more-tile"><i.icon size={22} /><span>{L(i.ar, i.en)}</span>{badge(i.to)}</NavLink>)}</div>
            </div>;
          })}
          <div className="row" style={{ gap: 10 }}>
            <Button variant="secondary" className="grow" onClick={() => setLocale(locale === "ar" ? "en" : "ar")}>{locale === "ar" ? "English" : "العربية"}</Button>
            <Button variant="secondary" className="grow" icon={<LogOut size={18} />} onClick={signOut}>{L("خروج من اللوحة", "Sign out")}</Button>
          </div>
          {inApp && <Button block icon={isRtl() ? <ArrowRight size={18} /> : <ArrowLeft size={18} />} onClick={backToApp}>{L("الرجوع إلى مركار", "Back to mrcar")}</Button>}
        </div>
      </Sheet>
      <NotificationsSheet api={api} base="/admin" open={notif} onClose={() => { setNotif(false); setUnread(0); }}
        onOpenItem={(n) => { setNotif(false); if (n.data?.order_id) nav(`/orders/${n.data.order_id}`); else if (n.data?.captain_id) nav(`/captains/${n.data.captain_id}`); else if (n.kind === "support_message" && n.data?.customer_id) nav(`/support/${n.data.customer_id}`); }} />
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
          <Route path="map" element={g("map.view", <MapPage />)} />
          <Route path="analytics" element={g("dashboard.view", <Analytics />)} />
          <Route path="orders" element={g("orders.view", <Orders />)} />
          <Route path="orders/:id" element={g("orders.view", <OrderDetail />)} />
          <Route path="availability" element={g("orders.view", <Availability />)} />
          <Route path="customers" element={g("customers.view", <Customers />)} />
          <Route path="customers/:id" element={g("customers.view", <CustomerDetail />)} />
          <Route path="support" element={g("orders.manage", <SupportInbox />)} />
          <Route path="support/:userId" element={g("orders.manage", <SupportInbox />)} />
          <Route path="companies" element={g("companies.manage", <Companies />)} />
          <Route path="companies/:id" element={g("companies.manage", <CompanyDetail />)} />
          <Route path="captains" element={g("captains.view", <Captains />)} />
          <Route path="captains/:id" element={g("captains.view", <CaptainDetail />)} />
          <Route path="zones" element={g("zones.manage", <Zones />)} />
          <Route path="branches" element={g("branches.manage", <Branches />)} />
          <Route path="branches/:id" element={g("branches.manage", <BranchDetail />)} />
          <Route path="my-branch" element={g("branch.self", <MyBranch />)} />
          <Route path="services" element={g("catalog.manage", <Services />)} />
          <Route path="prices" element={g("catalog.manage", <Prices />)} />
          <Route path="vehicle-types" element={g("catalog.manage", <VehicleTypes />)} />
          <Route path="promo-codes" element={g("catalog.manage", <PromoCodes />)} />
          <Route path="plans" element={g("subscriptions.manage", <Plans />)} />
          <Route path="subscriptions" element={g("subscriptions.manage", <SoldSubscriptions />)} />
          <Route path="gifts" element={g("customers.view", <Gifts />)} />
          <Route path="loyalty-tiers" element={g("loyalty.manage", <LoyaltyTiers />)} />
          <Route path="loyalty-rewards" element={g("loyalty.manage", <LoyaltyRewards />)} />
          <Route path="wheel" element={g("loyalty.manage", <WheelAdmin />)} />
          <Route path="reward-rules" element={g("rewards.manage", <RewardRules />)} />
          <Route path="finance" element={g("finance.view", <Finance />)} />
          <Route path="transactions" element={g("finance.view", <Transactions />)} />
          <Route path="payments" element={g("finance.view", <Payments />)} />
          <Route path="captain-share" element={g("finance.view", <CaptainShare />)} />
          <Route path="withdrawals" element={g("captains.finance", <Withdrawals />)} />
          <Route path="cashbacks" element={g("wallets.adjust", <Cashbacks />)} />
          <Route path="gateways" element={g("payments.manage", <Gateways />)} />
          <Route path="campaigns" element={g("notifications.send", <Campaigns />)} />
          <Route path="banners" element={g("content.manage", <Banners />)} />
          <Route path="pages" element={g("content.manage", <ContentPages />)} />
          <Route path="faqs" element={g("content.manage", <Faqs />)} />
          <Route path="settings" element={g("settings.manage", <Settings />)} />
          <Route path="staff" element={g("staff.manage", <Staff />)} />
          <Route path="audit" element={g("audit.view", <Audit />)} />
          <Route path="security" element={g("audit.view", <SecurityLog />)} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </AdminProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><I18nProvider><ToastProvider><BrowserRouter basename="/admin"><App /></BrowserRouter></ToastProvider></I18nProvider></StrictMode>,
);
