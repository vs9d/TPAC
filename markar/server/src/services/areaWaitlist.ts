import { pool, q } from "../db/pool.js";
import { coverageAt } from "./zones.js";
import { notify } from "./notify.js";

const MAX_PLACES = 5;
const NEAR = 0.01; // about a kilometre: the same neighbourhood

/** Outside working hours still counts as served: the customer can book a later time. */
async function served(lat: number, lng: number) {
  const c = await coverageAt(pool, lat, lng);
  return c.ok || c.reason === "hours";
}

/** The places a customer still waits for. */
export const myAreas = (userId: string) =>
  q<{ lat: number; lng: number }>("SELECT lat, lng FROM area_waitlist WHERE user_id=$1 AND notified_at IS NULL ORDER BY id DESC", [userId]);

/** «بلّغني»: one entry per neighbourhood, the newest few places only. */
export async function joinArea(userId: string, lat: number, lng: number) {
  if (await served(lat, lng)) return { covered: true, areas: await myAreas(userId) };
  await q("DELETE FROM area_waitlist WHERE user_id=$1 AND notified_at IS NULL AND abs(lat-$2) < $4 AND abs(lng-$3) < $4", [userId, lat, lng, NEAR]);
  await q("INSERT INTO area_waitlist(user_id, lat, lng) VALUES ($1,$2,$3)", [userId, lat, lng]);
  await q(`DELETE FROM area_waitlist WHERE user_id=$1 AND notified_at IS NULL
             AND id NOT IN (SELECT id FROM area_waitlist WHERE user_id=$1 AND notified_at IS NULL ORDER BY id DESC LIMIT ${MAX_PLACES})`, [userId]);
  return { covered: false, areas: await myAreas(userId) };
}

/** Where customers are waiting, for the zones map (places only, not who). */
export const waitingAreas = () =>
  q<{ id: string; lat: number; lng: number }>(
    `SELECT w.id, w.lat, w.lng FROM area_waitlist w JOIN users u ON u.id=w.user_id AND u.status='active' WHERE w.notified_at IS NULL ORDER BY w.id DESC LIMIT 2000`);

/** After zones or branches change: everyone whose place is served now hears about it, once. Returns how many customers. */
export async function announceAreas(): Promise<number> {
  const waiting = await q<{ id: string; lat: number; lng: number }>(
    `SELECT w.id, w.lat, w.lng FROM area_waitlist w JOIN users u ON u.id=w.user_id AND u.status='active'
      WHERE w.notified_at IS NULL AND EXISTS (SELECT 1 FROM zones z WHERE z.is_active AND z.kind='service'
        AND w.lat BETWEEN z.min_lat AND z.max_lat AND w.lng BETWEEN z.min_lng AND z.max_lng)`);
  const ready: string[] = [];
  for (const w of waiting) if (await served(w.lat, w.lng)) ready.push(w.id);
  if (!ready.length) return 0;
  const rows = await q<{ user_id: string }>("UPDATE area_waitlist SET notified_at=now() WHERE id = ANY($1::bigint[]) AND notified_at IS NULL RETURNING user_id", [ready]);
  const users = [...new Set(rows.map((r) => r.user_id))];
  void (async () => {
    for (const id of users) {
      await notify({ to: { type: "customer", id }, kind: "area_live", title: "مركار وصل لمنطقتك 🎉",
        body: "هسه نستقبل الطلبات بمنطقتك. افتح التطبيق واحجز غسلتك، والكابتن يجيك لمكانك", data: { url: "/", link: "/" } }).catch(() => {});
    }
  })();
  return users.length;
}

/** The zone or branch is already saved: a problem here must not look like a failed save. */
export const announceAreasSafely = () => announceAreas().catch((e) => { console.error("area waitlist", (e as Error).message); return 0; });
