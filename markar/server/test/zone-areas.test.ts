import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import { coverageAt } from "../src/services/zones.js";
import { boundary } from "../src/services/places.js";
import { Api, adminLogin, loginCustomer, q, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api, maps: Server;
let asked: string[] = [], down = false;
const was = config.placesUrl;
// Far from every other test's zones.
const box = (lat: number, lng: number, d = 0.01) => [[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]];
const row = (id: number, category: string, name: string, geojson: any) => ({ osm_type: "way", osm_id: id, category, name, lat: "30.5", lon: "47.8",
  display_name: `${name}, البصرة, العراق`, namedetails: { name, "name:en": "Al Bunook" }, address: { state: "محافظة البصرة" }, geojson });

beforeAll(async () => {
  ctx = await startServer(); await q("DELETE FROM place_searches"); admin = (await adminLogin(ctx.base)).api;
  maps = createServer((req, res) => {
    asked.push(decodeURIComponent(req.url!));
    if (decodeURIComponent(req.url!).includes("منطقة")) return res.end("[]");
    if (down) { res.statusCode = 500; return res.end(); }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify([row(1, "amenity", "بنك البنوك", { type: "Point", coordinates: [47.8, 30.5] }), row(2, "place", "حي البنوك", { type: "Point", coordinates: [47.7, 30.4] }),
      row(3, "landuse", "البنوك", { type: "MultiPolygon", coordinates: [[box(30.9, 47.9, 0.001)], [box(30.5, 47.8)]] })]));
  }).listen(0);
  (config as any).placesUrl = `http://127.0.0.1:${(maps.address() as any).port}`;
});
afterAll(async () => { (config as any).placesUrl = was; maps.close(); await q("DELETE FROM place_searches"); await q("DELETE FROM zones WHERE name_ar LIKE 'تجربة بحث%'"); await ctx.close(); });

describe("zones from a search by name", () => {
  it("finds areas only, with their boundary, and remembers the answer", async () => {
    const r = await admin.ok("GET", `/admin/zones/search?q=${encodeURIComponent("البنوك")}&lat=30.5&lng=47.8`);
    expect(r.map((p: any) => p.name_ar)).toEqual(["البنوك", "حي البنوك"]); // no bank; the one with a boundary first
    expect(r[0]).toMatchObject({ name_en: "Al Bunook", governorate: "البصرة" });
    expect(r[0].polygon).toHaveLength(4);                    // the biggest part, closing point dropped
    expect(r[0].polygon[0]).toEqual([30.49, 47.79]);         // [lat, lng]
    expect(r[1].polygon).toBeNull();
    await admin.ok("GET", `/admin/zones/search?q=${encodeURIComponent("البنوك")}&lat=30.5&lng=47.8`);
    expect(asked).toHaveLength(1);
    // «منطقة …» isn't how maps name it: tried without the word.
    expect((await admin.ok("GET", `/admin/zones/search?q=${encodeURIComponent("منطقة البنوك")}`))[0].name_ar).toBe("البنوك");
    expect(asked).toHaveLength(3);
  });

  it("says so when the map service is down, and is for staff only", async () => {
    down = true;
    expect((await admin.get(`/admin/zones/search?q=mansour`)).body.error.code).toBe("places_unavailable");
    down = false;
    expect((await admin.get(`/admin/zones/search?q=mansour`)).status).toBe(200); // a failure isn't remembered
    expect((await (await loginCustomer(ctx.base)).api.get(`/admin/zones/search?q=mansour`)).status).toBeGreaterThanOrEqual(401);
  });

  it("keeps a detailed boundary light", () => {
    const n = 5000, ring = Array.from({ length: n + 1 }, (_, i) => { const t = ((i % n) / n) * 2 * Math.PI, k = 0.05 + 0.002 * Math.sin(40 * t); return [47 + k * Math.cos(t), 30 + k * Math.sin(t)]; });
    const b = boundary({ type: "Polygon", coordinates: [ring] })!;
    expect(b.length).toBeLessThanOrEqual(200); expect(b.length).toBeGreaterThan(40);
    expect(boundary({ type: "Point", coordinates: [1, 2] })).toBeNull();
  });

  it("a zone covers the areas added to it; other edits leave them alone", async () => {
    const flip = (r: number[][]) => r.slice(0, 4).map(([x, y]) => [y, x]);
    const base = { name_ar: "تجربة بحث", name_en: "Search test", governorate: "البصرة", kind: "service", polygon: flip(box(30.5, 47.8)), is_active: true, accepting_orders: true, required_captains: 0 };
    const z = await admin.ok("POST", "/admin/zones", base);
    const at = async (lat: number, lng: number) => { const c = await coverageAt(pool, lat, lng); return c.ok ? c.zone?.id ?? null : c.reason; };
    expect(await at(30.5, 47.8)).toBe(z.id); expect(await at(30.7, 47.6)).not.toBe(z.id);
    await admin.ok("PUT", `/admin/zones/${z.id}`, { ...base, areas: [{ name: "البنوك", polygon: flip(box(30.7, 47.6)) }] });
    expect(await at(30.5, 47.8)).toBe(z.id); expect(await at(30.7, 47.6)).toBe(z.id);
    expect(await at(30.6, 47.7)).not.toBe(z.id);             // between the two
    await admin.ok("PUT", `/admin/zones/${z.id}`, { ...base, accepting_orders: false });
    expect(await at(30.7, 47.6)).toBe("not_accepting");
    await admin.ok("PUT", `/admin/zones/${z.id}`, { ...base, areas: [] });
    // A neighbourhood's own zone goes before the bigger one around it.
    const own = await admin.ok("POST", "/admin/zones", { ...base, name_ar: "تجربة بحث صغيرة", polygon: flip(box(30.5, 47.8, 0.002)) });
    expect(await at(30.5, 47.8)).toBe(own.id); expect(await at(30.505, 47.8)).toBe(z.id);
    expect(await at(30.7, 47.6)).not.toBe(z.id);
  });
});
