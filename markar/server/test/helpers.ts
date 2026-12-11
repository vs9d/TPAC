import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { io as ioc, type Socket } from "socket.io-client";
import { createApp } from "../src/app.js";
import { one, pool, q } from "../src/db/pool.js";
import { hashPassword } from "../src/lib/crypto.js";
import { invalidateSettings } from "../src/lib/settings.js";
import { startSocket } from "../src/realtime/socket.js";
import { setIo } from "../src/realtime/bus.js";

export type Ctx = { base: string; close: () => Promise<void> };

export async function startServer(): Promise<Ctx> {
  const http: Server = createServer(createApp());
  const io = await startSocket(http);
  await new Promise<void>((r) => http.listen(0, r));
  const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  return { base, close: async () => { io.close(); setIo(null); await new Promise((r) => http.close(() => r(null))); } };
}

export class Api {
  constructor(public base: string, public token?: string) {}
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${this.base}/api${path}`, {
      method, headers: { "content-type": "application/json", ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: res.status, body: json };
  }
  get(p: string) { return this.req("GET", p); }
  post(p: string, b?: unknown, h?: Record<string, string>) { return this.req("POST", p, b ?? {}, h); }
  put(p: string, b?: unknown) { return this.req("PUT", p, b ?? {}); }
  patch(p: string, b?: unknown) { return this.req("PATCH", p, b ?? {}); }
  /** Asserts a 2xx and returns the body. */
  async ok(method: string, p: string, b?: unknown, h?: Record<string, string>) {
    const r = await this.req(method, p, b, h);
    if (r.status >= 300) throw new Error(`${method} ${p} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
}

let phoneSeq = 0;
export const newPhone = () => `0770${String(1000000 + ++phoneSeq + Math.floor(Math.random() * 8000000)).slice(-7)}`;

async function otpLogin(base: string, audience: "customer" | "captain", phone: string, name?: string, referralCode?: string) {
  await q("DELETE FROM otp_codes WHERE phone=$1", [`+964${phone.slice(1)}`]);
  const a = new Api(base);
  const r1 = await a.ok("POST", "/auth/otp/request", { phone, audience });
  const r2 = await a.ok("POST", "/auth/otp/verify", { phone, audience, code: r1.devCode, name, referralCode });
  return { api: new Api(base, r2.accessToken), id: r2.profile.id as string, phone: r1.phone as string, refresh: r2.refreshToken as string, socketToken: r2.accessToken as string };
}

export const loginCustomer = (base: string, name = "زبون", phone = newPhone(), referralCode?: string) => otpLogin(base, "customer", phone, name, referralCode);

export async function adminLogin(base: string, role = "super_admin") {
  const email = `${role}.${Math.random().toString(36).slice(2, 8)}@markar.test`;
  const r = await one("SELECT id FROM admin_roles WHERE key=$1", [role]);
  await q("INSERT INTO admins(name, email, password_hash, role_id) VALUES ($1,$2,$3,$4)", [`مشرف ${role}`, email, await hashPassword("test-password-123"), r.id]);
  const t = await new Api(base).ok("POST", "/admin/auth/login", { email, password: "test-password-123" });
  return { api: new Api(base, t.accessToken), token: t.accessToken as string };
}

/** Admin creates an active captain; the captain logs in and goes online at the given position. */
export async function onlineCaptain(base: string, admin: Api, name: string, lat: number, lng: number, extra: Record<string, unknown> = {}) {
  const phone = newPhone();
  await admin.ok("POST", "/admin/captains", { name, phone, vehicle: { kind: "van", plate: "12345 بغداد" }, ...extra });
  const c = await otpLogin(base, "captain", phone);
  await c.api.ok("POST", "/captain/availability", { online: true, location: { lat, lng, accuracy: 8 } });
  return c;
}

export function socket(base: string, token: string): Promise<Socket & { events: { e: string; d: any }[] }> {
  return new Promise((resolve, reject) => {
    const s = ioc(base, { auth: { token }, transports: ["websocket"], forceNew: true }) as Socket & { events: { e: string; d: any }[] };
    s.events = [];
    s.onAny((e, d) => s.events.push({ e, d }));
    s.on("connect", () => resolve(s));
    s.on("connect_error", reject);
  });
}

export async function waitFor<T>(fn: () => T | Promise<T>, timeout = 5000, label = "condition"): Promise<NonNullable<T>> {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 40));
  }
}

export async function setSetting(key: string, patch: Record<string, unknown>) {
  await q("UPDATE settings SET value = value || $2::jsonb WHERE key=$1", [key, JSON.stringify(patch)]);
  invalidateSettings();
}

export async function topupViaSandbox(base: string, customer: Api, amount: number) {
  await q("UPDATE payment_gateways SET is_enabled=true WHERE key='sandbox'");
  const start = await customer.ok("POST", "/customer/wallet/topup", { amount, gateway: "sandbox" });
  const { sandboxSign } = await import("../src/services/payments/sandbox.js");
  const body = { payment_id: start.paymentId, status: "success", amount, signature: sandboxSign(start.paymentId, "success", amount) };
  const r = await new Api(base).ok("POST", "/payments/sandbox/callback", body);
  return { paymentId: start.paymentId as string, callbackBody: body, result: r };
}

export async function addVehicle(customer: Api, type: "sedan" | "suv" = "sedan") {
  const vt = await one("SELECT id FROM vehicle_types WHERE key=$1", [type]);
  return customer.ok("POST", "/customer/vehicles", { vehicleTypeId: vt.id, make: "تويوتا", model: type === "sedan" ? "كامري" : "لاندكروزر", year: 2022, color: "أبيض" });
}

export const serviceId = async (key: string) => (await one("SELECT id FROM services WHERE key=$1", [key])).id as number;
export const ledgerOk = async () => (await q("SELECT * FROM ledger_integrity")).length === 0;
export const sysBalance = async (kind: string) => (await one("SELECT balance FROM ledger_accounts WHERE owner_type='system' AND kind=$1", [kind])).balance as number;

/** Takes every online captain offline so tests don't see each other's captains. */
export async function resetCaptains() {
  await q("UPDATE dispatch_offers SET status='cancelled' WHERE status='pending'");
  await q("UPDATE orders SET status='cancelled' WHERE status NOT IN ('closed','cancelled')");
  await q("UPDATE captains SET is_online=false");
}

// Central Baghdad (inside the initial service area) and offsets in metres.
export const BAGHDAD = { lat: 33.3152, lng: 44.3661 };
export const near = (dx: number, dy: number) => ({ lat: BAGHDAD.lat + dy / 111320, lng: BAGHDAD.lng + dx / (111320 * Math.cos((BAGHDAD.lat * Math.PI) / 180)) });
export { pool, q, one };
