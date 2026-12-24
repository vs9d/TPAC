import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Check, CheckCheck, Send, X } from "lucide-react";
import type { Api } from "./api";
import { date, L, time } from "./i18n";
import { useSocketEvent, type SocketHandle } from "./socket";
import { ErrorBox, Skeleton, useToast } from "./ui";

export type SupportMessage = { id: string; user_id: string; sender_type: "customer" | "admin"; kind: "text" | "photo"; body: string | null;
  order_id: string | null; order_no: string | null; url: string | null; created_at: string; read_at: string | null; admin_name?: string | null };

/**
 * The conversation between a customer and the mrcar team, used by the customer app (side "customer") and the control
 * panel (side "admin"). Socket events only say "something changed"; the messages are always fetched from the server.
 */
export function SupportThread<T extends { items: SupportMessage[] }>({ api, sock, path, side, userId, about, onAboutUsed, welcome, quick, closed, onData, orderLink }: {
  api: Api; sock: SocketHandle; path: string; side: "customer" | "admin"; userId?: string;
  about?: { id: string; no: string } | null; onAboutUsed?: () => void; welcome?: ReactNode; quick?: string[]; closed?: ReactNode;
  onData?: (d: T) => void; orderLink?: (m: SupportMessage) => ReactNode;
}) {
  const toast = useToast();
  const [items, setItems] = useState<SupportMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const cb = useRef(onData); cb.current = onData;
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const d = await api.get<T>(path);
      if (mine !== turn.current) return; // a newer request is on its way
      setItems(d.items); setError(null); cb.current?.(d);
      // Only a conversation someone is looking at counts as read.
      if (document.visibilityState === "visible" && d.items.some((m) => m.sender_type !== side && !m.read_at)) void api.post(`${path}/read`).catch(() => {});
    } catch (e: any) { if (mine === turn.current) setError(e.message); }
  }, [api, path, side]);
  useEffect(() => {
    void load();
    const back = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);
  useSocketEvent(sock, "connect", () => void load());
  useSocketEvent(sock, "support:message", () => { if (side === "customer") void load(); });
  useSocketEvent(sock, "support:read", () => { if (side === "customer") void load(); });
  useSocketEvent(sock, "support:update", (e: any) => { if (side === "admin" && e?.user_id === userId) void load(); });
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [items?.length]);
  useEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 130)}px`; } }, [text]);

  const add = (m: SupportMessage) => setItems((xs) => (xs?.some((x) => x.id === m.id) ? xs : [...(xs ?? []), m]));
  const send = async (body: string) => {
    if (!body || busy) return;
    setBusy(true);
    try { add(await api.post<SupportMessage>(path, { body, orderId: about?.id })); setText(""); onAboutUsed?.(); }
    catch (e: any) { toast.error(e?.message ?? L("تعذّر الإرسال", "Couldn't send")); }
    finally { setBusy(false); }
  };
  const sendPhoto = async (f?: File) => {
    if (!f) return;
    const fd = new FormData();
    if (about) fd.append("orderId", about.id);
    fd.append("file", f);
    setBusy(true);
    try { add(await api.upload<SupportMessage>(`${path}/photo`, fd)); onAboutUsed?.(); }
    catch (e: any) { toast.error(e?.message ?? L("تعذّر إرسال الصورة", "Couldn't send the photo")); }
    finally { setBusy(false); if (file.current) file.current.value = ""; }
  };

  if (error && !items) return <div className="support-thread"><ErrorBox message={error} onRetry={load} /></div>;
  let day = "";
  return (
    <div className="support-thread">
      <div className="support-list" ref={list}>
        {welcome}
        {!items ? <><Skeleton h={44} w={200} /><Skeleton h={44} w={160} style={{ alignSelf: "flex-end" }} /></> : items.map((m) => {
          const mine = m.sender_type === side, d = date(m.created_at), first = d !== day;
          day = d;
          return [
            first && <div key={`d${m.id}`} className="support-day xs muted">{d}</div>,
            <div key={m.id} className={`bubble ${mine ? "mine" : "theirs"} k-${m.kind}`}>
              {m.order_no && (orderLink?.(m) ?? <div className="support-about xs">{L("بخصوص الطلب", "About order")} <bdi>{m.order_no}</bdi></div>)}
              {m.kind === "photo" && (m.url ? <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt={L("صورة", "Photo")} onLoad={() => list.current?.scrollTo({ top: list.current.scrollHeight })} /></a>
                : <span className="xs muted">{L("📷 صورة انحذفت بعد انتهاء مدة الحفظ", "📷 Photo removed after the retention period")}</span>)}
              {m.body && <div className="chat-text" style={m.kind === "photo" ? { padding: "0 6px" } : undefined}>{m.body}</div>}
              <div className="chat-meta xs">
                {side === "admin" && mine && m.admin_name && <span style={{ marginInlineEnd: "auto" }}>{m.admin_name}</span>}
                {time(m.created_at)}{mine && (m.read_at ? <CheckCheck size={13} aria-label={L("مقروءة", "Read")} /> : <Check size={13} aria-label={L("أُرسلت", "Sent")} />)}
              </div>
            </div>,
          ];
        })}
      </div>
      {closed ?? (
        <div className="support-write">
          {!!quick?.length && items && (side === "admin" || !items.length) && !text && <div className="chat-quick">{quick.map((t) => <button key={t} className="chip" onClick={() => { setText(side === "admin" ? t : `${t}: `); box.current?.focus(); }}>{t}</button>)}</div>}
          {about && <div className="support-for small"><span className="grow">{L("بخصوص الطلب", "About order")} <bdi className="bold">{about.no}</bdi></span>
            <button className="btn ghost icon sm" onClick={onAboutUsed} aria-label={L("إزالة", "Remove")}><X size={15} /></button></div>}
          <form className="chat-input" onSubmit={(e) => { e.preventDefault(); void send(text.trim()); }}>
            <button type="button" className="btn ghost icon" disabled={busy} onClick={() => file.current?.click()} aria-label={L("صورة", "Photo")}><Camera size={20} /></button>
            <textarea ref={box} className="input" rows={1} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={L("اكتب رسالتك…", "Write a message…")}
              onKeyDown={(e) => { if (side === "admin" && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text.trim()); } }} />
            <button type="submit" className="btn primary icon" disabled={busy || !text.trim()} aria-label={L("إرسال", "Send")}><Send size={18} className="flip-rtl" /></button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void sendPhoto(e.target.files?.[0])} />
          </form>
        </div>
      )}
    </div>
  );
}

/** How many messages are waiting for this side, kept fresh over the socket. */
export function useSupportUnread(api: Api, sock: SocketHandle, path: string | null) {
  const [n, setN] = useState(0);
  const load = useCallback(() => { if (path) api.get<{ unread: number }>(path).then((r) => setN(r?.unread ?? 0)).catch(() => {}); else setN(0); }, [api, path]);
  useEffect(load, [load]);
  useSocketEvent(sock, "connect", load);
  useSocketEvent(sock, "support:message", load);
  useSocketEvent(sock, "support:update", load);
  return n;
}
