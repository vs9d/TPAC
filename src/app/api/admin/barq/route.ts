import { NextResponse, type NextRequest } from "next/server";
import { getSession, isStaffRole } from "@/lib/auth";
import { barqExport } from "@/lib/data/barq-export";

/** Excel sheet of orders in Al-Barq's columns, to upload in one go (default: orders ready for delivery). */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || !isStaffRole(session.profile?.role)) return NextResponse.json({ error: "not_authorized" }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const { name, bytes } = await barqExport({
    status: p.get("status") ?? undefined, ids: p.get("ids")?.split(",") ?? undefined,
    q: p.get("q") ?? undefined, source: p.get("source") ?? undefined, from: p.get("from") ?? undefined, to: p.get("to") ?? undefined,
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
