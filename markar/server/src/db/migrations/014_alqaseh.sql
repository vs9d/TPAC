-- Al Qaseh card payment gateway (off until staff turn it on; needs ALQASEH_CLIENT_ID / ALQASEH_CLIENT_SECRET).
INSERT INTO payment_gateways(key, name_ar, name_en, is_enabled, sort)
VALUES ('alqaseh', 'بطاقة مصرفية (القاصة)', 'Bank card (Al Qaseh)', false, 2)
ON CONFLICT (key) DO NOTHING;
