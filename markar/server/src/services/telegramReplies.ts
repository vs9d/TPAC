import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Router } from "express";
import { config } from "../config.js";
import { one, q } from "../db/pool.js";
import { sniff } from "../lib/http.js";
import { getSettings } from "../lib/settings.js";
import { alertChats, linkTelegram, telegramApi, telegramCall, telegramToken } from "./alerts.js";
import { buildSummary, SUMMARY_COMMANDS, summaryAsked } from "./summary.js";
import { staffReply } from "./support.js";

/*
 * Staff answer a customer by replying, in Telegram, to the alert that carries the customer's message. Telegram
 * delivers replies to our webhook. Only chats listed in «إشعارات الإدارة» may answer, and only while it's switched on.
 */
const EXT: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const MAX_PHOTO = 8 * 1024 * 1024;
const secret = () => createHmac("sha256", config.jwtSecret).update(`telegram-webhook:${telegramToken()}`).digest("hex");

let state: { ok: boolean; error?: string } | null = null;
export const telegramWebhook = () => state;
/** Tells Telegram where to deliver replies. Runs at start and is tried again until it works. */
export async function ensureTelegramWebhook() {
  if (!telegramToken() || state?.ok || !config.publicUrl.startsWith("https://")) return;
  try {
    await telegramCall("setWebhook", { url: `${config.publicUrl}/api/telegram/webhook`, secret_token: secret(), allowed_updates: ["message", "channel_post", "my_chat_member"], max_connections: 5 });
    state = { ok: true };
    await telegramCall("setMyCommands", { commands: SUMMARY_COMMANDS }).catch(() => {}); // the bot's menu; it works without it
  } catch (e: any) { state = { ok: false, error: String(e?.message ?? e).slice(0, 200) }; console.error("[telegram webhook]", state.error); }
}

export const knownTelegramChats = () => q("SELECT chat_id AS id, title, type FROM telegram_chats ORDER BY last_at DESC LIMIT 30");

const nameOf = (x: any) => String(x?.title || [x?.first_name, x?.last_name].filter(Boolean).join(" ") || x?.username || "").slice(0, 80);
const say = (chat: string, text: string, replyTo: number) =>
  telegramCall("sendMessage", { chat_id: chat, text, reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } }).then((m) => m?.message_id as number | undefined).catch(() => undefined);

async function savePhoto(fileId: string) {
  const f = await telegramCall("getFile", { file_id: fileId });
  if (!f?.file_path || (f.file_size ?? 0) > MAX_PHOTO) return null;
  const r = await fetch(`${telegramApi()}/file/bot${telegramToken()}/${f.file_path}`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) return null;
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > MAX_PHOTO) return null;
  const dir = join(config.uploadDir, "private"), tmp = join(dir, `${randomUUID()}.tmp`);
  await mkdir(dir, { recursive: true });
  await writeFile(tmp, data);
  try {
    const mime = await sniff(tmp);
    if (!mime || !EXT[mime]) return null;
    const file = `${randomUUID()}${EXT[mime]}`;
    await writeFile(join(dir, file), data);
    return { file, mime };
  } finally { await unlink(tmp).catch(() => {}); }
}

async function handle(u: any) {
  const m = u?.message ?? u?.channel_post;
  const c = m?.chat ?? u?.my_chat_member?.chat;
  if (!c?.id) return;
  const chat = String(c.id);
  await q(`INSERT INTO telegram_chats(chat_id, title, type) VALUES ($1,$2,$3) ON CONFLICT (chat_id) DO UPDATE SET title=EXCLUDED.title, type=EXCLUDED.type, last_at=now()`,
    [chat, nameOf(c), String(c.type ?? "").slice(0, 20)]);
  const a = (await getSettings()).alerts;
  if (!m?.message_id || m.from?.is_bot || !a?.telegram_enabled || !alertChats(a).some((x) => x === chat || (c.username && x.toLowerCase() === `@${String(c.username).toLowerCase()}`))) return;

  const ask = m.reply_to_message ? null : summaryAsked(String(m.text ?? ""));
  if (ask) {
    const s = await buildSummary(ask);
    await say(chat, `📊 ${s.title}\n${s.body}`, m.message_id);
    return;
  }
  if (a.telegram_replies === false) return;
  const to = m.reply_to_message?.message_id
    ? await one<{ user_id: string }>("SELECT user_id FROM telegram_links WHERE chat_id=$1 AND message_id=$2", [chat, m.reply_to_message.message_id]) : null;
  if (!to) {
    // In a group people talk to each other; in the private chat every message is meant for the bot.
    if (c.type === "private" && !String(m.text ?? "").startsWith("/"))
      await say(chat, "ما وصلت لأحد. حتى ترد على زبون، سوي Reply (رد) على رسالته هنا واكتب جوابك.\nوإذا تريد ملخص الطلبات اكتب: ملخص", m.message_id);
    return;
  }
  // Telegram sends an update again when it's unsure we got it: the first one wins.
  if (!(await linkTelegram(chat, m.message_id, to.user_id))) return;
  const text = String(m.text ?? m.caption ?? "").trim();
  const image = m.photo?.length ? m.photo[m.photo.length - 1].file_id : /^image\//.test(m.document?.mime_type ?? "") ? m.document.file_id : null;
  if (!image && (!text || m.document || m.video || m.voice || m.audio)) { await say(chat, "❌ ما وصلت للزبون: تكدر تدز نص أو صورة بس.", m.message_id); return; }
  try {
    const photo = image ? await savePhoto(image) : null;
    if (image && !photo) { await say(chat, "❌ ما وصلت للزبون: الصورة أكبر من 8 ميگا أو نوعها غير مدعوم.", m.message_id); return; }
    const name = await staffReply(to.user_id, { by: `${nameOf(m.from ?? m.sender_chat ?? c) || "موظف"} (تيليكرام)`, text, photo });
    const done = await say(chat, name === null ? "❌ ما وصلت: الزبون حذف حسابه." : `✅ وصلت للزبون${name ? ` ${name}` : ""}`, m.message_id);
    if (done && name !== null) await linkTelegram(chat, done, to.user_id); // replying to the confirmation works too
  } catch (e) {
    console.error("[telegram reply]", e);
    await say(chat, "❌ ما وصلت للزبون بسبب خطأ. جرّب مرة ثانية أو رد من لوحة التحكم.", m.message_id);
  }
}

export const telegramRouter = Router();
telegramRouter.post("/webhook", async (req, res) => {
  const given = Buffer.from(String(req.headers["x-telegram-bot-api-secret-token"] ?? "")), want = Buffer.from(secret());
  if (!telegramToken() || given.length !== want.length || !timingSafeEqual(given, want)) { res.status(404).json({ error: { code: "not_found" } }); return; }
  await handle(req.body).catch((e) => console.error("[telegram webhook]", e));
  res.json({ ok: true });
});
