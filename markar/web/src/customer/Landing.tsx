import { useEffect, useState } from "react";
import { BadgePercent, CalendarClock, ChevronDown, Gift, Globe, MapPin, MessageCircle, Navigation, Phone, ShieldCheck, Sparkles, Star, Wallet } from "lucide-react";
import { L, locale, money, pick, useI18n } from "../shared/i18n";
import { photoFor } from "../shared/art";
import "./landing.css";

type Store = { ios_customer: string; android_customer: string; ios_captain: string; android_captain: string };

const AppleLogo = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.72-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.1 8.79.73 1.06 1.6 2.25 2.74 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.7.71 2.87.69 1.18-.02 1.93-1.08 2.65-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.18 6.15c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.55 1.31-.56.65-1.05 1.69-.92 2.68.97.08 1.96-.49 2.57-1.23z" /></svg>
);
const PlayLogo = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
    <path fill="#34A853" d="M3.6 2.2 13.4 12l-9.8 9.8c-.36-.2-.6-.6-.6-1.07V3.27c0-.47.24-.87.6-1.07z" />
    <path fill="#FBBC04" d="m16.7 15.3-3.3-3.3 3.3-3.3 3.72 2.12c1.06.6 1.06 1.76 0 2.36z" />
    <path fill="#4285F4" d="M3.6 2.2c.3-.17.69-.19 1.06.02L16.7 8.7 13.4 12z" />
    <path fill="#EA4335" d="M13.4 12l3.3 3.3L4.66 21.78c-.37.21-.76.19-1.06.02z" />
  </svg>
);

function StoreButton({ kind, href }: { kind: "ios" | "android"; href?: string }) {
  const ios = kind === "ios";
  const body = <>{ios ? <AppleLogo /> : <PlayLogo />}<span className="lp-store-txt"><small>{href ? (ios ? L("حمّله من", "Download on the") : L("احصل عليه من", "Get it on")) : L("قريباً على", "Coming soon on")}</small><b>{ios ? "App Store" : "Google Play"}</b></span></>;
  return href ? <a className="lp-store" href={href} target="_blank" rel="noopener">{body}</a> : <span className="lp-store off" aria-disabled="true">{body}</span>;
}

function Stores({ ios, android }: { ios?: string; android?: string }) {
  // Put the visitor's own phone first.
  const isAndroid = /Android/i.test(navigator.userAgent);
  const a = <StoreButton key="a" kind="android" href={android || undefined} />, i = <StoreButton key="i" kind="ios" href={ios || undefined} />;
  return <div className="lp-stores">{isAndroid ? [a, i] : [i, a]}</div>;
}

export default function Landing({ onOpenApp }: { onOpenApp: () => void }) {
  const { setLocale } = useI18n();
  const [cfg, setCfg] = useState<any>(null);
  const [cat, setCat] = useState<any>(null);
  const [faq, setFaq] = useState<number | null>(0);
  useEffect(() => {
    fetch("/api/config").then((r) => r.json()).then(setCfg).catch(() => {});
    fetch("/api/catalog").then((r) => r.json()).then(setCat).catch(() => {});
    document.title = L("مركار — غسيل سيارات متنقل يوصلك وين ما تكون", "mrcar — mobile car wash that comes to you");
  }, []);
  const store: Partial<Store> = cfg?.store ?? {};
  const support = cfg?.support ?? {};
  const wa = String(support.whatsapp || "").replace(/\D/g, "").replace(/^0/, "964");
  const minPrice = (s: any) => Math.min(...Object.values(s.prices ?? {}).map(Number).filter((n) => n > 0));
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  const features = [
    [CalendarClock, L("احجز بالوقت اللي يناسبك", "Book when it suits you"), L("هسه أو بموعد لباجر وبعده. تطلعلك بس الأوقات اللي بيها كابتن فارغ.", "Now or for later: you only see times with a free captain.")],
    [Navigation, L("تابع الكابتن على الخريطة", "Track your captain live"), L("تشوف وين وصل الكابتن ووقت وصوله، مرحلة بمرحلة لحد ما تخلص الغسلة.", "See where the captain is and when they arrive, step by step.")],
    [MessageCircle, L("محادثة ويا الكابتن", "Chat with the captain"), L("رسائل وصور وموقعك، كلها داخل الطلب بدون ما تنطي رقمك لأحد.", "Messages, photos and your location, inside the order.")],
    [BadgePercent, L("اشتراكات شهرية أوفر", "Monthly plans that save"), L("باقات غسلات بسعر أقل، وتشوف كم غسلة باقيتلك.", "Wash bundles at a lower price, with washes left at a glance.")],
    [Gift, L("أهدِ غسلة لحبايبك", "Gift a wash"), L("غسلة أو اشتراك أو رصيد، وترسل الهدية على الواتساب.", "A wash, a plan or credit, sent over WhatsApp.")],
    [Wallet, L("ادفع براحتك", "Pay your way"), L("نقداً عند الاستلام أو من محفظتك، وتجمع نقاط ولاء ويا كل غسلة.", "Cash on delivery or from your wallet, with loyalty points.")],
  ] as const;
  const steps = [
    [MapPin, L("حدد موقعك", "Set your location"), L("البيت، الشغل، أو أي مكان واقفة بيه سيارتك.", "Home, work or wherever the car is parked.")],
    [Sparkles, L("اختار الغسلة", "Pick your wash"), L("نوع السيارة والخدمة، والسعر يطلعلك قبل ما تأكد.", "Car type and service, with the price before you confirm.")],
    [Star, L("الكابتن يجيك", "The captain comes to you"), L("بكل معداته ومائه، ويغسلها بمكانها. وبعدها قيّم الخدمة.", "Fully equipped, water included. Then rate the wash.")],
  ] as const;

  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <img src="/img/wordmark.png" alt={L("مركار", "mrcar")} className="lp-logo" width={118} height={37} />
          <nav className="lp-links">
            <button onClick={() => go("features")}>{L("المميزات", "Features")}</button>
            <button onClick={() => go("services")}>{L("الخدمات", "Services")}</button>
            <button onClick={() => go("captains")}>{L("الكباتن", "Captains")}</button>
            <button onClick={() => go("faq")}>{L("الأسئلة", "FAQ")}</button>
          </nav>
          <div className="lp-nav-end">
            <button className="lp-lang" onClick={() => setLocale(locale() === "ar" ? "en" : "ar")} aria-label="Language"><Globe size={16} />{locale() === "ar" ? "EN" : "ع"}</button>
            <button className="lp-btn dark sm" onClick={onOpenApp}>{L("احجز الآن", "Book now")}</button>
          </div>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-wrap lp-hero-in">
          <div className="lp-hero-txt">
            <span className="lp-pill"><ShieldCheck size={15} />{L("غسيل سيارات متنقل ببغداد", "Mobile car wash in Baghdad")}</span>
            <h1>{L("سيارتك تلمع", "Your car shines")}<br /><em>{L("وأنت بمكانك", "while you stay put")}</em></h1>
            <p>{L("احجز غسلتك بضغطة، وكابتن مركار يوصلك للبيت أو الشغل بكل معداته. لا انتظار ولا طوابير.", "Book in a tap and an mrcar captain comes to your home or work, fully equipped. No queues, no waiting.")}</p>
            <Stores ios={store.ios_customer} android={store.android_customer} />
            <button className="lp-web" onClick={onOpenApp}>{L("أو احجز من المتصفح مباشرة ←", "Or book right here in the browser →")}</button>
          </div>
          <div className="lp-hero-art">
            <img className="lp-shot a" src="/img/landing/shot-2.jpg" alt="" width={280} height={607} />
            <img className="lp-shot b" src="/img/landing/shot-3.jpg" alt="" width={280} height={607} />
          </div>
        </div>
      </section>

      <section className="lp-sec" id="features">
        <div className="lp-wrap">
          <h2>{L("كلشي تحتاجه بتطبيق واحد", "Everything in one app")}</h2>
          <p className="lp-sub">{L("من الحجز لحد ما سيارتك تلمع، مركار يسهّلها عليك.", "From booking to a shining car, mrcar makes it easy.")}</p>
          <div className="lp-grid3">
            {features.map(([Icon, t, d]) => <div className="lp-card" key={t}><span className="lp-ic"><Icon size={22} /></span><h3>{t}</h3><p>{d}</p></div>)}
          </div>
        </div>
      </section>

      <section className="lp-sec alt">
        <div className="lp-wrap">
          <h2>{L("شلون يشتغل؟", "How it works")}</h2>
          <div className="lp-steps">
            {steps.map(([Icon, t, d], i) => <div className="lp-step" key={t}><span className="lp-num">{i + 1}</span><Icon size={26} /><h3>{t}</h3><p>{d}</p></div>)}
          </div>
        </div>
      </section>

      {!!cat?.services?.length && (
        <section className="lp-sec" id="services">
          <div className="lp-wrap">
            <h2>{L("خدماتنا", "Our services")}</h2>
            <p className="lp-sub">{L("الأسعار تبدي من الآتي، وتختلف حسب حجم السيارة.", "Prices start from the following and vary by car size.")}</p>
            <div className="lp-svcs">
              {cat.services.map((s: any, i: number) => (
                <div className="lp-svc" key={s.id}>
                  <img src={photoFor(s.key, s.image_url, i)} alt="" loading="lazy" />
                  <div><h3>{pick(s, "name")}</h3><p>{pick(s, "description")}</p>{Number.isFinite(minPrice(s)) && <b>{L("يبدأ من", "From")} {money(minPrice(s))}</b>}</div>
                </div>
              ))}
            </div>
            {!!cat?.plans?.length && <div className="lp-plans">
              {cat.plans.map((p: any) => <div className="lp-plan" key={p.id}><span>{pick(p, "name")}</span><b>{money(p.price)}</b></div>)}
            </div>}
          </div>
        </section>
      )}

      <section className="lp-sec alt lp-gallery-sec">
        <div className="lp-wrap"><h2>{L("شوف التطبيق", "See the app")}</h2></div>
        <div className="lp-gallery">{[1, 2, 3, 4, 5].map((n) => <img key={n} src={`/img/landing/shot-${n}.jpg`} alt="" loading="lazy" width={240} height={520} />)}</div>
      </section>

      <section className="lp-sec lp-captain" id="captains">
        <div className="lp-wrap lp-captain-in">
          <img src="/img/captain-rider.jpg" alt="" loading="lazy" />
          <div>
            <span className="lp-pill dark">CAPTAIN</span>
            <h2>{L("صير كابتن ويا مركار", "Become an mrcar captain")}</h2>
            <p>{L("اشتغل بوقتك، استلم الطلبات القريبة منك، وتابع أرباحك وجدولك من تطبيق مركار كابتن. سجّل من التطبيق، ونراجع طلبك ونفعّل حسابك.", "Work your own hours, take nearby jobs and follow your earnings and schedule in the mrcar Captain app. Sign up in the app and we review and activate your account.")}</p>
            <Stores ios={store.ios_captain} android={store.android_captain} />
          </div>
        </div>
      </section>

      {!!cat?.faqs?.length && (
        <section className="lp-sec" id="faq">
          <div className="lp-wrap lp-narrow">
            <h2>{L("أسئلة شائعة", "FAQ")}</h2>
            {cat.faqs.map((f: any, i: number) => (
              <div className={`lp-faq ${faq === i ? "on" : ""}`} key={f.id}>
                <button onClick={() => setFaq(faq === i ? null : i)}><span>{pick(f, "q")}</span><ChevronDown size={18} /></button>
                {faq === i && <p>{pick(f, "a")}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="lp-cta">
        <div className="lp-wrap lp-narrow">
          <h2>{L("جاهز تخلي سيارتك تلمع؟", "Ready for a shining car?")}</h2>
          <p>{L("حمّل مركار واحجز أول غسلة هسه.", "Get mrcar and book your first wash now.")}</p>
          <Stores ios={store.ios_customer} android={store.android_customer} />
          <button className="lp-web" onClick={onOpenApp}>{L("أو احجز من المتصفح ←", "Or book in the browser →")}</button>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <div>
            <img src="/img/wordmark-white.png" alt={L("مركار", "mrcar")} width={104} height={33} />
            <p>{L("غسيل سيارات متنقل يوصلك وين ما تكون.", "The mobile car wash that comes to you.")}</p>
          </div>
          <div className="lp-foot-links">
            <a href="/page/privacy">{L("سياسة الخصوصية", "Privacy policy")}</a>
            <a href="/page/terms">{L("شروط الاستخدام", "Terms of use")}</a>
            <a href="/page/delete-account">{L("حذف الحساب", "Delete account")}</a>
            <a href="/page/contact">{L("تواصل معنا", "Contact us")}</a>
          </div>
          <div className="lp-foot-links">
            {support.phone && <a href={`tel:${support.phone}`} dir="ltr"><Phone size={15} /> {support.phone}</a>}
            {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener"><MessageCircle size={15} /> {L("واتساب", "WhatsApp")}</a>}
            {support.email && <a href={`mailto:${support.email}`} dir="ltr">{support.email}</a>}
          </div>
        </div>
        <div className="lp-wrap lp-copy">© {new Date().getFullYear()} {L("مركار", "mrcar")}</div>
      </footer>
    </div>
  );
}
