-- Annual subscriptions: plan tiers (silver / gold / platinum look) and the benefits each wash includes.
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS tier text CHECK (tier IN ('silver','gold','platinum'));
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS features jsonb NOT NULL DEFAULT '[]'::jsonb; -- [[ar, en], ...]

-- A subscription belongs to one registered car; it carries a short code to show and search by.
ALTER TABLE customer_subscriptions ADD COLUMN IF NOT EXISTS vehicle_id uuid REFERENCES customer_vehicles(id);
ALTER TABLE customer_subscriptions ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE customer_subscriptions ADD COLUMN IF NOT EXISTS notified text[] NOT NULL DEFAULT '{}'; -- reminders already sent
UPDATE customer_subscriptions SET code = 'SUB-' || upper(substr(replace(id::text, '-', ''), 1, 8)) WHERE code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS customer_subscriptions_code ON customer_subscriptions(code);
-- The admin can pause a subscription and bring it back.
ALTER TABLE customer_subscriptions DROP CONSTRAINT IF EXISTS customer_subscriptions_status_check;
ALTER TABLE customer_subscriptions ADD CONSTRAINT customer_subscriptions_status_check
  CHECK (status IN ('active','expired','exhausted','cancelled','suspended'));

-- A wash counts as used once the service is done; until then it is only held for the booking.
ALTER TABLE subscription_usages ADD COLUMN IF NOT EXISTS completed_at timestamptz;
UPDATE subscription_usages u SET completed_at = o.closed_at
  FROM orders o WHERE o.id = u.order_id AND o.status = 'closed' AND u.reversed_at IS NULL AND u.completed_at IS NULL;

-- The three annual plans: sedan price, and the larger price for every other car size.
DO $$
DECLARE
  sedan int := (SELECT id FROM vehicle_types WHERE key = 'sedan');
  svc int[] := ARRAY(SELECT id FROM services WHERE key IN ('full', 'fragrance') ORDER BY id);
  feats jsonb := '[["غسيل داخلي وخارجي","Interior & exterior wash"],["معطر للسيارة","Car fragrance"],["مناديل تنظيف","Cleaning wipes"],["تنظيف الدواسات","Floor mat cleaning"]]';
  p record;
BEGIN
  IF sedan IS NULL OR EXISTS (SELECT 1 FROM subscription_plans WHERE tier IS NOT NULL) THEN RETURN; END IF;
  FOR p IN SELECT * FROM (VALUES
      ('silver', 'سيلفر', 'Silver', 24, 319000, 379000, 'غسلتين بالشهر تقريباً', 'About 2 washes a month', 10, false),
      ('gold', 'گولد', 'Gold', 36, 479000, 569000, '3 غسلات بالشهر تقريباً', 'About 3 washes a month', 11, true),
      ('platinum', 'بلاتينيوم', 'Platinum', 52, 679000, 779000, 'غسلة كل أسبوع', 'A wash every week', 12, false)
    ) AS t(tier, ar, en, washes, small, large, dar, den, sort, featured)
  LOOP
    INSERT INTO subscription_plans(name_ar, name_en, description_ar, description_en, price, washes, duration_days, service_ids,
                                   prices, tier, features, is_featured, is_renewable, sort)
    VALUES (p.ar, p.en, p.dar, p.den, p.small, p.washes, 365, svc,
            (SELECT jsonb_object_agg(id::text, CASE WHEN id = sedan THEN p.small ELSE p.large END) FROM vehicle_types WHERE is_active),
            p.tier, feats, p.featured, true, p.sort);
  END LOOP;
END $$;
