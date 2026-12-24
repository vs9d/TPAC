import { readFile } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { config } from "../config.js";
import { one, q } from "../db/pool.js";
import { getSettings } from "../lib/settings.js";

/**
 * Staff alerts outside the control panel: every staff notification (new order, captain on the way, late
 * order, captain went offline, …) can also go to Telegram and/or email, as it happens. Which events go
 * where is set in «الإعدادات ← إشعارات الإدارة». The secrets stay in the server's environment:
 * TELEGRAM_BOT_TOKEN for Telegram, GMAIL_USER + GMAIL_APP_PASSWORD (or SMTP_URL) for email.
 */
export const ALERT_EVENTS: { key: string; ar: string; en: string; telegram: boolean; email: boolean }[] = [
  { key: "daily_summary", ar: "📊 ملخص الطلبات اليومي", en: "📊 Daily orders summary", telegram: true, email: false },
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
  { key: "support_message", ar: "رسالة من زبون للإدارة", en: "Customer message to staff", telegram: true, email: false },
  { key: "chat_report", ar: "إبلاغ أو حظر بالمحادثة", en: "Chat report or block", telegram: true, email: true },
  { key: "security", ar: "تنبيه أمني", en: "Security alert", telegram: true, email: true },
];
const KIND_ALIAS: Record<string, string> = { chat_block: "chat_report" };
const ICON: Record<string, string> = { daily_summary: "📊", order_new: "🆕", booking_new: "📅", booking_changed: "📅", order_accepted: "✅", order_en_route: "🚗", order_arrived: "📍",
  order_completed: "✨", order_cancelled: "❌", order_unassigned: "⏳", order_late: "⏰", order_issue: "⚠️", offer_declined: "🙅", offer_expired: "⌛",
  captain_rejects: "🚫", captain_online: "🟢", captain_offline: "🔴", captain_signup: "🧑‍🔧", captain_document: "📄", withdrawal: "💵", cashback_ready: "💸", chat_report: "🚩", support_message: "💬", security: "🛡️" };

type Channel = "telegram" | "email";
export type AlertsSettings = { telegram_enabled: boolean; telegram_chats: string; telegram_replies?: boolean; summary_hour?: number; email_enabled: boolean; email_to: string;
  rejects_count: number; rejects_window_min: number; events: Record<string, { telegram?: boolean; email?: boolean }> };

export const telegramToken = () => (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
const smtpReady = () => !!(process.env.SMTP_URL || (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD));
export const alertChannels = () => ({ telegram: !!telegramToken(), email: smtpReady() });

/** What the last send on each channel did, for the settings page. */
const lastResult: Record<Channel, { at: string; ok: boolean; error?: string } | null> = { telegram: null, email: null };
export const alertStatus = () => ({ configured: alertChannels(), last: lastResult });

export const telegramApi = () => process.env.TELEGRAM_API_URL || "https://api.telegram.org";
/** One Bot API call. Throws with what to do, in Arabic, for the usual setup mistakes. */
export async function telegramCall(method: string, body: Record<string, unknown> | FormData): Promise<any> {
  const form = body instanceof FormData;
  const r = await fetch(`${telegramApi()}/bot${telegramToken()}/${method}`, { method: "POST", ...(form ? {} : { headers: { "content-type": "application/json" } }),
    body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(form ? 25_000 : 10_000) });
  const j: any = await r.json().catch(() => ({}));
  if (r.ok) return j.result;
  const d = String(j?.description ?? ""), chat = form ? body.get("chat_id") : body.chat_id;
  const hint = /chat not found/i.test(d) ? `المحادثة ${chat} غير موجودة عند البوت: افتح البوت بالتيليكرام ودوس Start (أو ضيفه للمجموعة)، وبعدها «دوّر على المحادثات» واختارها بدل ما تكتب الرقم بإيدك`
    : /bot was blocked/i.test(d) ? `المحادثة ${chat} حاظرة البوت: افتح البوت بالتيليكرام وفك الحظر`
    : /kicked|not a member/i.test(d) ? `البوت مطلوع من المجموعة ${chat}: رجّع ضيفه للمجموعة`
    : /unauthorized/i.test(d) ? "توكن البوت غلط: انسخه من جديد من BotFather وحطه بـ Render"
    : /group chat was upgraded/i.test(d) ? `المجموعة ${chat} تحولت لمجموعة خارقة وتغير رقمها: دوس «دوّر على المحادثات» واختارها من جديد`
    : "";
  throw new Error(hint || `Telegram ${r.status}: ${d}`.trim());
}
/** Notes which customer a Telegram message is about. False when that message is already noted. */
export const linkTelegram = async (chat: string, messageId: number, userId: string) =>
  !!(await one("INSERT INTO telegram_links(chat_id, message_id, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING message_id", [chat, messageId, userId]));

type SentMessage = { message_id: number; chat?: { id: number | string } };
// Tests swap the senders out.
type Senders = { telegram: (chat: string, html: string, photo?: string | null) => Promise<SentMessage | void>; email: (to: string[], subject: string, html: string, text: string) => Promise<void> };
let senders: Senders = {
  async telegram(chat, html, photo) {
    // A photo travels with the message as its caption; if Telegram won't take it, the text still goes.
    const file = photo && !photo.includes("/") ? await readFile(join(config.uploadDir, "private", photo)).catch(() => null) : null;
    if (file) {
      const fd = new FormData();
      fd.append("chat_id", chat); fd.append("caption", html); fd.append("parse_mode", "HTML");
      fd.append("photo", new Blob([new Uint8Array(file)]), photo!);
      const m = await telegramCall("sendPhoto", fd).catch(() => null);
      if (m) return m;
    }
    return telegramCall("sendMessage", { chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true });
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
export const alertChats = (a: { telegram_chats: string }) => list(a.telegram_chats);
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

/** One send now. Returns null when it went out, otherwise what went wrong. */
async function send(ch: Channel, fn: () => Promise<void>): Promise<string | null> {
  try { await fn(); lastResult[ch] = { at: new Date().toISOString(), ok: true }; return null; }
  catch (e: any) {
    const error = String(e?.message ?? e).slice(0, 300) || "خطأ غير معروف";
    lastResult[ch] = { at: new Date().toISOString(), ok: false, error }; console.error(`[alerts ${ch}]`, error);
    return error;
  }
}

/** Why an event would not go out on a channel with today's settings (null: it would). */
export async function alertBlockedBy(kind: string, ch: Channel): Promise<string | null> {
  const a = (await getSettings()).alerts as AlertsSettings | undefined;
  kind = KIND_ALIAS[kind] ?? kind;
  if (!alertChannels()[ch]) return "no_key";
  if (!a || !(ch === "telegram" ? a.telegram_enabled : a.email_enabled)) return "channel_off";
  if (!list(ch === "telegram" ? a.telegram_chats : a.email_to).length) return "no_target";
  return enabledFor(a, kind, ch) ? null : "event_off";
}

type Delivery = { id: number; channel: Channel; target: string; subject: string; html: string; body_text: string; attempts: number; support_user: string | null; photo: string | null };
const RETRY_MIN = [1, 3, 10, 30, 120]; // minutes to wait after the 1st, 2nd, … failure; then it's given up as failed
const COLS = "id, channel, target, subject, html, body_text, attempts, support_user, photo";

async function deliver(d: Delivery) {
  let sent = null as SentMessage | null;
  const error = await send(d.channel, async () => { if (d.channel === "telegram") sent = (await senders.telegram(d.target, d.html, d.photo)) ?? null; else await senders.email(list(d.target), d.subject,
    `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.7">${d.html.replace(/\n/g, "<br>")}</div>`, d.body_text); });
  if (sent?.message_id && d.support_user) await linkTelegram(String(sent.chat?.id ?? d.target), sent.message_id, d.support_user);
  if (!error) { await q("UPDATE alert_deliveries SET status='sent', attempts=attempts+1, sent_at=now(), next_at=NULL, reason=NULL WHERE id=$1", [d.id]); return; }
  const wait = RETRY_MIN[d.attempts];
  await q(`UPDATE alert_deliveries SET attempts=attempts+1, reason=$2, status=CASE WHEN $3::int IS NULL THEN 'failed' ELSE 'pending' END,
                  next_at=now() + make_interval(mins => $3::int) WHERE id=$1`, [d.id, error, wait ?? null]);
}

/** Sends again what didn't go out: a failed try, or one cut off by a restart. Claimed rows are pushed ahead past the send's own timeout so nothing goes twice. */
export async function retryAlerts() {
  const due = await q<Delivery>(
    `UPDATE alert_deliveries SET next_at = now() + CASE WHEN channel='email' THEN interval '4 minutes' ELSE interval '1 minute' END
      WHERE id IN (SELECT id FROM alert_deliveries WHERE status='pending' AND next_at <= now() ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING ${COLS}`);
  for (const d of due) await deliver(d);
  return due.length;
}

export async function purgeAlerts() {
  await q("DELETE FROM alert_deliveries WHERE created_at < now() - interval '60 days'");
  await q("DELETE FROM telegram_links WHERE created_at < now() - interval '60 days'");
}

/** A customer's message to staff: replying to the alert answers them. `followUp`: more of the same burst (Telegram only). */
export type SupportAlert = { user: string; photo?: string | null; followUp?: boolean };

/** Sends one staff event to the channels it's switched on for. Never throws. `force`: a test message, sent once and not logged. */
export async function forwardAlert(kind: string, title: string, body: string, data?: Record<string, unknown>, force?: Channel[], support?: SupportAlert) {
  try {
    kind = KIND_ALIAS[kind] ?? kind;
    const a = (await getSettings()).alerts as AlertsSettings | undefined;
    if (!a) return;
    const targets = (ch: Channel) => ch === "telegram" ? list(a.telegram_chats) : list(a.email_to).length ? [list(a.email_to).join(", ")] : [];
    const branch = typeof data?.branch_id === "number" ? (await one<{ name: string }>("SELECT name_ar AS name FROM branches WHERE id=$1", [data.branch_id]).catch(() => null))?.name : null;
    const icon = ICON[kind] ?? "🔔";
    const when = new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }).format(new Date());
    const link = linkFor(data);
    const hint = support && a.telegram_replies !== false ? "\n↩️ سوي <b>رد (Reply)</b> على هالرسالة حتى يوصل جوابك للزبون" : "";
    const html = `${icon} <b>${esc(title)}</b>${body ? `\n${esc(body)}` : ""}${branch ? `\n🏢 ${esc(branch)}` : ""}\n🕒 ${esc(when)}\n<a href="${esc(link)}">افتح بلوحة التحكم</a>${hint}`;
    const subject = `${icon} ${title} — mrcar`, text = `${title}\n${body}${branch ? `\n${branch}` : ""}\n${when}\n${link}`;
    if (force) {
      for (const ch of force) if (alertChannels()[ch] && (ch === "telegram" ? a.telegram_enabled : a.email_enabled)) for (const t of targets(ch))
        await send(ch, async () => { await (ch === "telegram" ? senders.telegram(t, html) : senders.email(list(t), subject, html.replace(/\n/g, "<br>"), text)); });
      return;
    }
    const orderId = typeof data?.order_id === "string" && /^[0-9a-f-]{36}$/i.test(data.order_id) ? data.order_id : null;
    const rows: Delivery[] = [];
    for (const ch of ["telegram", "email"] as Channel[]) {
      if (support?.followUp && ch === "email") continue;
      const why = await alertBlockedBy(kind, ch);
      // An order's Telegram alert that is switched off is written down too, so its page can say so.
      if (why) {
        if (ch === "telegram" && orderId) await q("INSERT INTO alert_deliveries(kind, title, order_id, channel, status, reason) VALUES ($1,$2,$3,$4,'skipped',$5)", [kind, title, orderId, ch, why]);
        continue;
      }
      for (const t of targets(ch)) rows.push((await one<Delivery>(
        `INSERT INTO alert_deliveries(kind, title, order_id, channel, target, subject, html, body_text, support_user, photo, status, next_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending', now() + CASE WHEN $4='email' THEN interval '4 minutes' ELSE interval '1 minute' END) RETURNING ${COLS}`, [kind, title, orderId, ch, t, subject, ch === "telegram" ? html : html.replace(hint, ""), text, support?.user ?? null, ch === "telegram" ? support?.photo ?? null : null]))!);
    }
    await Promise.all(rows.map(deliver));
  } catch (e) { console.error("[alerts]", e); }
}

/** What happened to an order's alerts, for its page. `now`: what stops «new order» on Telegram with today's settings. */
export async function orderAlerts(orderId: string, scheduled: boolean) {
  const items = await q("SELECT id, created_at, kind, title, channel, status, reason, attempts, sent_at FROM alert_deliveries WHERE order_id=$1 ORDER BY id", [orderId]);
  return { items, now: await alertBlockedBy(scheduled ? "booking_new" : "order_new", "telegram") };
}
export const recentAlerts = () => q("SELECT id, created_at, kind, title, order_id, channel, status, reason, attempts, sent_at FROM alert_deliveries ORDER BY id DESC LIMIT 15");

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
