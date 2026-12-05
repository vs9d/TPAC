import { NextResponse, type NextRequest } from "next/server";
import { processWhatsAppQueue } from "@/lib/notifications/whatsapp-queue";
import { processCreatorEmails } from "@/lib/notifications/creator-email";
import { processUrgentReminders } from "@/lib/data/urgent-orders";
import { expireOnlinePayments } from "@/lib/payments";

export const dynamic = "force-dynamic";

/**
 * Reminds the team about open express orders (every few minutes, see settings), retries WhatsApp messages that failed for a temporary reason, sends pending creator emails, and releases online (Wayl) orders whose payment link expired unpaid. Call it every few minutes from any cron service
 * (Vercel Cron, cron-job.org …) with the header  Authorization: Bearer <CRON_SECRET>.
 * Retries also run whenever a new message is sent and when the dashboard's WhatsApp page opens.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("forbidden", { status: 403 });
  const [whatsapp, creatorEmails, urgent, payments] = await Promise.all([processWhatsAppQueue(50), processCreatorEmails(100), processUrgentReminders(), expireOnlinePayments()]);
  return NextResponse.json({ ...whatsapp, creator_emails: creatorEmails, urgent, online_payments: payments });
}
