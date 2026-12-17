-- Subscription plans priced by car size: {vehicle_type_id: price}. Empty keeps the single price.
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS prices jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Example models shown with each car size ("كورولا، K5، سوناتا").
ALTER TABLE vehicle_types ADD COLUMN IF NOT EXISTS examples_ar text, ADD COLUMN IF NOT EXISTS examples_en text;
