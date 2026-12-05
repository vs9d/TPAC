import { NextResponse, type NextRequest } from "next/server";
import { loadPayableOrder, onlinePaymentAvailable, startOnlinePayment, syncOnlinePayment } from "@/lib/payments";
import { rateLimit } from "@/lib/rate-limit";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/** "Pay now" on the order page: a new Wayl link for an online order that is still awaiting payment. */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const locale = form.get("locale") === "en" ? "en" : "ar";
  const orderNumber = String(form.get("order") ?? "");
  const back = (q = "") => NextResponse.redirect(`${publicEnv.siteUrl}/${locale}/checkout/success?order=${orderNumber}${q}`, 303);
  if (!/^TP\d{4,10}$/.test(orderNumber) || !onlinePaymentAvailable()) return NextResponse.redirect(`${publicEnv.siteUrl}/${locale}/cart`, 303);
  if (!(await rateLimit("payment", orderNumber))) return back("&retry=limited");
  const order = await loadPayableOrder({ order_number: orderNumber });
  if (!order || order.payment_method !== "online") return NextResponse.redirect(`${publicEnv.siteUrl}/${locale}/cart`, 303);
  try {
    // already paid on the previous link? then there is nothing to pay
    if ((await syncOnlinePayment(order)) !== "pending" || order.status === "cancelled") return back();
    const fresh = await loadPayableOrder({ id: order.id });
    return NextResponse.redirect(await startOnlinePayment(fresh ?? order), 303);
  } catch (e) {
    console.error("wayl pay again", orderNumber, e);
    return back("&retry=error");
  }
}
