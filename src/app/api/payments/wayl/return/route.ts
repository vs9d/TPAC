import { NextResponse, type NextRequest } from "next/server";
import { loadPayableOrder, onlinePaymentAvailable, syncOnlinePayment } from "@/lib/payments";
import { orderNumberFromReference } from "@/lib/wayl";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Wayl sends the customer here after checkout (with ?referenceId=…&orderid=…). */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const locale = sp.get("locale") === "en" ? "en" : "ar";
  const reference = sp.get("referenceId") ?? "";
  const orderNumber = orderNumberFromReference(reference);
  const base = `${publicEnv.siteUrl}/${locale}`;
  if (!orderNumber || !onlinePaymentAvailable()) return NextResponse.redirect(`${base}/cart`, 303);
  const order = await loadPayableOrder({ order_number: orderNumber });
  if (!order) return NextResponse.redirect(`${base}/cart`, 303);
  try {
    await syncOnlinePayment(order, { reference });
  } catch (e) {
    // Wayl unreachable: the webhook (or the cron) records it; the page shows "pending"
    console.error("wayl return", reference, e);
  }
  return NextResponse.redirect(`${base}/checkout/success?order=${order.order_number}`, 303);
}
