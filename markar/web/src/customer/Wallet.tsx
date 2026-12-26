import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, CreditCard, Plus, Wallet as WalletIcon } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { dateTime, L, money, num, pick } from "../shared/i18n";
import { useSocketEvent } from "../shared/socket";
import { ledgerKind } from "../shared/status";
import { Button, Empty, ErrorBox, Field, Sheet, Skeleton, SkeletonCards, useToast } from "../shared/ui";
import { api, sock, useData } from "./ctx";

const QUICK = [10000, 25000, 50000, 100000];

export function Wallet() {
  const { data, loading, error, reload } = useLoad<{ balance: number; entries: any[] }>(api, "/customer/wallet");
  const [params, setParams] = useSearchParams();
  const [topup, setTopup] = useState(params.get("topup") === "1");
  useSocketEvent(sock, "wallet:update", () => void reload());

  return (
    <>
      <div className="topbar"><h1>{L("المحفظة", "Wallet")}</h1></div>
      <main className="app-main">
        <div className="card ink pad-lg">
          <div className="row"><WalletIcon size={18} color="var(--aqua-400)" /><span className="muted small">{L("الرصيد المتاح", "Available balance")}</span></div>
          <div style={{ fontSize: 34, fontWeight: 700, marginTop: 8 }} className="num">{data ? money(data.balance) : <Skeleton h={36} w={180} style={{ opacity: .2 }} />}</div>
          <Button variant="primary" style={{ marginTop: 16 }} icon={<Plus size={18} />} onClick={() => setTopup(true)}>{L("شحن الرصيد", "Top up")}</Button>
        </div>

        <div className="section-title"><h2>{L("سجل المعاملات", "Transactions")}</h2></div>
        {error ? <ErrorBox message={error} onRetry={reload} /> : loading && !data ? <SkeletonCards n={4} h={60} /> : !data?.entries.length ? (
          <Empty icon={<WalletIcon size={26} />} title={L("لا توجد معاملات بعد", "No transactions yet")} text={L("اشحن محفظتك لتدفع بضغطة واحدة", "Top up to pay in one tap")} />
        ) : (
          <div className="card" style={{ padding: "4px 16px" }}>
            <div className="list">
              {data.entries.map((e) => (
                <div key={e.id} className="list-row">
                  <div className={`icon-tile ${e.amount > 0 ? "success" : ""}`}>{e.amount > 0 ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</div>
                  <div className="grow">
                    <div className="bold small">{ledgerKind(e.kind)}{e.order_no ? <span className="faint num">{" • "}<bdi>{e.order_no}</bdi></span> : null}</div>
                    <div className="xs muted">{e.description || e.reason}</div>
                    <div className="xs faint">{dateTime(e.created_at)}</div>
                  </div>
                  <div style={{ textAlign: "end" }}>
                    <div className="bold num" style={{ color: e.amount > 0 ? "var(--success)" : undefined }}>{e.amount > 0 ? "+" : "−"}{num(Math.abs(e.amount))}</div>
                    <div className="xs faint num">{num(e.balance_after)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
      <TopupSheet open={topup} onClose={() => { setTopup(false); if (params.has("topup")) setParams({}, { replace: true }); }} />
    </>
  );
}

function TopupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { config } = useData();
  const toast = useToast();
  const [amount, setAmount] = useState(25000);
  const [gateway, setGateway] = useState("");
  const [busy, setBusy] = useState(false);
  const gws = config?.gateways ?? [];
  useEffect(() => { if (!gateway && gws[0]) setGateway(gws[0].key); }, [gws.length]);
  const min = config?.wallet.min_topup ?? 5000, max = config?.wallet.max_topup ?? 1000000;
  const valid = Number.isInteger(amount) && amount >= min && amount <= max;

  return (
    <Sheet open={open} onClose={onClose} title={L("شحن المحفظة", "Top up wallet")}>
      {!config?.payment.gateway || gws.length === 0 ? (
        <Empty icon={<CreditCard size={26} />} title={L("الدفع الإلكتروني غير متاح حالياً", "Online payment is unavailable right now")}
          text={L("يمكنك الدفع نقداً للكابتن عند الطلب.", "You can pay the captain in cash.")} />
      ) : (
        <div className="stack">
          <div className="grid-2">
            {QUICK.filter((a) => a >= min && a <= max).map((a) => (
              <button key={a} className={`tile ${amount === a ? "on" : ""}`} onClick={() => setAmount(a)}><b className="num">{money(a)}</b></button>
            ))}
          </div>
          <Field label={L("مبلغ آخر", "Other amount")} hint={L(`من ${num(min)} إلى ${num(max)} د.ع`, `${num(min)}–${num(max)} IQD`)}>
            <input className="input ltr num" inputMode="numeric" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "")))} />
          </Field>
          {gws.length > 1 && (
            <Field label={L("بوابة الدفع", "Payment gateway")}>
              <div className="stack-sm">{gws.map((g) => (
                <button key={g.key} className={`tile ${gateway === g.key ? "on" : ""}`} style={{ width: "100%" }} onClick={() => setGateway(g.key)}>
                  <CreditCard size={18} /> <span className="grow" style={{ textAlign: "start" }}>{pick(g, "name")}</span><span className="tick" />
                </button>))}</div>
            </Field>
          )}
          <p className="xs muted">{L("يُضاف الرصيد فقط بعد تأكيد بوابة الدفع للعملية.", "Balance is added only after the gateway confirms the payment.")}</p>
          <Button variant="primary" size="lg" block loading={busy} disabled={!valid} onClick={async () => {
            setBusy(true);
            try { const r = await api.post("/customer/wallet/topup", { amount, gateway: gateway || gws[0]?.key }); location.href = r.checkoutUrl; }
            catch (e: any) { toast.error(e.message); setBusy(false); }
          }}>{L(`ادفع ${money(amount)}`, `Pay ${money(amount)}`)}</Button>
        </div>
      )}
    </Sheet>
  );
}
