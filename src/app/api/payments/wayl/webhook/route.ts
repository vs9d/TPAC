import { NextResponse, type NextRequest } from "next/server";
import { onlinePaymentAvailable, loadPayableOrder, syncOnlinePayment } from "@/lib/payments";
import { orderNumberFromReference, verifyWaylSignature, waylConfig } from "@/lib/wayl";

export const dynamic = "force-dynamic";

/**
 * Wayl → TPAC: a payment link changed status. The signature (x-wayl-signature-256, HMAC-SHA256
 * of the raw body with our webhookSecret) proves it came from Wayl; even then the outcome is
 * read back from Wayl's API before anything is recorded. 2xx = stored; 5xx = Wayl retries.
 */
export async function POST(req: NextRequest) {
  if (!onlinePaymentAvailable()) return new NextResponse("disabled", { status: 404 });
  const raw = await req.text();
  if (!verifyWaylSignature(raw, req.headers.get("x-wayl-signature-256"), waylConfig().webhookSecret)) {
    return new NextResponse("invalid signature", { status: 401 });
  }
  let reference = "";
  try {
    reference = String((JSON.parse(raw) as { referenceId?: unknown }).referenceId ?? "");
  } catch {
    return new NextResponse("bad json", { status: 400 });
  }
  const orderNumber = orderNumberFromReference(reference);
  if (!orderNumber) return NextResponse.json({ ok: true, ignored: "unknown reference" });
  const order = await loadPayableOrder({ order_number: orderNumber });
  if (!order || order.payment_method !== "online") return NextResponse.json({ ok: true, ignored: "no such online order" });
  try {
    const payment = await syncOnlinePayment(order, { reference });
    return NextResponse.json({ ok: true, payment });
  } catch (e) {
    console.error("wayl webhook", reference, e);
    return new NextResponse("retry later", { status: 503 });
  }
}
