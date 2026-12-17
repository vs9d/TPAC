import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banknote, CarFront, Check, CheckCircle2, Crown, Gift, Send } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, L, money, num, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { PHOTOS } from "../shared/art";
import { Badge, Button, Empty, ErrorBox, Sheet, SkeletonCards, Tabs, useToast } from "../shared/ui";
import { api, sock, useData } from "./ctx";
import { Page } from "./Shell";
import { designOf, GIFT_DESIGNS, GiftCard } from "./GiftCard";

const GIFT_STATUS: Record<string, [string, string, string]> = {
  pending: ["بانتظار الاستلام", "Waiting to be claimed", "warning"], claimed: ["تم الاستلام", "Claimed", "success"],
  expired: ["منتهية", "Expired", ""], refunded: ["أعيدت للمحفظة", "Refunded", "info"], cancelled: ["ملغاة", "Cancelled", "danger"],
};
type Kind = "wash" | "package" | "subscription" | "balance";

/** wa.me link that opens a chat with the gift's recipient, with the gift and how to claim it already written. */
export function giftWhatsApp(g: { phone: string; label: string; message?: string | null; from?: string | null; design?: string | null }) {
  let d = String(g.phone).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "964" + d.slice(1);
  else if (!d.startsWith("964")) d = "964" + d;
  const lines = [
    g.from ? `🎁 ${g.from} أرسل لك هدية من مركار!` : "🎁 وصلتك هدية من مركار!",
    g.design && g.design !== "classic" ? `✨ ${designOf(g.design).title[0]}` : "",
    g.label,
    g.message ? `«${g.message}»` : "",
    "",
    "لاستلامها افتح الرابط وسجّل دخولك بهذا الرقم:",
    `${location.origin}/gifts`,
  ].filter((l, i) => l || i === 4);
  return `https://wa.me/${d}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function WhatsAppIcon({ size = 20 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.93 9.93 0 1 0 12.04 2Zm0 18.14a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.07.89.9-3-.2-.31a8.21 8.21 0 1 1 6.87 3.75Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.09-.39-.13-.56.12-.16.25-.64.8-.79.97-.14.16-.29.18-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.43l-.76-1.83c-.2-.48-.4-.41-.56-.42h-.47a.9.9 0 0 0-.65.3 2.74 2.74 0 0 0-.85 2.03 4.76 4.76 0 0 0 1 2.53 10.9 10.9 0 0 0 4.17 3.68c1.55.67 2.16.73 2.94.61.47-.07 1.46-.6 1.67-1.17.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.47-.28Z" /></svg>;
}

/** Green WhatsApp button; a link, so the native apps hand it to WhatsApp. */
export function WhatsAppButton({ href, label, block = true }: { href: string; label: string; block?: boolean }) {
  return <a className={`btn wa ${block ? "block" : ""}`} href={href} target="_blank" rel="noreferrer"><WhatsAppIcon />{label}</a>;
}

export function Gifts() {
  const [tab, setTab] = useState<"send" | "received" | "sent">("send");
  const { data, loading, error, reload } = useLoad<{ sent: any[]; received: any[] }>(api, "/customer/gifts");
  useSocketEvent(sock, "notification", (n: any) => { if (n.kind === "gift") void reload(); });
  const pending = data?.received.filter((g) => g.status === "pending").length ?? 0;
  useEffect(() => { if (pending > 0) setTab("received"); }, [pending > 0]);

  return (
    <Page title={L("الهدايا", "Gifts")}>
      <div className="gift-hero">
        <img className="photo" src={PHOTOS.gift} alt="" />
        <div className="copy">
          <b className="display">{L("خاصية الإهداء", "Send a gift")}</b>
          <span>{L("تميّز بحبك واشعرهم بالتقدير", "Show you care, make them feel appreciated")}</span>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} options={[
        { value: "send", label: L("أرسل هدية", "Send a gift") },
        { value: "received", label: <>{L("المستلمة", "Received")}{pending ? <span className="badge ink" style={{ marginInlineStart: 6 }}>{pending}</span> : null}</> },
        { value: "sent", label: L("المرسلة", "Sent") }]} />
      <div style={{ height: 14 }} />
      {tab === "send" ? <SendGift onSent={() => { void reload(); setTab("sent"); }} /> :
        error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={3} /> :
        <GiftList items={tab === "received" ? data!.received : data!.sent} received={tab === "received"} onChange={reload} />}
    </Page>
  );
}

function GiftList({ items, received, onChange }: { items: any[]; received: boolean; onChange: () => void }) {
  const toast = useToast();
  const me = useLoad<any>(api, received ? null : "/customer/me");
  const nav = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return <Empty icon={<Gift size={26} />} title={received ? L("لم تصلك هدايا بعد", "No gifts received yet") : L("لم ترسل هدايا بعد", "You haven't sent any gifts")} />;
  return (
    <div className="gift-list">
      {items.map((g) => {
        const st = GIFT_STATUS[g.status] ?? [g.status, g.status, ""];
        const open = received && g.status === "pending";
        const chip = g.kind === "balance" ? money(g.amount) : g.label;
        return (
          <div key={g.id} className={`gift-item ${open ? "open" : ""}`}>
            {open ? <GiftCard design={g.design} chip={chip} message={g.message} /> : <div className="gift-thumb"><GiftCard design={g.design} size="sm" /></div>}
            <div className="gift-item-info">
              <div className="row between" style={{ gap: 8 }}><b className="ellipsis">{g.label}</b><Badge tone={st[2]}>{L(st[0], st[1])}</Badge></div>
              <div className="xs muted" style={{ marginTop: 4 }}>
                {received ? L(`من ${g.sender_name || "صديق"}`, `From ${g.sender_name || "a friend"}`) : <>{L("إلى", "To")} <span className="ltr num">{g.recipient_phone}</span></>}
                {" • "}{date(g.created_at)}{g.status === "pending" ? ` • ${L("صالحة حتى", "valid until")} ${date(g.expires_at)}` : ""}
              </div>
              {!open && g.message && <div className="xs" style={{ marginTop: 6, fontStyle: "italic" }}>«{g.message}»</div>}
            </div>
            {!received && g.status === "pending" && <WhatsAppButton href={giftWhatsApp({ phone: g.recipient_phone, label: g.label, message: g.message, from: me.data?.name, design: g.design })} label={L("أرسلها له على واتساب", "Send it on WhatsApp")} />}
            {open && (
              <Button variant="primary" size="lg" block loading={busy === g.id} icon={<Gift size={18} />} onClick={async () => {
                setBusy(g.id);
                try {
                  await api.post(`/customer/gifts/${g.id}/claim`);
                  toast.success(g.kind === "balance" ? L("أضيف الرصيد إلى محفظتك", "Added to your wallet") : g.kind === "subscription" ? L("تم تفعيل الاشتراك", "Subscription activated") : L("أضيفت الغسلات إلى حسابك", "Washes added to your account"));
                  onChange();
                  if (g.kind !== "balance") nav("/subscriptions");
                } catch (e: any) { toast.error(e.message); } finally { setBusy(null); }
              }}>{L("استلم الهدية", "Claim gift")}</Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

const BALANCE_PRESETS = [25000, 50000, 100000];
const WASH_COUNTS = [1, 2, 4, 6, 8];

function SendGift({ onSent }: { onSent: () => void }) {
  const { catalog, config } = useData();
  const toast = useToast();
  const nav = useNavigate();
  // "washes" covers a single wash (kind=wash) and a package of 2–20 washes (kind=package).
  const [what, setWhat] = useState<"washes" | "subscription" | "balance">("washes");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const mains = catalog?.services.filter((s) => s.kind === "main") ?? [];
  const plans = catalog?.plans.filter((p) => p.is_giftable) ?? [];
  const [serviceId, setServiceId] = useState<number | undefined>();
  const [vehicleTypeId, setVehicleTypeId] = useState<number | undefined>();
  const [planId, setPlanId] = useState<number | undefined>();
  const [quantity, setQuantity] = useState(1);
  const [amount, setAmount] = useState(50000);
  const [custom, setCustom] = useState(false);
  const [price, setPrice] = useState<{ amount: number; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [design, setDesign] = useState("thanks");
  const [done, setDone] = useState<{ phone: string; label: string; message: string; amount: number; design: string } | null>(null);
  const me = useLoad<any>(api, "/customer/me");
  const kind: Kind = what === "balance" ? "balance" : what === "subscription" ? "subscription" : quantity > 1 ? "package" : "wash";

  useEffect(() => { if (!serviceId && mains[0]) setServiceId(mains[0].id); if (!vehicleTypeId && catalog?.vehicleTypes[0]) setVehicleTypeId(catalog.vehicleTypes[0].id); if (!planId && plans[0]) setPlanId(plans[0].id); }, [catalog]);
  const body = { kind, serviceId, vehicleTypeId, planId, quantity, amount, message: message || null, design };
  useEffect(() => {
    const t = setTimeout(() => {
      api.post("/customer/gifts/price", body).then((r) => setPrice({ amount: r.amount })).catch((e) => setPrice({ amount: 0, error: e.message }));
    }, 250);
    return () => clearTimeout(t);
  }, [kind, serviceId, vehicleTypeId, planId, quantity, amount]);

  const balance = me.data?.wallet_balance ?? 0;
  const short = price && !price.error && price.amount > balance;
  const svc = mains.find((s) => s.id === serviceId);
  const plan = plans.find((p) => p.id === planId);
  const cardLabel = what === "balance" ? L("رصيد في المحفظة", "Wallet balance") : what === "subscription" ? (plan ? pick(plan, "name") : "") :
    quantity > 1 ? L(`${quantity} غسلات ${svc ? pick(svc, "name") : ""}`, `${quantity} × ${svc ? pick(svc, "name") : ""}`) : (svc ? pick(svc, "name") : "");

  const chip = price?.error ? "—" : what === "balance" ? money(price?.amount) : cardLabel;
  const d = designOf(design);

  return (
    <div className="stack">
      <section className="gstep">
        <h3><span className="gstep-n num">1</span>{L("ماذا تريد أن تهدي؟", "What would you like to gift?")}</h3>
        <div className="gift-kinds">
          <button className={what === "washes" ? "on" : ""} onClick={() => setWhat("washes")}><CarFront size={20} />{L("غسلات", "Washes")}</button>
          <button className={what === "balance" ? "on" : ""} onClick={() => setWhat("balance")}><Banknote size={20} />{L("رصيد", "Balance")}</button>
          {plans.length > 0 && <button className={what === "subscription" ? "on" : ""} onClick={() => setWhat("subscription")}><Crown size={20} />{L("اشتراك", "Plan")}</button>}
        </div>

        {what === "washes" && <div className="stack-sm" style={{ marginTop: 14 }}>
          <div className="xs muted">{L("عدد الغسلات", "Number of washes")}</div>
          <div className="gift-opts five">{WASH_COUNTS.map((n) => <button key={n} className={quantity === n ? "on" : ""} onClick={() => setQuantity(n)}><span className="num">{n}</span></button>)}</div>
          <div className="xs muted">{L("نوع الغسيل", "Wash type")}</div>
          <div className="row wrap" style={{ gap: 8 }}>{mains.map((s) => <button key={s.id} className={`chip ${serviceId === s.id ? "on" : ""}`} onClick={() => setServiceId(s.id)}>{pick(s, "name")}</button>)}</div>
          <div className="xs muted">{L("حجم سيارته", "Their car size")}</div>
          <div className="row wrap" style={{ gap: 8 }}>{catalog?.vehicleTypes.map((t) => <button key={t.id} className={`chip ${vehicleTypeId === t.id ? "on" : ""}`} onClick={() => setVehicleTypeId(t.id)}>{pick(t, "name")}</button>)}</div>
        </div>}
        {what === "subscription" && <div className="stack-sm" style={{ marginTop: 14 }}>{plans.map((p) => (
          <button key={p.id} className={`tile row ${planId === p.id ? "on" : ""}`} style={{ width: "100%" }} onClick={() => setPlanId(p.id)}>
            <span className="grow" style={{ textAlign: "start" }}><b>{pick(p, "name")}</b><div className="xs muted">{L(`${p.washes} غسلات • ${p.duration_days} يوم`, `${p.washes} washes • ${p.duration_days} days`)}</div></span>
            <b className="num">{Object.keys(p.prices ?? {}).length ? (p.prices[vehicleTypeId ?? ""] ? money(p.prices[vehicleTypeId!]) : "—") : money(p.price)}</b><span className="tick" />
          </button>))}
          {plan && Object.keys(plan.prices ?? {}).length > 0 && <>
            <div className="xs muted">{L("حجم سيارته", "Their car size")}</div>
            <div className="row wrap" style={{ gap: 8 }}>{catalog?.vehicleTypes.filter((t) => plan.prices[t.id]).map((t) => <button key={t.id} className={`chip ${vehicleTypeId === t.id ? "on" : ""}`} onClick={() => setVehicleTypeId(t.id)}>{pick(t, "name")}</button>)}</div>
          </>}
        </div>}
        {what === "balance" && <div style={{ marginTop: 14 }}>
          <div className="xs muted" style={{ marginBottom: 8 }}>{L(`الحد الأدنى 1,000 د.ع والأعلى ${num(config?.gifts?.max_balance_gift ?? 0)} د.ع`, `From 1,000 to ${num(config?.gifts?.max_balance_gift ?? 0)} IQD`)}</div>
          <div className="gift-opts four">
            {BALANCE_PRESETS.map((v) => <button key={v} className={!custom && amount === v ? "on" : ""} onClick={() => { setCustom(false); setAmount(v); }}><span className="num">{num(v)}</span><small>{L("د.ع", "IQD")}</small></button>)}
            <button className={custom ? "on" : ""} onClick={() => setCustom(true)}>{L("أخرى", "Other")}</button>
          </div>
          {custom && <input className="input ltr num" style={{ marginTop: 10 }} inputMode="numeric" autoFocus placeholder="75000" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} />}
        </div>}
      </section>

      <section className="gstep">
        <h3><span className="gstep-n num">2</span>{L("اختر بطاقتك المصممة", "Pick your card")}</h3>
        <div className="gift-designs hscroll">
          {GIFT_DESIGNS.map((x) => (
            <button key={x.key} className={`gift-design ${design === x.key ? "on" : ""}`} onClick={() => setDesign(x.key)} aria-pressed={design === x.key}>
              <GiftCard design={x.key} chip={chip} message={design === x.key ? message : null} />
              <span className="gift-design-name">{design === x.key && <Check size={14} strokeWidth={3} />}{L(x.name[0], x.name[1])}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="gstep">
        <h3><span className="gstep-n num">3</span>{L("الرسالة", "Message")}</h3>
        <textarea className="input" rows={3} maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={L("اكتب رسالتك الخاصة هنا…", "Write your message…")} />
        <div className="chat-quick" style={{ marginTop: 8 }}>
          {d.messages.map((m) => <button key={m[0]} className="chip" onClick={() => setMessage(L(m[0], m[1]))}>{L(m[0], m[1])}</button>)}
        </div>
      </section>

      <section className="gstep">
        <h3><span className="gstep-n num">4</span>{L("إلى من؟", "Who is it for?")}</h3>
        <div className="input-group"><span className="addon ltr">+964</span><input className="input ltr" inputMode="tel" placeholder="07XX XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="xs muted" style={{ marginTop: 8 }}>{L("يوصله إشعار، ويستلمها من يسجل بهذا الرقم", "They're notified and claim it by signing in with this number")}</div>
      </section>

      <div className="card gift-sum">
        <div className="price-row total" style={{ borderTop: 0, paddingTop: 0, marginTop: 0 }}><span>{L("قيمة الهدية", "Gift value")}</span><span className="num">{price?.error ? "—" : money(price?.amount)}</span></div>
        {price?.error && <div className="small" style={{ color: "var(--danger)" }}>{price.error}</div>}
        <div className="price-row"><span className="muted">{L("تُدفع من المحفظة — رصيدك", "Paid from wallet — balance")}</span><span className="num">{money(balance)}</span></div>
        {short && <div className="row" style={{ marginTop: 8 }}><span className="small grow" style={{ color: "var(--warning)" }}>{L("رصيدك غير كافٍ", "Insufficient balance")}</span>
          <Button size="sm" onClick={() => { sessionStorage.setItem("markar.afterTopup", "/gifts"); nav("/wallet?topup=1"); }}>{L("اشحن", "Top up")}</Button></div>}
      </div>
      <p className="xs muted" style={{ margin: 0 }}>{L(`إذا ما انستلمت خلال ${config?.gifts?.expiry_days ?? 30} يوم، ترجع قيمتها لمحفظتك وحدها.`, `Unclaimed gifts return to your wallet after ${config?.gifts?.expiry_days ?? 30} days.`)}</p>
      <Button variant="primary" size="lg" block icon={<Send size={18} />} loading={busy} disabled={!phone || !price || !!price.error || !!short} onClick={async () => {
        setBusy(true);
        try {
          const g = await api.post("/customer/gifts", { ...body, recipientPhone: phone });
          const amt = g.amount ?? price!.amount;
          setDone({ phone: g.recipient_phone ?? phone, label: kind === "balance" ? `رصيد ${num(amt)} د.ع` : cardLabel, message, amount: amt, design: g.design ?? design });
          setPhone(""); setMessage(""); void me.reload();
        }
        catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
      }}>{L("أرسل الهدية", "Send gift")}</Button>

      <Sheet open={!!done} onClose={() => { setDone(null); onSent(); }}>
        {done && <div className="stack gift-done">
          <div className="gift-done-tick"><CheckCircle2 size={34} /></div>
          <div style={{ textAlign: "center" }}>
            <h2 style={{ margin: 0 }}>{L("تم دفع الهدية 🎁", "Gift paid 🎁")}</h2>
            <p className="small muted" style={{ margin: "6px 0 0" }}>{L("وصل للمستلم إشعار. أرسلها له على واتساب حتى يعرف ويستلمها بسرعة.", "They've been notified. Send it on WhatsApp so they know and claim it quickly.")}</p>
          </div>
          <GiftCard design={done.design} chip={done.label.startsWith("رصيد") ? money(done.amount) : done.label} message={done.message} />
          <div className="small muted row" style={{ justifyContent: "center", gap: 6 }}>{L("إلى", "To")} <span className="ltr num">{done.phone}</span></div>
          <WhatsAppButton href={giftWhatsApp({ phone: done.phone, label: done.label, message: done.message, from: me.data?.name, design: done.design })} label={L("أرسلها على واتساب", "Send on WhatsApp")} />
          <Button block onClick={() => { setDone(null); onSent(); }}>{L("تم", "Done")}</Button>
        </div>}
      </Sheet>
    </div>
  );
}
