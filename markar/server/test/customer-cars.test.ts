import { afterAll, beforeAll, expect, it } from "vitest";
import { Api, adminLogin, loginCustomer, q, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx, admin: Api;
beforeAll(async () => { ctx = await startServer(); admin = (await adminLogin(ctx.base)).api; });
afterAll(async () => { await ctx.close(); });

it("counts the customers' cars by size, make and model, whatever the spelling", async () => {
  const before = await admin.ok("GET", "/admin/customers/cars");
  const [a, b] = [await loginCustomer(ctx.base), await loginCustomer(ctx.base)];
  const add = (c: any, type: number, make: string, model: string) => q("INSERT INTO customer_vehicles(user_id, vehicle_type_id, make, model) VALUES ($1,$2,$3,$4) RETURNING id", [c.id, type, make, model]);
  await add(a, 1, "تويوتا", "أفالون"); await add(a, 1, " Toyota ", "AVALON"); await add(b, 2, "تويوتة", "افالون");
  await add(b, 2, "زوتي", "تي ٧"); await add(b, 2, "زوتي", "تي 7");
  const gone = await add(b, 1, "تويوتا", "افالون"); await q("UPDATE customer_vehicles SET deleted_at=now() WHERE id=$1", [gone[0].id]);

  const now = await admin.ok("GET", "/admin/customers/cars");
  const n = (r: any, list: string, match: any) => r[list].find((x: any) => Object.entries(match).every(([k, v]) => x[k] === v))?.count ?? 0;
  const grew = (list: string, match: any) => n(now, list, match) - n(before, list, match);
  expect(now.total - before.total).toBe(5); expect(now.owners - before.owners).toBe(2);
  expect(grew("types", { id: 1 })).toBe(2); expect(grew("types", { id: 2 })).toBe(3);
  expect(grew("models", { make: "تويوتا", model: "افالون" })).toBe(3);
  expect(grew("makes", { make: "زوتي" })).toBe(2); expect(now.models.filter((m: any) => m.make === "زوتي")).toHaveLength(1);
  expect(now.types.reduce((s: number, t: any) => s + t.count, 0)).toBe(now.total);
  expect((await a.api.get("/admin/customers/cars")).status).toBeGreaterThanOrEqual(401);
});
