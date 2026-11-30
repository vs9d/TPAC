# TPAC Club

Points, tiers and rewards for signed-in customers. It runs on top of the existing orders and discount codes; nothing in checkout changed.

## Enabling it

1. Run `supabase/add-tpac-club.sql` in the Supabase SQL Editor. It is safe to run again.
2. Go to Admin → TPAC Club and set the rules (defaults below). The **Club is on** switch turns the whole club on or off.

## How it works

| | |
|---|---|
| Earning | When an order linked to an account is **delivered**, the member earns `floor((subtotal − discount) / 1000) × points_per_1000 × tier multiplier`. Delivery fees don't count. The multiplier in force at that moment is saved on the row. |
| Pending | Orders not yet delivered show as "points on the way". They are not in the balance. |
| Reversal | If an order leaves "delivered" (cancelled or returned), the points it earned are taken back. Points the member already redeemed stay spent, so the balance can go below zero until the next order. |
| Redeeming | The member picks one of the admin's options (default 100 / 200 / 500 points). This creates a one-time **fixed discount code** (`CLUB-XXXXXXXX`) worth `points × point_value`, valid for `coupon_days`. It is used through the normal "Discount code" field. |
| Tiers | Bronze from sign-up; Silver from 150,000 IQD; Gold from 400,000 IQD. Spend counts delivered orders in the last 12 months. Multipliers: ×1, ×1.25, ×1.5. |
| Gold perk | One free-delivery code (`SHIP-XXXXXXXX`) per calendar month, valid until the end of that month (Baghdad time). |
| Welcome gift | 50 points the first time the member opens their club page (once per account). |
| Staff | Admin → TPAC Club: gift or remove points with a reason. This adds an "adjust" row and the member gets a notification. |

Default value: 1 point per 1,000 IQD, and 1 point is worth 50 IQD, so about 5% back at Bronze.

## Security

- `club_ledger` and `club_coupons` have RLS on with no policies, so only the server reads them. Ledger rows can be inserted but never updated (a trigger refuses updates).
- Points are earned only by the database trigger on order status. Redeeming and the gold claim are database functions that run under a per-member lock, check the balance and eligibility, and can only be executed by the service role.
- The browser never sends an amount. The member only picks one of the configured options.
- Club codes are hidden from Admin → Coupons, since they are managed here.

## Pages

- `/club`: the public page that explains the club.
- `/account/club`: balance, tier and progress, redeeming, my codes, tiers, history.
- `/admin/club`: totals, settings, gifts and corrections, top balances, latest movements.
- The order success page shows the points an order will earn.
