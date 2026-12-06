"use server";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OFFICE_ROLES } from "@/lib/office/content";
import { IMPACTS, parseDecisions } from "@/lib/office/decisions";
import { dbError, str, type ActionState } from "./common";

const roleId = z.string().refine((v) => v === "" || OFFICE_ROLES.some((r) => r.id === v)).transform((v) => v || null);
const addSchema = z.object({
  body: z.string().trim().min(1).max(1000),
  role: roleId,
  impact: z.enum(IMPACTS.map(([k]) => k) as [string, ...string[]]),
  suggestion: z.string().trim().max(1000).transform((v) => v || null),
});

/** Adds one decision to the owner's board. Admins only (RLS enforces the same). */
export async function addOfficeDecision(_prev: ActionState, form: FormData): Promise<ActionState> {
  await assertAdmin();
  const parsed = addSchema.safeParse({ body: str(form.get("body")), role: str(form.get("role")), impact: str(form.get("impact")) || "other", suggestion: str(form.get("suggestion")) });
  if (!parsed.success) return { ok: false, error: "validation", fields: { body: "مطلوب" } };
  const supabase = await createClient();
  const { error } = await supabase.from("office_decisions").insert(parsed.data);
  return error ? dbError(error) : { ok: true, message: "انضاف لقراراتي" };
}

/** Turns a pasted «قراراتي» section from a role's reply into decisions. */
export async function pasteOfficeDecisions(_prev: ActionState, form: FormData): Promise<ActionState> {
  await assertAdmin();
  const role = roleId.safeParse(str(form.get("role")));
  const rows = parseDecisions(str(form.get("text")).slice(0, 20000));
  if (!role.success || !rows.length) return { ok: false, error: "ما لقيت أسطر بتبلّش بـ «-»" };
  const supabase = await createClient();
  const { error } = await supabase.from("office_decisions").insert(rows.map((r) => ({ ...r, role: role.data })));
  return error ? dbError(error) : { ok: true, message: `انضاف ${rows.length} قرار` };
}

/** Approve, reject, or put a decision back to waiting. */
export async function setOfficeDecision(_prev: ActionState, form: FormData): Promise<ActionState> {
  await assertAdmin();
  const id = z.string().uuid().safeParse(str(form.get("id")));
  const status = z.enum(["pending", "approved", "rejected"]).safeParse(str(form.get("status")));
  if (!id.success || !status.success) return { ok: false, error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("office_decisions")
    .update({ status: status.data, decided_at: status.data === "pending" ? null : new Date().toISOString() })
    .eq("id", id.data);
  return error ? dbError(error) : { ok: true, message: status.data === "approved" ? "وافقت" : status.data === "rejected" ? "رفضت" : "رجعت لبانتظاري" };
}

export async function deleteOfficeDecision(_prev: ActionState, form: FormData): Promise<ActionState> {
  await assertAdmin();
  const id = z.string().uuid().safeParse(str(form.get("id")));
  if (!id.success) return { ok: false, error: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.from("office_decisions").delete().eq("id", id.data);
  return error ? dbError(error) : { ok: true, message: "انحذف" };
}
