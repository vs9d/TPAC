import { NextResponse, type NextRequest } from "next/server";
import { APP_API, reviveArgs } from "@/lib/app-api/registry";
import { runAsApp } from "@/lib/app-api/context";
import { cdnText } from "@/lib/cdn";

/**
 * The TPAC phone app's API: POST { fn, args } with the person's Supabase token (Authorization: Bearer …).
 * Runs the named function from the allow-list (src/lib/app-api/registry.ts) with that person's permissions.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, x-tpac-app",
  "access-control-max-age": "86400",
};
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { ...CORS, "cache-control": "no-store" } });

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest) {
  let body: { fn?: unknown; args?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  const name = typeof body.fn === "string" ? body.fn : "";
  const fn = Object.prototype.hasOwnProperty.call(APP_API, name) ? APP_API[name] : undefined;
  if (!fn) return json({ ok: false, error: "unknown_function" }, 404);
  const args = Array.isArray(body.args) ? reviveArgs(body.args.slice(0, 4)) : [];
  const auth = req.headers.get("authorization") ?? "";
  const token = /^Bearer\s+([A-Za-z0-9._-]{20,4096})$/.exec(auth)?.[1] ?? null;
  try {
    const data = await runAsApp({ token, platform: req.headers.get("x-tpac-app") }, () => fn(...args));
    // what shoppers see loads photos through the image CDN; staff and creator tools keep the stored URLs
    if (!/^(admin\.|app\.admin|app\.studio|uploads\.|creators\.studio)/.test(name)) {
      return new NextResponse(cdnText(JSON.stringify({ ok: true, data: data ?? null })), { status: 200, headers: { ...CORS, "cache-control": "no-store", "content-type": "application/json" } });
    }
    return json({ ok: true, data: data ?? null });
  } catch (e) {
    const err = e as { message?: string; digest?: string };
    // a website action finishing with redirect(): tell the app where it would have gone
    if (err?.digest?.startsWith("NEXT_REDIRECT")) return json({ ok: true, data: { redirect: err.digest.split(";")[2] ?? null } });
    if (err?.message === "not_authorized") return json({ ok: false, error: "not_authorized" }, 403);
    console.error("app api", name, e);
    return json({ ok: false, error: "server_error" }, 500);
  }
}
