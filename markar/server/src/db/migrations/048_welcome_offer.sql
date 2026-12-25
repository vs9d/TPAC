-- First-wash offer: a pop-up for customers who haven't ordered yet, with a code only they can use.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS first_order_only boolean;
INSERT INTO promo_codes(code, title_ar, title_en, kind, value, min_order, per_user_limit, is_active, reward, first_order_only)
SELECT 'BGW', 'خصم أول غسلة', 'First wash discount', 'percent', 50, 0, 1, true, 'discount', true
 WHERE NOT EXISTS (SELECT 1 FROM promo_codes WHERE upper(code)='BGW');
INSERT INTO settings(key, value) VALUES ('welcome_offer', '{
  "enabled": true, "code": "BGW",
  "title_ar": "أول غسلة إلك", "title_en": "Your first wash",
  "text_ar": "أهلاً بيك بمركار! احجز أول غسلة، والخصم ينحسب وحده.", "text_en": "Welcome to mrcar! Book your first wash and the discount is applied for you."
}'::jsonb) ON CONFLICT (key) DO NOTHING;
