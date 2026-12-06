"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { publicEnv } from "@/lib/env";
import { isLocale } from "@/lib/i18n/config";
import { loginSchema, registerSchema, profileSchema, addressSchema, fieldErrors } from "@/lib/validation";

export type AuthState = { ok: true; message?: string } | { ok: false; error: string; fields?: Record<string, string>; email?: string } | null;

const safeNext = (v: FormDataEntryValue | null, locale: string) => {
  const s = typeof v === "string" ? v : "";
  // only allow same-site relative paths (prevents open redirects)
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : `/${locale}/account`;
};
const localeOf = (form: FormData) => {
  const l = form.get("locale");
  return isLocale(l) ? l : "ar";
};

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const locale = localeOf(form);
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { ok: false, error: "invalid_credentials" };
  if (!(await rateLimit("auth", parsed.data.email))) return { ok: false, error: "rate_limited" };
  const supabase = await createClient();
  let { error } = await supabase.auth.signInWithPassword(parsed.data);
  // A creator applicant who never opened the activation email: staff review every creator anyway, so their
  // account is confirmed here and the sign-in retried. (The retry still needs the right password.)
  if (error?.code === "email_not_confirmed" && (await confirmCreatorApplicant(parsed.data.email))) {
    ({ error } = await supabase.auth.signInWithPassword(parsed.data));
  }
  if (error) return { ok: false, error: error.code === "email_not_confirmed" ? "email_not_confirmed" : "invalid_credentials", email: parsed.data.email };
  redirect(safeNext(form.get("next"), locale));
}

/** True when this email belongs to someone who applied as a creator; their account is then confirmed. */
async function confirmCreatorApplicant(email: string): Promise<boolean> {
  const db = createAdminClient();
  const { data: c } = await db.from("creators").select("user_id").eq("email", email.trim().toLowerCase()).in("status", ["pending", "approved"]).maybeSingle();
  if (!c) return false;
  const { error } = await db.auth.admin.updateUserById(c.user_id as string, { email_confirm: true });
  if (error) console.error("confirmCreatorApplicant", error.code);
  return !error;
}

/** "Send the activation email again" (always answers the same, so it can't be used to look up accounts). */
export async function resendConfirmation(email: unknown, locale: unknown): Promise<{ ok: true }> {
  const e = String(email ?? "").trim().toLowerCase();
  const l = locale === "en" ? "en" : "ar";
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && (await rateLimit("auth", `resend:${e}`))) {
    const supabase = await createClient();
    const { error } = await supabase.auth.resend({ type: "signup", email: e, options: { emailRedirectTo: `${publicEnv.siteUrl}/${l}/auth/callback?next=/${l}/account` } });
    if (error) console.error("resendConfirmation", error.code);
  }
  return { ok: true };
}

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const locale = localeOf(form);
  const parsed = registerSchema.safeParse({
    full_name: form.get("full_name"),
    email: form.get("email"),
    phone: form.get("phone"),
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) return { ok: false, error: "validation", fields: fieldErrors(parsed.error) };
  if (!(await rateLimit("auth"))) return { ok: false, error: "rate_limited" };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, phone: parsed.data.phone, locale },
      emailRedirectTo: `${publicEnv.siteUrl}/${locale}/auth/callback?next=/${locale}/account`,
    },
  });
  if (error) {
    if (error.code === "user_already_exists" || /already/i.test(error.message)) return { ok: false, error: "email_taken" };
    if (error.code === "weak_password") return { ok: false, error: "weak_password" };
    return { ok: false, error: "generic" };
  }
  if (data.session) redirect(safeNext(form.get("next"), locale));
  return { ok: true, message: "check_email" };
}

export async function requestPasswordReset(_prev: AuthState, form: FormData): Promise<AuthState> {
  const locale = localeOf(form);
  const email = String(form.get("email") ?? "").trim();
  if (!(await rateLimit("auth", email))) return { ok: false, error: "rate_limited" };
  const supabase = await createClient();
  // Always report success so this endpoint can't be used to discover accounts.
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${publicEnv.siteUrl}/${locale}/auth/callback?next=/${locale}/account/reset-password` });
  return { ok: true };
}

export async function updatePassword(_prev: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { ok: false, error: "validation", fields: { password: "min" } };
  if (password !== form.get("confirm")) return { ok: false, error: "validation", fields: { confirm: "mismatch" } };
  const session = await getSession();
  if (!session) return { ok: false, error: "not_signed_in" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, error: error.code === "weak_password" ? "weak_password" : "generic" };
  return { ok: true };
}

export async function signOut(form: FormData) {
  const locale = localeOf(form);
  const supabase = await createClient();
  // the TPAC app on this phone stops getting this account's notifications
  const appToken = (await cookies()).get("tpac_app_push")?.value;
  const session = appToken ? await getSession() : null;
  if (appToken && session) await createAdminClient().from("native_push_tokens").delete().eq("token", decodeURIComponent(appToken)).eq("user_id", session.userId);
  await supabase.auth.signOut();
  redirect(`/${locale}`);
}

export async function updateProfile(_prev: AuthState, form: FormData): Promise<AuthState> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_signed_in" };
  const parsed = profileSchema.safeParse({
    full_name: form.get("full_name"),
    phone: form.get("phone"),
    preferred_locale: form.get("preferred_locale"),
    marketing_opt_in: form.get("marketing_opt_in") === "on",
  });
  if (!parsed.success) return { ok: false, error: "validation", fields: fieldErrors(parsed.error) };
  const supabase = await createClient();
  // RLS: customers can only update their own row; a trigger blocks role changes.
  const { error } = await supabase.from("customer_profiles").update(parsed.data).eq("id", session.userId);
  if (error) return { ok: false, error: "generic" };
  revalidatePath("/[locale]/account", "layout");
  return { ok: true };
}

export async function saveAddress(_prev: AuthState, form: FormData): Promise<AuthState> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_signed_in" };
  const parsed = addressSchema.safeParse({
    label: form.get("label") || undefined,
    full_name: form.get("full_name"),
    phone: form.get("phone"),
    governorate: form.get("governorate"),
    city: form.get("city"),
    address_line: form.get("address_line"),
    notes: form.get("notes") || undefined,
    is_default: form.get("is_default") === "on",
  });
  if (!parsed.success) return { ok: false, error: "validation", fields: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const id = form.get("id");
  if (parsed.data.is_default) await supabase.from("addresses").update({ is_default: false }).eq("user_id", session.userId);
  const row = { ...parsed.data, label: parsed.data.label ?? null, notes: parsed.data.notes ?? null, is_default: !!parsed.data.is_default, user_id: session.userId };
  const { error } = typeof id === "string" && id
    ? await supabase.from("addresses").update(row).eq("id", id).eq("user_id", session.userId)
    : await supabase.from("addresses").insert(row);
  if (error) return { ok: false, error: "generic" };
  revalidatePath("/[locale]/account/addresses", "page");
  return { ok: true };
}

export async function deleteAddress(id: string) {
  const session = await getSession();
  if (!session) return;
  const supabase = await createClient();
  await supabase.from("addresses").delete().eq("id", id).eq("user_id", session.userId);
  revalidatePath("/[locale]/account/addresses", "page");
}

export async function markNotificationsRead() {
  const session = await getSession();
  if (!session) return;
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", session.userId).is("read_at", null);
  revalidatePath("/[locale]/account", "layout");
}

export type DeleteAccountResult = { ok: true; mode: "deleted" | "requested" } | { ok: false; error: "not_signed_in" | "confirm" | "rate_limited" | "generic" };

/**
 * "Delete my account" (required by the App Store and Google Play). A customer's account goes straight away:
 * profile, addresses, favourites, points and phone notifications are removed; orders already placed keep
 * their delivery details (for delivery and accounts) and can still be followed by order number.
 * A creator or a team member sends a request instead: their earnings and records are settled first.
 */
export async function deleteAccount(input: { confirm: string; reason?: string }): Promise<DeleteAccountResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "not_signed_in" };
  const word = String(input?.confirm ?? "").trim().toLowerCase();
  if (word !== "احذف" && word !== "delete") return { ok: false, error: "confirm" };
  if (!(await rateLimit("auth", `delete:${session.userId}`))) return { ok: false, error: "rate_limited" };
  const reason = String(input?.reason ?? "").trim().slice(0, 500) || null;
  const db = createAdminClient();
  const { data: creator } = await db.from("creators").select("user_id").eq("user_id", session.userId).maybeSingle();
  if (creator || session.profile?.role === "admin" || session.profile?.role === "staff") {
    const { error } = await db.from("account_deletion_requests").upsert({ user_id: session.userId, email: session.email, reason, handled_at: null }, { onConflict: "user_id" });
    if (error) return { ok: false, error: "generic" };
    const { notifyAdmin } = await import("@/lib/notifications");
    after(() => notifyAdmin("account.deletion_requested", "طلب حذف حساب", `${session.email ?? session.userId}${creator ? " (مبدع)" : ""}${reason ? ` — ${reason}` : ""}`, creator ? `/ar/admin/creators/${session.userId}` : "/ar/admin/customers"));
    return { ok: true, mode: "requested" };
  }
  const { error } = await db.auth.admin.deleteUser(session.userId);
  if (error) {
    console.error("deleteAccount", error.code ?? error.message);
    return { ok: false, error: "generic" };
  }
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  return { ok: true, mode: "deleted" };
}
