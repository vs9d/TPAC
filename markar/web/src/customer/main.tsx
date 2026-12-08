import { ScrollTop } from "../shared/nav";
import { ServiceDetail } from "./ServiceDetail";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "../shared/styles.css";
import { I18nProvider, L } from "../shared/i18n";
import { OtpLogin } from "../shared/login";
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

function App() {
  const [authed, setAuthed] = useState(api.loggedIn);
  useEffect(() => api.onAuthChange(() => setAuthed(api.loggedIn)), []);
  if (!authed) return <OtpLogin api={api} audience="customer" referral
    title={L("سيارتك تلمع… وأنت مكانك", "Your car shines. You stay put.")}
    subtitle={L("غسيل سيارات متنقل يصل إليك أينما كنت في العراق", "Mobile car wash that comes to you, anywhere in Iraq")} />;
  return (
    <DataProvider>
      <ScrollTop />
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="orders" element={<Orders />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="profile" element={<Profile />} />
          <Route path="subscriptions" element={<Subscriptions />} />
          <Route path="gifts" element={<Gifts />} />
        </Route>
        <Route path="order" element={<OrderFlow />} />
        <Route path="service/:id" element={<ServiceDetail />} />
        <Route path="orders/:id" element={<Tracking />} />
        <Route path="loyalty" element={<Loyalty />} />
        <Route path="page/:key" element={<ContentPage />} />
        <Route path="pay/return" element={<PayReturn />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </DataProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><I18nProvider><ToastProvider><BrowserRouter><App /></BrowserRouter></ToastProvider></I18nProvider></StrictMode>,
);
