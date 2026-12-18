import nodemailer from "nodemailer";
import { config } from "../config.js";
import { one } from "../db/pool.js";
import { getSettings } from "../lib/settings.js";

/**
 * Staff alerts outside the control panel: every staff notification (new order, captain on the way, late
 * order, captain went offline, …) can also go to Telegram and/or email, as it happens. Which events go
 * where is set in «الإعدادات ← إشعارات الإدارة». The secrets stay in the server's environment:
 * TELEGRAM_BOT_TOKEN for Telegram, GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP_URL) for email.
 */
export const ALERT_EVENTS: { key: string; ar: string; en: string; telegram: boolean; email: boolean }[] = [
  { key: "order_new", ar: "طلب جديد", en: "New order", telegram: true, email: false },
  { key: "booking_new", ar: "حجز جديد على الجدول", en: "New booking", telegram: true, email: false },
  { key: "booking_changed", ar: "تعديل موعد حجز", en: "Booking moved", telegram: false, email: false },
  { key: "order_accepted", ar: "كابتن قبل الطلب", en: "Captain accepted", telegram: false, email: false },
  { key: "order_en_route", ar: "الكابتن توجه للزبون", en: "Captain on the way", telegram: true, email: false },
  { key: "order_arrived", ar: "الكابتن وصل", en: "Captain arrived", telegram: false, email: false },
  { key: "order_completed", ar: "اكتمل الطلب", en: "Order completed", telegram: false, email: false },
  { key: "order_cancelled", ar: "انلغى طلب", en: "Order cancelled", telegram: true, email: false },
  { key: "order_unassigned", ar: "الطلب محد قبله (ماكو كابتن)", en: "No captain took the order", telegram: true, email: true },
  { key: "order_late", ar: "طلب أو حجز متأخر", en: "Late order or booking", telegram: true, email: true },
  { key: "order_issue", ar: "مشكلة بطلب أو تقييم منخفض", en: "Order problem or low rating", telegram: true, email: true },
  { key: "offer_declined", ar: "كابتن رفض طلب", en: "Captain declined an order", telegram: false, email: false },
  { key: "offer_expired", ar: "كابتن ما رد على طلب", en: "Captain didn't answer", telegram: false, email: false },
  { key: "captain_rejects", ar: "كابتن يرفض طلبات هواي", en: "Captain declines a lot", telegram: true, email: true },
  { key: "captain_online", ar: "كابتن شغّل (صار متاح)", en: "Captain went online", telegram: true, email: false },
  { key: "captain_offline", ar: "كابتن طفّى (صار غير متاح)", en: "Captain went offline", telegram: true, email: false },
  { key: "captain_signup", ar: "تسجيل كابتن جديد", en: "New captain signup", telegram: true, email: true },
  { key: "captain_document", ar: "مستند كابتن جديد", en: "New captain document", telegram: false, email: false },
  { key: "cashback_ready", ar: "كاش باك ينتظر التأكيد", en: "Cashback waiting for approval", telegram: true, email: false },
  { key: "withdrawal", ar: "طلب سحب من كابتن", en: "Captain withdrawal request", telegram: true, email: true },
  { key: "chat_report", ar: "إبلاغ أو حظر بالمحادثة", en: "Chat report or block", telegram: true, email: true },
  { key: "security", ar: "تنبيه أمني", en: "Security alert", telegram: true, email: true },
];
const KIND_ALIAS: Record<string, string> = { chat_block: "chat_report" };
const ICON: Record<string, string> = { order_new: "🆕", booking_new: "📅", booking_changed: "📅", order_accepted: "✅", order_en_route: "🚗", order_arrived: "📍",
  order_completed: "✨", order_cancelled: "❌", order_unassigned: "⏳", order_late: "⏰", order_issue: "⚠️", offer_declined: "🙅", offer_expired: "⌛",
  captain_rejects: "🚫", captain_online: "🟢", captain_offline: "🔴", captain_signup: "🧑‍🔧", captain_document: "📄", withdrawal: "💵", cashback_ready: "💸", chat_report: "💬", security: "🛡️" };

type Channel = "telegram" | "email";
export type AlertsSettings = { telegram_enabled: boolean; telegram_chats: string; email_enabled: boolean; email_to: string;
  rejects_count: number; rejects_window_min: number; events: Record<string, { telegram?: boolean; email?: boolean }> };

export const telegramToken = () => (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
const smtpReady = () => !!(process.env.SMTP_URL || (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD));
export const alertChannels = () => ({ telegram: !!telegramToken(), email: smtpReady() });

/** What the last send on each channel did, for the settings page. */
const lastResult: Record<Channel, { at: string; ok: boolean; error?: string } | null> = { telegram: null, email: null };
export const alertStatus = () => ({ configured: alertChannels(), last: lastResult });

// Tests swap the senders out.
type Senders = { telegram: (chat: string, html: string) => Promise<void>; email: (to: string[], subject: string, html: string, text: string) => Promise<void> };
let senders: Senders = {
  async telegram(chat, html) {
    const r = await fetch(`https://api.telegram.org/bot${telegramToken()}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true }), signal: AbortSignal.timeout(10_000) });
    if (!r.ok) {
      const d = String((await r.json().catch(() => ({})) as any)?.description ?? "");
      // Say what to do, in Arabic, for the usual setup mistakes.
      const hint = /chat not found/i.test(d) ? `المحادثة ${chat} غير موجودة عند البوت: افتح البوت بالتيليكرام ودوس Start (أو ضيفه للمجموعة)، وبعدها «دوّر على المحادثات» واختارها بدل ما تكتب الرقم بإيدك`
        : /bot was blocked/i.test(d) ? `المحادثة ${chat} حاظرة البوت: افتح البوت بالتيليكرام وفك الحظر`
        : /kicked|not a member/i.test(d) ? `البوت مطلوع من المجموعة ${chat}: رجّع ضيفه للمجموعة`
        : /unauthorized/i.test(d) ? "توكن البوت غلط: انسخه من جديد من BotFather وحطه بـ Render"
        : /group chat was upgraded/i.test(d) ? `المجموعة ${chat} تحولت لمجموعة خارقة وتغير رقمها: دوس «دوّر على المحادثات» واختارها من جديد`
        : "";
      throw new Error(hint || `Telegram ${r.status}: ${d}`.trim());
    }
  },
  async email(to, subject, html, text) {
    await mailer().sendMail({ from: `mrcar <${process.env.GMAIL_USER || process.env.SMTP_FROM || "alerts@mrcariq.app"}>`, to, subject, html, text });
  },
};
export function setAlertSenders(s: Partial<Senders> | null) { senders = s ? { ...senders, ...s } : defaultSenders; }
const defaultSenders = senders;

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
function mailer() {
  if (!transport) transport = process.env.SMTP_URL
    ? nodemailer.createTransport(process.env.SMTP_URL)
    : nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "") } });
  return transport;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const list = (s: string) => s.split(/[\s,;،]+/).map((x) => x.trim()).filter(Boolean);
const enabledFor = (a: AlertsSettings, kind: string, ch: Channel) => {
  const def = ALERT_EVENTS.find((e) => e.key === kind);
  if (!def) return false;
  return a.events?.[kind]?.[ch] ?? def[ch];
};

/** The link that opens the matching page in the control panel. */
function linkFor(data?: Record<string, unknown>) {
  const base = `${config.publicUrl}/admin`;
  if (typeof data?.url === "string" && data.url.startsWith("/admin/")) return `${config.publicUrl}${data.url}`;
  if (typeof data?.order_id === "string") return `${base}/orders/${data.order_id}`;
  if (typeof data?.captain_id === "string") return `${base}/captains/${data.captain_id}`;
  if (typeof data?.withdrawal_id === "string") return `${base}/withdrawals`;
  return base;
}

async function send(ch: Channel, fn: () => Promise<void>) {
  try { await fn(); lastResult[ch] = { at: new Date().toISOString(), ok: true }; }
  catch (e: any) { lastResult[ch] = { at: new Date().toISOString(), ok: false, error: String(e?.message ?? e).slice(0, 300) }; console.error(`[alerts ${ch}]`, e?.message ?? e); }
}

/** Sends one staff event to the channels it's switched on for. Never throws. */
export async function forwardAlert(kind: string, title: string, body: string, data?: Record<string, unknown>, force?: Channel[]) {
  try {
    kind = KIND_ALIAS[kind] ?? kind;
    const a = (await getSettings()).alerts as AlertsSettings | undefined;
    if (!a) return;
    const ready = alertChannels();
    const tg = ready.telegram && a.telegram_enabled && (force ? force.includes("telegram") : enabledFor(a, kind, "telegram")) ? list(a.telegram_chats) : [];
    const mail = ready.email && a.email_enabled && (force ? force.includes("email") : enabledFor(a, kind, "email")) ? list(a.email_to) : [];
    if (!tg.length && !mail.length) return;
    const branch = typeof data?.branch_id === "number" ? (await one<{ name: string }>("SELECT name FROM branches WHERE id=$1", [data.branch_id]).catch(() => null))?.name : null;
    const icon = ICON[kind] ?? "🔔";
    const when = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }).format(new Date());
    const link = linkFor(data);
    const html = `${icon} <b>${esc(title)}</b>${body ? `\n${esc(body)}` : ""}${branch ? `\n🏢 ${esc(branch)}` : ""}\n🕒 ${esc(when)}\n<a href="${esc(link)}">افتح بلوحة التحكم</a>`;
    await Promise.all([
      ...tg.map((chat) => send("telegram", () => senders.telegram(chat, html))),
      ...(mail.length ? [send("email", () => senders.email(mail, `${icon} ${title} — mrcar`,
        `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.7">${html.replace(/\n/g, "<br>")}</div>`,
        `${title}\n${body}${branch ? `\n${branch}` : ""}\n${when}\n${link}`))] : []),
    ]);
  } catch (e) { console.error("[alerts]", e); }
}

/** Captain declined/ignored many offers recently: one alert per captain per window. */
export async function checkCaptainRejects(captainId: string) {
  const a = (await getSettings()).alerts as AlertsSettings | undefined;
  const n = Math.max(2, Math.trunc(a?.rejects_count ?? 3)), win = Math.max(5, Math.trunc(a?.rejects_window_min ?? 60));
  const r = await one<{ c: number; name: string; sent: boolean }>(
    `SELECT (SELECT count(*)::int FROM dispatch_offers WHERE captain_id=$1 AND status IN ('declined','expired')
                AND COALESCE(decline_reason,'') <> 'went_offline' AND responded_at > now() - make_interval(mins => $2)) AS c,
            (SELECT name FROM captains WHERE id=$1) AS name,
            EXISTS (SELECT 1 FROM notifications WHERE recipient_type='admin' AND kind='captain_rejects' AND data->>'captain_id' = $1::text
                     AND created_at > now() - make_interval(mins => $2)) AS sent`, [captainId, win]);
  if (!r || r.c < n || r.sent) return;
  const { notifyAdmins } = await import("./notify.js");
  await notifyAdmins("captain_rejects", `الكابتن ${r.name ?? ""} رفض ${r.c} طلبات`, `خلال آخر ${win} دقيقة رفض أو ما رد على ${r.c} طلبات`, { captain_id: captainId });
}
