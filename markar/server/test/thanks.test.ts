import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, BAGHDAD, addVehicle, adminLogin, loginCustomer, near, onlineCaptain, resetCaptains, serviceId, setSetting, startServer, waitFor, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await setSetting("thanks", { enabled: true }); await ctx.close(); });

it("one sticker for each wash rated 4 or 5, seen by the captain and the admin", async () => {
  await resetCaptains();
  const cap = await onlineCaptain(ctx.base, admin, "كابتن الشكر", near(150, 0).lat, near(150, 0).lng);
  const c = (await loginCustomer(ctx.base, "أحمد علي")).api, other = (await loginCustomer(ctx.base, "غيره")).api;
  const car = await addVehicle(c, "sedan"), svc = await serviceId("exterior");
  const wash = async (finish = true) => {
    const o = (await c.ok("POST", "/customer/orders", { vehicleId: car.id, serviceId: svc, paymentMethod: "cash", ...BAGHDAD })).order;
    const cur = await waitFor(async () => (await cap.api.ok("GET", "/captain/current")).offer, 3000, "offer");
    await cap.api.ok("POST", `/captain/offers/${cur.offer.id}/accept`);
    if (finish) for (const s of ["en-route", "arrive", "start", "complete"]) {
      if (s === "arrive") await cap.api.ok("POST", "/captain/location", { ...BAGHDAD, accuracy: 5 });
      await cap.api.ok("POST", `/captain/orders/${o.id}/${s}`);
    }
    return o.id as string;
  };
  const thank = (api: Api, id: string, sticker = "hand") => api.post(`/customer/orders/${id}/thanks`, { sticker });

  const a = await wash();
  expect((await thank(c, a)).status).toBe(409);                    // not rated yet
  await c.ok("POST", `/customer/orders/${a}/rate`, { rating: 5 });
  expect((await thank(c, a, "nope")).status).toBe(400);            // unknown sticker
  expect((await thank(other, a)).status).toBe(404);                // someone else's order
  const twice = await Promise.all([thank(c, a), thank(c, a, "crown")]);
  expect(twice.map((r) => r.status).sort()).toEqual([201, 409]);   // one for each wash, even at the same moment
  const sent = (await c.ok("GET", `/customer/orders/${a}`)).thanks;
  expect(["hand", "crown"]).toContain(sent);

  let t = await cap.api.ok("GET", "/captain/thanks");
  expect(t).toMatchObject({ total: 1, counts: [{ sticker: sent, count: 1 }] });
  expect(t.recent[0]).toMatchObject({ name: "أحمد", sticker: sent, seen: false });   // the first name only
  expect(JSON.stringify(t)).not.toContain("علي");
  await cap.api.ok("POST", "/captain/thanks/seen", {});
  expect((await cap.api.ok("GET", "/captain/thanks")).recent[0].seen).toBe(true);

  const b = await wash();
  await c.ok("POST", `/customer/orders/${b}/rate`, { rating: 3 });
  expect((await thank(c, b)).status).toBe(409);                    // 3 stars: no sticker

  const d = await wash();
  await c.ok("POST", `/customer/orders/${d}/rate`, { rating: 4 });
  await setSetting("thanks", { enabled: false });
  expect((await new Api(ctx.base).ok("GET", "/config")).thanks.enabled).toBe(false);
  expect((await thank(c, d)).status).toBe(400);
  await admin.ok("PUT", "/admin/settings/thanks", { enabled: true });
  expect((await thank(c, d, "one")).status).toBe(201);

  t = await cap.api.ok("GET", "/captain/thanks");
  expect(t.total).toBe(2);
  const row = (await admin.ok("GET", "/admin/captains?q=" + encodeURIComponent("كابتن الشكر")))[0];
  expect(row.thanks).toBe(2);
  expect((await admin.ok("GET", `/admin/captains/${row.id}`)).thanks.total).toBe(2);
});
