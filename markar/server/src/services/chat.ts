import { Router } from "express";
import { one, q } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { uploader } from "../lib/http.js";
import { parse, z, zLat, zLng } from "../lib/validate.js";
import { emit, rooms } from "../realtime/bus.js";
import { messagePhotoUrl } from "./media.js";
import { sendNative } from "./nativePush.js";
import { sendPush } from "./notify.js";

/*
 * Chat between the customer and the captain of one order. It opens once a captain has the job and closes when the job
 * ends; afterwards both sides (and staff, for complaints) can still read it. Messages are not stored as notifications:
 * they arrive over the socket, plus a phone notification for the other side.
 */
export type Side = "customer" | "captain";
const OPEN = ["accepted", "en_route", "arrived", "washing"];

type Order = { id: string; order_no: string; status: string; user_id: string; captain_id: string | null };
export const chatOpen = (o: Order) => !!o.captain_id && OPEN.includes(o.status);

export function serialize(m: any) {
  return { id: m.id, order_id: m.order_id, sender_type: m.sender_type, kind: m.kind, body: m.body, lat: m.lat, lng: m.lng,
    url: m.kind === "photo" ? messagePhotoUrl(m.id) : null, created_at: m.created_at, read_at: m.read_at };
}

export async function listMessages(orderId: string) {
  const rows = await q("SELECT * FROM order_messages WHERE order_id=$1 ORDER BY created_at, id", [orderId]);
  return rows.map(serialize);
}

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
    res.json({ open: chatOpen(o), items: await listMessages(o.id) });
  });
  r.post("/", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    res.status(201).json(await insert(o, side, me(req), parse(sendSchema, req.body)));
  });
  r.post("/photo", uploader("private").single("file"), async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    if (!req.file) throw bad("file_required", "اختر صورة");
    if (!/^image\//.test(req.file.mimetype)) throw bad("file_type", "يُسمح بالصور فقط");
    res.status(201).json(await insert(o, side, me(req), { kind: "photo", file: req.file.filename, mime: req.file.mimetype }));
  });
  r.post("/read", async (req: any, res) => {
    const o = await load(side, String(req.params.id), me(req));
    const n = await q("UPDATE order_messages SET read_at=now() WHERE order_id=$1 AND sender_type<>$2 AND read_at IS NULL RETURNING id", [o.id, side]);
    if (n.length) emit([rooms.customer(o.user_id), ...(o.captain_id ? [rooms.captain(o.captain_id)] : [])], "order:messages-read", { order_id: o.id, by: side });
    res.json({ ok: true });
  });
  return r;
}
