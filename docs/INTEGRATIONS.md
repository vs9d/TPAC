# External integrations

| Integration | Status | What is built | To enable |
|---|---|---|---|
| Supabase (DB, Auth, Storage) | **Required** | Everything | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Email — Resend | Pending configuration | `src/lib/notifications/email.ts` (REST API), dispatch + delivery log | `RESEND_API_KEY`, `EMAIL_FROM` (verified domain), optional `ADMIN_NOTIFICATION_EMAIL` |
| WhatsApp Business Cloud API (Meta) | Pending configuration | `src/lib/notifications/whatsapp.ts` (template messages via Graph API v21) | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_ORDER_UPDATE`, `WHATSAPP_TEMPLATE_LANGUAGE` |
| Online payments | **Wayl** | `src/lib/wayl.ts` (API client) + `src/lib/payments.ts` (flow); checkout shows the option once configured | Wayl merchant token + run `supabase/add-online-payments.sql` (see below) |
| Instagram feed | Curated | Homepage grid from `homepage_sections.data.images` (falls back to product images) linking to the profile | Live feed would need the Instagram Graph API (business account + token) |

## Notifications

Events: order received / confirmed / shipped / delivered / cancelled (customer: email if provided + WhatsApp), new order, new custom-design order, new bulk request, new inquiry, low stock (admin: in-app always; email/WhatsApp when recipients are set in Admin → Settings).

In-app admin alerts are written by database triggers/functions, so they exist even if the app is offline when the event happens. External sends happen after the response (`after()`), are logged in `notifications` with `sent`, `failed` (with the provider error) or `skipped` (`provider_not_configured`).

### WhatsApp template
Business-initiated WhatsApp messages require an **approved template**. Create one named e.g. `order_update` (Arabic) with three body variables, for example:

> مرحباً {{1}}، طلبك رقم {{2}} من TPAC: {{3}}. شكراً لتسوقك معنا.

The app fills `{{1}}` name, `{{2}}` order number, `{{3}}` status text. Admin alerts reuse the same template with (`TPAC`, title, details) — create a separate template and adjust `src/lib/notifications/index.ts` if preferred.

## Online payments (Wayl)

[Wayl](https://wayl.io/docs) hosts the checkout page (cards and Iraqi e-wallets). TPAC never sees card details.

**Flow**
1. The customer picks *Online payment* → `place_order` creates the order (`payment_status = pending`, stock held).
2. `startOnlinePayment()` calls `POST https://api.thewayl.com/api/v1/links` with `referenceId` = the order number
   (`TP100123`, then `TP100123-2`… on retries), the total in IQD, a receipt (items / delivery / discount),
   `webhookUrl`, `webhookSecret` and `redirectionUrl`, and the browser is sent to the returned `data.url`.
   The customer's bag is kept until the payment is confirmed.
3. Wayl POSTs to **`/api/payments/wayl/webhook`**. The `x-wayl-signature-256` header (HMAC-SHA256 of the raw body)
   is verified, then the status is read back from `GET /api/v1/links/{referenceId}` and recorded with
   `record_online_payment()` (service role only). Only then do the "new order" email/WhatsApp messages go out.
4. After paying, Wayl sends the customer to **`/api/payments/wayl/return`**, which does the same check and shows the
   order page ("payment received", or "awaiting payment" with a *Pay now* button that opens a fresh link).
5. The cron (`/api/cron/notifications`) closes links still unpaid after `WAYL_RELEASE_AFTER_MINUTES` (75) and cancels
   those orders, returning their stock. An order staff already confirmed is never cancelled automatically;
   a payment that arrives after the cancellation is recorded and flagged to staff.

Wayl status → `payment_status`: `Complete`/`Delivered` → paid · `Cancelled`/`Rejected` → failed · `Returned` → refunded ·
`Created`/`Pending`/`Processing` → still pending.

**Setup**
1. Create a Wayl store, get it verified, and email jisr@wayl.io for the API token.
2. Run `supabase/add-online-payments.sql` once in the Supabase SQL Editor (= migration `20261205000037`).
3. Set in Vercel: `PAYMENT_PROVIDER=wayl`, `PAYMENT_PROVIDER_SECRET=<token>`, `WAYL_ENV=test`
   (and `NEXT_PUBLIC_SITE_URL` must be the public https address — Wayl calls it back).
4. Make sure a cron calls `/api/cron/notifications` every few minutes (`CRON_SECRET`).
5. Place a test order, pay on the Wayl test page, check the order shows **paid** in the dashboard.
6. Switch `WAYL_ENV=live` and redeploy.

**Admin** — online orders show a *Online payment (Wayl)* card with the reference and a *Check payment with Wayl*
button. Refunds are made in the Wayl merchant dashboard; then set the payment status to *refunded*.

## Known limitations

- The root URL always redirects to Arabic for first-time visitors; the "default language" setting is stored but not yet read by `proxy.ts`.
- Low-stock filter in Admin → Inventory uses a fixed ≤ 5 view; the dashboard alert list uses each variant's own threshold.
- `npm audit` reports a `tar` advisory inside Fabric's optional Node `canvas` dependency; it is not used in the browser build.
