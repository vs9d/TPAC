import { useEffect, useState } from "react";
import { Search, Sparkles, Star } from "lucide-react";
import { useLoad } from "../shared/hooks";
import { ago, km, L, num } from "../shared/i18n";
import { slotLabel } from "../shared/when";
import { Badge, Button, ErrorBox, Sheet, SkeletonCards, useToast } from "../shared/ui";
import { api } from "./ctx";

/** Statuses in which staff may choose the captain (same list as the server's). */
export const ASSIGNABLE = ["scheduled", "searching", "no_captain", "accepted", "en_route"];

const WARN: Record<string, [string, string]> = {
  offline: ["غير متصل، يوصله إشعار على موبايله", "Offline: he gets a phone notification"],
  zone: ["خارج منطقته", "Outside his zone"], shift: ["خارج دوامه", "Off shift"],
  booking: ["عنده موعد قريب", "Has an appointment soon"], debt: ["واصل حد دين الكاش", "At his cash-debt limit"],
  declined: ["رفض هذا الطلب", "Declined this order"], expired: ["ما رد على هذا الطلب", "Didn't answer this order"],
};
const REASONS = (): string[] => [L("الكابتن تأخر", "Captain is late"), L("عطل بسيارته", "His car broke down"), L("طلب الزبون", "Customer asked"), L("كابتن أقرب", "A closer captain")];

/** «توجيه لكابتن»: staff pick the captain themselves, or send the order back to automatic dispatch. */
export function AssignSheet({ orderId, onClose, onDone }: { orderId: string | null; onClose: () => void; onDone: () => void }) {
  const { data, error, reload } = useLoad<any>(api, orderId ? `/admin/orders/${orderId}/captains` : null, [orderId]);
  const [picked, setPicked] = useState<string | null>(null); // captain id, or "auto"
  const [reason, setReason] = useState("");
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { setPicked(null); setReason(""); setFind(""); if (orderId) void reload(); }, [orderId]);
  const d = data?.order?.id === orderId ? data : null; // never the previous order's list
  const o = d?.order;
  const booked = o?.status === "scheduled";
  const list = (d?.captains ?? []).filter((c: any) => !find.trim() || c.name.includes(find.trim()) || (c.phone ?? "").includes(find.trim()));
  const cap = d?.captains.find((c: any) => c.id === picked);

  const go = async () => {
    setBusy(true);
    try {
      await api.post(`/admin/orders/${orderId}/reassign`, { captainId: picked === "auto" ? null : picked, reason });
      toast.success(picked === "auto" ? (booked ? L("انختار كابتن فارغ", "A free captain was chosen") : L("نبحث عن كابتن", "Searching for a captain")) : L(`توجّه الطلب للكابتن ${cap?.name}`, `Sent to ${cap?.name}`));
      onDone();
    } catch (e: any) { toast.error(e.message); void reload(); } finally { setBusy(false); }
  };
  const blockedText = (c: any) => c.blocked === "current" ? L("الكابتن الحالي", "Current captain")
    : c.blocked === "busy" ? L(`عنده طلب شغّال ${c.job_no}`, `On job ${c.job_no}`) : L(`محجوز بهذا الوقت ${c.booking_no}`, `Booked then: ${c.booking_no}`);

  return (
    <Sheet open={!!orderId} onClose={onClose} title={o?.captain_id ? L("تغيير الكابتن", "Change captain") : L("توجيه الطلب لكابتن", "Send to a captain")}>
      {error ? <ErrorBox message={error} onRetry={reload} /> : !d ? <SkeletonCards n={4} h={64} /> : !d.assignable ? <p className="small muted">{L("ما يمكن تغيير الكابتن بهذه المرحلة", "The captain can't be changed at this stage")}</p> : (
        <div className="stack">
          <div className="small muted"><b className="num">{o.order_no}</b>{booked ? ` • ${slotLabel(o.scheduled_at)}` : ""}{o.captain_name ? ` • ${L("هسه عند", "Now with")} ${o.captain_name}` : ""}</div>
          {d.captains.length > 6 && <div className="input-group"><span className="addon"><Search size={16} /></span>
            <input className="input" value={find} onChange={(e) => setFind(e.target.value)} placeholder={L("ابحث باسم الكابتن أو رقمه", "Captain name or phone")} /></div>}
          <div className="stack-sm" style={{ maxHeight: o.captain_id ? "34vh" : "44vh", overflowY: "auto", padding: 3 }}>
            {list.map((c: any) => (
              <button key={c.id} className={`tile ${picked === c.id ? "on" : ""}`} disabled={!!c.blocked} style={{ opacity: c.blocked ? .55 : 1 }} onClick={() => setPicked(c.id)}>
                <span className="row" style={{ gap: 10 }}>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="row wrap" style={{ gap: 6 }}><b>{c.name}</b>
                      {c.blocked ? <Badge>{blockedText(c)}</Badge> : c.is_online ? <Badge tone="success">{c.job_no ? L("متصل، بطلب", "Online, on a job") : L("متصل وفارغ", "Online and free")}</Badge> : <Badge>{L("غير متصل", "Offline")}</Badge>}</span>
                    <span className="xs muted" style={{ display: "block", marginTop: 3 }}>
                      {!booked && c.distance_m != null && <>{km(c.distance_m)} • {L("آخر موقع", "last fix")} {ago(c.location_at)} • </>}
                      {Number(c.rating_avg) > 0 && <><Star size={11} style={{ verticalAlign: -1 }} /> <span className="num">{Number(c.rating_avg).toFixed(1)}</span> • </>}
                      {L(`${num(c.done_today)} غسلات اليوم`, `${num(c.done_today)} washes today`)}</span>
                    {!c.blocked && c.warn.length > 0 && <span className="xs" style={{ display: "block", marginTop: 3, color: "var(--warning)" }}>{c.warn.map((w: string) => L(WARN[w][0], WARN[w][1])).join(" • ")}</span>}
                  </span>
                  <span className="tick" />
                </span>
              </button>))}
            {!list.length && <div className="small muted">{find ? L("ماكو كابتن بهذا الاسم", "No captain matches") : L("ماكو كباتن مفعّلين", "No active captains")}</div>}
          </div>
          <button className={`tile ${picked === "auto" ? "on" : ""}`} onClick={() => setPicked("auto")}><span className="row" style={{ gap: 10 }}><Sparkles size={18} />
            <span className="grow"><b>{L("اختيار تلقائي", "Automatic")}</b><span className="xs muted" style={{ display: "block" }}>{booked ? L("كابتن ثاني فارغ بهذا الموعد", "Another captain free at that time") : L("يبحث النظام عن أقرب كابتن", "The system looks for the nearest captain")}</span></span><span className="tick" /></span></button>
          {o.captain_id && <div className="stack-sm">
            <div className="row wrap" style={{ gap: 6 }}>{REASONS().map((x) => <button key={x} className={`chip ${reason === x ? "on" : ""}`} onClick={() => setReason(reason === x ? "" : x)}>{x}</button>)}</div>
            <input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={L("سبب التغيير (اختياري)", "Reason (optional)")} />
          </div>}
          <div style={{ position: "sticky", bottom: 0, background: "var(--surface)", paddingTop: 6 }}><Button variant="primary" style={{ width: "100%" }} loading={busy} disabled={!picked} onClick={go}>
            {!picked ? L("اختار كابتن", "Pick a captain") : picked === "auto" ? L("اختيار تلقائي", "Choose automatically") : L(`وجّه الطلب للكابتن ${cap?.name}`, `Send to ${cap?.name}`)}</Button></div>
        </div>)}
    </Sheet>
  );
}
