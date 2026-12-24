import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { Router } from "express";
import { config } from "../config.js";
import { one, pool, q, type Db } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { uploader, verifyUpload } from "../lib/http.js";
import { getSettings } from "../lib/settings.js";
import { parse, z } from "../lib/validate.js";
import { emit, rooms } from "../realtime/bus.js";
import { supportPhotoUrl } from "./media.js";
import { sendNative } from "./nativePush.js";
import { forwardAlert } from "./alerts.js";
import { notify, sendPush } from "./notify.js";

/*
 * «تواصل مع الإدارة»: one ongoing conversation per customer with the mrcar team. Staff answer from the control
 * panel («المحادثات»). A customer's message reopens a closed conversation. A message may be about one of their orders.
 */
type Sender = { type: "customer"; id: string } | { type: "admin"; id: string | null; name?: string };

const LIST = `SELECT m.*, o.order_no, a.name AS admin_name FROM support_messages m
                LEFT JOIN orders o ON o.id=m.order_id LEFT JOIN admins a ON a.id=m.admin_id`;
/** `staff`: includes which employee wrote it; customers only see «إدارة مركار». */
function serialize(m: any, staff: boolean) {
  return { id: m.id, user_id: m.user_id, sender_type: m.sender_type, kind: m.kind, body: m.body, order_id: m.order_id, order_no: m.order_no ?? null,
    url: m.kind === "photo" && m.file_path ? supportPhotoUrl(m.id) : null, created_at: m.created_at, read_at: m.read_at,
    ...(staff ? { admin_name: m.admin_name ?? m.staff_name ?? null } : {}) };
}
const messages = async (userId: string, staff: boolean) =>
  (await q(`SELECT * FROM (${LIST} WHERE m.user_id=$1 ORDER BY m.created_at DESC, m.id LIMIT 300) x ORDER BY created_at, id`, [userId])).map((m) => serialize(m, staff));

async function insert(userId: string, by: Sender, v: { kind: "text" | "photo"; body?: string | null; orderId?: string | null; file?: string; mime?: string }) {
  if (by.type === "customer") {
    if ((await getSettings()).support.chat_enabled === false) throw conflict("chat_off", "المراسلة داخل التطبيق متوقفة حالياً");
    const recent = await one<{ n: number }>("SELECT count(*)::int n FROM support_messages WHERE user_id=$1 AND sender_type='customer' AND created_at > now() - interval '1 minute'", [userId]);
    if ((recent?.n ?? 0) >= 15) throw bad("too_fast", "أرسلت رسائل كثيرة، انتظر قليلاً");
  }
  if (v.orderId && !(await one("SELECT 1 FROM orders WHERE id=$1 AND user_id=$2", [v.orderId, userId]))) throw notFound();
  await q(`INSERT INTO support_threads(user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET status='open', closed_at=NULL, last_at=now()`, [userId]);
  // Was the other side already told about an unread message? Then this one doesn't ring the bell again.
  const waiting = await one(`SELECT 1 FROM support_messages WHERE user_id=$1 AND sender_type=$2 AND read_at IS NULL AND created_at > now() - interval '10 minutes' LIMIT 1`, [userId, by.type]);
  const row = await one(`INSERT INTO support_messages(user_id, sender_type, admin_id, kind, body, order_id, file_path, mime, staff_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [userId, by.type, by.type === "admin" ? by.id : null, v.kind, v.body ?? null, v.orderId ?? null, v.file ?? null, v.mime ?? null, by.type === "admin" ? by.name ?? null : null]);
  const m = await one(`${LIST} WHERE m.id=$1`, [row!.id]);
  emit(rooms.customer(userId), "support:message", serialize(m, false));
  emit(rooms.admins, "support:update", { user_id: userId }); // only a hint: who may read it is checked when it's fetched
  const full = v.kind === "photo" ? `📷 صورة${v.body ? `: ${v.body}` : ""}` : String(v.body), text = full.slice(0, 140);
  if (by.type === "admin") {
    const to = { type: "customer" as const, id: userId }, title = "رسالة من إدارة مركار 💬", data = { url: "/support", link: "/support", kind: "support" };
    if (!waiting) await notify({ to, kind: "support", title, body: text, data });
    else {
      void sendPush(to, { title, body: text, data }).catch(() => {});
      void sendNative(to, { title, body: text, kind: "support", data }).catch(() => {});
    }
  } else {
    const u = await one("SELECT name, phone FROM users WHERE id=$1", [userId]);
    const title = `رسالة من الزبون ${u?.name || u?.phone || ""}`, about = m!.order_no ? `بخصوص الطلب ${m!.order_no}: ` : "";
    const data = { url: `/admin/support/${userId}`, customer_id: userId };
    if (!waiting) await notify({ to: { type: "admin", id: null }, kind: "support_message", title, body: `${about}${text}`, data, push: false, forward: false });
    // Telegram gets every message in full, since staff can answer from there.
    void forwardAlert("support_message", title, `${about}${full}`, data, undefined, { user: userId, photo: v.file, followUp: !!waiting });
  }
  return m;
}

async function markRead(userId: string, by: "customer" | "admin") {
  const n = await q("UPDATE support_messages SET read_at=now() WHERE user_id=$1 AND sender_type<>$2 AND read_at IS NULL RETURNING id", [userId, by]);
  if (!n.length) return;
  if (by === "admin") emit(rooms.customer(userId), "support:read", { at: new Date().toISOString() });
  emit(rooms.admins, "support:update", { user_id: userId });
}

/** An answer written in Telegram. Returns the customer's name, or null when they deleted their account. */
export async function staffReply(userId: string, r: { by: string; text: string; photo: { file: string; mime: string } | null }) {
  const u = await one<{ name: string | null }>("SELECT name FROM users WHERE id=$1 AND status<>'deleted'", [userId]);
  if (!u) return null;
  await insert(userId, { type: "admin", id: null, name: r.by }, { kind: r.photo ? "photo" : "text", body: r.text || null, file: r.photo?.file, mime: r.photo?.mime });
  await markRead(userId, "admin");
  return u.name ?? "";
}

const textSchema = z.object({ body: z.string().trim().min(1).max(2000), orderId: z.string().uuid().nullable().optional() });
const isId = (v: unknown) => z.string().uuid().safeParse(v).success;

/** /customer/support */
export function customerSupportRouter() {
  const r = Router();
  const me = (req: any) => req.auth.id as string;
  r.get("/", async (req, res) => {
    const t = await one("SELECT status FROM support_threads WHERE user_id=$1", [me(req)]);
    res.json({ enabled: (await getSettings()).support.chat_enabled !== false, status: t?.status ?? null, items: t ? await messages(me(req), false) : [] });
  });
  r.get("/unread", async (req, res) =>
    res.json(await one("SELECT count(*)::int AS unread FROM support_messages WHERE user_id=$1 AND sender_type='admin' AND read_at IS NULL", [me(req)])));
  r.post("/", async (req, res) => {
    const b = parse(textSchema, req.body);
    res.status(201).json(serialize(await insert(me(req), { type: "customer", id: me(req) }, { kind: "text", ...b }), false));
  });
  r.post("/photo", uploader("private").single("file"), async (req, res) => {
    if (!req.file) throw bad("file_required", "اختر صورة");
    await verifyUpload(req.file, ["image"], "يُسمح بالصور فقط");
    const orderId = isId(req.body?.orderId) ? String(req.body.orderId) : null;
    res.status(201).json(serialize(await insert(me(req), { type: "customer", id: me(req) }, { kind: "photo", orderId, file: req.file.filename, mime: req.file.mimetype }), false));
  });
  r.post("/read", async (req, res) => { await markRead(me(req), "customer"); res.json({ ok: true }); });
  return r;
}

const UNREAD = "(SELECT count(*)::int FROM support_messages x WHERE x.user_id=t.user_id AND x.sender_type='customer' AND x.read_at IS NULL)";

/** /admin/support (head office; the caller has checked the permission) */
export function adminSupportRouter(audit: (req: any, action: string, userId: string) => Promise<unknown>) {
  const r = Router();
  const aid = (req: any) => req.auth.id as string;
  r.get("/", async (req, res) => {
    const f = ["open", "closed", "unread"].includes(String(req.query.filter)) ? String(req.query.filter) : "open";
    const find = String(req.query.q ?? "").trim().slice(0, 60);
    res.json(await q(
      `SELECT t.user_id, t.status, t.last_at, u.name AS customer_name, u.phone AS customer_phone, u.avatar_url, ${UNREAD} AS unread,
              m.body AS last_body, m.kind AS last_kind, m.sender_type AS last_sender
         FROM support_threads t JOIN users u ON u.id=t.user_id
         LEFT JOIN LATERAL (SELECT body, kind, sender_type FROM support_messages WHERE user_id=t.user_id ORDER BY created_at DESC LIMIT 1) m ON true
        WHERE ($1 = '' OR u.name ILIKE '%'||$1||'%' OR u.phone LIKE '%'||$1||'%')
          AND CASE $2 WHEN 'unread' THEN ${UNREAD} > 0 ELSE t.status = $2 END
        ORDER BY (${UNREAD} > 0) DESC, t.last_at DESC LIMIT 200`, [find, f]));
  });
  r.get("/count", async (_req, res) =>
    res.json(await one("SELECT count(DISTINCT user_id)::int AS unread FROM support_messages WHERE sender_type='customer' AND read_at IS NULL")));
  r.param("userId", (_req, _res, next, v) => next(isId(v) ? undefined : notFound()));
  r.get("/:userId", async (req, res) => {
    const id = String(req.params.userId);
    const customer = await one("SELECT id, name, phone, avatar_url, status FROM users WHERE id=$1", [id]);
    if (!customer) throw notFound();
    const t = await one("SELECT status FROM support_threads WHERE user_id=$1", [id]);
    const orders = await q("SELECT id, order_no, status, created_at FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 3", [id]);
    res.json({ customer, status: t?.status ?? null, orders, items: t ? await messages(id, true) : [] });
  });
  const target = async (id: string) => {
    if (!(await one("SELECT 1 FROM users WHERE id=$1 AND status<>'deleted'", [id]))) throw notFound();
    return id;
  };
  r.post("/:userId", async (req, res) => {
    const b = parse(textSchema, req.body);
    res.status(201).json(serialize(await insert(await target(String(req.params.userId)), { type: "admin", id: aid(req) }, { kind: "text", ...b }), true));
  });
  r.post("/:userId/photo", uploader("private").single("file"), async (req, res) => {
    if (!req.file) throw bad("file_required", "اختر صورة");
    await verifyUpload(req.file, ["image"], "يُسمح بالصور فقط");
    res.status(201).json(serialize(await insert(await target(String(req.params.userId)), { type: "admin", id: aid(req) }, { kind: "photo", file: req.file.filename, mime: req.file.mimetype }), true));
  });
  r.post("/:userId/read", async (req, res) => { await markRead(String(req.params.userId), "admin"); res.json({ ok: true }); });
  r.post("/:userId/status", async (req, res) => {
    const id = String(req.params.userId);
    const { status } = parse(z.object({ status: z.enum(["open", "closed"]) }), req.body);
    const t = await one("UPDATE support_threads SET status=$2, closed_at=CASE WHEN $2='closed' THEN now() END WHERE user_id=$1 RETURNING status", [id, status]);
    if (!t) throw notFound();
    if (status === "closed") await markRead(id, "admin");
    await audit(req, `support.${status}`, id);
    emit(rooms.admins, "support:update", { user_id: id });
    res.json(t);
  });
  return r;
}

/** The customer deleted their account: the conversation goes with it. Returns the photo files to remove once committed. */
export async function forgetSupport(c: Db, userId: string) {
  const files = await q<{ file_path: string }>("SELECT file_path FROM support_messages WHERE user_id=$1 AND file_path IS NOT NULL", [userId], c);
  await q("DELETE FROM support_threads WHERE user_id=$1", [userId], c);
  await q("DELETE FROM notifications WHERE recipient_type='admin' AND kind='support_message' AND data->>'customer_id'=$1::text", [userId], c);
  await q("DELETE FROM alert_deliveries WHERE support_user=$1", [userId], c);
  await q("DELETE FROM telegram_links WHERE user_id=$1", [userId], c);
  return () => Promise.all(files.map((f) => unlink(join(config.uploadDir, "private", f.file_path)).catch(() => {})));
}
export const supportPhoto = (id: string) => one("SELECT file_path, mime FROM support_messages WHERE id=$1 AND kind='photo'", [id], pool);
