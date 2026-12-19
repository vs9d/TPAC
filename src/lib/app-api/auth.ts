import "server-only";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { loginSchema, registerSchema, fieldErrors } from "@/lib/validation";

/**
 * Sign-in / sign-up for the phone app, with the website's rules (rate limits, creator applicants confirmed
 * on first sign-in, the same profile data). The app gets the Supabase session back and keeps it in the
 * phone's secure storage (Keychain / Keystore).
 */
const anon = () => createPlainClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
type Tokens = { access_token: string; refresh_token: string; expires_at: number | null };
const tokens = (s: { access_token: string; refresh_token: string; expires_at?: number }): Tokens => ({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at ?? null });

async function confirmCreatorApplicant(email: string): Promise<boolean> {
  const db = createAdminClient();
  const { data: c } = await db.from("creators").select("user_id").eq("email", email.trim().toLowerCase()).in("status", ["pending", "approved"]).maybeSingle();
  if (!c) return false;
  const { error } = await db.auth.admin.updateUserById(c.user_id as string, { email_confirm: true });
  return !error;
}

/**
 * The App Store review demo account (a plain customer, no staff rights). Apple signs in from a fresh device and
 * cannot open a confirmation email, so this one address is confirmed on its first sign-in.
 */
const REVIEW_EMAIL = "appreview@thetpac.com";
async function confirmReviewAccount(email: string): Promise<boolean> {
  if (email.trim().toLowerCase() !== REVIEW_EMAIL) return false;
  const db = createAdminClient();
  const { data } = await db.from("profiles").select("id").eq("email", REVIEW_EMAIL).maybeSingle();
  let id = (data as { id?: string } | null)?.id;
  if (!id) {
    const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    id = list?.users.find((u) => u.email?.toLowerCase() === REVIEW_EMAIL)?.id;
  }
  if (!id) return false;
  const { error } = await db.auth.admin.updateUserById(id, { email_confirm: true });
  return !error;
}

export async function appSignIn(input: unknown): Promise<{ ok: true; session: Tokens } | { ok: false; error: string }> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid_credentials" };
  if (!(await rateLimit("auth", parsed.data.email))) return { ok: false, error: "rate_limited" };
  const sb = anon();
  let { data, error } = await sb.auth.signInWithPassword(parsed.data);
  if (error?.code === "email_not_confirmed" && ((await confirmCreatorApplicant(parsed.data.email)) || (await confirmReviewAccount(parsed.data.email)))) ({ data, error } = await sb.auth.signInWithPassword(parsed.data));
  if (error || !data.session) return { ok: false, error: error?.code === "email_not_confirmed" ? "email_not_confirmed" : "invalid_credentials" };
  return { ok: true, session: tokens(data.session) };
}

export async function appSignUp(input: unknown): Promise<{ ok: true; session: Tokens | null } | { ok: false; error: string; fields?: Record<string, string> }> {
  const i = (input ?? {}) as Record<string, unknown>;
  const locale = i.locale === "en" ? "en" : "ar";
  const parsed = registerSchema.safeParse(i);
  if (!parsed.success) return { ok: false, error: "validation", fields: fieldErrors(parsed.error) };
  if (!(await rateLimit("auth"))) return { ok: false, error: "rate_limited" };
  const { data, error } = await anon().auth.signUp({
    email: parsed.data.email, password: parsed.data.password,
    options: { data: { full_name: parsed.data.full_name, phone: parsed.data.phone, locale }, emailRedirectTo: `${publicEnv.siteUrl}/${locale}/auth/callback?next=/${locale}/account` },
  });
  if (error) {
    if (error.code === "user_already_exists" || /already/i.test(error.message)) return { ok: false, error: "email_taken" };
    if (error.code === "weak_password") return { ok: false, error: "weak_password" };
    return { ok: false, error: "generic" };
  }
  return { ok: true, session: data.session ? tokens(data.session) : null };
}

export async function appResetPassword(input: unknown): Promise<{ ok: true }> {
  const i = (input ?? {}) as { email?: string; locale?: string };
  const email = String(i.email ?? "").trim();
  const l = i.locale === "en" ? "en" : "ar";
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && (await rateLimit("auth", email))) {
    await anon().auth.resetPasswordForEmail(email, { redirectTo: `${publicEnv.siteUrl}/${l}/auth/callback?next=/${l}/account/reset-password` });
  }
  return { ok: true };
}
