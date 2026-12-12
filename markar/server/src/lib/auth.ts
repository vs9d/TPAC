import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { one, q, type Db } from "../db/pool.js";
import { randomToken, sha256 } from "./crypto.js";
import { AppError, forbidden, unauthorized } from "./errors.js";

export type SubjectType = "customer" | "captain" | "admin";
export type AuthInfo = { type: SubjectType; id: string; sid: string; perms?: string[]; name?: string; branchId?: number | null };

/**
 * What a branch's staff may ever do, whatever their role says: their own branch's operations. Everything
 * company-wide (settings, payments, content, catalog, staff, finance, loyalty) stays with the head office.
 */
export const BRANCH_PERMS = ["dashboard.view", "map.view", "orders.view", "orders.manage", "orders.refund", "customers.view", "customers.manage",
  "captains.view", "captains.manage", "captains.finance", "zones.manage", "branch.prices", "branch.statements"];

declare global {
  namespace Express { interface Request { auth?: AuthInfo } }
}

export async function issueSession(db: Db, type: SubjectType, id: string, req?: Request) {
  const secret = randomToken(32);
  const s = await one<{ id: string }>(
    `INSERT INTO sessions(subject_type, subject_id, refresh_hash, device_name, user_agent, ip, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(days => $7)) RETURNING id`,
    [type, id, sha256(secret), String(req?.body?.device ?? "").slice(0, 80) || null,
      req?.headers["user-agent"]?.slice(0, 300) ?? null, req?.ip ?? null, config.refreshTtlDays], db);
  return tokensFor(type, id, s!.id, secret);
}

function tokensFor(type: SubjectType, id: string, sid: string, secret: string) {
  const accessToken = jwt.sign({ typ: type, sid }, config.jwtSecret, { subject: id, expiresIn: config.accessTtlSec, algorithm: "HS256" });
  return { accessToken, refreshToken: `${sid}.${secret}`, expiresIn: config.accessTtlSec };
}

export async function refreshSession(refreshToken: string) {
  const [sid, secret] = String(refreshToken).split(".");
  if (!sid || !secret || !/^[0-9a-f-]{36}$/.test(sid)) throw unauthorized();
  const newSecret = randomToken(32);
  const s = await one<{ subject_type: SubjectType; subject_id: string }>(
    `UPDATE sessions SET refresh_hash=$3, last_used_at=now()
      WHERE id=$1 AND refresh_hash=$2 AND revoked_at IS NULL AND expires_at > now()
      RETURNING subject_type, subject_id`, [sid, sha256(secret), sha256(newSecret)]);
  if (!s) throw new AppError(401, "refresh_invalid", "انتهت الجلسة، يرجى تسجيل الدخول مجدداً");
  await assertSubjectActive(s.subject_type, s.subject_id);
  return tokensFor(s.subject_type, s.subject_id, sid, newSecret);
}

export async function revokeSession(sid: string) {
  await q("UPDATE sessions SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL", [sid]);
}

async function assertSubjectActive(type: SubjectType, id: string): Promise<{ perms?: string[]; name?: string; branchId?: number | null }> {
  if (type === "customer") {
    const u = await one("SELECT status FROM users WHERE id=$1", [id]);
    if (!u || u.status === "deleted") throw unauthorized();
    if (u.status !== "active") throw new AppError(403, "account_suspended", "تم إيقاف حسابك. تواصل مع خدمة العملاء.");
    return {};
  }
  if (type === "captain") {
    const c = await one("SELECT status FROM captains WHERE id=$1", [id]);
    if (!c) throw unauthorized();
    if (c.status === "suspended") throw new AppError(403, "account_suspended", "تم إيقاف حسابك. تواصل مع الدعم.");
    return {};
  }
  const a = await one<{ is_active: boolean; permissions: string[]; name: string; branch_id: number | null }>(
    "SELECT a.is_active, a.name, a.branch_id, r.permissions FROM admins a JOIN admin_roles r ON r.id=a.role_id WHERE a.id=$1", [id]);
  if (!a || !a.is_active) throw unauthorized();
  if (a.branch_id == null) return { perms: a.permissions, name: a.name, branchId: null };
  const all = a.permissions.includes("*");
  return { perms: BRANCH_PERMS.filter((p) => all || a.permissions.includes(p)), name: a.name, branchId: a.branch_id };
}

/** Verifies an access token and that its session is still live (revocation takes effect immediately). */
export async function verifyAccess(token: string): Promise<AuthInfo> {
  let payload: any;
  // Pin the algorithm: a token signed any other way (or "none") is refused outright.
  try { payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }); } catch (e: any) {
    if (e?.name === "JsonWebTokenError") throw new AppError(401, "token_invalid", "انتهت صلاحية الجلسة");
    throw unauthorized("انتهت صلاحية الجلسة");
  }
  const s = await one("SELECT 1 FROM sessions WHERE id=$1 AND revoked_at IS NULL AND expires_at > now()", [payload.sid]);
  if (!s) throw unauthorized("انتهت الجلسة، يرجى تسجيل الدخول مجدداً");
  const extra = await assertSubjectActive(payload.typ, payload.sub);
  return { type: payload.typ, id: payload.sub, sid: payload.sid, ...extra };
}

export function requireAuth(type: SubjectType) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const h = req.headers.authorization ?? "";
      if (!h.startsWith("Bearer ")) throw unauthorized();
      const a = await verifyAccess(h.slice(7));
      if (a.type !== type) throw forbidden();
      req.auth = a;
      next();
    } catch (e) { next(e); }
  };
}

export const can = (a: AuthInfo | undefined, perm: string) => !!a?.perms && (a.perms.includes("*") || a.perms.includes(perm));

export function requirePerm(perm: string) {
  return (req: Request, _res: Response, next: NextFunction) => (can(req.auth, perm) ? next() : next(forbidden()));
}
