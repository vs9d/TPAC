import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bell, Briefcase, Building2, LayoutDashboard, CalendarCheck, Car, Crown, ChevronLeft, ChevronRight, FileText, Globe, Home as HomeIcon, LogOut, MapPin, MessageCircle, Monitor, Pencil, Phone, Plus, Shield, Trash2, HelpCircle, Wallet as WalletIcon, Smartphone, Lock, Check, AlarmClock } from "lucide-react";
import { Api } from "../shared/api";
import { useLoad } from "../shared/hooks";
import { ago, isRtl, L, money, num, pick, useI18n } from "../shared/i18n";
import { Badge, Button, Empty, ErrorBox, Field, Sheet, Skeleton, Switch, useConfirm, useToast } from "../shared/ui";
import { enableNotifications, isNativeApp, nativeToken } from "../shared/nativePush";
import { liveKeyForLogout } from "../shared/liveActivity";
import { api, sock, useData } from "./ctx";
import { VehicleForm } from "./OrderFlow";
import { Page } from "./Shell";
import { AvatarPicker } from "./Avatar";
import { SupportCard } from "./Support";
import { useSupportUnread } from "../shared/support";
import { APP_ICONS, appIconAvailable, currentAppIcon, setAppIcon } from "../shared/appIcon";

export function Profile() {
  return api.loggedIn ? <MemberProfile /> : <GuestProfile />;
}

/** Account tab for a guest: sign in / create account, plus everything that needs no account. */
function GuestProfile() {
  const nav = useNavigate();
  const { catalog, config } = useData();
  const { locale, setLocale } = useI18n();
  const [faq, setFaq] = useState(false);
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;
  const support = config?.support ?? {};
  return (
    <>
      <div className="topbar"><h1>{L("حسابي", "Account")}</h1></div>
      <main className="app-main stack">
        <div className="card guest-card rise">
          <div className="avatar lg">؟</div>
          <div className="bold">{L("أنت تتصفح كضيف", "You're browsing as a guest")}</div>
          <p className="small muted" style={{ margin: 0 }}>{L("سجّل برقم هاتفك لتطلب غسلة، وتحفظ سياراتك وعناوينك، وتجمع نقاط الولاء.", "Sign up with your phone to order, save your cars and places, and collect loyalty points.")}</p>
          <Button variant="dark" size="lg" block onClick={() => nav("/signin?mode=login&next=/profile")}>{L("تسجيل الدخول", "Sign in")}</Button>
          <Button variant="secondary" size="lg" block onClick={() => nav("/signin?mode=register&next=/profile")}>{L("إنشاء حساب", "Create account")}</Button>
        </div>
        <div className="card" style={{ padding: "4px 16px" }}>
          <div className="list">
            <Row icon={<Globe size={18} />} label={L("اللغة", "Language")} onClick={() => setLocale(locale === "ar" ? "en" : "ar")} end={<span className="small muted">{locale === "ar" ? "العربية" : "English"}</span>} />
            <Row icon={<HelpCircle size={18} />} label={L("الأسئلة الشائعة", "FAQ")} onClick={() => setFaq(true)} end={<Chevron size={16} className="faint" />} />
            <Link to="/page/terms" className="list-row tap"><div className="icon-tile"><FileText size={18} /></div><span className="grow small bold">{L("الشروط والأحكام", "Terms")}</span><Chevron size={16} className="faint" /></Link>
            <Link to="/page/privacy" className="list-row tap"><div className="icon-tile"><Shield size={18} /></div><span className="grow small bold">{L("سياسة الخصوصية", "Privacy")}</span><Chevron size={16} className="faint" /></Link>
            <Link to="/page/contact" className="list-row tap"><div className="icon-tile"><MessageCircle size={18} /></div><span className="grow small bold">{L("تواصل معنا", "Contact us")}</span><Chevron size={16} className="faint" /></Link>
          </div>
        </div>
        <SupportCard />
        {(support.phone || support.whatsapp) && (
          <div className="row">
            {support.phone && <a className="btn secondary grow" href={`tel:${support.phone}`}><Phone size={16} />{L("اتصل بالدعم", "Call support")}</a>}
            {support.whatsapp && <a className="btn secondary grow" href={`https://wa.me/${String(support.whatsapp).replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>}
          </div>
        )}
      </main>
      <Sheet open={faq} onClose={() => setFaq(false)} title={L("الأسئلة الشائعة", "FAQ")}>
        {!catalog?.faqs.length ? <Empty title={L("لا توجد أسئلة بعد", "No questions yet")} /> : (
          <div className="stack-sm">{catalog.faqs.map((f) => (
            <details key={f.id} className="card flat"><summary className="bold small" style={{ cursor: "pointer" }}>{pick(f, "q")}</summary><p className="small muted" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>{pick(f, "a")}</p></details>
          ))}</div>
        )}
      </Sheet>
    </>
  );
}

function MemberProfile() {
  const me = useLoad<any>(api, "/customer/me");
  const vehicles = useLoad<any[]>(api, "/customer/vehicles");
  const addresses = useLoad<any[]>(api, "/customer/addresses");
  const company = useLoad<any>(api, "/customer/company");
  const supportUnread = useSupportUnread(api, sock, "/customer/support/unread");
  const myCars = vehicles.data?.filter((v) => !v.company_id) ?? null;
  const { catalog, config } = useData();
  const { locale, setLocale } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [editMe, setEditMe] = useState(false);
  const [vehicle, setVehicle] = useState<any>(undefined);
  const [sessions, setSessions] = useState(false);
  const [faq, setFaq] = useState(false);
  const [ctl, setCtl] = useState(false);
  const [icons, setIcons] = useState(false);
  const Chevron = isRtl() ? ChevronLeft : ChevronRight;
  const support = config?.support ?? {};

  return (
    <>
      <div className="topbar"><h1>{L("حسابي", "Account")}</h1></div>
      <main className="app-main stack">
        {me.error ? <ErrorBox message={me.error} onRetry={me.reload} /> : (
          <div className="card row">
            {me.data ? <AvatarPicker me={me.data} onChange={(m) => me.setData(m)} /> : <div className="avatar lg">؟</div>}
            <div className="grow">
              {me.data ? <>
                <div className="bold">{me.data.name || L("بدون اسم", "No name")}</div>
                <div className="small muted ltr" style={{ textAlign: "start" }}>{me.data.phone}</div>
                {me.data.tier_name_ar && <span className="badge" style={{ background: `${me.data.tier_color}22`, color: me.data.tier_color, marginTop: 4 }}>{pick(me.data, "tier_name")}</span>}
              </> : <><Skeleton h={18} w={120} /><Skeleton h={14} w={90} style={{ marginTop: 6 }} /></>}
            </div>
            <Button variant="secondary" size="sm" icon={<Pencil size={14} />} onClick={() => setEditMe(true)}>{L("تعديل", "Edit")}</Button>
          </div>
        )}

        <div className="stat-tiles">
          <Link to="/wallet" className="stat-tile"><div className="dot-ic tone-sky"><WalletIcon size={22} /></div><span className="k">{L("المحفظة", "Wallet")}</span>
            <span className="v num">{me.data ? money(me.data.wallet_balance) : <Skeleton h={18} w={60} />}</span></Link>
          <Link to="/loyalty" className="stat-tile"><div className="dot-ic tone-gold"><Crown size={22} /></div><span className="k">{L("نقاط الولاء", "Points")}</span>
            <span className="v num">{me.data ? num(me.data.points_balance) : <Skeleton h={18} w={40} />}</span></Link>
          <Link to="/subscriptions" className="stat-tile"><div className="dot-ic tone-lime"><CalendarCheck size={22} /></div><span className="k">{L("اشتراكاتي", "My plans")}</span>
            <span className="v" style={{ fontSize: 13 }}>{L("عرض", "View")}</span></Link>
        </div>

        {me.data?.ctl && (
          <button type="button" className="card row tap ctl-entry" onClick={() => (staffApi().loggedIn ? openControl() : setCtl(true))}>
            <div className="icon-tile sun"><LayoutDashboard size={20} /></div>
            <div className="grow" style={{ textAlign: "start" }}><div className="bold">{L("لوحة التحكم", "Control panel")}</div>
              <div className="xs muted">{L("الطلبات والكباتن والأسعار والتقارير", "Orders, captains, prices and reports")}</div></div>
            <Chevron size={18} className="faint" />
          </button>
        )}

        <SupportCard unread={supportUnread} />

        {company.data && (
          <Link to="/company" className="card row tap">
            <div className="icon-tile success"><Building2 size={20} /></div>
            <div className="grow"><div className="bold">{company.data.company.name}</div>
              <div className="xs muted">{company.data.role === "manager" ? L("حساب الشركة — السيارات والأشخاص والفواتير", "Company account — cars, people and invoices") : L("حساب الشركة — احجز لسيارات الشركة", "Company account — book the company's cars")}</div></div>
            <Chevron size={18} className="faint" />
          </Link>
        )}

        <div className="card">
          <div className="card-title"><h3>{L("سياراتي", "My cars")}</h3><Button size="sm" variant="secondary" icon={<Plus size={14} />} onClick={() => setVehicle(null)}>{L("إضافة", "Add")}</Button></div>
          {!myCars ? <Skeleton h={50} /> : !myCars.length ? <div className="small muted">{L("لم تضف سيارة بعد", "No cars yet")}</div> : (
            <div className="list">{myCars.map((v) => (
              <div key={v.id} className="list-row">
                <div className="icon-tile"><Car size={18} /></div>
                <div className="grow">
                  <div className="bold small">{v.make} {v.model} {v.year ?? ""} {v.is_default && <Badge tone="aqua">{L("الافتراضية", "Default")}</Badge>}</div>
                  <div className="xs muted">{pick(v, "type")}{v.color ? ` • ${v.color}` : ""}{v.plate ? ` • ${v.plate}` : ""}</div>
                </div>
                <button className="btn ghost icon sm" aria-label={L("تعديل", "Edit")} onClick={() => setVehicle(v)}><Pencil size={16} /></button>
                <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
                  if (!(await confirm.ask({ title: L("حذف السيارة؟", "Delete car?"), danger: true, confirm: L("حذف", "Delete") }))) return;
                  try { await api.del(`/customer/vehicles/${v.id}`); void vehicles.reload(); } catch (e: any) { toast.error(e.message); }
                }}><Trash2 size={16} /></button>
              </div>))}</div>
          )}
        </div>

        <div className="card">
          <div className="card-title"><h3>{L("عناويني المحفوظة", "Saved places")}</h3><Link to="/order?step=location" className="link small">{L("أضف من الخريطة", "Add from map")}</Link></div>
          {!addresses.data ? <Skeleton h={50} /> : !addresses.data.length ? <div className="small muted">{L("احفظ البيت والعمل وأماكن أخرى عند اختيار الموقع لطلب أسرع", "Save home, work and other places when picking a location")}</div> : (
            <div className="list">{addresses.data.map((a) => (
              <div key={a.id} className="list-row">
                <div className="icon-tile aqua">{a.label === "home" ? <HomeIcon size={18} /> : a.label === "work" ? <Briefcase size={18} /> : <MapPin size={18} />}</div>
                <div className="grow"><div className="bold small">{a.title} <Badge tone={a.label === "other" ? "" : "aqua"}>{a.label === "home" ? L("البيت", "Home") : a.label === "work" ? L("العمل", "Work") : L("أخرى", "Other")}</Badge></div><div className="xs muted">{a.address_text || `${a.lat.toFixed(4)}, ${a.lng.toFixed(4)}`}</div></div>
                <button className="btn ghost icon sm" aria-label={L("حذف", "Delete")} onClick={async () => {
                  try { await api.del(`/customer/addresses/${a.id}`); void addresses.reload(); } catch (e: any) { toast.error(e.message); }
                }}><Trash2 size={16} /></button>
              </div>))}</div>
          )}
        </div>

        <div className="card" style={{ padding: "4px 16px" }}>
          <div className="list">
            <Link to="/wallet" className="list-row tap"><div className="icon-tile aqua"><WalletIcon size={18} /></div><span className="grow small bold">{L("المحفظة والدفع", "Wallet & payments")}</span><Chevron size={16} className="faint" /></Link>
            <Link to="/loyalty" className="list-row tap"><div className="icon-tile sun"><Crown size={18} /></div><span className="grow small bold">{L("برنامج الولاء والدعوات", "Loyalty & invites")}</span><Chevron size={16} className="faint" /></Link>
            <Row icon={<Globe size={18} />} label={L("اللغة", "Language")} onClick={() => setLocale(locale === "ar" ? "en" : "ar")} end={<span className="small muted">{locale === "ar" ? "العربية" : "English"}</span>} />
            <Row icon={<Bell size={18} />} label={L("تفعيل الإشعارات", "Enable notifications")} onClick={async () => {
              try {
                const r = await enableNotifications(api, "/customer", "customer");
                if (r === "granted") toast.success(L("تم تفعيل الإشعارات على هذا الجهاز", "Notifications enabled on this device"));
                else toast.error(r === "denied"
                  ? (isNativeApp() ? L("الإشعارات مطفية لمركار — فعّلها من إعدادات الهاتف ← مركار ← الإشعارات", "Notifications are off for mrcar — turn them on in your phone's Settings › mrcar › Notifications") : L("رُفض الإذن من المتصفح — فعّله من إعدادات المتصفح", "Permission denied — enable it in browser settings"))
                  : L("الإشعارات غير متاحة على هذا الجهاز حالياً", "Notifications aren't available on this device yet"));
              } catch (e: any) { toast.error(e.message); }
            }} />
            {appIconAvailable() && <Row icon={<Smartphone size={18} />} label={L("أيقونة التطبيق", "App icon")} onClick={() => setIcons(true)} end={<Chevron size={16} className="faint" />} />}
            {config?.reminders?.enabled && me.data && <Row icon={<AlarmClock size={18} />} label={L("تذكير الغسيل", "Wash reminders")} onClick={async () => {
              try { const m = await api.patch("/customer/me", { washReminders: !me.data.wash_reminders }); me.setData(m); }
              catch (e: any) { toast.error(e.message); }
            }} end={<Switch on={!!me.data.wash_reminders} onChange={() => {}} />} />}
            <Row icon={<Monitor size={18} />} label={L("الأجهزة والجلسات", "Devices & sessions")} onClick={() => setSessions(true)} end={<Chevron size={16} className="faint" />} />
            <Row icon={<HelpCircle size={18} />} label={L("الأسئلة الشائعة", "FAQ")} onClick={() => setFaq(true)} end={<Chevron size={16} className="faint" />} />
            <Link to="/page/terms" className="list-row tap"><div className="icon-tile"><FileText size={18} /></div><span className="grow small bold">{L("الشروط والأحكام", "Terms")}</span><Chevron size={16} className="faint" /></Link>
            <Link to="/page/privacy" className="list-row tap"><div className="icon-tile"><Shield size={18} /></div><span className="grow small bold">{L("سياسة الخصوصية", "Privacy")}</span><Chevron size={16} className="faint" /></Link>
            <Link to="/page/contact" className="list-row tap"><div className="icon-tile"><MessageCircle size={18} /></div><span className="grow small bold">{L("تواصل معنا", "Contact us")}</span><Chevron size={16} className="faint" /></Link>
          </div>
        </div>
        {(support.phone || support.whatsapp) && (
          <div className="row">
            {support.phone && <a className="btn secondary grow" href={`tel:${support.phone}`}><Phone size={16} />{L("اتصل بالدعم", "Call support")}</a>}
            {support.whatsapp && <a className="btn secondary grow" href={`https://wa.me/${String(support.whatsapp).replace(/\D/g, "")}`} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>}
          </div>
        )}
        <Button variant="soft-danger" block icon={<LogOut size={18} />} onClick={async () => {
          if (!(await confirm.ask({ title: L("تسجيل الخروج؟", "Sign out?"), confirm: L("خروج", "Sign out") }))) return;
          await api.post("/customer/logout", { nativeToken: nativeToken(), liveKey: liveKeyForLogout() }).catch(() => {});
          const staff = staffApi();
          if (staff.loggedIn) { await staff.post("/admin/logout").catch(() => {}); staff.setTokens(null); }
          api.setTokens(null);
        }}>{L("تسجيل الخروج", "Sign out")}</Button>
        <button type="button" className="btn ghost sm" style={{ alignSelf: "center", color: "var(--danger)" }} onClick={async () => {
          const bal = Number(me.data?.wallet_balance ?? 0);
          if (!(await confirm.ask({
            title: L("حذف الحساب نهائياً؟", "Delete your account permanently?"), danger: true, confirm: L("حذف حسابي", "Delete my account"),
            text: L(`ستُحذف بياناتك وسياراتك وعناوينك ولا يمكن التراجع.${bal > 0 ? ` رصيد محفظتك (${money(bal)}) والنقاط والاشتراكات ستُفقد.` : ""} طلباتك السابقة تبقى بدون اسمك لأغراض المحاسبة.`,
              `Your details, cars and places will be erased and this can't be undone.${bal > 0 ? ` Your wallet balance (${money(bal)}), points and plans will be lost.` : ""} Past orders are kept without your name for accounting.`),
          }))) return;
          try {
            await api.post("/customer/me/delete");
            const staff = staffApi();
            if (staff.loggedIn) { await staff.post("/admin/logout").catch(() => {}); staff.setTokens(null); }
            toast.success(L("تم حذف حسابك", "Your account was deleted"));
            api.setTokens(null);
          } catch (e: any) { toast.error(e.message); }
        }}>{L("حذف الحساب", "Delete account")}</button>
      </main>

      <EditMe open={editMe} me={me.data} onClose={() => setEditMe(false)} onSaved={(m) => { me.setData(m); setEditMe(false); }} />
      <VehicleForm open={vehicle !== undefined} onClose={() => setVehicle(undefined)} onSaved={() => { setVehicle(undefined); void vehicles.reload(); }}
        initial={vehicle ? { id: vehicle.id, vehicleTypeId: vehicle.vehicle_type_id, make: vehicle.make, model: vehicle.model, year: vehicle.year ?? "", color: vehicle.color ?? "", plate: vehicle.plate ?? "", nickname: vehicle.nickname ?? "", isDefault: vehicle.is_default } : undefined} />
      <Sessions open={sessions} onClose={() => setSessions(false)} />
      {me.data?.ctl && <ControlUnlock open={ctl} onClose={() => setCtl(false)} />}
      <AppIconSheet open={icons} onClose={() => setIcons(false)} />
      <Sheet open={faq} onClose={() => setFaq(false)} title={L("الأسئلة الشائعة", "FAQ")}>
        {!catalog?.faqs.length ? <Empty title={L("لا توجد أسئلة بعد", "No questions yet")} /> : (
          <div className="stack-sm">{catalog.faqs.map((f) => (
            <details key={f.id} className="card flat"><summary className="bold small" style={{ cursor: "pointer" }}>{pick(f, "q")}</summary><p className="small muted" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>{pick(f, "a")}</p></details>
          ))}</div>
        )}
      </Sheet>
      {confirm.node}
    </>
  );
}

/** The staff client shares this origin, so a session stored here is picked up by the control panel page. */
const staffApi = () => new Api("admin");
function openControl() { sessionStorage.setItem("markar.ctl.from", "app"); location.href = "/admin/"; }

function ControlUnlock({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={() => { setPassword(""); setErr(null); onClose(); }} title={L("لوحة التحكم", "Control panel")}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try { staffApi().setTokens(await api.post("/customer/ctl/unlock", { password })); openControl(); }
        catch (e: any) { setErr(e.message); setBusy(false); }
      }}>
        <p className="small muted">{L("أدخل كلمة المرور الخاصة بحسابك للمتابعة.", "Enter your account password to continue.")}</p>
        <Field label={L("كلمة المرور", "Password")} error={err}>
          <input className="input ltr" type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </Field>
        <Button type="submit" variant="primary" block loading={busy} disabled={!password}>{L("متابعة", "Continue")}</Button>
      </form>
    </Sheet>
  );
}

/** «أيقونة التطبيق»: pick one of the icons shipped in the iPhone app; the gold one is for subscribers. */
function AppIconSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const toast = useToast();
  const home = useLoad<any>(api, open ? "/customer/home" : null);
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { if (open) void currentAppIcon().then(setCurrent); }, [open]);
  const subscriber = (home.data?.subscriptions ?? []).length > 0;
  return (
    <Sheet open={open} onClose={onClose} title={L("أيقونة التطبيق", "App icon")}>
      <div className="small muted" style={{ marginBottom: 14 }}>{L("اختر شكل أيقونة مركار على شاشة موبايلك", "Choose how the mrcar icon looks on your home screen")}</div>
      <div className="app-icons">
        {APP_ICONS.map((ic) => {
          const locked = ic.subscribers && !subscriber;
          const on = (current ?? "default") === ic.native;
          return (
            <button key={ic.key} type="button" className={`app-icon ${on ? "on" : ""} ${locked ? "locked" : ""}`} disabled={!!busy} onClick={async () => {
              if (locked) { toast.error(L("الأيقونة الذهبية للمشتركين — اشترك بباقة حتى تفتحها", "The gold icon is for subscribers — get a plan to unlock it")); onClose(); nav("/subscriptions"); return; }
              if (on) return;
              setBusy(ic.key);
              try { await setAppIcon(ic.native); setCurrent(ic.native); }
              catch { toast.error(L("ما گدرنا نغير الأيقونة، حاول مرة ثانية", "Couldn't change the icon, try again")); }
              finally { setBusy(null); }
            }}>
              <span className="pic"><img src={`/img/app-icons/${ic.key}.png`} alt="" />{on && <span className="tick"><Check size={14} strokeWidth={3} /></span>}{locked && <span className="lock"><Lock size={16} /></span>}</span>
              <span className="xs bold">{L(ic.ar, ic.en)}</span>
              {ic.subscribers && <span className="xs muted">{L("للمشتركين", "Subscribers")}</span>}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

function Row({ icon, label, onClick, end }: { icon: React.ReactNode; label: string; onClick: () => void; end?: React.ReactNode }) {
  return <div className="list-row tap" onClick={onClick}><div className="icon-tile">{icon}</div><span className="grow small bold">{label}</span>{end}</div>;
}

function EditMe({ open, me, onClose, onSaved }: { open: boolean; me: any; onClose: () => void; onSaved: (m: any) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [init, setInit] = useState(false);
  if (open && !init && me) { setName(me.name ?? ""); setEmail(me.email ?? ""); setInit(true); }
  if (!open && init) setInit(false);
  return (
    <Sheet open={open} onClose={onClose} title={L("بياناتي", "My details")}>
      <div className="stack">
        <Field label={L("الاسم", "Name")}><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={L("البريد الإلكتروني (اختياري)", "Email (optional)")} error={err}><input className="input ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={L("رقم الهاتف", "Phone")} hint={L("رقم الهاتف هو هويتك في التطبيق ولا يمكن تغييره من هنا — تواصل مع الدعم", "Your phone is your identity; contact support to change it")}>
          <input className="input ltr" value={me?.phone ?? ""} disabled />
        </Field>
        <Button variant="primary" block loading={busy} disabled={name.trim().length < 2} onClick={async () => {
          setBusy(true); setErr(null);
          try { onSaved(await api.patch("/customer/me", { name: name.trim(), email: email.trim() })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
        }}>{L("حفظ", "Save")}</Button>
      </div>
    </Sheet>
  );
}

export function Sessions({ open, onClose, base = "/customer", client = api }: { open: boolean; onClose: () => void; base?: string; client?: typeof api }) {
  const { data, loading, reload } = useLoad<any[]>(client, open ? `${base}/sessions` : null, [open]);
  const toast = useToast();
  return (
    <Sheet open={open} onClose={onClose} title={L("الأجهزة والجلسات", "Devices & sessions")}>
      {loading && !data ? <Skeleton h={60} /> : (
        <div className="list">{data?.map((s) => (
          <div key={s.id} className="list-row">
            <div className="icon-tile"><Monitor size={18} /></div>
            <div className="grow"><div className="small bold">{s.device_name || (s.user_agent ?? "").slice(0, 40) || L("جهاز", "Device")}</div>
              <div className="xs muted">{L("آخر نشاط", "Last active")} {ago(s.last_used_at)}{s.ip ? ` • ${s.ip}` : ""}</div></div>
            {s.current ? <Badge tone="success">{L("هذا الجهاز", "This device")}</Badge> : (
              <Button size="sm" variant="soft-danger" onClick={async () => { try { await client.del(`${base}/sessions/${s.id}`); void reload(); toast.success(L("تم إنهاء الجلسة", "Session ended")); } catch (e: any) { toast.error(e.message); } }}>{L("إنهاء", "End")}</Button>
            )}
          </div>))}</div>
      )}
    </Sheet>
  );
}

export function ContentPage() {
  const { key } = useParams();
  const { data, error, reload } = useLoad<any>(api, `/content/${key}`, [key]);
  const { config } = useData();
  const support = config?.support ?? {};
  return (
    <Page title={data ? pick(data, "title") : ""}>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !data ? <><Skeleton h={20} /><Skeleton h={120} style={{ marginTop: 10 }} /></> : (
        <div className="card pad-lg">
          <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.9 }}>{pick(data, "body") || (key === "contact" ? "" : L("لا يوجد محتوى بعد.", "No content yet."))}</div>
          {key === "contact" && <div className="stack-sm" style={{ marginTop: 10 }}>
            <SupportCard />
            {support.phone && <a className="row" href={`tel:${support.phone}`}><Phone size={16} /><span className="ltr">{support.phone}</span></a>}
            {support.whatsapp && <a className="row" href={`https://wa.me/${String(support.whatsapp).replace(/\D/g, "")}`}><MessageCircle size={16} /><span className="ltr">{support.whatsapp}</span></a>}
            {support.email && <a className="row" href={`mailto:${support.email}`}><FileText size={16} /><span className="ltr">{support.email}</span></a>}
            {(support.hours_ar || support.hours_en) && <div className="small muted">{pick(support, "hours")}</div>}
            {!support.phone && !support.whatsapp && !support.email && support.chat_enabled === false && <div className="small muted">{L("لم تُضف بيانات التواصل بعد.", "Contact details haven't been set yet.")}</div>}
          </div>}
          <div className="xs faint" style={{ marginTop: 16 }}>{L("آخر تحديث", "Updated")} {ago(data.updated_at)}</div>
        </div>
      )}
    </Page>
  );
}
