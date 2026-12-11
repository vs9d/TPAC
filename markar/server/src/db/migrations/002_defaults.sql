-- ============================================================================
-- Initial configuration. Everything below is editable from the admin
-- dashboard; it is configuration (prices, roles, policies), not sample data.
-- ============================================================================

INSERT INTO settings(key, value) VALUES
  ('dispatch', '{"offer_timeout_sec":30,"max_attempts":8,"search_radius_km":15,"location_fresh_sec":120,"search_timeout_min":10,"use_road_eta":true}'),
  ('commission', '{"type":"percent","value":20}'),
  ('loyalty', '{"enabled":true,"points_per_1000":10,"subscription_bonus":100,"referral_referrer":200,"referral_referee":100,"point_value_iqd":5,"max_redeem_percent":50,"min_redeem_points":100}'),
  ('wallet', '{"min_topup":5000,"max_topup":1000000,"max_balance":3000000,"refund_destination":"wallet"}'),
  ('captain_wallet', '{"pending_hold_hours":24,"min_withdrawal":25000,"max_cash_debt":150000}'),
  ('orders', '{"customer_cancel_until":"en_route","min_rating_comment_len":0,"allow_cash":true,"allow_wallet":true,"allow_gateway":true}'),
  ('gifts', '{"expiry_days":30,"max_balance_gift":500000}'),
  ('subscriptions', '{"reminder_days":3,"reminder_remaining_washes":1}'),
  ('coverage', '{"require_zone":true}'),
  ('captain', '{"enforce_schedule":true,"auto_offline_after_min":15,"location_history_days":30}'),
  ('support', '{"phone":"","whatsapp":"","email":"","hours_ar":"يومياً 8 صباحاً – 10 مساءً","hours_en":"Daily 8 AM – 10 PM"}');

INSERT INTO admin_roles(key, name_ar, name_en, permissions, is_system) VALUES
  ('super_admin', 'المدير العام', 'Super Admin', ARRAY['*'], true),
  ('operations_manager', 'مدير العمليات', 'Operations Manager',
    ARRAY['dashboard.view','map.view','orders.view','orders.manage','orders.refund','customers.view','captains.view','captains.manage',
          'zones.manage','catalog.manage','subscriptions.manage','notifications.send','content.manage','finance.view','audit.view'], true),
  ('customer_service', 'موظف خدمة العملاء', 'Customer Service',
    ARRAY['dashboard.view','map.view','orders.view','orders.manage','customers.view','customers.manage','captains.view','notifications.send'], true),
  ('captains_manager', 'مدير الكباتن', 'Captains Manager',
    ARRAY['dashboard.view','map.view','orders.view','captains.view','captains.manage','captains.finance','rewards.manage','zones.manage','notifications.send'], true),
  ('accountant', 'المحاسب', 'Accountant',
    ARRAY['dashboard.view','orders.view','orders.refund','customers.view','captains.view','finance.view','wallets.adjust','captains.finance','payments.manage','audit.view'], true),
  ('order_monitor', 'موظف متابعة الطلبات', 'Orders Monitor',
    ARRAY['dashboard.view','map.view','orders.view','orders.manage','captains.view','customers.view'], true);

INSERT INTO loyalty_tiers(key, name_ar, name_en, min_points, discount_percent, points_multiplier, color, perks_ar, perks_en, sort) VALUES
  ('bronze',   'برونزي', 'Bronze',   0,    0, 1.00, '#B87333', 'اجمع النقاط مع كل غسلة', 'Earn points with every wash', 1),
  ('silver',   'فضي',    'Silver',   1000, 3, 1.10, '#9CA3AF', 'خصم 3٪ على كل طلب ونقاط أكثر 10٪', '3% off every order, 10% more points', 2),
  ('gold',     'ذهبي',   'Gold',     3000, 5, 1.25, '#D4A82F', 'خصم 5٪ وأولوية في العروض الحصرية', '5% off and early access to exclusive offers', 3),
  ('platinum', 'بلاتيني','Platinum', 7000, 8, 1.50, '#5B6B8C', 'خصم 8٪ ونقاط مضاعفة 1.5×', '8% off and 1.5× points', 4);

INSERT INTO vehicle_types(key, name_ar, name_en, icon, sort) VALUES
  ('sedan', 'سيدان', 'Sedan', 'sedan', 1),
  ('suv',   'SUV مرتفعة', 'SUV', 'suv', 2);

INSERT INTO services(key, kind, name_ar, name_en, description_ar, description_en, duration_min, sort, badge_ar, badge_en) VALUES
  ('exterior', 'main', 'غسيل خارجي', 'Exterior wash',
   'غسيل الهيكل الخارجي بالكامل، الزجاج، الجنوط والإطارات مع تنشيف بالمايكروفايبر.',
   'Full body, glass, rims and tyres, hand-dried with microfibre.', 35, 1, NULL, NULL),
  ('full', 'main', 'غسيل داخلي وخارجي', 'Interior & exterior',
   'غسيل خارجي كامل مع تنظيف المقصورة: شفط، تنظيف التابلو والأبواب والزجاج من الداخل.',
   'Complete exterior plus cabin: vacuum, dashboard, door panels and inside glass.', 60, 2, 'الأكثر طلباً', 'Most popular'),
  ('tyre_shine', 'addon', 'تلميع الإطارات', 'Tyre shine', 'لمعة تدوم وحماية للمطاط.', 'Long-lasting shine and rubber protection.', 5, 10, NULL, NULL),
  ('engine', 'addon', 'غسيل المحرك', 'Engine bay clean', 'تنظيف آمن لحجرة المحرك.', 'Safe engine bay cleaning.', 15, 11, NULL, NULL),
  ('wax', 'addon', 'تشميع وحماية', 'Wax & protect', 'طبقة شمع تمنح لمعاناً وحماية من الغبار.', 'A wax layer for gloss and dust protection.', 20, 12, NULL, NULL),
  ('fragrance', 'addon', 'معطر المقصورة', 'Cabin fragrance', 'معطر فاخر يدوم.', 'Premium lasting fragrance.', 2, 13, NULL, NULL);

INSERT INTO service_prices(service_id, vehicle_type_id, price)
SELECT s.id, v.id, p.price FROM (VALUES
  ('exterior','sedan',10000),('exterior','suv',15000),
  ('full','sedan',20000),('full','suv',25000),
  ('tyre_shine','sedan',3000),('tyre_shine','suv',4000),
  ('engine','sedan',7000),('engine','suv',10000),
  ('wax','sedan',15000),('wax','suv',20000),
  ('fragrance','sedan',2000),('fragrance','suv',2000)
) AS p(skey, vkey, price)
JOIN services s ON s.key = p.skey JOIN vehicle_types v ON v.key = p.vkey;

INSERT INTO subscription_plans(name_ar, name_en, description_ar, description_en, price, washes, duration_days, vehicle_type_ids, service_ids, is_featured, sort)
SELECT 'باقة 4 غسلات', '4 washes / month', '4 غسلات خارجية كل شهر لسيارة سيدان أو SUV.', '4 exterior washes a month.',
       36000, 4, 30, '{}'::int[], ARRAY[(SELECT id FROM services WHERE key='exterior')], false, 1
UNION ALL
SELECT 'باقة 8 غسلات', '8 washes / month', '8 غسلات خارجية شهرياً — غسلتان كل أسبوع.', '8 exterior washes a month.',
       68000, 8, 30, '{}'::int[], ARRAY[(SELECT id FROM services WHERE key='exterior')], true, 2
UNION ALL
SELECT 'الاشتراك المميز', 'Premium', '4 غسلات داخلية وخارجية مع تلميع الإطارات ومعطر.', '4 interior & exterior washes with tyre shine and fragrance.',
       85000, 4, 30, '{}'::int[], ARRAY(SELECT id FROM services WHERE key IN ('full','tyre_shine','fragrance')), false, 3;

INSERT INTO loyalty_rewards(name_ar, name_en, kind, points_cost, service_id, amount, sort)
SELECT 'غسلة خارجية مجانية', 'Free exterior wash', 'wash', 1500, id, 0, 1 FROM services WHERE key = 'exterior'
UNION ALL
SELECT 'رصيد 5,000 د.ع في المحفظة', '5,000 IQD wallet credit', 'wallet', 1000, NULL, 5000, 2;

INSERT INTO captain_reward_rules(name_ar, name_en, kind, period, threshold, min_orders, amount, is_active) VALUES
  ('إنجاز 10 طلبات في اليوم', '10 jobs in a day', 'orders_count', 'daily', 10, 0, 10000, false),
  ('إنجاز 50 طلباً في الأسبوع', '50 jobs in a week', 'orders_count', 'weekly', 50, 0, 40000, false),
  ('الالتزام: 160 ساعة عمل في الشهر', 'Commitment: 160 online hours a month', 'online_hours', 'monthly', 160, 0, 75000, false),
  ('تقييم 4.8 فأعلى خلال الشهر', 'Rated 4.8+ this month', 'rating', 'monthly', 4.8, 40, 50000, false);

INSERT INTO payment_gateways(key, name_ar, name_en, is_enabled, sort) VALUES
  ('sandbox',  'بوابة الاختبار', 'Test gateway', false, 0),
  ('zaincash', 'زين كاش', 'ZainCash', false, 1);

INSERT INTO zones(name_ar, name_en, governorate, polygon, min_lat, max_lat, min_lng, max_lng) VALUES
  ('بغداد — النطاق الأولي', 'Baghdad — initial area', 'بغداد',
   '[[33.4300,44.2300],[33.4300,44.5200],[33.2200,44.5200],[33.2200,44.2300]]', 33.22, 33.43, 44.23, 44.52);

INSERT INTO content_pages(key, title_ar, title_en, body_ar, body_en) VALUES
  ('terms', 'شروط الاستخدام', 'Terms of use', 'مسودة — تُستكمل من لوحة الإدارة بعد المراجعة القانونية.', 'Draft — complete from the admin dashboard after legal review.'),
  ('privacy', 'سياسة الخصوصية', 'Privacy policy',
   'نستخدم موقعك فقط لإيصال الكابتن إليك أثناء الطلب. لا نشارك موقعك مع أي جهة خارجية. يظهر موقع الكابتن لك فقط خلال تنفيذ طلبك.',
   'We use your location only to bring a captain to you during an order and never share it with third parties. You see the captain''s location only while your order is in progress.'),
  ('about', 'عن مركار', 'About Markar', 'مركار خدمة عراقية لغسيل السيارات المتنقل: نأتي إليك أينما كنت.', 'Markar is an Iraqi mobile car-wash service: we come to you.'),
  ('contact', 'تواصل معنا', 'Contact us', '', '');

INSERT INTO faqs(q_ar, a_ar, q_en, a_en, sort) VALUES
  ('هل أحتاج إلى توفير الماء أو الكهرباء؟', 'لا. الكابتن يصل بمعداته الكاملة بما فيها الماء والمواد.', 'Do I need to provide water or power?', 'No. The captain arrives fully equipped, water and products included.', 1),
  ('كم يستغرق الغسيل؟', 'الغسيل الخارجي حوالي 35 دقيقة، والداخلي والخارجي حوالي ساعة.', 'How long does a wash take?', 'About 35 minutes for exterior, about an hour for interior & exterior.', 2),
  ('هل يمكنني إلغاء الطلب؟', 'يمكنك الإلغاء مجاناً قبل وصول الكابتن، ويعاد المبلغ المدفوع إلى محفظتك فوراً.', 'Can I cancel?', 'You can cancel for free before the captain arrives; any amount paid returns to your wallet immediately.', 3),
  ('كيف تعمل الاشتراكات؟', 'تشتري باقة بعدد غسلات محدد خلال مدة الاشتراك، وتختار «الدفع بالاشتراك» عند الطلب.', 'How do subscriptions work?', 'Buy a plan with a set number of washes, then choose "Pay with subscription" when ordering.', 4);

INSERT INTO banners(placement, title_ar, title_en, subtitle_ar, subtitle_en, cta_ar, cta_en, link, theme, sort) VALUES
  ('home', 'سيارتك تلمع… وأنت مكانك', 'Your car shines, you stay put',
   'اشترك شهرياً ووفر حتى 15٪ على كل غسلة', 'Subscribe monthly and save up to 15% per wash',
   'تصفح الاشتراكات', 'See plans', '/subscriptions', 'ink', 1);

-- System ledger accounts.
INSERT INTO ledger_accounts(owner_type, owner_id, kind, allow_negative) VALUES
  ('system', NULL, 'escrow', true),              -- customer money held for in-progress orders
  ('system', NULL, 'company_revenue', true),     -- commissions earned
  ('system', NULL, 'promo_expense', true),       -- discounts, loyalty, free washes the company funds
  ('system', NULL, 'deferred_revenue', true),    -- prepaid subscriptions / gifted washes not yet delivered
  ('system', NULL, 'gift_liability', true),      -- paid gifts not yet claimed
  ('system', NULL, 'gateway_clearing', true),    -- money confirmed by payment gateways
  ('system', NULL, 'captain_payouts', true),     -- withdrawals paid out / cash settled
  ('system', NULL, 'rewards_expense', true),     -- captain bonuses
  ('system', NULL, 'refund_expense', true),      -- goodwill refunds after completion
  ('system', NULL, 'adjustments', true);         -- manual admin credits/debits
