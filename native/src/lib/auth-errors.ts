import type { Dict } from "./i18n";

/** Same messages as the website's auth forms. */
export function authError(t: Dict, code?: string): string | null {
  if (!code) return null;
  const map: Record<string, string> = {
    invalid_credentials: t.auth.invalidCredentials,
    email_taken: t.auth.emailTaken,
    weak_password: t.auth.weakPassword,
    rate_limited: t.checkout.errors.rate_limited!,
    email_not_confirmed: t.auth.notConfirmed,
    offline: t.app.offline,
  };
  return map[code] ?? (code === "validation" ? null : t.common.somethingWrong);
}
export function fieldError(t: Dict, fields: Record<string, string> | undefined, name: string): string | null {
  const k = fields?.[name];
  if (!k) return null;
  return k === "mismatch" ? t.auth.passwordsMismatch : (t.validation as Record<string, string>)[k] ?? t.validation.required;
}

/** After signing in, go back where the person was (only the app's own paths). */
export const safeNext = (n?: string) => (n && n.startsWith("/") && !n.startsWith("//") ? n : null);
