# TPAC Creators

A marketplace for designers on top of the existing store. Creators sell designs printed on TPAC's own garments. No second order or payment system exists: every creator listing is an ordinary `products` row, so it goes through the same cart, `quote_cart`, `place_order`, delivery and order statuses as the rest of the store.

## Enabling it in production

1. Run `supabase/add-creators.sql`, then `supabase/add-creator-email.sql`, then `supabase/add-creator-base-price.sql` in the Supabase SQL Editor. They are the same files as migrations `…026_creators`, `…027_creator_email` and `…028_creator_base_price`.
2. Go to Admin → TPAC Creators → Settings and switch on the garments that creators may use (`product_types.creator_enabled`). Each garment can also have its own maximum markup and commission.
3. Review the platform rules on the same page: commission, minimum withdrawal, return window (hold days), mandatory review, maximum markup and payout methods.

## Trusted creators

- Admin → TPAC Creators → a creator → **Trusted creator**: their designs go live as soon as they publish, without review, even when review is required for everyone. Edits to a live design stay live.
- Turning it on sends the creator a congratulations notification and email (always sent). The message reminds them to upload only their own work, in good quality, with nothing offensive and no logos or photos that aren't theirs.
- Turning it off sends a short notice. From then on new designs go through review again; live designs stay live.
- Staff are notified of every design that goes live this way, and can still hide any design.
- Migration: `supabase/add-creator-auto-approve.sql`.

## Growth tools

- **Story image**: My designs → **Story image** on a live design. The browser draws a 1080×1920 story with the mockup, name, price, the creator's name, a QR code and a short tracked link. The creator shares it (iPhone share sheet → Instagram/TikTok) or saves it.
- **Tracked links** (`creator_links`): thetpac.com/c/<code>.
  - Each visit is counted, and the link is remembered for 30 days in an httpOnly cookie.
  - An order placed in that time is credited to the link (`order_attributions`).
  - "My links" shows visits, orders and pieces per link. No customer data is shown.
- **Bag alerts**: when a creator's design goes into a bag, it is counted (`creator_stats_daily.cart_adds`) and the creator gets a nudge. There is at most one per design per hour; it shows in the dashboard and by push, but not by email.
- **Monthly goals** (Admin → Settings: `pieces:bonus`, e.g. `50:5, 150:10`):
  - Once a creator has sold that many pieces of their own designs this month (Baghdad time, cancelled sales not counted), later sales earn the bonus on top. The bonus is percentage points of the markup, or IQD per piece on a fixed rule.
  - It is applied by the earnings trigger and saved on each earning (`goal_bonus`).
  - The dashboard shows progress toward the next goal.
- **Collaborations** (`creator_collaborators`):
  - The owner invites an approved creator by @username with a share of 1–90%; the owner keeps at least 10%.
  - After the invitee accepts, every sale's earning is split by the trigger: one earning row per creator, and the owner keeps any rounding.
  - The product page credits "A × B". Ending a partnership affects future sales only.
- **FAQ** on /creators: cost, earnings, payouts, ownership, review, collaborations, links. It uses the live settings.
- Migration: `supabase/add-creator-growth.sql`. Running `add-creators.sql` again no longer brings back the old earnings function.

## Email notifications

- Every creator notification is shown in the dashboard and also emailed: account approved, design reviewed, new sale, order completed or cancelled, earning returned, withdrawal approved, paid or rejected, commission changes and staff broadcasts.
- Email is required for every creator. It is asked for when joining (pre-filled from the TPAC account) and cannot be removed from the profile.
- A creator can turn off the optional emails from their profile. Account and payout emails are always sent.
- Sending uses the store's existing Resend setup (`RESEND_API_KEY`, `EMAIL_FROM`). Without it, notifications still appear in the dashboard and the email is marked "not sent". It is never reported as sent.
- `creator_notifications.email_status` works as a queue, so notifications written by the database triggers (sales and order changes) are emailed too.
  - Each row is claimed before it is sent, so it is never sent twice. A failed send is retried up to 5 times.
  - The queue runs after every creator notification and after every order or order status change.
  - It also runs from the cron route `/api/cron/notifications`, called with `Authorization: Bearer <CRON_SECRET>`.
- Admins can see each creator's latest emails and their delivery status on the creator's page.
- The emails never contain customer data.

## Analysis of the existing store (what is reused)

| Existing piece | How Creators use it |
|---|---|
| `products`, `product_variants`, `product_images`, `product_designs` | A listing is a product with `creator_id`. It has variants (colour × size, print on demand) and generated mockup images. |
| `product_types` + print areas + official mockup photos | The creator places artwork in the admin-defined print areas only. ProductStudio is reused with `uploader` and `areasOnly`. |
| Cart, `quote_cart`, `place_order`, orders, delivery | Unchanged. The server prices everything, as it already did. |
| `website_settings` | Platform rules are stored under the key `creators`. |
| `product-images` bucket | Creator files are written through signed upload URLs, restricted to the creator's own paths. |

The store's design and existing flows are unchanged. The additions are a "Designed by" chip on creator products, a filter that hides inactive variants on the product page, and links in the footer and mobile menu.

## Data model

- `creators`: profile, @username, socials, `status` (pending / approved / rejected / suspended), and an optional per-creator commission.
- `creator_products`: links a listing to its product. Stores `base_price` and `markup`, and the review status: draft / pending / approved / rejected / changes_requested / hidden.
- `creator_earnings`: one row per sold `order_items` line. It is **written only by database triggers**. It stores a snapshot of the commission mode and value, the markup, the quantity and the amount. Its status is pending → cleared (after delivery, and available after `hold_days`) or void (cancelled or returned).
- `creator_withdrawals`: requested → approved → paid, or rejected.
- `creator_notifications`, `creator_stats_daily` (page and product views), `creator_follows`.

### Earnings

- Price shown to the customer = the garment's **price for creators** + markup, computed on the server.
  - The price for creators is set by the admin per garment (`product_types.creator_base_price`, e.g. a hoodie at 20,000). If it is empty, the garment's normal store price is used.
  - Changing it reprices every creator listing of that garment and notifies those creators. Orders already placed keep their prices and earnings.
- The markup is capped by the garment's `creator_max_markup`, or else by the platform's `max_markup`. A platform cap of 0 means no limit, so the creator adds what they like.
- Commission priority: the creator's own rule → the garment's rule → the platform rule.
- A **percent** rule pays `round(markup × pct / 100) × qty`. A **fixed** rule pays `value × qty`.
- The trigger `creator_earning_on_item` (AFTER INSERT on `order_items`) snapshots the rule in force at the moment of the sale. Later changes to the rules never change historical earnings.
- The trigger `creator_earning_on_status` handles order status changes:
  - delivered → cleared;
  - cancelled → void;
  - leaving delivered → back to pending.
- An admin can void a single earning as returned.
- Balance = cleared earnings whose `available_at` has passed, minus withdrawals that are paid or requested.

## Security

- All creator tables have RLS on with **no policies**. Browsers cannot read or write them at all; only server code (service role) can.
- Every creator action calls `assertCreator()` (approved only) and filters by the session's own `user_id`. A creator cannot reach another creator's rows.
- Prices, markups and earnings are never accepted from the browser.
  - `saveCreatorDesign` recomputes the price.
  - Colours and sizes are validated against the garment's defaults.
  - Earnings exist only through triggers.
- Uploads go through signed URLs, limited to `creators/<uid>/…` and `products/<own listing>/(art|gen)/<uuid>.(png|jpg|webp)`.
- With mandatory review on, `products.is_published` becomes true only when staff approve the design. Suspending a creator unpublishes all of their listings.
- Creators see only an order's number and status, never the customer's name, phone or address. This is enforced in `creatorEarnings()`, and the e2e suite checks it.
- Financial CSV exports (`/api/admin/creators/earnings`) are staff only, and cells are escaped against formulas.

## Pages

- **Public:**
  - `/creators` (landing)
  - `/creators/join` (application)
  - `/creators/top` (ranking by month or all time)
  - `/creator/<username>` (profile, Open Graph, follow, share, products)
- **Creator** (`/creator-studio`):
  - overview with charts
  - designs (new, edit, mockups, markup and net earning per piece)
  - orders
  - wallet and withdrawals
  - notifications
  - profile
- **Admin** (`/admin/creators`):
  - creators (approve, suspend, commission, earnings, void)
  - design review
  - withdrawals
  - settings (platform rules, garments, broadcast)
  - CSV reports

## Phase 2 (not built yet)

- Creator discount codes (approved by admin).
- Monthly contests and challenges with prizes.
- WhatsApp notifications for creators (email is done).
