import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, Camera, Check, CheckCheck, Flag, MapPin, MessageCircle, Send } from "lucide-react";
import type { Api } from "./api";
import { L, time } from "./i18n";
import { useSocketEvent, type SocketHandle } from "./socket";
import { Sheet, useToast } from "./ui";

export type ChatMessage = {
  id: string; order_id: string; sender_type: "customer" | "captain"; kind: "text" | "quick" | "location" | "photo";
  body: string | null; lat: number | null; lng: number | null; url: string | null; created_at: string; read_at: string | null;
  reported?: boolean;
};
type Blocked = "me" | "them" | null;
const REASONS: [string, string, string][] = [
  ["abuse", "إساءة أو تهديد", "Abuse or threats"], ["inappropriate", "محتوى غير لائق", "Inappropriate content"],
  ["spam", "رسائل مزعجة", "Spam"], ["other", "سبب آخر", "Something else"],
];
type Side = "customer" | "captain";

const QUICK: Record<Side, [string, string][]> = {
  captain: [["أنا بالطريق إليك", "I'm on my way"], ["وصلت، أنا قرب السيارة", "I've arrived, I'm by the car"], ["بدأت الغسيل", "I've started washing"], ["أتأخر دقائق، اعذرني", "Running a few minutes late, sorry"], ["وين مكان السيارة بالضبط؟", "Where exactly is the car?"]],
  customer: [["تمام، شكراً", "Great, thanks"], ["السيارة بالموقف", "The car is in the parking lot"], ["المفتاح عند الحارس", "The key is with the guard"], ["اتصل بي من توصل", "Call me when you arrive"], ["أتأخر دقائق", "I'll be a few minutes late"]],
};

const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/**
 * Chat with the other person on an order: a button (with an unread count) that opens the conversation in a sheet.
 * Messages arrive over the socket; opening the sheet marks the other side's messages as read.
 */
export function OrderChat({ api, sock, base, orderId, side, peer, autoOpen }: {
  api: Api; sock: SocketHandle; base: "/customer" | "/captain"; orderId: string; side: Side; peer: string; autoOpen?: boolean;
}) {
  const toast = useToast();
  const [items, setItems] = useState<ChatMessage[]>([]);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState<Blocked>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [show, setShow] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const path = `${base}/orders/${orderId}/messages`;

  const load = useCallback(async () => {
    try {
      const r = await api.get<{ open: boolean; blocked: Blocked; items: ChatMessage[] }>(path);
      setItems(r.items); setOpen(r.open); setBlocked(r.blocked ?? null);
    } catch { /* the order screen shows its own errors */ }
  }, [api, path]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (autoOpen) setShow(true); }, [autoOpen]);
  // The conversation opens and closes with the job; refresh when the socket reconnects or the order changes.
  useSocketEvent(sock, "connect", () => void load());
  useSocketEvent(sock, "order:update", (o: any) => { if (o?.id === orderId) void load(); });

  const markRead = useCallback(() => { void api.post(`${path}/read`).catch(() => {}); }, [api, path]);
  useSocketEvent(sock, "order:message", (m: ChatMessage) => {
    if (m.order_id !== orderId || (blocked === "me" && m.sender_type !== side)) return;
    setItems((xs) => (xs.some((x) => x.id === m.id) ? xs : [...xs, m]));
    if (show && m.sender_type !== side) markRead();
  });
  useSocketEvent(sock, "order:messages-read", (e: { order_id: string; by: Side }) => {
    if (e.order_id !== orderId || e.by === side) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((x) => (x.sender_type === side && !x.read_at ? { ...x, read_at: now } : x)));
  });

  const unread = items.filter((m) => m.sender_type !== side && !m.read_at).length;
  useEffect(() => {
    if (!show) return;
    if (unread) {
      markRead();
      setItems((xs) => xs.map((x) => (x.sender_type !== side && !x.read_at ? { ...x, read_at: new Date().toISOString() } : x)));
    }
  }, [show, unread, side, markRead]);
  useEffect(() => { if (show) list.current?.scrollTo({ top: list.current.scrollHeight }); }, [show, items.length]);

  const add = (m: ChatMessage) => setItems((xs) => (xs.some((x) => x.id === m.id) ? xs : [...xs, m]));
  const send = async (body: object) => {
    setBusy(true);
    try { add(await api.post<ChatMessage>(path, body)); return true; }
    catch (e: any) {
      toast.error(e?.message ?? L("تعذّر الإرسال", "Couldn't send"));
      if (e?.code === "chat_closed") setOpen(false);
      if (e?.code === "chat_blocked") void load();
      return false;
    }
    finally { setBusy(false); }
  };
  const sendText = async () => { const t = text.trim(); if (t && (await send({ kind: "text", body: t }))) setText(""); };
  const sendLocation = () => {
    if (!navigator.geolocation) return toast.error(L("الموقع غير متاح على هذا الجهاز", "Location isn't available on this device"));
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { void send({ kind: "location", lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => { setBusy(false); toast.error(L("فعّل صلاحية الموقع لمشاركته", "Allow location access to share it")); },
      { enableHighAccuracy: true, timeout: 12000 });
  };
  const sendPhoto = async (f: File | undefined) => {
    if (!f) return;
    const fd = new FormData(); fd.append("file", f);
    setBusy(true);
    try { add(await api.upload<ChatMessage>(`${path}/photo`, fd)); }
    catch (e: any) { toast.error(e?.message ?? L("تعذّر إرسال الصورة", "Couldn't send the photo")); }
    finally { setBusy(false); if (file.current) file.current.value = ""; }
  };

  const report = async (m: ChatMessage, reason: string) => {
    setReporting(null);
    try {
      await api.post(`${path}/${m.id}/report`, { reason });
      setItems((xs) => xs.map((x) => (x.id === m.id ? { ...x, reported: true } : x)));
      toast.success(L("وصل بلاغك لفريق مركار، شكراً لك", "Thanks — your report was sent to the mrcar team"));
    } catch (e: any) { toast.error(e?.message ?? L("تعذّر إرسال البلاغ", "Couldn't send the report")); }
  };
  const block = async (on: boolean) => {
    setConfirmBlock(false);
    try {
      await (on ? api.post(`${path}/block`) : api.req("DELETE", `${path}/block`));
      await load();
      toast.success(on ? L("تم الحظر، لن تصلك رسائله", "Blocked — you won't get their messages") : L("أُلغي الحظر", "Unblocked"));
    } catch (e: any) { toast.error(e?.message ?? L("تعذّر تنفيذ الطلب", "Something went wrong")); }
  };
  const canSend = open && !blocked;

  if (!open && !items.length) return null;
  return (
    <>
      <button className="btn secondary icon chat-btn" onClick={() => setShow(true)} aria-label={L("الرسائل", "Messages")}>
        <MessageCircle size={18} />
        {unread > 0 && <span className="chat-count num">{unread}</span>}
      </button>
      <Sheet open={show} onClose={() => setShow(false)} title={<span>{peer}<span className="xs muted chat-sub">{open ? L("المحادثة متاحة أثناء الطلب", "Available during the order") : L("انتهت المحادثة بانتهاء الطلب", "Closed: the order has ended")}</span></span>}>
        <div className="chat-tools">
          {blocked === "me"
            ? <button className="btn ghost sm" onClick={() => void block(false)}><Ban size={15} /> {L("إلغاء الحظر", "Unblock")}</button>
            : <button className="btn ghost sm danger-text" onClick={() => setConfirmBlock(true)}><Ban size={15} /> {L("حظر", "Block")}</button>}
        </div>
        {confirmBlock && (
          <div className="chat-panel">
            <div className="small">{L(`حظر ${peer}؟ ما راح يكدر يراسلك، وما راح تشوف رسائله. فريق مركار يُبلَّغ بالحظر.`, `Block ${peer}? They won't be able to message you and you won't see their messages. The mrcar team is told.`)}</div>
            <div className="chat-panel-actions">
              <button className="btn danger sm" onClick={() => void block(true)}>{L("حظر", "Block")}</button>
              <button className="btn ghost sm" onClick={() => setConfirmBlock(false)}>{L("إلغاء", "Cancel")}</button>
            </div>
          </div>
        )}
        {reporting && (
          <div className="chat-panel">
            <div className="small">{L("ليش تبلّغ عن هالرسالة؟ يوصل البلاغ لفريق مركار.", "Why are you reporting this message? The mrcar team will review it.")}</div>
            <div className="chat-panel-actions wrap">
              {REASONS.map(([k, ar, en]) => <button key={k} className="chip" onClick={() => void report(reporting, k)}>{L(ar, en)}</button>)}
              <button className="btn ghost sm" onClick={() => setReporting(null)}>{L("إلغاء", "Cancel")}</button>
            </div>
          </div>
        )}
        <div className="chat-list" ref={list}>
          {!items.length && !blocked && <div className="chat-empty muted small">{L("ابدأ المحادثة برسالة أو اختر ردّاً سريعاً", "Start with a message or pick a quick reply")}</div>}
          {items.map((m) => {
            const mine = m.sender_type === side;
            return (
              <div key={m.id} className={`bubble ${mine ? "mine" : "theirs"} k-${m.kind}`}>
                {m.kind === "photo" && m.url && <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={L("صورة", "Photo")} /></a>}
                {m.kind === "photo" && !m.url && <span className="xs muted">{L("📷 صورة انحذفت بعد انتهاء مدة الحفظ", "📷 Photo removed after the retention period")}</span>}
                {m.kind === "location" && m.lat != null && m.lng != null && (
                  <a className="chat-loc" href={mapsUrl(m.lat, m.lng)} target="_blank" rel="noreferrer"><MapPin size={16} /> {mine ? L("أرسلت موقعك", "You shared your location") : L("الموقع — افتح بالخريطة", "Location — open in maps")}</a>
                )}
                {(m.kind === "text" || m.kind === "quick") && <div className="chat-text">{m.body}</div>}
                <div className="chat-meta xs">
                  {!mine && (m.reported
                    ? <span className="chat-reported">{L("تم الإبلاغ", "Reported")}</span>
                    : <button className="chat-flag" onClick={() => setReporting(m)} aria-label={L("الإبلاغ عن الرسالة", "Report message")}><Flag size={12} /></button>)}
                  {time(m.created_at)}{mine && (m.read_at ? <CheckCheck size={13} aria-label={L("مقروءة", "Read")} /> : <Check size={13} aria-label={L("أُرسلت", "Sent")} />)}
                </div>
              </div>
            );
          })}
        </div>
        {open && blocked && (
          <div className="chat-blocked small muted">{blocked === "me" ? L("حظرت هذا الشخص، فالمراسلة متوقفة.", "You blocked this person, so messaging is off.") : L("المراسلة غير متاحة. تكدر تتواصل ويا الدعم إذا تحتاج مساعدة.", "Messaging isn't available. Contact support if you need help.")}</div>
        )}
        {canSend && (
          <>
            <div className="chat-quick">
              {QUICK[side].map(([ar, en]) => <button key={ar} className="chip" disabled={busy} onClick={() => void send({ kind: "quick", body: L(ar, en) })}>{L(ar, en)}</button>)}
            </div>
            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); void sendText(); }}>
              <button type="button" className="btn ghost icon" disabled={busy} onClick={() => file.current?.click()} aria-label={L("صورة", "Photo")}><Camera size={19} /></button>
              <button type="button" className="btn ghost icon" disabled={busy} onClick={sendLocation} aria-label={L("موقعي", "My location")}><MapPin size={19} /></button>
              <input className="input" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={L("اكتب رسالة…", "Write a message…")} />
              <button type="submit" className="btn primary icon" disabled={busy || !text.trim()} aria-label={L("إرسال", "Send")}><Send size={18} className="flip-rtl" /></button>
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void sendPhoto(e.target.files?.[0])} />
            </form>
          </>
        )}
      </Sheet>
    </>
  );
}
