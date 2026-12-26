import pg from "pg";
import { config } from "./config.js";
import { q } from "./db/pool.js";
import { sendDueCampaigns } from "./services/campaigns.js";
import { evaluateRewards, releasePendingEarnings } from "./services/captainFinance.js";
import { autoOfflineSilentCaptains, purgeLocationHistory } from "./services/captains.js";
import { expireGifts, subscriptionHousekeeping } from "./services/commerce.js";
import { closeExpiredPools, expireOffers, sweepSearching } from "./services/dispatch.js";
import { sweepHelpers } from "./services/helpers.js";
import { activateDueBookings, lateWatch } from "./services/booking.js";
import { cancelOrder } from "./services/orders.js";
import { autoInvoice } from "./services/company.js";
import { autoStatements } from "./services/branches.js";
import { sendWashReminders } from "./services/reminders.js";
import { purgeOldPhotos } from "./services/media.js";
import { purgeOldEvents } from "./services/analytics.js";
import { sendDailySummary } from "./services/summary.js";
import { purgeAlerts, retryAlerts } from "./services/alerts.js";

/**
 * Background work. Only the instance holding the Postgres advisory lock runs it, so any number of API
 * instances can be deployed behind a load balancer.
 */
export function startJobs() {
  let leader = false;
  let client: pg.Client | null = null;
  const timers: NodeJS.Timeout[] = [];

  async function elect() {
    try {
      if (!client) {
        client = new pg.Client({ connectionString: config.databaseUrl });
        client.on("error", () => { leader = false; client = null; });
        await client.connect();
      }
      if (!leader) leader = (await client.query("SELECT pg_try_advisory_lock(7272002) AS ok")).rows[0].ok;
    } catch { leader = false; client = null; }
  }

  const every = (ms: number, name: string, fn: () => Promise<unknown>) => {
    let running = false;
    timers.push(setInterval(async () => {
      if (!leader || running) return;
      running = true;
      try { await fn(); } catch (e) { console.error(`[job ${name}]`, e); } finally { running = false; }
    }, ms));
  };

  void elect();
  timers.push(setInterval(elect, 10_000));
  every(2_000, "offers", expireOffers);
  every(5_000, "dispatch-sweep", sweepSearching);
  every(60_000, "helper-sweep", sweepHelpers);
  every(2_000, "pools", closeExpiredPools);
  every(15_000, "bookings", activateDueBookings);
  every(60_000, "late-watch", lateWatch);
  every(30_000, "campaigns", sendDueCampaigns);
  every(60_000, "earnings", releasePendingEarnings);
  every(60_000, "subscriptions", subscriptionHousekeeping);
  every(60_000, "gifts", expireGifts);
  every(60_000, "auto-offline", autoOfflineSilentCaptains);
  every(60_000, "unpaid-orders", async () => {
    const stale = await q<{ id: string }>("SELECT id FROM orders WHERE status='awaiting_payment' AND created_at < now() - interval '30 minutes'");
    for (const o of stale) await cancelOrder(o.id, { type: "system", id: null }, "لم تكتمل عملية الدفع خلال 30 دقيقة").catch(() => {});
  });
  every(10 * 60_000, "rewards", () => evaluateRewards());
  every(30 * 60_000, "company-invoices", autoInvoice);
  every(30 * 60_000, "branch-statements", autoStatements);
  every(60 * 60_000, "location-purge", purgeLocationHistory);
  every(60 * 60_000, "events-purge", () => purgeOldEvents());
  every(60 * 60_000, "photo-purge", purgeOldPhotos);
  every(60_000, "daily-summary", () => sendDailySummary());
  every(20_000, "alert-retry", retryAlerts);
  every(60 * 60_000, "alert-purge", purgeAlerts);
  every(10 * 60_000, "wash-reminders", sendWashReminders);

  return async () => {
    timers.forEach(clearInterval);
    await client?.end().catch(() => {});
  };
}
