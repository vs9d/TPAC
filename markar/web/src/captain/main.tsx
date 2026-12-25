import { PillNav, ScrollTop } from "../shared/nav";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Outlet, Route, Routes } from "react-router-dom";
import { Briefcase, CalendarDays, History as HistoryIcon, User, Wallet } from "lucide-react";
import { Splash } from "../shared/splash";
import { CaptainSchedule } from "./Schedule";
import "../shared/styles.css";
import { I18nProvider, L } from "../shared/i18n";
import { OtpLogin } from "../shared/login";
import { useOnline } from "../shared/socket";
import { ToastProvider } from "../shared/ui";
import { api } from "./ctx";
import { CaptainProvider, useCaptain } from "./state";
import { ThanksPop } from "./Thanks";
import { Work } from "./Work";
import { CaptainWallet, Rewards, Stats } from "./Money";
import { CaptainProfile, History, HistoryDetail } from "./Profile";

function Shell() {
  const online = useOnline();
  const { order } = useCaptain();
  return (
    <div className="app">
      {!online && <div className="offline-bar">{L("لا يوجد اتصال — مواقعك تُحفظ وتُرسل عند عودة الاتصال", "Offline — your locations are saved and sent when you reconnect")}</div>}
      <Outlet />
      <ThanksPop />
      <PillNav items={[
        { to: "/", end: true, icon: <Briefcase size={21} />, label: order ? L("الطلب الحالي", "Current job") : L("العمل", "Work"), dot: !!order },
        { to: "/schedule", icon: <CalendarDays size={21} />, label: L("جدولي", "Schedule") },
        { to: "/history", icon: <HistoryIcon size={21} />, label: L("الطلبات", "Orders") },
        { to: "/wallet", icon: <Wallet size={21} />, label: L("أرباحي", "Earnings") },
        { to: "/profile", icon: <User size={21} />, label: L("حسابي", "Account") },
      ]} />
    </div>
  );
}

function App() {
  const [authed, setAuthed] = useState(api.loggedIn);
  useEffect(() => api.onAuthChange(() => setAuthed(api.loggedIn)), []);
  if (!authed) return <OtpLogin api={api} audience="captain"
    title={L("مركار للكباتن", "Markar Captain")}
    subtitle={L("استقبل طلبات الغسيل القريبة منك واربح يومياً", "Get nearby wash orders and earn every day")} />;
  return (
    <CaptainProvider>
      <ScrollTop />
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Work />} />
          <Route path="schedule" element={<CaptainSchedule />} />
          <Route path="history" element={<History />} />
          <Route path="history/:id" element={<HistoryDetail />} />
          <Route path="wallet" element={<CaptainWallet />} />
          <Route path="profile" element={<CaptainProfile />} />
          <Route path="stats" element={<Stats />} />
          <Route path="rewards" element={<Rewards />} />
          <Route path="*" element={<Work />} />
        </Route>
      </Routes>
    </CaptainProvider>
  );
}

// No text selection or copy menu on a long press (an app, not a web page).
document.documentElement.classList.add("app-ui");

createRoot(document.getElementById("root")!).render(
  <StrictMode><I18nProvider><ToastProvider><BrowserRouter basename="/captain"><Splash tag="CAPTAIN" /><App /></BrowserRouter></ToastProvider></I18nProvider></StrictMode>,
);
