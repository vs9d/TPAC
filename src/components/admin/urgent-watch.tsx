"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Zap, X, BellOff, Bell, Clock } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { ageText, type UrgentOrder, type UrgentSettings } from "@/lib/urgent";
import { cn } from "@/lib/format";

const K = { seen: "tpac:urgent-seen", last: "tpac:urgent-last", snooze: "tpac:urgent-snooze", mute: "tpac:urgent-mute" };
// every 10 minutes, and only while the tab is open in front (each check is a server request);
// a new express order already reaches the phones at once when it is placed
const POLL_MS = 600_000;

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Two short tones — loud enough to notice, short enough not to annoy. */
function chime() {
  try {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const ctx = new C();
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = [880, 1175, 1568][i]!;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.22);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch { /* no audio */ }
}

/**
 * Keeps express-delivery orders in view on every admin page: a red button with the count, a list,
 * and a reminder (sound, vibration, notification when the tab is in the background) every few minutes
 * while they're open. A new express order alerts at once. Can be paused for an hour.
 */
export function UrgentWatch({ initial }: { initial: number }) {
  const { locale, dict } = useI18n();
  const ar = locale === "ar";
  const t = (a: string, e: string) => (ar ? a : e);
  const reduce = useReducedMotion();
  const [orders, setOrders] = useState<UrgentOrder[] | null>(null);
  const [settings, setSettings] = useState<UrgentSettings | null>(null);
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const [muted, setMuted] = useState(false);
  const [snoozed, setSnoozed] = useState(0);
  const [, tick] = useState(0);

  useEffect(() => {
    setMuted(read(K.mute) === "1");
    setSnoozed(Number(read(K.snooze) ?? 0));
  }, []);

  const alertNow = useCallback((list: UrgentOrder[], fresh: UrgentOrder[]) => {
    write(K.last, String(Date.now()));
    setOpen(true);
    setRing(true);
    setTimeout(() => setRing(false), 2400);
    if (read(K.mute) !== "1") chime();
    navigator.vibrate?.([220, 120, 220]);
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      const title = fresh.length
        ? t(`⚡ طلب مستعجل جديد ${fresh[0]!.order_number}`, `⚡ New express order ${fresh[0]!.order_number}`)
        : t(`⚡ عندك ${list.length} طلبات مستعجلة`, `⚡ ${list.length} express orders waiting`);
      navigator.serviceWorker?.getRegistration("/").then((reg) => reg?.showNotification(title, {
        body: list.slice(0, 3).map((o) => `${o.order_number} · ${o.customer_name}`).join("\n"),
        tag: "urgent-orders-tab", icon: "/brand/icon-192.png", badge: "/brand/icon-96.png", data: { url: `/${locale}/admin/orders?urgent=1` },
      })).catch(() => undefined);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  const check = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/urgent", { cache: "no-store" });
      if (!res.ok) return;
      const { orders: list, settings: s } = (await res.json()) as { orders: UrgentOrder[]; settings: UrgentSettings };
      setOrders(list);
      setSettings(s);
      const seen = new Set<string>(JSON.parse(read(K.seen) ?? "[]") as string[]);
      const fresh = list.filter((o) => !seen.has(o.id));
      write(K.seen, JSON.stringify(list.map((o) => o.id)));
      if (!list.length || !s.enabled) return;
      const now = Date.now();
      const snoozeUntil = Number(read(K.snooze) ?? 0);
      const last = Number(read(K.last) ?? 0);
      if (fresh.length) alertNow(list, fresh); // a new one always alerts, even when paused
      else if (now >= snoozeUntil && now - last >= s.every_minutes * 60000) alertNow(list, []);
    } catch { /* offline */ }
  }, [alertNow]);

  useEffect(() => {
    void check();
    const id = setInterval(() => { if (!document.hidden) void check(); tick((n) => n + 1); }, POLL_MS);
    const onVis = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [check]);

  const count = orders?.length ?? initial;
  // "⚡3 · TPAC Admin" in the tab
  useEffect(() => {
    const clean = document.title.replace(/^⚡\d+ · /, "");
    document.title = count > 0 ? `⚡${count} · ${clean}` : clean;
  });

  if (count === 0) return null;
  const paused = snoozed > Date.now();
  const nf = new Intl.NumberFormat(ar ? "ar-IQ" : "en-US");
  const every = settings?.every_minutes ?? 240;

  return (
    <div className="no-print fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] end-4 z-30 flex flex-col items-end gap-3 lg:bottom-6 lg:end-6" data-urgent-watch>
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog" aria-label={t("الطلبات المستعجلة", "Express orders")}
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-[24px] border border-danger/25 bg-paper shadow-[0_24px_60px_-20px_rgba(12,18,16,.45)]"
          >
            <div className="flex items-start justify-between gap-3 bg-danger px-4 py-3 text-white">
              <div>
                <p className="flex items-center gap-1.5 text-base font-bold"><Zap className="size-4 fill-current" />{t(`طلبات مستعجلة (${nf.format(count)})`, `Express orders (${count})`)}</p>
                <p className="text-xs text-white/80">{t("توصيل سريع ولسه ما طلعت — الأقدم فوك", "Express delivery, not shipped yet — oldest first")}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("إغلاق", "Close")} className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"><X className="size-4" /></button>
            </div>
            <ul className="max-h-[min(22rem,50dvh)] divide-y divide-line/70 overflow-y-auto">
              {(orders ?? []).slice(0, 8).map((o) => (
                <li key={o.id}>
                  <Link href={`/${locale}/admin/orders/${o.id}`} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 hover:bg-bone/70">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{o.customer_name}</p>
                      <p className="truncate text-xs text-mute"><span dir="ltr">{o.order_number}</span> · {dict.status[o.status as keyof typeof dict.status] ?? o.status}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-bold text-danger"><Clock className="size-3" />{ageText(o.created_at, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="space-y-2 border-t border-line/70 p-3">
              <p className="px-1 text-[11px] text-mute">
                {settings && !settings.enabled
                  ? t("التذكير مطفّي من الإعدادات", "Reminders are off in settings")
                  : paused
                    ? t(`التذكير موقّف لحد ${new Date(snoozed).toLocaleTimeString(ar ? "ar-IQ" : "en-GB", { hour: "2-digit", minute: "2-digit" })}`, `Paused until ${new Date(snoozed).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`)
                    : (every >= 60
                      ? t(`يذكّرك كل ${every === 60 ? "ساعة" : every === 120 ? "ساعتين" : `${nf.format(every / 60)} ساعات`} لحد ما تطلع للتوصيل`, `Reminds you every ${every / 60} h until they ship`)
                      : t(`يذكّرك كل ${nf.format(every)} دقيقة لحد ما تطلع للتوصيل`, `Reminds you every ${every} min until they ship`))}
              </p>
              <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                <Link href={`/${locale}/admin/orders?urgent=1`} onClick={() => setOpen(false)} className="btn btn-primary h-11 text-sm">{t("كل المستعجلة", "All express")}</Link>
                <button type="button" className="btn btn-outline h-11 px-3 text-xs" onClick={() => {
                  const until = paused ? 0 : Date.now() + 3600000;
                  write(K.snooze, String(until)); setSnoozed(until);
                }}>{paused ? t("رجّع التذكير", "Resume") : t("أجّل ساعة", "Pause 1h")}</button>
                <button type="button" className="btn btn-outline h-11 w-11 px-0" aria-pressed={muted} aria-label={muted ? t("شغّل الصوت", "Sound on") : t("اكتم الصوت", "Mute")}
                  onClick={() => { const m = !muted; write(K.mute, m ? "1" : "0"); setMuted(m); if (!m) chime(); }}>
                  {muted ? <BellOff className="size-4" /> : <Bell className="size-4" />}
                </button>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className={cn("relative inline-flex h-12 items-center gap-2 rounded-full bg-danger ps-3 pe-4 text-sm font-bold text-white shadow-[0_14px_30px_-10px_rgba(192,57,43,.7)] transition-transform hover:scale-[1.03]", ring && !reduce && "animate-[urgent-shake_.6s_ease-in-out_3]")}>
        {!reduce && <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-danger/40" aria-hidden />}
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-white/20"><Zap className="size-4 fill-current" /></span>
        {t(`${nf.format(count)} مستعجلة`, `${count} express`)}
      </button>
    </div>
  );
}
