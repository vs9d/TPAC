import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Outlet, Route, Routes } from "react-router-dom";
import { Briefcase, History as HistoryIcon, User, Wallet } from "lucide-react";
import "../shared/styles.css";
import { I18nProvider, L } from "../shared/i18n";
import { OtpLogin } from "../shared/login";
import { useOnline } from "../shared/socket";
import { ToastProvider } from "../shared/ui";
import { api } from "./ctx";
import { CaptainProvider, useCaptain } from "./state";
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
      <div className="tabbar">
        <nav>
          <NavLink to="/" end><Briefcase size={22} />{order ? L("الطلب الحالي", "Current job") : L("العمل", "Work")}</NavLink>
          <NavLink to="/history"><HistoryIcon size={22} />{L("الطلبات", "Orders")}</NavLink>
          <NavLink to="/wallet"><Wallet size={22} />{L("أرباحي", "Earnings")}</NavLink>
          <NavLink to="/profile"><User size={22} />{L("حسابي", "Account")}</NavLink>
        </nav>
      </div>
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
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Work />} />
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

createRoot(document.getElementById("root")!).render(
  <StrictMode><I18nProvider><ToastProvider><BrowserRouter basename="/captain"><App /></BrowserRouter></ToastProvider></I18nProvider></StrictMode>,
);
