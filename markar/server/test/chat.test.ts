import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, onlineCaptain, resetCaptains, serviceId,
  socket, startServer, topupViaSandbox, waitFor, type Ctx,
} from "./helpers.js";

let ctx: Ctx;
let admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });
beforeEach(async () => { await resetCaptains(); });

// Smallest valid PNG (1×1).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

async function acceptedOrder() {
  const cap = await onlineCaptain(ctx.base, admin, "كابتن", near(150, 0).lat, near(150, 0).lng);
  const c = await loginCustomer(ctx.base, "زبون");
  const car = await addVehicle(c.api);
  await topupViaSandbox(ctx.base, c.api, 100000);
  const o = (await c.api.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: await serviceId("exterior"), paymentMethod: "wallet", ...BAGHDAD })).order;
  const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
  await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
  return { cap, c, o };
}

describe("order chat", () => {
  it("delivers messages both ways in real time, with read receipts, and only to the two people on the order", async () => {
    const { cap, c, o } = await acceptedOrder();
    const capSock = await socket(ctx.base, cap.socketToken);
    const custSock = await socket(ctx.base, c.socketToken);
    try {
      expect(await c.api.ok("GET", `/customer/orders/${o.id}/messages`)).toEqual({ open: true, blocked: null, items: [] });

      const m1 = await c.api.ok("POST", `/customer/orders/${o.id}/messages`, { kind: "text", body: "السيارة بالموقف الخلفي" });
      expect(m1).toMatchObject({ sender_type: "customer", kind: "text", body: "السيارة بالموقف الخلفي", read_at: null });
      await waitFor(() => capSock.events.find((e) => e.e === "order:message" && e.d.id === m1.id), 3000, "captain gets the message");

      await cap.api.ok("POST", `/captain/orders/${o.id}/messages`, { kind: "quick", body: "أنا بالطريق إليك" });
      await cap.api.ok("POST", `/captain/orders/${o.id}/messages`, { kind: "location", lat: BAGHDAD.lat, lng: BAGHDAD.lng });
      await waitFor(() => custSock.events.filter((e) => e.e === "order:message" && e.d.sender_type === "captain").length === 2, 3000, "customer gets both");

      // A photo, served only through its signed link.
      const fd = new FormData();
      fd.append("file", new Blob([PNG], { type: "image/png" }), "spot.png");
      const up = await fetch(`${ctx.base}/api/customer/orders/${o.id}/messages/photo`, { method: "POST", headers: { authorization: `Bearer ${c.api.token}` }, body: fd });
      expect(up.status).toBe(201);
      const photo = await up.json();
      expect(photo.kind).toBe("photo");
      const img = await fetch(`${ctx.base}${photo.url}`);
      expect(img.status).toBe(200);
      expect(Buffer.from(await img.arrayBuffer()).equals(PNG)).toBe(true);
      expect((await fetch(`${ctx.base}/api/files/messages/${photo.id}?exp=9999999999&sig=forged`)).status).toBe(404);

      // The captain reads: the customer's messages are marked read and the customer is told.
      await cap.api.ok("POST", `/captain/orders/${o.id}/messages/read`);
      const seen = await cap.api.ok("GET", `/captain/orders/${o.id}/messages`);
      expect(seen.items.filter((m: any) => m.sender_type === "customer").every((m: any) => m.read_at)).toBe(true);
      expect(seen.items.filter((m: any) => m.sender_type === "captain").every((m: any) => !m.read_at)).toBe(true);
      await waitFor(() => custSock.events.find((e) => e.e === "order:messages-read" && e.d.by === "captain"), 3000, "read receipt");

      // Nobody else can read or write.
      const stranger = await loginCustomer(ctx.base, "غريب");
      expect((await stranger.api.get(`/customer/orders/${o.id}/messages`)).status).toBe(404);
      const otherCap = await onlineCaptain(ctx.base, admin, "كابتن آخر", near(5000, 0).lat, near(5000, 0).lng);
      expect((await otherCap.api.post(`/captain/orders/${o.id}/messages`, { kind: "text", body: "مرحبا" })).status).toBe(404);

      // Staff see the conversation with the order.
      const detail = await admin.ok("GET", `/admin/orders/${o.id}`);
      expect(detail.messages.map((m: any) => m.kind)).toEqual(["text", "quick", "location", "photo"]);
    } finally { capSock.disconnect(); custSock.disconnect(); }
  });

  it("closes when the job ends, but the conversation stays readable", async () => {
    const { cap, c, o } = await acceptedOrder();
    await c.api.ok("POST", `/customer/orders/${o.id}/messages`, { kind: "text", body: "شكراً" });
    for (const s of ["en-route", "arrive", "start", "complete"]) {
      if (s === "arrive") await cap.api.ok("POST", "/captain/location", { lat: BAGHDAD.lat, lng: BAGHDAD.lng, accuracy: 5 });
      await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
    }
    const r = await c.api.post(`/customer/orders/${o.id}/messages`, { kind: "text", body: "مرحبا؟" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("chat_closed");
    const after = await c.api.ok("GET", `/customer/orders/${o.id}/messages`);
    expect(after.open).toBe(false);
    expect(after.items).toHaveLength(1);
  });

  it("rejects empty or oversized messages", async () => {
    const { c, o } = await acceptedOrder();
    expect((await c.api.post(`/customer/orders/${o.id}/messages`, { kind: "text", body: "   " })).status).toBe(400);
    expect((await c.api.post(`/customer/orders/${o.id}/messages`, { kind: "text", body: "x".repeat(1001) })).status).toBe(400);
    expect((await c.api.post(`/customer/orders/${o.id}/messages`, { kind: "location", lat: 999, lng: 0 })).status).toBe(400);
  });

  it("lets either side report a message to staff and block the other person", async () => {
    const { cap, c, o } = await acceptedOrder();
    const bad = await cap.api.ok("POST", `/captain/orders/${o.id}/messages`, { kind: "text", body: "رسالة مزعجة" });
    const mine = await c.api.ok("POST", `/customer/orders/${o.id}/messages`, { kind: "text", body: "رسالتي" });

    // Report: only the other side's messages, and staff are told.
    expect((await c.api.post(`/customer/orders/${o.id}/messages/${mine.id}/report`, { reason: "abuse" })).status).toBe(404);
    expect((await c.api.post(`/customer/orders/${o.id}/messages/not-a-uuid/report`, {})).status).toBe(404);
    await c.api.ok("POST", `/customer/orders/${o.id}/messages/${bad.id}/report`, { reason: "abuse" });
    const seen = await c.api.ok("GET", `/customer/orders/${o.id}/messages`);
    expect(seen.items.find((m: any) => m.id === bad.id).reported).toBe(true);
    const detail = await admin.ok("GET", `/admin/orders/${o.id}`);
    expect(detail.messages.find((m: any) => m.id === bad.id)).toMatchObject({ report_reason: "abuse" });
    expect(detail.messages.find((m: any) => m.id === bad.id).reported_at).toBeTruthy();
    const notes = await admin.ok("GET", "/admin/notifications");
    expect(JSON.stringify(notes)).toContain("chat_report");

    // Block: neither side can send, and the customer no longer sees the captain's messages.
    expect(await c.api.ok("POST", `/customer/orders/${o.id}/messages/block`)).toMatchObject({ blocked: "me" });
    const r1 = await cap.api.post(`/captain/orders/${o.id}/messages`, { kind: "text", body: "مرحبا" });
    expect(r1.status).toBe(409);
    expect(r1.body.error.code).toBe("chat_blocked");
    expect((await c.api.post(`/customer/orders/${o.id}/messages`, { kind: "text", body: "مرحبا" })).status).toBe(409);
    const custView = await c.api.ok("GET", `/customer/orders/${o.id}/messages`);
    expect(custView.blocked).toBe("me");
    expect(custView.items.map((m: any) => m.id)).toEqual([mine.id]);
    expect((await cap.api.ok("GET", `/captain/orders/${o.id}/messages`)).blocked).toBe("them");

    // Unblock restores the conversation.
    expect(await c.api.ok("DELETE", `/customer/orders/${o.id}/messages/block`)).toMatchObject({ blocked: null });
    await cap.api.ok("POST", `/captain/orders/${o.id}/messages`, { kind: "text", body: "شكراً" });
    expect((await c.api.ok("GET", `/customer/orders/${o.id}/messages`)).items).toHaveLength(3);
  });
});
