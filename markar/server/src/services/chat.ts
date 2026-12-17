import { Router } from "express";
import { one, q } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { uploader, verifyUpload } from "../lib/http.js";
import { parse, z, zLat, zLng } from "../lib/validate.js";
import { emit, rooms } from "../realtime/bus.js";
import { messagePhotoUrl } from "./media.js";
import { sendNative } from "./nativePush.js";
import { notifyAdmins, sendPush } from "./notify.js";

/*
 * Chat between the customer and the captain of one order. It opens once a captain has the job and closes when the job
 * ends; afterwards both sides (and staff, for complaints) can still read it. Messages are not stored as notifications:
 * they arrive over the socket, plus a phone notification for the other side.
 * Either person can report a message to the mrcar team, or block the other person: while a block stands, neither can
 * send, and the one who blocked no longer sees the other's messages.
 */
export type Side = "customer" | "captain";
const OPEN = ["accepted", "en_route", "arrived", "washing"];

type Order = { id: string; order_no: string; status: string; user_id: string; captain_id: string | null };
export const chatOpen = (o: Order) => !!o.captain_id && OPEN.includes(o.status);

export function serialize(m: any) {
  return { id: m.id, order_id: m.order_id, sender_type: m.sender_type, kind: m.kind, body: m.body, lat: m.lat, lng: m.lng,
    url: m.kind === "photo" && m.file_path ? messagePhotoUrl(m.id) : null, created_at: m.created_at, read_at: m.read_at };
}

/** The whole conversation, for staff: includes which messages were reported and why. */
export async function listMessages(orderId: string) {
  const rows = await q("SELECT * FROM order_messages WHERE order_id=$1 ORDER BY created_at, id", [orderId]);
  return rows.map((m) => ({ ...serialize(m), reported_at: m.reported_at, report_reason: m.report_reason }));
}

const peerOf = (o: Order, side: Side) => (side === "customer" ? o.captain_id : o.user_id);

/** "me" when I blocked the other person, "them" when they blocked me, otherwise null. */
async function blockState(o: Order, side: Side, me: string): Promise<"me" | "them" | null> {
  const peer = peerOf(o, side);
  if (!peer) return null;
  const rows = await q<{ blocker_id: string }>(
    "SELECT blocker_id FROM chat_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)", [me, peer]);
  if (rows.some((r) => r.blocker_id === me)) return "me";
  return rows.length ? "them" : null;
}

const REASONS = ["spam", "abuse", "inappropriate", "other"] as const;
const REASON_AR: Record<string, string> = { spam: "رسائل مزعجة", abuse: "إساءة أو تهديد", inappropriate: "محتوى غير لائق", other: "سبب آخر" };

async function load(side: Side, orderId: string, me: string): Promise<Order> {
  const o = await one<Order>("SELECT id, order_no, status, user_id, captain_id FROM orders WHERE id=$1", [orderId]);
  if (!o || (side === "customer" ? o.user_id !== me : o.captain_id !== me)) throw notFound();
  return o;
}

const PREVIEW: Record<string, [string, string]> = { location: ["📍 أرسل موقعه", "📍 Shared a location"], photo: ["📷 أرسل صورة", "📷 Sent a photo"] };

async function deliver(o: Order, side: Side, m: any) {
  const msg = serialize(m);
  emit([rooms.customer(o.user_id), ...(o.captain_id ? [rooms.captain(o.captain_id)] : []), rooms.order(o.id)], "order:message", msg);
  const to = side === "customer" ? { type: "captain" as const, id: o.captain_id } : { type: "customer" as const, id: o.user_id };
  if (!to.id) return;
  const title = side === "customer" ? "رسالة من الزبون" : "رسالة من الكابتن";
  const text = m.kind === "text" || m.kind === "quick" ? String(m.body).slice(0, 140) : PREVIEW[m.kind][0];
  const url = side === "customer" ? "/captain/?chat=1" : `/orders/${o.id}?chat=1`;
  const data = { url, order_id: o.id, kind: "chat" };
  void sendPush(to, { title, body: text, data }).catch(() => {});
  void sendNative(to, { title, body: text, kind: "chat", data }).catch(() => {});
}

async function insert(o: Order, side: Side, me: string, v: { kind: string; body?: string | null; lat?: number; lng?: number; file?: string; mime?: string }) {
  if (!chatOpen(o)) throw conflict("chat_closed", "المحادثة متاحة أثناء الطلب فقط");
  if (await blockState(o, side, me)) throw conflict("chat_blocked", "المراسلة متوقفة بسبب الحظر");
  const recent = await one<{ n: number }>("SELECT count(*)::int n FROM order_messages WHERE order_id=$1 AND sender_id=$2 AND created_at > now() - interval '1 minute'", [o.id, me]);
  if ((recent?.n ?? 0) >= 20) throw bad("too_fast", "أرسلت رسائل كثيرة، انتظر قليلاً");
  const m = await one(`INSERT INTO order_messages(order_id, sender_type, sender_id, kind, body, lat, lng, file_path, mime)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [o.id, side, me, v.kind, v.body ?? null, v.lat ?? null, v.lng ?? null, v.file ?? null, v.mime ?? null]);
  await deliver(o, side, m);
  return serialize(m);
}

const sendSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["text", "quick"]), body: z.string().trim().min(1).max(1000) }),
  z.object({ kind: z.literal("location"), lat: zLat, lng: zLng }),
]);

/** Routes under /orders/:id/messages for one side; the caller's router has already checked who is signed in. */
export function chatRouter(side: Side) {
  const r = Router({ mergeParams: true });
  const me = (req: any) => req.auth.id as string;
  r.get("/", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    const blocked = await blockState(o, side, me(req));
    const rows = await q("SELECT * FROM order_messages WHERE order_id=$1 ORDER BY created_at, id", [o.id]);
    // After blocking someone you no longer see what they sent; your own messages stay.
    const items = rows.filter((m) => blocked !== "me" || m.sender_type === side)
      .map((m) => ({ ...serialize(m), reported: m.sender_type !== side && !!m.reported_at }));
    res.json({ open: chatOpen(o), blocked, items });
  });
  r.post("/", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    res.status(201).json(await insert(o, side, me(req), parse(sendSchema, req.body)));
  });
  r.post("/photo", uploader("private").single("file"), async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    if (!req.file) throw bad("file_required", "اختر صورة");
    await verifyUpload(req.file, ["image"], "يُسمح بالصور فقط");
    res.status(201).json(await insert(o, side, me(req), { kind: "photo", file: req.file.filename, mime: req.file.mimetype }));
  });
  r.post("/:messageId/report", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    const { reason } = parse(z.object({ reason: z.enum(REASONS).default("other") }), req.body ?? {});
    const id = String(req.params.messageId);
    if (!z.string().uuid().safeParse(id).success) throw notFound();
    const m = await one("SELECT id, sender_type, reported_at FROM order_messages WHERE id=$1 AND order_id=$2", [id, o.id]);
    if (!m || m.sender_type === side) throw notFound();
    if (!m.reported_at) {
      await q("UPDATE order_messages SET reported_at=now(), report_reason=$2 WHERE id=$1", [m.id, reason]);
      const who = side === "customer" ? "الزبون" : "الكابتن";
      await notifyAdmins("chat_report", `إبلاغ عن رسالة بالطلب ${o.order_no}`, `${who} أبلغ: ${REASON_AR[reason]}`, { order_id: o.id, message_id: m.id });
    }
    res.json({ ok: true });
  });
  r.post("/block", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    const peer = peerOf(o, side);
    if (!peer) throw bad("no_peer", "لا يوجد طرف آخر بهذا الطلب");
    await q("INSERT INTO chat_blocks(blocker_type, blocker_id, blocked_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [side, me(req), peer]);
    const who = side === "customer" ? "الزبون" : "الكابتن";
    await notifyAdmins("chat_block", `حظر بالمحادثة بالطلب ${o.order_no}`, `${who} حظر الطرف الآخر`, { order_id: o.id });
    res.json({ ok: true, blocked: "me" });
  });
  r.delete("/block", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    const peer = peerOf(o, side);
    if (peer) await q("DELETE FROM chat_blocks WHERE blocker_id=$1 AND blocked_id=$2", [me(req), peer]);
    res.json({ ok: true, blocked: await blockState(o, side, me(req)) });
  });
  r.post("/read", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    const n = await q("UPDATE order_messages SET read_at=now() WHERE order_id=$1 AND sender_type<>$2 AND read_at IS NULL RETURNING id", [o.id, side]);
    if (n.length) emit([rooms.customer(o.user_id), ...(o.captain_id ? [rooms.captain(o.captain_id)] : [])], "order:messages-read", { order_id: o.id, by: side });
    res.json({ ok: true });
  });
  return r;
}
