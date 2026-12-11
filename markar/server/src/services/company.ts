import { Router, type Request } from "express";
import { one, pool, q, tx, type Db } from "../db/pool.js";
import { requirePerm } from "../lib/auth.js";
import { humanCode } from "../lib/crypto.js";
import { AppError, bad, conflict, forbidden, notFound } from "../lib/errors.js";
import { normalizeIraqiPhone } from "../lib/phone.js";
import { getSettings } from "../lib/settings.js";
import { parse, z, zId, zLat, zLng } from "../lib/validate.js";
import { audit } from "./audit.js";
import { post, sys } from "./ledger.js";
import { notify } from "./notify.js";
import { addEvent } from "./orderView.js";
import { createOrder } from "./orders.js";
import { quote } from "./pricing.js";

/**
 * Company accounts. A company's people book its cars "on account"; nothing is collected at the door.
 * When a wash finishes the company owes its total (ledger: company_receivable). Once a month (or when
 * staff choose) the finished, not yet invoiced washes become one invoice; staff record its payment.
 */

/** SQL: vehicle `v` is the user's own car, or a car of the company the user (param $2) belongs to. */
export const MY_VEHICLE = `((v.company_id IS NULL AND v.user_id=$2) OR v.company_id = (SELECT company_id FROM company_members WHERE user_id=$2))`;

const BAGHDAD = "Asia/Baghdad";
const fmt = (n: number) => Number(n).toLocaleString("en");

/** What a company owes right now: finished and running on-account washes not yet paid. */
export async function companyOwed(db: Db, companyId: string) {
  const r = await one<{ n: number }>(
    `SELECT COALESCE(sum(total - refunded_amount),0)::bigint n FROM orders
      WHERE company_id=$1 AND status<>'cancelled' AND payment_status='unpaid'`, [companyId], db);
  return Number(r?.n ?? 0);
}

/** Refuses a new on-account order that would take the company past its credit limit. Call with the company row locked. */
export async function assertCompanyCredit(db: Db, companyId: string, add: number) {
  const co = await one("SELECT credit_limit FROM companies WHERE id=$1", [companyId], db);
  const limit = Number(co?.credit_limit ?? 0);
  if (limit <= 0) return;
  const owed = await companyOwed(db, companyId);
  if (owed + add > limit) {
    throw bad("company_limit", `وصل حساب الشركة للحد المسموح (${fmt(limit)} د.ع). سدّدوا الفاتورة المفتوحة أو تواصلوا مع الإدارة`);
  }
}

/** A refund on a company order lowers what the company owes (it never goes to anyone's wallet). */
export async function companyRefund(c: Db, o: any, amount: number, reason: string, adminId: string) {
  if (!["closed", "completed"].includes(o.status)) throw conflict("not_refundable", "ألغِ الطلب الجاري بدلاً من الاسترداد الجزئي");
  if (o.payment_status !== "unpaid") throw conflict("invoice_paid", "فاتورة هذا الطلب مدفوعة، سجّل التسوية مع الشركة خارج النظام");
  const refundable = o.total - o.refunded_amount;
  if (amount > refundable) throw bad("amount_exceeds", `الحد الأقصى للاسترداد ${fmt(refundable)} د.ع`);
  if (o.invoice_id) {
    const inv = await one("SELECT status FROM company_invoices WHERE id=$1 FOR UPDATE", [o.invoice_id], c);
    if (inv?.status !== "issued") throw conflict("invoice_closed", "فاتورة هذا الطلب مغلقة");
  }
  const n = await one<{ n: number }>("SELECT count(*)::int n FROM ledger_transactions WHERE order_id=$1 AND kind='order_goodwill_refund'", [o.id], c);
  await post(c, { kind: "order_goodwill_refund", key: `order:${o.id}:refund:${(n?.n ?? 0) + 1}`, description: `خصم على فاتورة الشركة للطلب ${o.order_no}`,
    orderId: o.id, reason, actorType: "admin", actorId: adminId,
    entries: [{ account: await sys(c, "refund_expense"), amount: -amount }, { account: await sys(c, "company_receivable"), amount }] });
  const refunded = o.refunded_amount + amount;
  await q("UPDATE orders SET refunded_amount=$2, updated_at=now() WHERE id=$1", [o.id, refunded], c);
  await addEvent(c, o.id, "refund", "admin", adminId, `${amount} — ${reason} (يُخصم من فاتورة الشركة)`);
  if (o.invoice_id) await recalcInvoice(c, o.invoice_id);
  return { refunded };
}

async function recalcInvoice(c: Db, invoiceId: string) {
  await q(`UPDATE company_invoices i SET refunds = x.refunds, total = x.total FROM (
             SELECT COALESCE(sum(refunded_amount),0)::bigint refunds, COALESCE(sum(total - refunded_amount),0)::bigint total FROM orders WHERE invoice_id=$1) x
           WHERE i.id=$1`, [invoiceId], c);
}

// ------------------------------------------------------------------ people
async function managersOf(db: Db, companyId: string) {
  return q<{ user_id: string }>("SELECT user_id FROM company_members WHERE company_id=$1 AND role='manager'", [companyId], db);
}

/** Adds a person by phone. Someone who has never signed in gets an account now and finds the company when they do. */
async function addMember(companyId: string, phoneInput: string, role: "manager" | "member") {
  const phone = normalizeIraqiPhone(phoneInput);
  if (!phone) throw bad("phone_invalid", "رقم الهاتف غير صحيح");
  const out = await tx(async (c) => {
    const co = await one("SELECT id, name FROM companies WHERE id=$1 FOR UPDATE", [companyId], c);
    if (!co) throw notFound("الشركة غير موجودة");
    let u = await one("SELECT id, name, status FROM users WHERE phone=$1", [phone], c);
    if (!u) {
      u = await one(`INSERT INTO users(phone, referral_code, tier_id) VALUES ($1,$2,(SELECT id FROM loyalty_tiers ORDER BY min_points LIMIT 1)) RETURNING id, name, status`,
        [phone, `MK${humanCode(6)}`], c);
    }
    const cur = await one("SELECT company_id FROM company_members WHERE user_id=$1", [u.id], c);
    if (cur && cur.company_id !== companyId) throw conflict("member_elsewhere", "هذا الرقم مرتبط بشركة أخرى");
    if (cur) throw conflict("member_exists", "هذا الرقم مضاف للشركة مسبقاً");
    const n = await one<{ n: number }>("SELECT count(*)::int n FROM company_members WHERE company_id=$1", [companyId], c);
    if ((n?.n ?? 0) >= 200) throw bad("member_limit", "الحد الأقصى 200 شخص للشركة");
    await q("INSERT INTO company_members(company_id, user_id, role) VALUES ($1,$2,$3)", [companyId, u.id, role], c);
    return { user: u, company: co };
  });
  await notify({ to: { type: "customer", id: out.user.id }, kind: "company", title: `صرت ضمن حساب ${out.company.name} 🏢`,
    body: "تكدر تحجز غسلات سيارات الشركة على حسابها من التطبيق", data: { company_id: companyId } }).catch(() => {});
  return { user_id: out.user.id, phone, role };
}

async function setMemberRole(companyId: string, userId: string, role: "manager" | "member") {
  await tx(async (c) => {
    await one("SELECT id FROM companies WHERE id=$1 FOR UPDATE", [companyId], c);
    const m = await one("SELECT role FROM company_members WHERE company_id=$1 AND user_id=$2", [companyId, userId], c);
    if (!m) throw notFound("الشخص غير موجود بالشركة");
    if (m.role === "manager" && role !== "manager" && (await managersOf(c, companyId)).length <= 1) throw bad("last_manager", "لازم يبقى مدير واحد على الأقل");
    await q("UPDATE company_members SET role=$3 WHERE company_id=$1 AND user_id=$2", [companyId, userId, role], c);
  });
}

async function removeMember(companyId: string, userId: string) {
  await tx(async (c) => {
    await one("SELECT id FROM companies WHERE id=$1 FOR UPDATE", [companyId], c);
    const m = await one("SELECT role FROM company_members WHERE company_id=$1 AND user_id=$2", [companyId, userId], c);
    if (!m) throw notFound("الشخص غير موجود بالشركة");
    if (m.role === "manager" && (await managersOf(c, companyId)).length <= 1) throw bad("last_manager", "لازم يبقى مدير واحد على الأقل");
    await q("DELETE FROM company_members WHERE company_id=$1 AND user_id=$2", [companyId, userId], c);
  });
}

async function members(companyId: string) {
  return q(`SELECT m.user_id, m.role, m.added_at, u.name, u.phone, (u.last_seen_at IS NOT NULL) AS signed_in,
                   (SELECT count(*)::int FROM orders o WHERE o.company_id=m.company_id AND o.user_id=m.user_id AND o.status<>'cancelled'
                       AND o.created_at >= date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') AT TIME ZONE '${BAGHDAD}') AS month_orders
              FROM company_members m JOIN users u ON u.id=m.user_id WHERE m.company_id=$1
             ORDER BY m.role='manager' DESC, m.added_at`, [companyId]);
}

// -------------------------------------------------------------------- cars
const carSchema = z.object({
  vehicleTypeId: z.coerce.number().int(), make: z.string().trim().min(1).max(40), model: z.string().trim().min(1).max(40),
  year: z.coerce.number().int().min(1960).max(new Date().getFullYear() + 1).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(), plate: z.string().trim().max(20).nullable().optional(),
  nickname: z.string().trim().max(40).nullable().optional(),
});

async function companyCars(companyId: string) {
  return q(`SELECT v.*, t.name_ar AS type_ar, t.name_en AS type_en, t.icon,
                   (SELECT max(o.closed_at) FROM orders o WHERE o.vehicle_id=v.id AND o.status='closed') AS last_wash_at
              FROM customer_vehicles v JOIN vehicle_types t ON t.id=v.vehicle_type_id
             WHERE v.company_id=$1 AND v.deleted_at IS NULL ORDER BY v.created_at`, [companyId]);
}

async function addCar(companyId: string, addedBy: string, body: unknown) {
  const b = parse(carSchema, body);
  if (!(await one("SELECT 1 FROM vehicle_types WHERE id=$1 AND is_active", [b.vehicleTypeId]))) throw bad("vehicle_type", "نوع السيارة غير متاح");
  const n = await one<{ n: number }>("SELECT count(*)::int n FROM customer_vehicles WHERE company_id=$1 AND deleted_at IS NULL", [companyId]);
  if ((n?.n ?? 0) >= 300) throw bad("vehicle_limit", "الحد الأقصى 300 سيارة للشركة");
  return one(`INSERT INTO customer_vehicles(user_id, company_id, vehicle_type_id, make, model, year, color, plate, nickname, is_default)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false) RETURNING *`,
    [addedBy, companyId, b.vehicleTypeId, b.make, b.model, b.year ?? null, b.color ?? null, b.plate ?? null, b.nickname ?? null]);
}

async function updateCar(companyId: string, id: string, body: unknown) {
  const b = parse(carSchema.partial(), body);
  const v = await one(
    `UPDATE customer_vehicles SET vehicle_type_id=COALESCE($3,vehicle_type_id), make=COALESCE($4,make), model=COALESCE($5,model),
            year=COALESCE($6,year), color=COALESCE($7,color), plate=COALESCE($8,plate), nickname=COALESCE($9,nickname)
      WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL RETURNING *`,
    [id, companyId, b.vehicleTypeId ?? null, b.make ?? null, b.model ?? null, b.year ?? null, b.color ?? null, b.plate ?? null, b.nickname ?? null]);
  if (!v) throw notFound();
  return v;
}

// ------------------------------------------------------------------ figures
async function companyStats(companyId: string) {
  const [co, owed, month, open] = await Promise.all([
    one("SELECT credit_limit FROM companies WHERE id=$1", [companyId]),
    companyOwed(pool, companyId),
    one(`SELECT count(*)::int orders, COALESCE(sum(total - refunded_amount),0)::bigint spend, COALESCE(sum(company_discount),0)::bigint saved
           FROM orders WHERE company_id=$1 AND status='closed'
            AND closed_at >= date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') AT TIME ZONE '${BAGHDAD}'`, [companyId]),
    one(`SELECT count(*)::int n, COALESCE(sum(total),0)::bigint total, min(due_at) next_due FROM company_invoices WHERE company_id=$1 AND status='issued'`, [companyId]),
  ]);
  const limit = Number(co?.credit_limit ?? 0);
  return { owed, credit_limit: limit, available: limit > 0 ? Math.max(0, limit - owed) : null,
    month_orders: month.orders, month_spend: month.spend, month_saved: month.saved,
    open_invoices: open.n, open_total: open.total, next_due: open.next_due };
}

// ----------------------------------------------------------------- invoices
/**
 * Puts every finished on-account wash closed before `upTo` and not yet invoiced on one invoice.
 * `periodEnd` is the last calendar day the invoice covers (Baghdad).
 */
export async function issueInvoice(companyId: string, upTo: Date, periodEnd: string, actor: { type: "admin" | "system"; id: string | null }) {
  const inv = await tx(async (c) => {
    const co = await one("SELECT * FROM companies WHERE id=$1 FOR UPDATE", [companyId], c);
    if (!co) throw notFound("الشركة غير موجودة");
    const rows = await q(`SELECT id FROM orders WHERE company_id=$1 AND status='closed' AND invoice_id IS NULL AND closed_at < $2 FOR UPDATE`, [companyId, upTo], c);
    if (!rows.length) throw bad("nothing_to_invoice", "ماكو غسلات مكتملة بدون فاتورة");
    const ids = rows.map((r: any) => r.id);
    const sum = await one(`SELECT count(*)::int n, COALESCE(sum(subtotal),0)::bigint subtotal, COALESCE(sum(company_discount),0)::bigint discount,
                                  COALESCE(sum(refunded_amount),0)::bigint refunds, COALESCE(sum(total - refunded_amount),0)::bigint total,
                                  (min(closed_at) AT TIME ZONE '${BAGHDAD}')::date AS first_day
                             FROM orders WHERE id = ANY($1::uuid[])`, [ids], c);
    const snapshot = { name: co.name, contact_name: co.contact_name, phone: co.phone, email: co.email, address: co.address, tax_no: co.tax_no,
      discount_percent: Number(co.discount_percent) };
    const start = String(sum.first_day instanceof Date ? sum.first_day.toISOString().slice(0, 10) : sum.first_day).slice(0, 10);
    const i = await one(
      `INSERT INTO company_invoices(company_id, period_start, period_end, orders_count, subtotal, discount, refunds, total, company_snapshot, due_at, issued_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + make_interval(days => $10), $11) RETURNING *`,
      [companyId, start < periodEnd ? start : periodEnd, periodEnd, sum.n, sum.subtotal, sum.discount, sum.refunds, sum.total, JSON.stringify(snapshot),
        co.payment_terms_days, actor.id], c);
    await q("UPDATE orders SET invoice_id=$2 WHERE id = ANY($1::uuid[])", [ids, i.id], c);
    return i;
  });
  for (const m of await managersOf(pool, companyId)) {
    await notify({ to: { type: "customer", id: m.user_id }, kind: "company", title: `فاتورة جديدة ${inv.invoice_no} 🧾`,
      body: `${inv.orders_count} غسلة — ${fmt(inv.total)} د.ع`, data: { invoice_id: inv.id } }).catch(() => {});
  }
  return inv;
}

export async function markInvoicePaid(invoiceId: string, method: string, ref: string | null, adminId: string) {
  const inv = await tx(async (c) => {
    const i = await one("SELECT * FROM company_invoices WHERE id=$1 FOR UPDATE", [invoiceId], c);
    if (!i) throw notFound("الفاتورة غير موجودة");
    if (i.status !== "issued") throw conflict("invoice_closed", i.status === "paid" ? "الفاتورة مسددة مسبقاً" : "الفاتورة ملغاة");
    if (i.total > 0) {
      await post(c, { kind: "company_invoice_paid", key: `invoice:${invoiceId}:paid`, description: `تسديد فاتورة ${i.invoice_no}`,
        actorType: "admin", actorId: adminId, meta: { company_id: i.company_id, method, ref },
        entries: [{ account: await sys(c, "company_receipts"), amount: -i.total }, { account: await sys(c, "company_receivable"), amount: i.total }] });
    }
    await q("UPDATE orders SET payment_status='paid', paid_at=now(), updated_at=now() WHERE invoice_id=$1", [invoiceId], c);
    return one("UPDATE company_invoices SET status='paid', paid_at=now(), paid_method=$2, paid_ref=$3 WHERE id=$1 RETURNING *", [invoiceId, method, ref], c);
  });
  for (const m of await managersOf(pool, inv.company_id)) {
    await notify({ to: { type: "customer", id: m.user_id }, kind: "company", title: `استلمنا تسديد الفاتورة ${inv.invoice_no} ✅`,
      body: `${fmt(inv.total)} د.ع — شكراً لكم`, data: { invoice_id: inv.id } }).catch(() => {});
  }
  return inv;
}

export async function voidInvoice(invoiceId: string, reason: string) {
  return tx(async (c) => {
    const i = await one("SELECT * FROM company_invoices WHERE id=$1 FOR UPDATE", [invoiceId], c);
    if (!i) throw notFound("الفاتورة غير موجودة");
    if (i.status !== "issued") throw conflict("invoice_closed", "تكدر تلغي فاتورة مفتوحة بس");
    await q("UPDATE orders SET invoice_id=NULL WHERE invoice_id=$1", [invoiceId], c);
    return one("UPDATE company_invoices SET status='void', voided_at=now(), void_reason=$2 WHERE id=$1 RETURNING *", [invoiceId, reason], c);
  });
}

export async function invoiceDetail(invoiceId: string, companyId?: string) {
  const inv = await one(`SELECT i.*, c.name AS company_name FROM company_invoices i JOIN companies c ON c.id=i.company_id
                          WHERE i.id=$1 ${companyId ? "AND i.company_id=$2" : ""}`, companyId ? [invoiceId, companyId] : [invoiceId]);
  if (!inv) throw notFound("الفاتورة غير موجودة");
  const lines = await q(
    `SELECT o.id, o.order_no, o.closed_at, o.vehicle_snapshot, o.subtotal, o.company_discount, o.refunded_amount, o.total,
            s.name_ar AS service_name_ar, s.name_en AS service_name_en, u.name AS booked_by
       FROM orders o JOIN services s ON s.id=o.service_id JOIN users u ON u.id=o.user_id
      WHERE o.invoice_id=$1 ORDER BY o.closed_at`, [invoiceId]);
  // A void invoice no longer holds its orders; show the figures it was issued with.
  return { ...inv, lines };
}

/** Monthly invoicing: on the 1st (Baghdad) every company gets one invoice for what finished last month. */
export async function autoInvoice() {
  const s = (await getSettings()).companies;
  if (s && s.auto_invoice === false) return;
  const r = await one(`SELECT (date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') AT TIME ZONE '${BAGHDAD}') AS month_start,
                              ((date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') - interval '1 day')::date)::text AS period_end`);
  const due = await q<{ company_id: string }>(
    `SELECT DISTINCT company_id FROM orders WHERE company_id IS NOT NULL AND status='closed' AND invoice_id IS NULL AND closed_at < $1`, [r.month_start]);
  for (const d of due) {
    await issueInvoice(d.company_id, r.month_start, r.period_end, { type: "system", id: null })
      .catch((e) => { if (!(e instanceof AppError)) console.error("[auto-invoice]", d.company_id, e); });
  }
}

// ------------------------------------------------------------ customer API
async function membership(userId: string) {
  return one(`SELECT m.role, c.* FROM company_members m JOIN companies c ON c.id=m.company_id WHERE m.user_id=$1`, [userId]);
}
const publicCompany = (c: any) => ({ id: c.id, name: c.name, contact_name: c.contact_name, phone: c.phone, email: c.email, address: c.address,
  tax_no: c.tax_no, discount_percent: Number(c.discount_percent), payment_terms_days: c.payment_terms_days, status: c.status });

export function customerCompanyRouter() {
  const r = Router();
  const uid = (req: Request) => (req as any).auth.id as string;
  const need = async (req: Request, manager = false) => {
    const m = await membership(uid(req));
    if (!m) throw notFound("حسابك غير مرتبط بشركة");
    if (manager && m.role !== "manager") throw forbidden("هذا الإجراء لمدير حساب الشركة");
    return m;
  };

  r.get("/", async (req, res) => {
    const m = await membership(uid(req));
    if (!m) return void res.json(null);
    res.json({ company: publicCompany(m), role: m.role, stats: await companyStats(m.id) });
  });

  r.get("/vehicles", async (req, res) => res.json(await companyCars((await need(req)).id)));
  r.post("/vehicles", async (req, res) => { const m = await need(req, true); res.status(201).json(await addCar(m.id, uid(req), req.body)); });
  r.patch("/vehicles/:id", async (req, res) => { const m = await need(req, true); res.json(await updateCar(m.id, String(req.params.id), req.body)); });
  r.delete("/vehicles/:id", async (req, res) => {
    const m = await need(req, true);
    await q("UPDATE customer_vehicles SET deleted_at=now() WHERE id=$1 AND company_id=$2", [String(req.params.id), m.id]);
    res.json({ ok: true });
  });

  r.get("/members", async (req, res) => res.json(await members((await need(req, true)).id)));
  r.post("/members", async (req, res) => {
    const m = await need(req, true);
    const b = parse(z.object({ phone: z.string().min(6).max(20), role: z.enum(["manager", "member"]).default("member") }), req.body);
    res.status(201).json(await addMember(m.id, b.phone, b.role));
  });
  r.patch("/members/:userId", async (req, res) => {
    const m = await need(req, true);
    const b = parse(z.object({ role: z.enum(["manager", "member"]) }), req.body);
    await setMemberRole(m.id, parse(zId, req.params.userId), b.role);
    res.json({ ok: true });
  });
  r.delete("/members/:userId", async (req, res) => {
    const m = await need(req, true);
    await removeMember(m.id, parse(zId, req.params.userId));
    res.json({ ok: true });
  });

  // Managers see all of the company's orders; members see the ones they booked.
  r.get("/orders", async (req, res) => {
    const m = await need(req);
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month ?? "")) ? String(req.query.month) : null;
    res.json(await q(
      `SELECT o.id, o.order_no, o.status, o.total, o.refunded_amount, o.company_discount, o.created_at, o.closed_at, o.scheduled_at, o.vehicle_snapshot,
              o.payment_status, o.invoice_id, s.name_ar AS service_name_ar, s.name_en AS service_name_en, u.name AS booked_by, c.name AS captain_name,
              (o.user_id = $3) AS mine
         FROM orders o JOIN services s ON s.id=o.service_id JOIN users u ON u.id=o.user_id LEFT JOIN captains c ON c.id=o.captain_id
        WHERE o.company_id=$1 AND ($2::boolean OR o.user_id=$3)
          AND ($4::text IS NULL OR to_char(o.created_at AT TIME ZONE '${BAGHDAD}', 'YYYY-MM') = $4)
        ORDER BY o.created_at DESC LIMIT 200`, [m.id, m.role === "manager", uid(req), month]));
  });

  r.get("/invoices", async (req, res) => {
    const m = await need(req, true);
    res.json(await q(`SELECT id, invoice_no, period_start, period_end, orders_count, total, status, issued_at, due_at, paid_at
                        FROM company_invoices WHERE company_id=$1 AND status<>'void' ORDER BY issued_at DESC LIMIT 60`, [m.id]));
  });
  r.get("/invoices/:id", async (req, res) => {
    const m = await need(req, true);
    res.json(await invoiceDetail(parse(zId, req.params.id), m.id));
  });

  // Several company cars at once: the same service, place and time for each.
  const batch = z.object({ vehicleIds: z.array(zId).min(1).max(30), serviceId: z.coerce.number().int(),
    addonIds: z.array(z.coerce.number().int()).max(10).optional() });
  r.post("/batch-quote", async (req, res) => {
    const m = await need(req);
    const b = parse(batch, req.body);
    const cars = await q(`SELECT id, vehicle_type_id FROM customer_vehicles WHERE company_id=$1 AND deleted_at IS NULL AND id = ANY($2::uuid[])`, [m.id, b.vehicleIds]);
    if (cars.length !== new Set(b.vehicleIds).size) throw bad("vehicle_not_found", "اختر من سيارات الشركة");
    const items: { vehicleId: string; subtotal: number; discount: number; total: number }[] = [];
    for (const car of cars) {
      const qt = await quote(pool, uid(req), { vehicleTypeId: car.vehicle_type_id, serviceId: b.serviceId, addonIds: b.addonIds, paymentMethod: "company" });
      items.push({ vehicleId: car.id, subtotal: qt.subtotal, discount: qt.companyDiscount, total: qt.total });
    }
    const sum = (k: "subtotal" | "discount" | "total") => items.reduce((s, i) => s + i[k], 0);
    const stats = await companyStats(m.id);
    res.json({ items, subtotal: sum("subtotal"), discount: sum("discount"), total: sum("total"), available: stats.available });
  });
  r.post("/batch", async (req, res) => {
    await need(req);
    const b = parse(batch.extend({ lat: zLat, lng: zLng, addressText: z.string().max(200).nullable().optional(), notes: z.string().max(500).nullable().optional(),
      scheduledAt: z.string().datetime({ offset: true }).nullable().optional() }), req.body);
    const key = String(req.headers["idempotency-key"] ?? "").slice(0, 60) || null;
    const results: Record<string, unknown>[] = [];
    for (const vehicleId of [...new Set(b.vehicleIds)]) {
      try {
        const o = await createOrder(uid(req), { vehicleId, serviceId: b.serviceId, addonIds: b.addonIds, lat: b.lat, lng: b.lng,
          addressText: b.addressText ?? null, notes: b.notes ?? null, paymentMethod: "company", scheduledAt: b.scheduledAt ?? null,
          clientKey: key ? `${key}:${vehicleId}` : null });
        const row = await one("SELECT order_no FROM orders WHERE id=$1", [o.orderId]);
        results.push({ vehicleId, ok: true, order_id: o.orderId, order_no: row?.order_no });
      } catch (e: any) {
        if (!(e instanceof AppError)) throw e;
        results.push({ vehicleId, ok: false, code: e.code, message: e.message });
      }
    }
    res.status(results.some((x) => x.ok) ? 201 : 200).json({ results });
  });
  return r;
}

// --------------------------------------------------------------- admin API
const companySchema = z.object({
  name: z.string().trim().min(2).max(120), contact_name: z.string().trim().max(80).nullable().optional(),
  phone: z.string().trim().max(20).nullable().optional(), email: z.string().trim().email().max(120).nullable().optional().or(z.literal("").transform(() => null)),
  address: z.string().trim().max(200).nullable().optional(), tax_no: z.string().trim().max(40).nullable().optional(),
  // No .default() here: the same schema made .partial() checks edits, and defaults would overwrite unsent fields.
  discount_percent: z.coerce.number().min(0).max(50).optional(), credit_limit: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  payment_terms_days: z.coerce.number().int().min(0).max(90).optional(), status: z.enum(["active", "suspended"]).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});
const FIELDS = ["name", "contact_name", "phone", "email", "address", "tax_no", "discount_percent", "credit_limit", "payment_terms_days", "status", "notes"] as const;

export function adminCompanyRouter() {
  const r = Router();
  r.use(requirePerm("companies.manage"));
  const aid = (req: Request) => (req as any).auth.id as string;

  r.get("/", async (_req, res) => {
    res.json(await q(
      `SELECT c.*,
              (SELECT count(*)::int FROM company_members m WHERE m.company_id=c.id) AS members_count,
              (SELECT count(*)::int FROM customer_vehicles v WHERE v.company_id=c.id AND v.deleted_at IS NULL) AS cars_count,
              (SELECT COALESCE(sum(total - refunded_amount),0)::bigint FROM orders o WHERE o.company_id=c.id AND o.status<>'cancelled' AND o.payment_status='unpaid') AS owed,
              (SELECT COALESCE(sum(total - refunded_amount),0)::bigint FROM orders o WHERE o.company_id=c.id AND o.status='closed'
                  AND o.closed_at >= date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') AT TIME ZONE '${BAGHDAD}') AS month_spend,
              (SELECT count(*)::int FROM company_invoices i WHERE i.company_id=c.id AND i.status='issued') AS open_invoices,
              (SELECT count(*)::int FROM company_invoices i WHERE i.company_id=c.id AND i.status='issued' AND i.due_at < now()) AS overdue_invoices
         FROM companies c ORDER BY c.status='active' DESC, c.created_at DESC`));
  });
  r.post("/", async (req, res) => {
    const b = { discount_percent: 0, credit_limit: 0, payment_terms_days: 15, status: "active", ...parse(companySchema, req.body) };
    const c = await one(`INSERT INTO companies(${FIELDS.join(",")}) VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
      FIELDS.map((f) => (b as any)[f] ?? null));
    await audit(pool, req, "company.create", "companies", c.id, null, b);
    res.status(201).json(c);
  });
  r.patch("/:id", async (req, res) => {
    const id = parse(zId, req.params.id);
    const b = parse(companySchema.partial(), req.body) as Record<string, unknown>;
    const before = await one("SELECT * FROM companies WHERE id=$1", [id]);
    if (!before) throw notFound();
    const keys = FIELDS.filter((f) => b[f] !== undefined);
    if (!keys.length) return void res.json(before);
    const c = await one(`UPDATE companies SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(", ")}, updated_at=now() WHERE id=$1 RETURNING *`, [id, ...keys.map((k) => b[k])]);
    await audit(pool, req, "company.update", "companies", id, before, b);
    res.json(c);
  });
  r.get("/:id", async (req, res) => {
    const id = parse(zId, req.params.id);
    const c = await one("SELECT * FROM companies WHERE id=$1", [id]);
    if (!c) throw notFound();
    const [stats, people, cars, invoices, orders] = await Promise.all([
      companyStats(id), members(id), companyCars(id),
      q(`SELECT id, invoice_no, period_start, period_end, orders_count, total, status, issued_at, due_at, paid_at, paid_method, paid_ref, void_reason
           FROM company_invoices WHERE company_id=$1 ORDER BY issued_at DESC LIMIT 60`, [id]),
      q(`SELECT o.id, o.order_no, o.status, o.total, o.refunded_amount, o.payment_status, o.created_at, o.closed_at, o.vehicle_snapshot, o.invoice_id,
                s.name_ar AS service_name_ar, u.name AS booked_by, u.phone AS booked_by_phone
           FROM orders o JOIN services s ON s.id=o.service_id JOIN users u ON u.id=o.user_id WHERE o.company_id=$1 ORDER BY o.created_at DESC LIMIT 100`, [id]),
    ]);
    const uninvoiced = await one(`SELECT count(*)::int n, COALESCE(sum(total - refunded_amount),0)::bigint total FROM orders
                                   WHERE company_id=$1 AND status='closed' AND invoice_id IS NULL`, [id]);
    res.json({ company: c, stats: { ...stats, uninvoiced_orders: uninvoiced.n, uninvoiced_total: uninvoiced.total }, members: people, cars, invoices, orders });
  });

  r.post("/:id/members", async (req, res) => {
    const id = parse(zId, req.params.id);
    const b = parse(z.object({ phone: z.string().min(6).max(20), role: z.enum(["manager", "member"]).default("member") }), req.body);
    const out = await addMember(id, b.phone, b.role);
    await audit(pool, req, "company.member_add", "companies", id, null, out);
    res.status(201).json(out);
  });
  r.patch("/:id/members/:userId", async (req, res) => {
    const id = parse(zId, req.params.id);
    const b = parse(z.object({ role: z.enum(["manager", "member"]) }), req.body);
    await setMemberRole(id, parse(zId, req.params.userId), b.role);
    await audit(pool, req, "company.member_role", "companies", id, null, { user_id: req.params.userId, role: b.role });
    res.json({ ok: true });
  });
  r.delete("/:id/members/:userId", async (req, res) => {
    const id = parse(zId, req.params.id);
    await removeMember(id, parse(zId, req.params.userId));
    await audit(pool, req, "company.member_remove", "companies", id, null, { user_id: req.params.userId });
    res.json({ ok: true });
  });

  r.post("/:id/vehicles", async (req, res) => {
    const id = parse(zId, req.params.id);
    const owner = await one("SELECT user_id FROM company_members WHERE company_id=$1 ORDER BY role='manager' DESC, added_at LIMIT 1", [id]);
    if (!owner) throw bad("no_members", "أضف مدير الحساب أولاً، بعدها السيارات");
    const v = await addCar(id, owner.user_id, req.body);
    await audit(pool, req, "company.car_add", "companies", id, null, v);
    res.status(201).json(v);
  });
  r.patch("/:id/vehicles/:vid", async (req, res) => {
    res.json(await updateCar(parse(zId, req.params.id), parse(zId, req.params.vid), req.body));
  });
  r.delete("/:id/vehicles/:vid", async (req, res) => {
    const id = parse(zId, req.params.id);
    await q("UPDATE customer_vehicles SET deleted_at=now() WHERE id=$1 AND company_id=$2", [parse(zId, req.params.vid), id]);
    await audit(pool, req, "company.car_remove", "companies", id, null, { vehicle_id: req.params.vid });
    res.json({ ok: true });
  });

  /** Invoice now: everything finished and not yet invoiced, up to this moment. */
  r.post("/:id/invoices", async (req, res) => {
    const id = parse(zId, req.params.id);
    const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    const inv = await issueInvoice(id, new Date(), today, { type: "admin", id: aid(req) });
    await audit(pool, req, "company.invoice_issue", "company_invoices", inv.id, null, { total: inv.total, orders: inv.orders_count });
    res.status(201).json(inv);
  });
  return r;
}

export function adminInvoiceRouter() {
  const r = Router();
  r.use(requirePerm("companies.manage"));
  const aid = (req: Request) => (req as any).auth.id as string;
  r.get("/:id", async (req, res) => res.json(await invoiceDetail(parse(zId, req.params.id))));
  r.post("/:id/pay", async (req, res) => {
    const id = parse(zId, req.params.id);
    const b = parse(z.object({ method: z.enum(["cash", "transfer", "zaincash", "cheque", "other"]), ref: z.string().trim().max(80).nullable().optional() }), req.body);
    const inv = await markInvoicePaid(id, b.method, b.ref ?? null, aid(req));
    await audit(pool, req, "company.invoice_paid", "company_invoices", id, null, b);
    res.json(inv);
  });
  r.post("/:id/void", async (req, res) => {
    const id = parse(zId, req.params.id);
    const b = parse(z.object({ reason: z.string().trim().min(3).max(300) }), req.body);
    const inv = await voidInvoice(id, b.reason);
    await audit(pool, req, "company.invoice_void", "company_invoices", id, null, null, b.reason);
    res.json(inv);
  });
  return r;
}
