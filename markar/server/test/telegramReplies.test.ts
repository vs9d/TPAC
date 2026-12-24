import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { ensureTelegramWebhook } from "../src/services/telegramReplies.js";
import { Api, adminLogin, loginCustomer, one, setSetting, startServer, waitFor, type Ctx } from "./helpers.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const CHAT = "555001", OTHER = "555999";
let ctx: Ctx, admin: Api, tg: Server;
const calls: { method: string; body: any; raw: string; id: number }[] = [];
let nextId = 100, update = 1;
const oldUrl = config.publicUrl;

beforeAll(async () => {
  // A stand-in for Telegram: answers calls like the real one and serves one file.
  tg = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c)).on("end", () => {
      if (req.url!.includes("/file/")) { res.end(PNG); return; }
      const raw = Buffer.concat(chunks).toString("latin1"), method = req.url!.split("/").pop()!;
      let body: any = null; try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* a form */ }
      const id = nextId++;
      calls.push({ method, body, raw, id });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, result: method === "getFile" ? { file_path: "photos/a.png", file_size: PNG.length } : method === "setWebhook" ? true : { message_id: id, chat: { id: Number(CHAT) } } }));
    });
  });
  await new Promise<void>((r) => tg.listen(0, r));
  process.env.TELEGRAM_BOT_TOKEN = "123:test"; process.env.TELEGRAM_API_URL = `http://127.0.0.1:${(tg.address() as any).port}`;
  ctx = await startServer(); admin = (await adminLogin(ctx.base)).api;
  await setSetting("alerts", { telegram_enabled: true, telegram_chats: CHAT, telegram_replies: true, email_enabled: false, email_to: "", events: {} });
  (config as any).publicUrl = "https://mrcar.test";
  await ensureTelegramWebhook();
});
afterAll(async () => {
  (config as any).publicUrl = oldUrl;
  await setSetting("alerts", { telegram_enabled: false, telegram_chats: "", events: {} });
  delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_API_URL;
  await ctx.close(); tg.close();
});

const hook = async (message: any, secret?: string) => (await fetch(`${ctx.base}/api/telegram/webhook`, { method: "POST",
  headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret ?? calls.find((c) => c.method === "setWebhook")!.body.secret_token },
  body: JSON.stringify({ update_id: update++, message }) })).status;
const from = { id: 9, is_bot: false, first_name: "سارة" };
const chat = (id = CHAT) => ({ id: Number(id), type: "private", first_name: "سارة" });
const alertWith = (t: string) => waitFor(() => calls.find((c) => c.method === "sendMessage" && c.body.text.includes(t)), 3000, `alert «${t}»`);
const thread = async (c: Api) => (await c.ok("GET", "/customer/support")).items as any[];

describe("answering customers from Telegram", () => {
  it("sends every customer message, and a reply reaches that customer once", async () => {
    const hookCall = calls.find((c) => c.method === "setWebhook")!;
    expect(hookCall.body.url).toBe("https://mrcar.test/api/telegram/webhook");
    const a = await loginCustomer(ctx.base, "زبون تيلي"), b = await loginCustomer(ctx.base, "زبون غيره");
    await a.api.ok("POST", "/customer/support", { body: "وين وصل الكابتن؟" });
    await b.api.ok("POST", "/customer/support", { body: "رسالة ب" });
    await a.api.ok("POST", "/customer/support", { body: "صارلي ساعة" });
    const first = await alertWith("وين وصل الكابتن؟");
    expect(first.body.text).toContain("Reply");
    await alertWith("صارلي ساعة"); await alertWith("رسالة ب");
    await waitFor(() => one("SELECT 1 AS x FROM telegram_links WHERE message_id=$1", [first.id]), 2000, "link");

    const reply = { message_id: 9001, from, chat: chat(), text: "خمس دقايق ويوصلك", reply_to_message: { message_id: first.id } };
    expect(await hook(reply)).toBe(200);
    expect(await hook(reply)).toBe(200); // delivered twice by Telegram
    const items = await thread(a.api);
    expect(items.filter((m) => m.sender_type === "admin").map((m) => m.body)).toEqual(["خمس دقايق ويوصلك"]);
    expect(items[0].read_at).toBeTruthy();
    expect((await thread(b.api)).some((m) => m.sender_type === "admin")).toBe(false);
    const aId = (await a.api.ok("GET", "/customer/me")).id;
    expect((await admin.ok("GET", `/admin/support/${aId}`)).items.at(-1).admin_name).toBe("سارة (تيليكرام)");
    const ok = await alertWith("✅ وصلت للزبون زبون تيلي");

    // A photo with a caption, as a reply to the confirmation.
    expect(await hook({ message_id: 9002, from, chat: chat(), caption: "هذا مكانه", photo: [{ file_id: "s" }, { file_id: "L" }], reply_to_message: { message_id: ok.id } })).toBe(200);
    const photo = (await thread(a.api)).at(-1);
    expect(photo).toMatchObject({ kind: "photo", body: "هذا مكانه", sender_type: "admin" });
    expect(Buffer.from(await (await fetch(`${ctx.base}${photo.url}`)).arrayBuffer()).equals(PNG)).toBe(true);

    // The customer's photo goes to Telegram as a photo.
    const fd = new FormData(); fd.append("file", new Blob([PNG], { type: "image/png" }), "x.png");
    await fetch(`${ctx.base}/api/customer/support/photo`, { method: "POST", headers: { authorization: `Bearer ${a.api.token}` }, body: fd });
    await waitFor(() => calls.find((c) => c.method === "sendPhoto" && c.raw.includes("PNG")), 3000, "photo alert");
  });

  it("refuses forged calls, other chats, voice notes and messages that answer nobody", async () => {
    const c = await loginCustomer(ctx.base, "زبون الحماية");
    await c.api.ok("POST", "/customer/support", { body: "سؤال الحماية" });
    const al = await alertWith("سؤال الحماية");
    await waitFor(() => one("SELECT 1 AS x FROM telegram_links WHERE message_id=$1", [al.id]), 2000, "link");
    const r = { from, reply_to_message: { message_id: al.id } };
    expect(await hook({ ...r, message_id: 1, chat: chat(), text: "مزيفة" }, "wrong")).toBe(404);
    await hook({ ...r, message_id: 2, chat: chat(OTHER), text: "غريب" });
    await hook({ ...r, message_id: 3, chat: chat(), voice: { file_id: "v" } });
    await hook({ message_id: 4, from, chat: chat(), text: "بدون رد" });
    await setSetting("alerts", { telegram_replies: false });
    await hook({ ...r, message_id: 5, chat: chat(), text: "والميزة مطفية" });
    // The summary works on its own, for listed chats only.
    await hook({ message_id: 6, from, chat: chat(), text: "ملخص" });
    await hook({ message_id: 7, from, chat: chat(OTHER), text: "ملخص" });
    expect((await alertWith("📊 ملخص اليوم")).body.chat_id).toBe(CHAT);
    await setSetting("alerts", { telegram_replies: true });
    expect((await thread(c.api)).map((m) => m.body)).toEqual(["سؤال الحماية"]);
    await alertWith("نص أو صورة بس"); await alertWith("ما وصلت لأحد");
    expect(calls.some((x) => x.body?.chat_id === OTHER)).toBe(false);
    expect((await admin.ok("GET", "/admin/alerts/telegram/chats")).some((x: any) => x.id === OTHER)).toBe(true);

    await c.api.ok("POST", "/customer/me/delete");
    expect(await one("SELECT 1 AS x FROM telegram_links WHERE message_id=$1", [al.id])).toBeFalsy();
  });
});
