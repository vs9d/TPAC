-- Wayl payment links (off until staff turn it on; needs WAYL_API_KEY).
INSERT INTO payment_gateways(key, name_ar, name_en, is_enabled, sort)
VALUES ('wayl', 'الدفع الإلكتروني (ويل)', 'Online payment (Wayl)', false, 3)
ON CONFLICT (key) DO NOTHING;
