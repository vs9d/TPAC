import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";
import { config } from "../config.js";
import { one } from "../db/pool.js";
import { can, verifyAccess } from "../lib/auth.js";
import { updateLocation } from "../services/captains.js";
import { rooms, setIo } from "./bus.js";

export async function startSocket(http: HttpServer) {
  const io = new Server(http, { cors: { origin: config.corsOrigins, credentials: true }, pingInterval: 20_000, pingTimeout: 20_000 });
  if (config.redisUrl) {
    const pub = createClient({ url: config.redisUrl });
    const sub = pub.duplicate();
    await Promise.all([pub.connect(), sub.connect()]);
    io.adapter(createAdapter(pub, sub));
  }

  io.use(async (socket, next) => {
    try {
      socket.data.auth = await verifyAccess(String(socket.handshake.auth?.token ?? ""));
      next();
    } catch { next(new Error("unauthorized")); }
  });

  io.on("connection", (socket) => {
    const a = socket.data.auth;
    if (a.type === "customer") socket.join(rooms.customer(a.id));
    if (a.type === "captain") socket.join(rooms.captain(a.id));
    if (a.type === "admin" && (can(a, "map.view") || can(a, "orders.view") || can(a, "dashboard.view"))) socket.join(a.branchId ? rooms.branch(a.branchId) : rooms.admins);

    // Customers (their own orders) and staff can subscribe to an order's live channel.
    socket.on("order:watch", async (orderId: string, ack?: (r: unknown) => void) => {
      try {
        const o = await one("SELECT user_id, branch_id FROM orders WHERE id=$1", [orderId]);
        const ok = !!o && ((a.type === "customer" && o.user_id === a.id)
          || (a.type === "admin" && can(a, "orders.view") && (!a.branchId || o.branch_id === a.branchId)));
        if (ok) socket.join(rooms.order(orderId));
        ack?.({ ok });
      } catch { ack?.({ ok: false }); }
    });
    socket.on("order:unwatch", (orderId: string) => socket.leave(rooms.order(orderId)));

    socket.on("loc", async (fix: any, ack?: (r: unknown) => void) => {
      if (a.type !== "captain") return ack?.({ ok: false });
      try {
        const fixes = Array.isArray(fix) ? fix.slice(-20) : [fix];   // queued fixes after a reconnect, oldest first
        let last: unknown = null;
        for (const f of fixes) last = await updateLocation(a.id, { lat: Number(f.lat), lng: Number(f.lng), heading: f.heading, speed: f.speed, accuracy: f.accuracy, at: f.at });
        ack?.({ ok: true, result: last });
      } catch (e: any) { ack?.({ ok: false, error: e?.message }); }
    });
  });

  setIo(io);
  return io;
}
