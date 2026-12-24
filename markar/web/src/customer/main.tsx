import { FamilyPage } from "./Family";
import { ScrollTop, SwipeBack } from "../shared/nav";
import { ServiceDetail } from "./ServiceDetail";
import { Component, lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation, type Location } from "react-router-dom";
import "../shared/styles.css";
import { I18nProvider, L } from "../shared/i18n";
import { CalendarCheck, Gift, ReceiptText } from "lucide-react";
import { ToastProvider } from "../shared/ui";
import { api, DataProvider } from "./ctx";
import { Shell } from "./Shell";
import { Home } from "./Home";
import { Rebook } from "./Rebook";
import { OrderFlow } from "./OrderFlow";
import { Orders } from "./Orders";
import { Tracking } from "./Tracking";
import { Wallet } from "./Wallet";
import { Subscriptions } from "./Subscriptions";
import { Gifts } from "./Gifts";
import { Loyalty } from "./Loyalty";
import { Support } from "./Support";
import { Wheel } from "./Wheel";
import { CompanyInvoice, CompanyPage } from "./Company";
import { Profile, ContentPage } from "./Profile";
import { PayReturn } from "./PayReturn";
import { registerNativePush } from "../shared/nativePush";
import { setupLiveActivity } from "../shared/liveActivity";
import { GuestTab, NeedAccount, SignInPage, Splash } from "./Welcome";
import { useNativeShortcuts } from "../shared/shortcuts";
import { screenOf, setTrackToken, track, trackOpen } from "../shared/track";

/** Opens straight on the home page — signed in or not. An account is asked for only when ordering or opening personal screens. */
function App() {
  const [authed, setAuthed] = useState(api.loggedIn);
  useEffect(() => api.onAuthChange(() => setAuthed(api.loggedIn)), []);
  // Inside the store app: ask for notification permission once signed in (booking reminders, captain on the way…).
  useEffect(() => { if (authed) { void registerNativePush(api, "/customer", "customer"); void setupLiveActivity(api); } }, [authed]);
  useNativeShortcuts();
  useEffect(() => { setTrackToken(() => api.accessToken); trackOpen(); }, []);
  return <><Splash /><Main authed={authed} /></>;
}

/** Guests browse services, prices and plans freely; an account is asked for only when they order or open personal screens. */
function Main({ authed }: { authed: boolean }) {
  const tab = (el: React.ReactNode, title: string, text: string, icon: React.ReactNode) => (authed ? el : <GuestTab title={title} text={text} icon={icon} />);
  const need = (el: React.ReactNode, note?: string) => <NeedAccount note={note}>{el}</NeedAccount>;
  const here = useLocation().pathname;
  useEffect(() => { track("screen", { path: screenOf(here), guest: !authed }); }, [here]);
  // The screens, at the current address or (for the swipe-back preview) at a given one.
  const routesAt = (location?: Location) => (
    <Routes location={location}>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="orders" element={tab(<Orders />, L("طلباتي", "My orders"), L("سجّل دخولك لمتابعة طلباتك وتقييم غسلاتك.", "Sign in to follow your orders and rate your washes."), <ReceiptText size={28} />)} />
        <Route path="wallet" element={need(<Wallet />, L("سجّل دخولك لعرض محفظتك وشحنها.", "Sign in to see and top up your wallet."))} />
        <Route path="profile" element={<Profile />} />
        <Route path="subscriptions" element={tab(<Subscriptions />, L("الاشتراكات", "Plans"), L("سجّل دخولك لشراء اشتراك شهري ومتابعة غسلاتك المتبقية.", "Sign in to buy a monthly plan and track your washes."), <CalendarCheck size={28} />)} />
        <Route path="gifts" element={tab(<Gifts />, L("الهدايا", "Gifts"), L("سجّل دخولك لإهداء غسلة أو رصيد أو اشتراك لمن تحب.", "Sign in to gift a wash, credit or a plan."), <Gift size={28} />)} />
      </Route>
      <Route path="signin" element={<SignInPage />} />
      <Route path="order" element={need(<OrderFlow />)} />
      <Route path="service/:id" element={<ServiceDetail />} />
      <Route path="orders/:id" element={need(<Tracking />, L("سجّل دخولك لمتابعة الطلب.", "Sign in to follow the order."))} />
      <Route path="rebook/:id" element={need(<Rebook />, L("سجّل دخولك حتى تعيد طلبك.", "Sign in to book it again."))} />
      <Route path="family/:id" element={need(<FamilyPage />, L("سجّل دخولك لمتابعة الطلب.", "Sign in to follow the order."))} />
      <Route path="wheel" element={need(<Wheel />, L("سجّل دخولك حتى تدوّر عجلة الحظ.", "Sign in to spin the wheel."))} />
      <Route path="company" element={need(<CompanyPage />, L("سجّل دخولك لحساب شركتك.", "Sign in to your company account."))} />
      <Route path="company/invoices/:id" element={need(<CompanyInvoice />)} />
      <Route path="loyalty" element={need(<Loyalty />, L("سجّل دخولك لعرض نقاطك ومكافآتك.", "Sign in to see your points and rewards."))} />
      <Route path="support" element={need(<Support />, L("سجّل دخولك حتى تراسل إدارة مركار ونرد عليك.", "Sign in to message the mrcar team."))} />
      <Route path="page/:key" element={<ContentPage />} />
      <Route path="pay/return" element={need(<PayReturn />)} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
  return (
    <DataProvider>
      <ScrollTop />
      <SwipeBack roots={["/", "/orders", "/subscriptions", "/gifts", "/profile"]} under={routesAt} />
      {routesAt()}
    </DataProvider>
  );
}

const Landing = lazy(() => import("./Landing"));
// The app (not the landing page): no text selection or copy menu on a long press.
if (!document.documentElement.classList.contains("landing")) document.documentElement.classList.add("app-ui");

/** The bare address in a browser shows the landing page only (decided in index.html before anything paints); the store apps open the app. */
function Root() {
  if (document.documentElement.classList.contains("landing")) return <Suspense fallback={null}><Landing /></Suspense>;
  return <App />;
}

/** If a screen throws, show a way back instead of a blank page (with the error text, so a screenshot tells what broke). */
class Crash extends Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" dir="rtl">
        <h2>صار خطأ بسيط</h2>
        <p>دوس «إعادة المحاولة»، وإذا تكرر صوّر هالشاشة ودزها لنا.</p>
        <button type="button" onClick={() => { location.href = "/"; }}>إعادة المحاولة</button>
        <small dir="ltr">{String(this.state.error?.message || this.state.error).slice(0, 180)}</small>
      </div>
    );
  }
}

// A file from an older version that is gone after an update: load the current version.
window.addEventListener("vite:preloadError", () => location.reload());

createRoot(document.getElementById("root")!).render(
  <StrictMode><Crash><I18nProvider><ToastProvider><BrowserRouter><Root /></BrowserRouter></ToastProvider></I18nProvider></Crash></StrictMode>,
);
