import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocale } from "@/lib/i18n/config";
import { isSupabaseConfigured } from "@/lib/env";

/**
 * A creator's tracked link: thetpac.com/c/<code> → counts the click, remembers the link for 30 days
 * (so a later order is credited to it) and opens the design (or the creator's page).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale: l, code } = await params;
  const locale = isLocale(l) ? l : "ar";
  const home = new URL(`/${locale}/creators/designs`, req.url);
  if (!/^[a-z0-9]{6,12}$/.test(code) || !isSupabaseConfigured()) return NextResponse.redirect(home);
  const { data } = await createAdminClient().rpc("creator_link_click", { p_code: code });
  const link = data as { id: string; slug: string | null; username: string | null } | null;
  if (!link?.id) return NextResponse.redirect(home);
  const target = link.slug ? `/${locale}/product/${link.slug}` : link.username ? `/${locale}/creator/${link.username}` : home.pathname;
  const res = NextResponse.redirect(new URL(target, req.url));
  res.cookies.set("tpac_ref", link.id, { path: "/", maxAge: 60 * 60 * 24 * 30, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  return res;
}
