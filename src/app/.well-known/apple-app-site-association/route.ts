import { NextResponse } from "next/server";

/**
 * iPhone: thetpac.com links open in the TPAC app (when it's installed), and saved passwords fill in.
 * Needs APPLE_TEAM_ID (Apple developer account → Membership); APP_BUNDLE_ID defaults to com.thetpac.app.
 */
export const dynamic = "force-static";
export const revalidate = 3600;

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  if (!team) return new NextResponse("Not configured", { status: 404 });
  const app = `${team}.${process.env.APP_BUNDLE_ID?.trim() || "com.thetpac.app"}`;
  return NextResponse.json({
    applinks: {
      details: [{
        appIDs: [app],
        components: [
          { "/": "/api/*", exclude: true, comment: "server endpoints (payments, files) stay on the web" },
          { "/": "/*" },
        ],
      }],
    },
    webcredentials: { apps: [app] },
  }, { headers: { "cache-control": "public, max-age=3600" } });
}
