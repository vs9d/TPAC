import { ScrollTop } from "../shared/nav";
import { ServiceDetail } from "./ServiceDetail";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "../shared/styles.css";
import { I18nProvider, L } from "../shared/i18n";
import { CalendarCheck, Gift, ReceiptText } from "lucide-react";
import { ToastProvider } from "../shared/ui";
import { api, DataProvider } from "./ctx";
import { Shell } from "./Shell";
import { Home } from "./Home";
import { OrderFlow } from "./OrderFlow";
import { Orders } from "./Orders";
import { Tracking } from "./Tracking";
import { Wallet } from "./Wallet";
import { Subscriptions } from "./Subscriptions";
import { Gifts } from "./Gifts";
import { Loyalty } from "./Loyalty";
import { Profile, ContentPage } from "./Profile";
import { PayReturn } from "./PayReturn";
import { GUEST_KEY, GuestTab, NeedAccount, SignInPage, Splash, Welcome } from "./Welcome";

function App() {
  const [authed, setAuthed] = useState(api.loggedIn);
  const [guest, setGuest] = useState(() => localStorage.getItem(GUEST_KEY) === "1");
  const was = useRef(api.loggedIn);
  useEffect(() => api.onAuthChange(() => {
    const now = api.loggedIn;
    // Signing out (or a session ending) goes back to the welcome screen; a guest stays a guest.
    if (was.current && !now) { localStorage.removeItem(GUEST_KEY); setGuest(false); }
    was.current = now;
    setAuthed(now);
  }), []);
  return <><Splash />{!authed && !guest ? <Welcome onGuest={() => { localStorage.setItem(GUEST_KEY, "1"); setGuest(true); }} /> : <Main authed={authed} />}</>;
}

/** Guests browse services, prices and plans freely; an account is asked for only when they order or open personal screens. */
function Main({ authed }: { authed: boolean }) {
  const tab = (el: React.ReactNode, title: string, text: string, icon: React.ReactNode) => (authed ? el : <GuestTab title={title} text={text} icon={icon} />);
  const need = (el: React.ReactNode, note?: string) => <NeedAccount note={note}>{el}</NeedAccount>;
  return (
    <DataProvider>
      <ScrollTop />
      <Routes>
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
        <Route path="loyalty" element={need(<Loyalty />, L("سجّل دخولك لعرض نقاطك ومكافآتك.", "Sign in to see your points and rewards."))} />
        <Route path="page/:key" element={<ContentPage />} />
        <Route path="pay/return" element={need(<PayReturn />)} />
        <Route path="*" element={<Home />} />
      </Routes>
    </DataProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><I18nProvider><ToastProvider><BrowserRouter><App /></BrowserRouter></ToastProvider></I18nProvider></StrictMode>,
);
