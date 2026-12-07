import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Gift, Send } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { date, L, money, num, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { Badge, Button, Empty, ErrorBox, Field, Segmented, SkeletonCards, Tabs, useToast } from "../shared/ui";
import { api, sock, useData } from "./ctx";
import { Page } from "./Shell";

const GIFT_STATUS: Record<string, [string, string, string]> = {
  pending: ["بانتظار الاستلام", "Waiting to be claimed", "warning"], claimed: ["تم الاستلام", "Claimed", "success"],
  expired: ["منتهية", "Expired", ""], refunded: ["أعيدت للمحفظة", "Refunded", "info"], cancelled: ["ملغاة", "Cancelled", "danger"],
};
type Kind = "wash" | "package" | "subscription" | "balance";

export function Gifts() {
  const [tab, setTab] = useState<"send" | "received" | "sent">("send");
  const { data, loading, error, reload } = useLoad<{ sent: any[]; received: any[] }>(api, "/customer/gifts");
  useSocketEvent(sock, "notification", (n: any) => { if (n.kind === "gift") void reload(); });
  const pending = data?.received.filter((g) => g.status === "pending").length ?? 0;
  useEffect(() => { if (pending > 0) setTab("received"); }, [pending > 0]);

  return (
    <Page title={L("الهدايا", "Gifts")}>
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
  const nav = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return <Empty icon={<Gift size={26} />} title={received ? L("لم تصلك هدايا بعد", "No gifts received yet") : L("لم ترسل هدايا بعد", "You haven't sent any gifts")} />;
  return (
    <div className="stack-sm">
      {items.map((g) => {
        const st = GIFT_STATUS[g.status] ?? [g.status, g.status, ""];
        return (
          <div key={g.id} className={`card ${received && g.status === "pending" ? "ink" : ""}`}>
            <div className="row between"><div className="row"><Gift size={18} color="var(--aqua-500)" /><b>{g.label}</b></div><Badge tone={st[2]}>{L(st[0], st[1])}</Badge></div>
            <div className="small muted" style={{ marginTop: 6 }}>
              {received ? L(`من ${g.sender_name || "صديق"}`, `From ${g.sender_name || "a friend"}`) : <>{L("إلى", "To")} <span className="ltr num">{g.recipient_phone}</span></>}
              {" • "}{date(g.created_at)}{g.status === "pending" ? ` • ${L("صالحة حتى", "valid until")} ${date(g.expires_at)}` : ""}
            </div>
            {g.message && <div className="small" style={{ marginTop: 8, fontStyle: "italic" }}>«{g.message}»</div>}
            {received && g.status === "pending" && (
              <Button variant="primary" block style={{ marginTop: 12 }} loading={busy === g.id} onClick={async () => {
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

function SendGift({ onSent }: { onSent: () => void }) {
  const { catalog, config } = useData();
  const toast = useToast();
  const nav = useNavigate();
  const [kind, setKind] = useState<Kind>("wash");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const mains = catalog?.services.filter((s) => s.kind === "main") ?? [];
  const plans = catalog?.plans.filter((p) => p.is_giftable) ?? [];
  const [serviceId, setServiceId] = useState<number | undefined>();
  const [vehicleTypeId, setVehicleTypeId] = useState<number | undefined>();
  const [planId, setPlanId] = useState<number | undefined>();
  const [quantity, setQuantity] = useState(4);
  const [amount, setAmount] = useState(25000);
  const [price, setPrice] = useState<{ amount: number; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const me = useLoad<any>(api, "/customer/me");

  useEffect(() => { if (!serviceId && mains[0]) setServiceId(mains[0].id); if (!vehicleTypeId && catalog?.vehicleTypes[0]) setVehicleTypeId(catalog.vehicleTypes[0].id); if (!planId && plans[0]) setPlanId(plans[0].id); }, [catalog]);
  const body = { kind, serviceId, vehicleTypeId, planId, quantity, amount, message: message || null };
  useEffect(() => {
    const t = setTimeout(() => {
      api.post("/customer/gifts/price", body).then((r) => setPrice({ amount: r.amount })).catch((e) => setPrice({ amount: 0, error: e.message }));
    }, 250);
    return () => clearTimeout(t);
  }, [kind, serviceId, vehicleTypeId, planId, quantity, amount]);

  const balance = me.data?.wallet_balance ?? 0;
  const short = price && !price.error && price.amount > balance;

  return (
    <div className="stack">
      <div className="card aqua row"><Gift size={26} /><div className="small">{L("أهدِ غسلة أو اشتراكاً أو رصيداً لمن تحب. يصله إشعار ويستلمها بعد التحقق من رقمه.", "Gift a wash, plan or balance. They're notified and claim it after verifying their number.")}</div></div>
      <Segmented value={kind} onChange={setKind} options={[
        { value: "wash", label: L("غسلة", "Wash") }, { value: "package", label: L("باقة", "Package") },
        ...(plans.length ? [{ value: "subscription" as Kind, label: L("اشتراك", "Plan") }] : []), { value: "balance", label: L("رصيد", "Balance") }]} />

      {(kind === "wash" || kind === "package") && <>
        <Field label={L("نوع الغسيل", "Wash type")}>
          <div className="row wrap">{mains.map((s) => <button key={s.id} className={`chip ${serviceId === s.id ? "on" : ""}`} onClick={() => setServiceId(s.id)}>{pick(s, "name")}</button>)}</div>
        </Field>
        <Field label={L("نوع السيارة", "Vehicle type")}>
          <div className="row wrap">{catalog?.vehicleTypes.map((t) => <button key={t.id} className={`chip ${vehicleTypeId === t.id ? "on" : ""}`} onClick={() => setVehicleTypeId(t.id)}>{pick(t, "name")}</button>)}</div>
        </Field>
        {kind === "package" && <Field label={L("عدد الغسلات", "Number of washes")}>
          <div className="row wrap">{[2, 4, 6, 8, 10].map((n) => <button key={n} className={`chip ${quantity === n ? "on" : ""}`} onClick={() => setQuantity(n)}><span className="num">{n}</span></button>)}</div>
        </Field>}
      </>}
      {kind === "subscription" && <Field label={L("الباقة", "Plan")}>
        <div className="stack-sm">{plans.map((p) => (
          <button key={p.id} className={`tile ${planId === p.id ? "on" : ""}`} style={{ width: "100%" }} onClick={() => setPlanId(p.id)}>
            <span className="grow" style={{ textAlign: "start" }}><b>{pick(p, "name")}</b><div className="xs muted">{L(`${p.washes} غسلات • ${p.duration_days} يوم`, `${p.washes} washes • ${p.duration_days} days`)}</div></span>
            <b className="num">{money(p.price)}</b><span className="tick" />
          </button>))}</div>
      </Field>}
      {kind === "balance" && <Field label={L("المبلغ", "Amount")} hint={L(`الحد الأقصى ${num(config?.gifts?.max_balance_gift ?? 0)} د.ع`, `Max ${num(config?.gifts?.max_balance_gift ?? 0)} IQD`)}>
        <input className="input ltr num" inputMode="numeric" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} />
      </Field>}

      <Field label={L("رقم هاتف المستلم", "Recipient's phone")}>
        <div className="input-group"><span className="addon ltr">+964</span><input className="input ltr" inputMode="tel" placeholder="07XX XXX XXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
      </Field>
      <Field label={L("رسالة (اختياري)", "Message (optional)")}><textarea className="input" maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={L("كل عام وأنت بخير 💚", "Enjoy! 💚")} /></Field>

      <div className="card">
        <div className="price-row total" style={{ borderTop: 0, paddingTop: 0 }}><span>{L("قيمة الهدية", "Gift value")}</span><span className="num">{price?.error ? "—" : money(price?.amount)}</span></div>
        {price?.error && <div className="small" style={{ color: "var(--danger)" }}>{price.error}</div>}
        <div className="price-row"><span className="muted">{L("تُدفع من المحفظة — الرصيد", "Paid from wallet — balance")}</span><span className="num">{money(balance)}</span></div>
        {short && <div className="row" style={{ marginTop: 8 }}><span className="small grow" style={{ color: "var(--warning)" }}>{L("رصيدك غير كافٍ", "Insufficient balance")}</span>
          <Button size="sm" onClick={() => { sessionStorage.setItem("markar.afterTopup", "/gifts"); nav("/wallet?topup=1"); }}>{L("اشحن", "Top up")}</Button></div>}
      </div>
      <p className="xs muted">{L(`إن لم تُستلم الهدية خلال ${config?.gifts?.expiry_days ?? 30} يوماً تعود قيمتها لمحفظتك تلقائياً.`, `Unclaimed gifts return to your wallet after ${config?.gifts?.expiry_days ?? 30} days.`)}</p>
      <Button variant="primary" size="lg" block icon={<Send size={18} />} loading={busy} disabled={!phone || !price || !!price.error || !!short} onClick={async () => {
        setBusy(true);
        try { await api.post("/customer/gifts", { ...body, recipientPhone: phone }); toast.success(L("أُرسلت الهدية 🎁", "Gift sent 🎁")); setPhone(""); setMessage(""); void me.reload(); onSent(); }
        catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
      }}>{L("أرسل الهدية", "Send gift")}</Button>
    </div>
  );
}
