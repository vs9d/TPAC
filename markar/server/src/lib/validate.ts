import { z, type ZodType } from "zod";
import { bad } from "./errors.js";

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw bad("validation", `بيانات غير صالحة: ${issue.path.join(".") || "الطلب"} — ${issue.message}`, r.error.issues);
  }
  return r.data;
}

export const zId = z.string().uuid();
export const zInt = z.coerce.number().int();
export const zMoney = z.coerce.number().int().min(0).max(100_000_000);
export const zLat = z.coerce.number().min(-90).max(90);
export const zLng = z.coerce.number().min(-180).max(180);
export const zHours = z.record(z.string().regex(/^[0-6]$/), z.array(z.tuple([z.string().regex(/^\d{2}:\d{2}$/), z.string().regex(/^\d{2}:\d{2}$/)]))).nullable();
export { z };
