import { announceAreasSafely } from "./areaWaitlist.js";
import { Router, type NextFunction, type Request, type Response } from "express";
import { one, pool, q, tx, type Db } from "../db/pool.js";
import { requirePerm } from "../lib/auth.js";
import { hashPassword } from "../lib/crypto.js";
import { bad, conflict, forbidden, notFound } from "../lib/errors.js";
import { normalizeIraqiPhone } from "../lib/phone.js";
import { parse, z, zId } from "../lib/validate.js";
import { audit } from "./audit.js";
import { notify } from "./notify.js";

/**
 * Branches: a city run by a partner. Its zones, captains, orders and customers belong to it, and its staff
 * see only those. Rows without a branch belong to the head office. The rule is enforced here, on the
 * server: a branch account can call only the routes listed in BRANCH_ROUTES, and each of those filters by
 * the account's branch.
 */

const BAGHDAD = "Asia/Baghdad";
export const branchOf = (req: Request): number | null => req.auth?.branchId ?? null;

// ------------------------------------------------------------ the gate
/** The only staff routes a branch account may call (method + path under /api/admin). */
const BRANCH_ROUTES: [string, RegExp][] = [
  ["GET", /^\/me$/], ["GET", /^\/notifications$/], ["POST", /^\/notifications\/read$/],
  ["GET", /^\/dashboard(\/series)?$/],
  ["GET", /^\/map(\/bookings)?$/], ["GET", /^\/map\/captains\/[\w-]+$/],
  ["GET", /^\/orders$/], ["GET", /^\/orders\/[\w-]+(\/captains)?$/],
  ["POST", /^\/orders\/[\w-]+\/(reschedule|cancel|refund|reassign|helper|solo|retry|resolve-issue)$/],
  ["GET", /^\/availability$/], ["GET", /^\/late-orders$/], ["POST", /^\/booking-blocks$/], ["DELETE", /^\/booking-blocks\/\d+$/],
  ["GET", /^\/customers$/], ["GET", /^\/customers\/[\w-]+$/], ["POST", /^\/customers\/[\w-]+\/status$/],
  ["GET", /^\/captains$/], ["POST", /^\/captains$/], ["GET", /^\/captains\/[\w-]+$/], ["PATCH", /^\/captains\/[\w-]+$/],
  ["POST", /^\/captains\/[\w-]+\/(status|force-offline|wallet-adjust|settle)$/],
  ["POST", /^\/documents\/[\w-]+\/review$/], ["GET", /^\/documents\/[\w-]+\/file$/],
  ["GET", /^\/withdrawals$/], ["POST", /^\/withdrawals\/[\w-]+\/process$/],
  ["GET", /^\/zones$/], ["GET", /^\/zones\/search$/], ["POST", /^\/zones$/], ["PUT", /^\/zones\/\d+$/], ["DELETE", /^\/zones\/\d+$/],
  // read-only reference data the pages need
  ["GET", /^\/(vehicle-types|services|prices|sounds|settings|captain-share)$/],
  // their own branch
  ["GET", /^\/branch$/], ["GET", /^\/branch\/prices$/], ["PUT", /^\/branch\/prices$/],
  ["GET", /^\/branch\/statements$/], ["GET", /^\/branch\/statements\/[\w-]+$/],
];

export function branchGate(req: Request, _res: Response, next: NextFunction) {
  if (!branchOf(req)) return next();
  const ok = BRANCH_ROUTES.some(([m, re]) => m === req.method && re.test(req.path));
  next(ok ? undefined : forbidden("هذا القسم للإدارة العامة فقط"));
}

/** Throws unless the row belongs to the caller's branch (head office: always allowed). */
async function inBranch(req: Request, sql: string, id: unknown) {
  const b = branchOf(req);
  if (!b) return;
  const r = await one<{ b: number | null }>(sql, [id]);
  if (!r) throw notFound();
  if (r.b !== b) throw notFound();
}
export const scopeOrder = (req: Request, id: string) => inBranch(req, "SELECT branch_id AS b FROM orders WHERE id=$1::uuid", id);
export const scopeCaptain = (req: Request, id: string) => inBranch(req, "SELECT branch_id AS b FROM captains WHERE id=$1::uuid", id);
export const scopeZone = (req: Request, id: number) => inBranch(req, "SELECT branch_id AS b FROM zones WHERE id=$1", id);
export const scopeDocument = (req: Request, id: string) =>
  inBranch(req, "SELECT c.branch_id AS b FROM captain_documents d JOIN captains c ON c.id=d.captain_id WHERE d.id=$1::uuid", id);
export const scopeWithdrawal = (req: Request, id: string) =>
  inBranch(req, "SELECT c.branch_id AS b FROM withdrawals w JOIN captains c ON c.id=w.captain_id WHERE w.id=$1::uuid", id);
export async function scopeCustomer(req: Request, id: string) {
  const b = branchOf(req);
  if (!b) return;
  const r = await one(`SELECT 1 FROM users u WHERE u.id=$1::uuid AND (u.branch_id=$2 OR EXISTS (SELECT 1 FROM orders o WHERE o.user_id=u.id AND o.branch_id=$2))`, [id, b]);
  if (!r) throw notFound();
}
/** A branch account may only use zones of its own branch. */
export async function scopeZoneIds(req: Request, ids: number[] | undefined) {
  const b = branchOf(req);
  if (!b || !ids?.length) return;
  const r = await one<{ n: number }>("SELECT count(*)::int n FROM zones WHERE id = ANY($1::int[]) AND branch_id = $2", [ids, b]);
  if (r!.n !== new Set(ids).size) throw forbidden("اختر من مناطق فرعك فقط");
}

/** A captain belongs to the branch most of their zones belong to (kept when they have no zones). */
export async function syncCaptainBranch(db: Db, captainId: string) {
  await q(`UPDATE captains c SET branch_id = s.branch_id
             FROM (SELECT z.branch_id FROM captain_zones cz JOIN zones z ON z.id=cz.zone_id WHERE cz.captain_id=$1
                    GROUP BY z.branch_id ORDER BY count(*) DESC, z.branch_id NULLS LAST LIMIT 1) s
            WHERE c.id=$1`, [captainId], db);
}

// ------------------------------------------------------------ statements
export type Totals = { orders_count: number; revenue: number; cash: number; electronic: number; captain_earnings: number;
  mrcar_share_percent: number; mrcar_share: number; branch_net: number; due_amount: number };

/** What the branch earned in [from, to] (Baghdad dates, inclusive) and who owes whom. */
export async function branchTotals(db: Db, branchId: number, from: string, to: string): Promise<Totals> {
  const br = await one("SELECT mrcar_share_percent FROM branches WHERE id=$1", [branchId], db);
  if (!br) throw notFound("الفرع غير موجود");
  const r = await one(
    `SELECT count(*)::int AS orders_count,
            COALESCE(sum(total - refunded_amount),0)::bigint AS revenue,
            COALESCE(sum(total - refunded_amount) FILTER (WHERE payment_method='cash'),0)::bigint AS cash,
            COALESCE(sum(COALESCE(captain_earning,0) + COALESCE(helper_earning,0)),0)::bigint AS captain_earnings
       FROM orders WHERE branch_id=$1 AND status='closed'
        AND (closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $2::date AND $3::date`, [branchId, from, to], db);
  const pct = Number(br.mrcar_share_percent);
  const revenue = Number(r.revenue), cash = Number(r.cash), captains = Number(r.captain_earnings);
  const electronic = revenue - cash;
  const mrcar = Math.round((revenue * pct) / 100);
  return { orders_count: r.orders_count, revenue, cash, electronic, captain_earnings: captains, mrcar_share_percent: pct,
    mrcar_share: mrcar, branch_net: revenue - captains - mrcar, due_amount: mrcar - electronic };
}

export async function issueStatement(branchId: number, from: string, to: string, adminId: string | null) {
  if (to < from) throw bad("range_invalid", "تاريخ النهاية قبل البداية");
  return tx(async (c) => {
    await q("SELECT 1 FROM branches WHERE id=$1 FOR UPDATE", [branchId], c);
    const overlap = await one(`SELECT statement_no FROM branch_statements WHERE branch_id=$1 AND status<>'void'
                                 AND daterange(period_start, period_end, '[]') && daterange($2::date, $3::date, '[]')`, [branchId, from, to], c);
    if (overlap) throw conflict("statement_overlap", `اكو كشف (${overlap.statement_no}) يغطي جزء من هالفترة، ألغيه أول إذا تريد تعيده`);
    const t = await branchTotals(c, branchId, from, to);
    return one(`INSERT INTO branch_statements(branch_id, period_start, period_end, orders_count, revenue, cash, electronic, captain_earnings,
                                              mrcar_share_percent, mrcar_share, branch_net, due_amount, created_by)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [branchId, from, to, t.orders_count, t.revenue, t.cash, t.electronic, t.captain_earnings, t.mrcar_share_percent, t.mrcar_share,
        t.branch_net, t.due_amount, adminId], c);
  });
}

/** On the 1st (Baghdad) every live branch gets its statement for last month. */
export async function autoStatements() {
  const r = await one(`SELECT (date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') - interval '1 month')::date::text AS f,
                              (date_trunc('month', now() AT TIME ZONE '${BAGHDAD}') - interval '1 day')::date::text AS t`);
  const due = await q<{ id: number }>(
    `SELECT b.id FROM branches b WHERE b.status <> 'soon'
        AND NOT EXISTS (SELECT 1 FROM branch_statements s WHERE s.branch_id=b.id AND s.status<>'void'
                         AND daterange(s.period_start, s.period_end, '[]') && daterange($1::date, $2::date, '[]'))
        AND EXISTS (SELECT 1 FROM orders o WHERE o.branch_id=b.id AND o.status='closed'
                     AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date)`, [r.f, r.t]);
  for (const b of due) await issueStatement(b.id, r.f, r.t, null).catch((e) => console.error("[branch-statement]", b.id, (e as Error).message));
}

async function statementDetail(id: string, branchId: number | null) {
  const s = await one(`SELECT s.*, to_char(s.period_start,'YYYY-MM-DD') AS period_start, to_char(s.period_end,'YYYY-MM-DD') AS period_end,
                              b.name_ar AS branch_name_ar, b.name_en AS branch_name_en, b.owner_name, a.name AS created_by_name
                         FROM branch_statements s JOIN branches b ON b.id=s.branch_id LEFT JOIN admins a ON a.id=s.created_by
                        WHERE s.id=$1 AND ($2::int IS NULL OR s.branch_id=$2)`, [id, branchId]);
  if (!s) throw notFound();
  const byMethod = await q(
    `SELECT payment_method, count(*)::int AS n, COALESCE(sum(total - refunded_amount),0)::bigint AS amount
       FROM orders WHERE branch_id=$1 AND status='closed' AND (closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $2::date AND $3::date
      GROUP BY payment_method ORDER BY amount DESC`, [s.branch_id, s.period_start, s.period_end]);
  return { ...s, by_method: byMethod };
}

// ------------------------------------------------------------ comparison
export async function compareBranches(from: string, to: string) {
  return q(
    `WITH br AS (SELECT NULL::int AS id, 'المركز الرئيسي' AS name_ar, 'Head office' AS name_en, 'live' AS status
                 UNION ALL SELECT id, name_ar, name_en, status FROM branches)
     SELECT br.*,
            (SELECT count(*)::int FROM orders o WHERE o.branch_id IS NOT DISTINCT FROM br.id AND o.status='closed'
               AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date) AS orders,
            (SELECT count(*)::int FROM orders o WHERE o.branch_id IS NOT DISTINCT FROM br.id AND o.status='cancelled'
               AND (o.created_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date) AS cancelled,
            (SELECT COALESCE(sum(o.total - o.refunded_amount),0)::bigint FROM orders o WHERE o.branch_id IS NOT DISTINCT FROM br.id AND o.status='closed'
               AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date) AS revenue,
            (SELECT COALESCE(sum(o.commission),0)::bigint FROM orders o WHERE o.branch_id IS NOT DISTINCT FROM br.id AND o.status='closed'
               AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date) AS commission,
            (SELECT round(avg(o.rating)::numeric, 2)::float8 FROM orders o WHERE o.branch_id IS NOT DISTINCT FROM br.id AND o.rating IS NOT NULL
               AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date) AS rating,
            (SELECT round(avg(extract(epoch FROM (o.arrived_at - o.accepted_at)) / 60)::numeric, 1)::float8 FROM orders o
              WHERE o.branch_id IS NOT DISTINCT FROM br.id AND o.arrived_at IS NOT NULL AND o.accepted_at IS NOT NULL AND o.scheduled_at IS NULL
               AND (o.created_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $1::date AND $2::date) AS arrival_min,
            (SELECT count(*)::int FROM captains c WHERE c.branch_id IS NOT DISTINCT FROM br.id AND c.status='active') AS captains,
            (SELECT count(*)::int FROM captains c WHERE c.branch_id IS NOT DISTINCT FROM br.id AND c.status='active' AND c.is_online) AS online
       FROM br ORDER BY br.id NULLS FIRST`, [from, to]);
}

// ------------------------------------------------------------ launch
/** When a branch opens, everyone who asked hears about it. */
async function announceLaunch(branchId: number) {
  const b = await one("SELECT name_ar FROM branches WHERE id=$1", [branchId]);
  const rows = await q<{ user_id: string }>(
    `UPDATE branch_waitlist w SET notified_at=now() FROM users u
      WHERE w.branch_id=$1 AND w.notified_at IS NULL AND u.id=w.user_id AND u.status='active' RETURNING w.user_id`, [branchId]);
  for (const r of rows) {
    await notify({ to: { type: "customer", id: r.user_id }, kind: "branch_live", title: `مركار صار بـ${b.name_ar} 🎉`,
      body: "افتح التطبيق واطلب أول غسلة، الكابتن يوصلك لباب البيت", data: { link: "/" } }).catch(() => {});
  }
  return rows.length;
}

// ------------------------------------------------------------ head office API
const phoneOpt = z.string().max(30).nullable().optional().transform((v, ctx) => {
  if (!v?.trim()) return null;
  const p = normalizeIraqiPhone(v);
  if (!p) { ctx.addIssue({ code: "custom", message: "رقم الهاتف غير صحيح" }); return z.NEVER; }
  return p;
});
const branchSchema = z.object({
  name_ar: z.string().trim().min(2).max(60), name_en: z.string().trim().min(2).max(60), governorate: z.string().trim().min(2).max(40),
  status: z.enum(["soon", "live", "paused"]), owner_name: z.string().trim().max(80).nullable().optional(), owner_phone: phoneOpt,
  support_phone: phoneOpt, support_whatsapp: phoneOpt, mrcar_share_percent: z.coerce.number().min(0).max(100), notes: z.string().max(1000).nullable().optional(),
});
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const monthRange = () => {
  const now = new Date(Date.now() + 3 * 3600_000); // Baghdad
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const pad = (n: number) => String(n).padStart(2, "0");
  return { from: `${y}-${pad(m + 1)}-01`, to: now.toISOString().slice(0, 10) };
};

async function branchSummary(id: number) {
  const { from, to } = monthRange();
  return one(
    `SELECT b.*, (SELECT count(*)::int FROM zones z WHERE z.branch_id=b.id AND z.is_active) AS zones,
            (SELECT count(*)::int FROM captains c WHERE c.branch_id=b.id AND c.status='active') AS captains,
            (SELECT count(*)::int FROM captains c WHERE c.branch_id=b.id AND c.status='pending_review') AS captains_pending,
            (SELECT count(*)::int FROM admins a WHERE a.branch_id=b.id AND a.is_active) AS staff,
            (SELECT count(*)::int FROM branch_waitlist w WHERE w.branch_id=b.id AND w.notified_at IS NULL) AS waitlist,
            (SELECT count(*)::int FROM orders o WHERE o.branch_id=b.id AND o.status='closed'
               AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $2::date AND $3::date) AS month_orders,
            (SELECT COALESCE(sum(o.total - o.refunded_amount),0)::bigint FROM orders o WHERE o.branch_id=b.id AND o.status='closed'
               AND (o.closed_at AT TIME ZONE '${BAGHDAD}')::date BETWEEN $2::date AND $3::date) AS month_revenue,
            (SELECT COALESCE(sum(s.due_amount),0)::bigint FROM branch_statements s WHERE s.branch_id=b.id AND s.status='open') AS open_due
       FROM branches b WHERE b.id=$1`, [id, from, to]);
}

async function pricesOf(branchId: number) {
  const [own, off] = await Promise.all([
    q("SELECT service_id, vehicle_type_id, price FROM branch_prices WHERE branch_id=$1", [branchId]),
    q("SELECT service_id FROM branch_services_off WHERE branch_id=$1", [branchId]),
  ]);
  return { prices: own, off: off.map((r: any) => r.service_id) };
}
const pricesSchema = z.object({
  prices: z.array(z.object({ service_id: z.number().int(), vehicle_type_id: z.number().int(), price: z.number().int().min(0).max(100_000_000).nullable() })).max(1000),
  off: z.array(z.number().int()).max(200),
});
async function savePrices(req: Request, branchId: number) {
  const b = parse(pricesSchema, req.body);
  await tx(async (c) => {
    const before = await pricesOf(branchId);
    for (const r of b.prices) {
      if (r.price === null) await q("DELETE FROM branch_prices WHERE branch_id=$1 AND service_id=$2 AND vehicle_type_id=$3", [branchId, r.service_id, r.vehicle_type_id], c);
      else await q(`INSERT INTO branch_prices VALUES ($1,$2,$3,$4) ON CONFLICT (branch_id, service_id, vehicle_type_id) DO UPDATE SET price=EXCLUDED.price`,
        [branchId, r.service_id, r.vehicle_type_id, r.price], c);
    }
    await q("DELETE FROM branch_services_off WHERE branch_id=$1", [branchId], c);
    if (b.off.length) await q("INSERT INTO branch_services_off(branch_id, service_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING", [branchId, b.off], c);
    await audit(c, req, "branch.prices", "branches", branchId, before, b);
  });
  return pricesOf(branchId);
}

export function hqBranchRouter() {
  const r = Router();
  const manage = requirePerm("branches.manage");
  r.use(manage);

  r.get("/", async (_req, res) => {
    const ids = await q<{ id: number }>("SELECT id FROM branches ORDER BY id");
    res.json(await Promise.all(ids.map((b) => branchSummary(b.id))));
  });
  r.get("/compare", async (req, res) => {
    const d = monthRange();
    const from = dateStr.safeParse(req.query.from).success ? String(req.query.from) : d.from;
    const to = dateStr.safeParse(req.query.to).success ? String(req.query.to) : d.to;
    res.json({ from, to, rows: await compareBranches(from, to) });
  });
  r.post("/", async (req, res) => {
    const b = parse(branchSchema, req.body);
    const row = await one(`INSERT INTO branches(name_ar, name_en, governorate, status, owner_name, owner_phone, support_phone, support_whatsapp, mrcar_share_percent, notes, launched_at)
                           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $4='live' THEN now() END) RETURNING *`,
      [b.name_ar, b.name_en, b.governorate, b.status, b.owner_name ?? null, b.owner_phone, b.support_phone, b.support_whatsapp, b.mrcar_share_percent, b.notes ?? null]);
    await audit(pool, req, "branch.create", "branches", row.id, null, b);
    res.status(201).json(await branchSummary(row.id));
  });
  r.get("/:id", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    const b = await branchSummary(id);
    if (!b) throw notFound();
    const [zones, staff, statements, waitlist] = await Promise.all([
      q("SELECT id, name_ar, name_en, governorate, color, is_active, kind FROM zones WHERE branch_id=$1 ORDER BY name_ar", [id]),
      q(`SELECT a.id, a.name, a.email, a.phone, a.is_active, a.last_login_at, a.role_id, r.name_ar AS role_name_ar FROM admins a
           JOIN admin_roles r ON r.id=a.role_id WHERE a.branch_id=$1 ORDER BY a.created_at`, [id]),
      q(`SELECT id, statement_no, to_char(period_start,'YYYY-MM-DD') AS period_start, to_char(period_end,'YYYY-MM-DD') AS period_end,
                orders_count, revenue, mrcar_share, branch_net, due_amount, status, paid_at, created_at
           FROM branch_statements WHERE branch_id=$1 ORDER BY period_start DESC, created_at DESC LIMIT 60`, [id]),
      one("SELECT count(*)::int AS total, count(*) FILTER (WHERE notified_at IS NULL)::int AS waiting FROM branch_waitlist WHERE branch_id=$1", [id]),
    ]);
    res.json({ branch: b, zones, staff, statements, waitlist, ...(await pricesOf(id)) });
  });
  r.put("/:id", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    const b = parse(branchSchema, req.body);
    const before = await one("SELECT * FROM branches WHERE id=$1", [id]);
    if (!before) throw notFound();
    await q(`UPDATE branches SET name_ar=$2, name_en=$3, governorate=$4, status=$5, owner_name=$6, owner_phone=$7, support_phone=$8, support_whatsapp=$9,
                    mrcar_share_percent=$10, notes=$11, launched_at = CASE WHEN $5='live' AND launched_at IS NULL THEN now() ELSE launched_at END WHERE id=$1`,
      [id, b.name_ar, b.name_en, b.governorate, b.status, b.owner_name ?? null, b.owner_phone, b.support_phone, b.support_whatsapp, b.mrcar_share_percent, b.notes ?? null]);
    await audit(pool, req, "branch.update", "branches", id, before, b);
    const announced = before.status !== "live" && b.status === "live" ? await announceLaunch(id) : 0;
    if (before.status !== "live" && b.status === "live") await announceAreasSafely();
    res.json({ ...(await branchSummary(id)), announced });
  });
  r.delete("/:id", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    const used = await one("SELECT EXISTS (SELECT 1 FROM orders WHERE branch_id=$1) OR EXISTS (SELECT 1 FROM branch_statements WHERE branch_id=$1) AS u", [id]);
    if (used?.u) throw conflict("branch_in_use", "الفرع عنده طلبات أو كشوفات، تكدر توقفه بدل الحذف");
    await tx(async (c) => {
      await q("UPDATE admins SET is_active=false, branch_id=NULL WHERE branch_id=$1", [id], c);
      await q("DELETE FROM branches WHERE id=$1", [id], c);
      await audit(c, req, "branch.delete", "branches", id);
    });
    res.json({ ok: true });
  });

  // Which zones make up the branch (their captains follow).
  r.put("/:id/zones", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    const ids = parse(z.array(z.coerce.number().int()).max(200), req.body?.zoneIds);
    await tx(async (c) => {
      const before = await q<{ id: number }>("SELECT id FROM zones WHERE branch_id=$1", [id], c);
      await q("UPDATE zones SET branch_id=NULL WHERE branch_id=$1 AND NOT (id = ANY($2::int[]))", [id, ids], c);
      await q("UPDATE zones SET branch_id=$1 WHERE id = ANY($2::int[])", [id, ids], c);
      const caps = await q<{ captain_id: string }>(
        "SELECT DISTINCT captain_id FROM captain_zones WHERE zone_id = ANY($1::int[])", [[...ids, ...before.map((z) => z.id)]], c);
      for (const k of caps) await syncCaptainBranch(c, k.captain_id);
      await audit(c, req, "branch.zones", "branches", id, before.map((z) => z.id), ids);
    });
    res.json({ ok: true });
  });

  // The branch's staff accounts.
  r.post("/:id/staff", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    const b = parse(z.object({ name: z.string().trim().min(2).max(80), email: z.string().email(), password: z.string().min(10).max(200),
      role_id: z.coerce.number().int(), phone: phoneOpt }), req.body);
    if (!(await one("SELECT 1 FROM branches WHERE id=$1", [id]))) throw notFound();
    const a = await one("INSERT INTO admins(name, email, password_hash, role_id, phone, branch_id) VALUES ($1, lower($2), $3, $4, $5, $6) RETURNING id, name, email",
      [b.name, b.email, await hashPassword(b.password), b.role_id, b.phone, id])
      .catch((e: any) => { if (e.code === "23505") throw bad("duplicate", String(e.constraint ?? "").includes("phone") ? "رقم الهاتف مرتبط بحساب آخر" : "البريد مستخدم"); throw e; });
    await audit(pool, req, "branch.staff.create", "admins", a.id, null, { name: b.name, email: b.email, role_id: b.role_id, branch_id: id });
    res.status(201).json(a);
  });

  r.get("/:id/prices", async (req, res) => res.json(await pricesOf(parse(z.coerce.number().int(), req.params.id))));
  r.put("/:id/prices", async (req, res) => res.json(await savePrices(req, parse(z.coerce.number().int(), req.params.id))));

  // Statements
  r.get("/:id/preview", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    res.json(await branchTotals(pool, id, parse(dateStr, req.query.from), parse(dateStr, req.query.to)));
  });
  r.post("/:id/statements", async (req, res) => {
    const id = parse(z.coerce.number().int(), req.params.id);
    const b = parse(z.object({ from: dateStr, to: dateStr }), req.body);
    const s = await issueStatement(id, b.from, b.to, req.auth!.id);
    await audit(pool, req, "branch.statement", "branch_statements", s.id, null, b);
    res.status(201).json(await statementDetail(s.id, null));
  });
  r.get("/statements/:sid", async (req, res) => res.json(await statementDetail(parse(zId, req.params.sid), null)));
  r.post("/statements/:sid/pay", async (req, res) => {
    const b = parse(z.object({ method: z.enum(["transfer", "cash", "zaincash", "cheque", "other"]), ref: z.string().trim().max(120).optional() }), req.body);
    const s = await one(`UPDATE branch_statements SET status='paid', paid_at=now(), paid_method=$2, paid_ref=$3 WHERE id=$1 AND status='open' RETURNING id`,
      [parse(zId, req.params.sid), b.method, b.ref ?? null]);
    if (!s) throw conflict("statement_not_open", "الكشف مو مفتوح");
    await audit(pool, req, "branch.statement.pay", "branch_statements", s.id, null, b);
    res.json(await statementDetail(s.id, null));
  });
  r.post("/statements/:sid/void", async (req, res) => {
    const reason = parse(z.string().trim().min(3).max(300), req.body?.reason);
    const s = await one(`UPDATE branch_statements SET status='void', void_reason=$2 WHERE id=$1 AND status='open' RETURNING id`, [parse(zId, req.params.sid), reason]);
    if (!s) throw conflict("statement_not_open", "تكدر تلغي كشف مفتوح بس");
    await audit(pool, req, "branch.statement.void", "branch_statements", s.id, null, null, reason);
    res.json(await statementDetail(s.id, null));
  });
  return r;
}

// ------------------------------------------------------------ the branch's own pages
export function myBranchRouter() {
  const r = Router();
  const mine = (req: Request) => {
    const b = branchOf(req);
    if (!b) throw notFound("حسابك مو مرتبط بفرع");
    return b;
  };
  r.get("/", async (req, res) => {
    const id = mine(req);
    const [b, zones] = await Promise.all([branchSummary(id),
      q("SELECT id, name_ar, name_en, color, is_active FROM zones WHERE branch_id=$1 ORDER BY name_ar", [id])]);
    res.json({ branch: b, zones });
  });
  r.get("/prices", async (req, res) => res.json(await pricesOf(mine(req))));
  r.put("/prices", requirePerm("branch.prices"), async (req, res) => res.json(await savePrices(req, mine(req))));
  r.get("/statements", requirePerm("branch.statements"), async (req, res) => {
    res.json(await q(`SELECT id, statement_no, to_char(period_start,'YYYY-MM-DD') AS period_start, to_char(period_end,'YYYY-MM-DD') AS period_end,
                             orders_count, revenue, mrcar_share, branch_net, due_amount, status, paid_at, created_at
                        FROM branch_statements WHERE branch_id=$1 AND status<>'void' ORDER BY period_start DESC LIMIT 60`, [mine(req)]));
  });
  r.get("/statements/:sid", requirePerm("branch.statements"), async (req, res) => res.json(await statementDetail(parse(zId, req.params.sid), mine(req))));
  return r;
}

// ------------------------------------------------------------ customers
/** «سجلني»: tell me when mrcar opens in my city. */
export async function joinWaitlist(userId: string, branchId: number) {
  const b = await one("SELECT status FROM branches WHERE id=$1", [branchId]);
  if (!b) throw notFound();
  if (b.status === "live") return { ok: true, live: true };
  await q("INSERT INTO branch_waitlist(branch_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [branchId, userId]);
  await q("UPDATE users SET branch_id=$2 WHERE id=$1 AND branch_id IS NULL", [userId, branchId]);
  return { ok: true, live: false };
}
