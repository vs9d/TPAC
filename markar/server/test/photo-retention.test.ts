import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../src/config.js";
import { invalidateSettings } from "../src/lib/settings.js";
import { purgeOldPhotos } from "../src/services/media.js";
import { loginCustomer, one, q, startServer, type Ctx } from "./helpers.js";

let ctx: Ctx;
beforeAll(async () => { ctx = await startServer(); });
afterAll(async () => { await q(`UPDATE settings SET value = value || '{"retention_days":60}'::jsonb WHERE key='photos'`); invalidateSettings(); await ctx.close(); });

describe("photo retention", () => {
  it("deletes car and chat photos older than the retention, and keeps newer ones", async () => {
    const c = await loginCustomer(ctx.base, "زبون الصور");
    const dir = join(config.uploadDir, "private"); mkdirSync(dir, { recursive: true });
    const o = await one(`INSERT INTO orders(user_id, vehicle_type_id, vehicle_snapshot, service_id, items, lat, lng, status, payment_method, subtotal, total)
      VALUES ($1, 1, '{}', 1, '[]', 33.3, 44.3, 'closed', 'cash', 1000, 1000) RETURNING id`, [c.id]);
    const files = ["ret-old.jpg", "ret-new.jpg", "ret-msg-old.jpg"];
    for (const f of files) writeFileSync(join(dir, f), "x");
    await q(`INSERT INTO order_photos(order_id, kind, file_path, created_at) VALUES ($1,'before','ret-old.jpg', now() - interval '61 days'), ($1,'after','ret-new.jpg', now())`, [o.id]);
    const m = await one(`INSERT INTO order_messages(order_id, sender_type, sender_id, kind, file_path, created_at) VALUES ($1,'customer',$2,'photo','ret-msg-old.jpg', now() - interval '61 days') RETURNING id`, [o.id, c.id]);
    invalidateSettings();
    expect(await purgeOldPhotos()).toBeGreaterThanOrEqual(2);
    expect(existsSync(join(dir, "ret-old.jpg"))).toBe(false);
    expect(existsSync(join(dir, "ret-msg-old.jpg"))).toBe(false);
    expect(existsSync(join(dir, "ret-new.jpg"))).toBe(true);
    expect((await q("SELECT kind FROM order_photos WHERE order_id=$1", [o.id])).map((r) => r.kind)).toEqual(["after"]);
    expect((await one("SELECT file_path FROM order_messages WHERE id=$1", [m.id])).file_path).toBeNull();

    // 0 keeps everything
    await q(`UPDATE settings SET value = value || '{"retention_days":0}'::jsonb WHERE key='photos'`); invalidateSettings();
    await q("UPDATE order_photos SET created_at = now() - interval '999 days' WHERE order_id=$1", [o.id]);
    expect(await purgeOldPhotos()).toBe(0);
    expect(existsSync(join(dir, "ret-new.jpg"))).toBe(true);
  });
});
