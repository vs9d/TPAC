import { one, pool, q, tx, type Db } from "../db/pool.js";
import { bad, conflict, notFound } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import { emit, getIo, rooms } from "../realtime/bus.js";
import { holdOnDemand } from "./booking.js";
import { post, sys, walletOf } from "./ledger.js";
import { Effects, notify, notifyAdmins } from "./notify.js";
import { addEvent, broadcastOrder, forAudience, loadOrder } from "./orderView.js";
import { estimate } from "./routing.js";

/**
 * VIP «كابتن ثاني»: once the main captain has the job, nearby free captains are asked to join as the helper.
 * The first to accept wins; the main captain cannot start washing until the helper has joined, or chooses to
 * finish alone (the extra fee then goes back to the customer).
 */
const LIVE = ["accepted", "en_route", "arrived"];

/** Free captains who could help on this order: active, online, not on a job or helping, allowed in its zone. */
async function helperCandidates(db: Db, o: any, captainId?: string) {
  const s = await getSettings(db);
  return q<{ id: string; name: string; lat: number | null; lng: number | null; distance_m: number | null }>(
    `SELECT c.id, c.name, c.lat, c.lng,
            CASE WHEN c.lat IS NULL THEN NULL ELSE haversine_m(c.lat, c.lng, $1, $2) END AS distance_m
       FROM captains c
      WHERE c.status='active' AND c.is_online AND c.id <> $3
        AND ($6::uuid IS NULL OR c.id = $6)
        AND (c.lat IS NULL OR haversine_m(c.lat, c.lng, $1, $2) <= $5::float8)
        AND NOT EXISTS (SELECT 1 FROM orders x WHERE (x.captain_id=c.id OR x.helper_id=c.id) AND x.status IN ('accepted','en_route','arrived','washing'))
        AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.captain_id=c.id AND f.status='pending')
        AND ($4::int IS NULL
             OR NOT EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id=c.id)
             OR EXISTS (SELECT 1 FROM captain_zones cz WHERE cz.captain_id=c.id AND cz.zone_id=$4))
      ORDER BY distance_m ASC NULLS LAST LIMIT 30`,
    [o.lat, o.lng, o.captain_id, o.zone_id, s.dispatch.search_radius_km * 1000 * 1.5, captainId ?? null], db);
}

export function emitHelperGone(orderId: string) {
  getIo()?.emit("helper:gone", { order_id: orderId });
}

const view = async (orderId: string) => ({ ...forAudience(await loadOrder(pool, orderId), "captain"), customer_phone: null });

/** Invites free nearby captains to join as the second captain. Safe to call repeatedly. */
export async function requestHelper(orderId: string) {
  const o = await one("SELECT * FROM orders WHERE id=$1", [orderId]);
  if (!o || o.captains_needed !== 2 || o.helper_id || !LIVE.includes(o.status)) return { invited: 0 };
  const cands = await helperCandidates(pool, o);
  const v = await view(orderId);
  for (const c of cands) {
    emit(rooms.captain(c.id), "helper:new", { order: v, distance_m: c.distance_m == null ? null : Math.round(c.distance_m) });
    await notify({ to: { type: "captain", id: c.id }, kind: "helper_request", title: "مطلوب كابتن ثاني 🤝",
      body: `${v.service_name_ar} • ${v.zone_name_ar ?? ""} — انضم وساعد بالغسلة`, data: { order_id: orderId } });
  }
  await q("UPDATE orders SET updated_at=now() WHERE id=$1", [orderId]);
  if (!cands.length) await notifyAdmins("order_issue", `الطلب ${o.order_no} يحتاج كابتن ثاني`, "ماكو كابتن فارغ قريب حالياً — عيّن واحد يدوياً", { order_id: orderId });
  return { invited: cands.length };
}

/** Orders waiting for a second captain that this captain could join now. */
export async function helperRequestsFor(captainId: string) {
  const open = await q("SELECT * FROM orders WHERE captains_needed=2 AND helper_id IS NULL AND status = ANY($1) AND captain_id <> $2 ORDER BY accepted_at LIMIT 20", [LIVE, captainId]);
  const out = [];
  for (const o of open) {
    const me = (await helperCandidates(pool, o, captainId))[0];
    if (!me) continue;
    out.push({ order: await view(o.id), distance_m: me.distance_m == null ? null : Math.round(me.distance_m),
      eta_seconds: me.lat == null ? null : estimate({ lat: me.lat, lng: me.lng! }, o).durationS });
  }
  return out;
}

/** A captain joins as the second captain. Exactly one can win. */
export async function acceptHelp(captainId: string, orderId: string) {
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o || o.captains_needed !== 2 || !LIVE.includes(o.status)) throw conflict("help_unavailable", "هذا الطلب ما يحتاج كابتن ثاني الآن");
    if (o.helper_id) throw conflict("help_taken", "انضم كابتن ثاني لهذا الطلب قبلك");
    await one("SELECT id FROM captains WHERE id=$1 FOR UPDATE", [captainId], c);
    const me = (await helperCandidates(c, o, captainId))[0];
    if (!me) throw conflict("not_eligible", "ما تكدر تنضم: عندك طلب نشط أو الطلب خارج منطقتك");
    try {
      await q("UPDATE orders SET helper_id=$2, helper_joined_at=now(), updated_at=now() WHERE id=$1", [orderId, captainId], c);
    } catch (e: any) {
      if (e?.code === "23505") throw conflict("captain_busy", "عندك طلب نشط بالفعل");
      throw e;
    }
    const eta = me.lat == null ? 1200 : estimate({ lat: me.lat, lng: me.lng! }, o).durationS;
    await holdOnDemand(c, orderId, captainId, Math.ceil(eta / 60) + (o.duration_min ?? 45), "helper");
    await addEvent(c, orderId, "helper_joined", "captain", captainId, me.name);
    fx.add(async () => {
      emitHelperGone(orderId);
      await broadcastOrder(pool, orderId);
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "انضم الكابتن الثاني 🤝",
        body: `الكابتن ${me.name} راح يساعد بغسلتك`, data: { order_id: orderId } });
      await notify({ to: { type: "captain", id: o.captain_id }, kind: "helper_joined", title: "انضم الكابتن الثاني",
        body: `الكابتن ${me.name} جاي يساعدك بالطلب ${o.order_no}`, data: { order_id: orderId } });
    });
  });
  await fx.flush();
}

/** Admin picks the second captain (or removes the current one and asks again). */
export async function adminSetHelper(orderId: string, adminId: string, captainId: string | null) {
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o) throw notFound();
    if (o.captains_needed !== 2) throw bad("no_second_captain", "هذا الطلب بكابتن واحد");
    if (!LIVE.includes(o.status) && o.status !== "scheduled") throw conflict("helper_locked", "ما يمكن تغيير الكابتن الثاني بهذه المرحلة");
    const prev = o.helper_id as string | null;
    await q("DELETE FROM captain_bookings WHERE order_id=$1 AND role='helper'", [orderId], c);
    await q("UPDATE orders SET helper_id=NULL, helper_joined_at=NULL WHERE id=$1", [orderId], c);
    if (captainId) {
      if (captainId === o.captain_id) throw bad("same_captain", "اختر كابتن غير الكابتن الأساسي");
      const k = await one("SELECT id, name, status FROM captains WHERE id=$1", [captainId], c);
      if (!k || k.status !== "active") throw bad("captain_unavailable", "الكابتن غير متاح");
      if (o.status === "scheduled") {
        const { reserveCaptain } = await import("./booking.js");
        const r = await reserveCaptain(c, orderId, new Date(o.scheduled_at), o.duration_min ?? 45, null, captainId, "helper", [o.captain_id]);
        if (r.id !== captainId) throw conflict("captain_busy", "الكابتن المختار مشغول بهذا الموعد");
        await q("UPDATE orders SET helper_id=$2 WHERE id=$1", [orderId, captainId], c);
      } else {
        const busy = await one(`SELECT 1 FROM orders WHERE (captain_id=$1 OR helper_id=$1) AND status IN ('accepted','en_route','arrived','washing')`, [captainId], c);
        if (busy) throw conflict("captain_busy", "الكابتن عنده طلب نشط");
        await q("UPDATE orders SET helper_id=$2, helper_joined_at=now() WHERE id=$1", [orderId, captainId], c);
        await holdOnDemand(c, orderId, captainId, (o.duration_min ?? 45) + 30, "helper");
      }
      await addEvent(c, orderId, "helper_joined", "admin", adminId, `تعيين يدوي: ${k.name}`);
      fx.add(() => notify({ to: { type: "captain", id: captainId }, kind: "assigned", title: "أُضفت ككابتن ثاني",
        body: `ساعد بالطلب ${o.order_no}`, data: { order_id: orderId } }));
    }
    if (prev && prev !== captainId) fx.add(async () => {
      emit(rooms.captain(prev), "order:cancelled", { order_id: orderId, reason: "reassigned" });
      emit(rooms.captain(prev), "schedule:update", {});
      await notify({ to: { type: "captain", id: prev }, kind: "order_reassigned", title: "تغيّر الكابتن الثاني", body: `ما عاد مطلوب منك بالطلب ${o.order_no}`, data: {} });
    });
    fx.add(async () => {
      if (captainId) emitHelperGone(orderId);
      await broadcastOrder(pool, orderId);
      if (!captainId) await requestHelper(orderId);
    });
  });
  await fx.flush();
}

/**
 * The job goes ahead with one captain: the second-captain fee comes off the order (and back to the customer's
 * wallet when it was already paid). Allowed for the main captain before washing starts, and for staff.
 */
export async function dropSecondCaptain(orderId: string, actor: { type: "captain" | "admin"; id: string }) {
  const fx = new Effects();
  await tx(async (c) => {
    const o = await one("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId], c);
    if (!o || (actor.type === "captain" && o.captain_id !== actor.id)) throw notFound();
    if (o.captains_needed !== 2) throw bad("no_second_captain", "هذا الطلب بكابتن واحد");
    if (!["scheduled", ...LIVE].includes(o.status)) throw conflict("helper_locked", "ما يمكن التغيير بهذه المرحلة");
    if (actor.type === "captain" && o.helper_joined_at) throw conflict("helper_joined", "الكابتن الثاني منضم بالفعل");
    const fee = Number(o.extra_captain_fee);
    const back = Math.min(fee, Number(o.total));
    const items = (o.items ?? []).filter((i: any) => i.kind !== "extra_captain");
    await q(`UPDATE orders SET captains_needed=1, extra_captain_fee=0, helper_id=NULL, helper_joined_at=NULL, items=$2,
                    subtotal=subtotal-$3, gross_value=GREATEST(gross_value-$3, 0), total=total-$4, updated_at=now() WHERE id=$1`,
      [orderId, JSON.stringify(items), fee, back], c);
    await q("DELETE FROM captain_bookings WHERE order_id=$1 AND role='helper'", [orderId], c);
    if (back > 0 && o.payment_status === "paid" && (o.payment_method === "wallet" || o.payment_method === "gateway")) {
      await post(c, { kind: "order_refund", key: `order:${orderId}:second-captain-refund`, description: `استرداد مبلغ الكابتن الثاني ${o.order_no}`, orderId,
        actorType: actor.type, actorId: actor.id,
        entries: [{ account: await sys(c, "escrow"), amount: -back }, { account: await walletOf(c, o.user_id), amount: back }] });
    }
    await addEvent(c, orderId, "helper_dropped", actor.type, actor.id, `بدون كابتن ثاني — ${back.toLocaleString("en")} د.ع`);
    fx.add(async () => {
      emitHelperGone(orderId);
      if (o.helper_id) {
        emit(rooms.captain(o.helper_id), "order:cancelled", { order_id: orderId, reason: "reassigned" });
        emit(rooms.captain(o.helper_id), "schedule:update", {});
      }
      await broadcastOrder(pool, orderId);
      const paid = o.payment_status === "paid" && (o.payment_method === "wallet" || o.payment_method === "gateway");
      await notify({ to: { type: "customer", id: o.user_id }, kind: "order_status", title: "غسلتك بكابتن واحد",
        body: back > 0 ? `ما توفر كابتن ثاني، فشلنا مبلغه (${back.toLocaleString("en")} د.ع)${paid ? " ورجعناه لمحفظتك" : " من الحساب"}` : "ما توفر كابتن ثاني",
        data: { order_id: orderId } });
      await notifyAdmins("order_issue", `الطلب ${o.order_no} صار بكابتن واحد`, actor.type === "captain" ? "اختار الكابتن الإكمال بدون مساعد" : "بقرار الإدارة", { order_id: orderId });
    });
  });
  await fx.flush();
}

/** Re-invites captains for orders still waiting for their second captain (every few minutes). */
export async function sweepHelpers() {
  const rows = await q<{ id: string }>(
    `SELECT id FROM orders WHERE captains_needed=2 AND helper_id IS NULL AND status IN ('accepted','en_route','arrived')
        AND updated_at < now() - interval '3 minutes' LIMIT 20`);
  for (const r of rows) await requestHelper(r.id).catch(() => {});
  return rows.length;
}
