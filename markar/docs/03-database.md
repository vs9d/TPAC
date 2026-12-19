# 3. تصميم قاعدة البيانات

PostgreSQL 16، المخطط في `server/src/db/migrations/001_schema.sql` (47 جدولاً) والإعدادات الافتراضية في `002_defaults.sql`. الترحيلات مرقّمة وتُطبَّق مرة واحدة (`schema_migrations`).

## المجموعات

| المجموعة | الجداول |
|---|---|
| الهوية والجلسات | `users`, `captains`, `admins`, `admin_roles`, `otp_codes`, `sessions`, `push_subscriptions` |
| الكابتن | `captain_documents`, `captain_zones`, `captain_shifts`, `captain_location_history`, `captain_reward_rules`, `captain_reward_grants`, `withdrawals` |
| الجغرافيا | `zones` (مضلع JSON + نوع خدمة/محظورة + ساعات + إيقاف الاستقبال + محافظة), `addresses` |
| الكتالوج | `vehicle_types`, `services` (أساسية/إضافة), `service_prices` (خدمة × فئة), `customer_vehicles`, `promo_codes`, `promo_redemptions` |
| الطلبات والإسناد | `orders`, `order_events` (سجل أحداث الطلب), `dispatch_offers` |
| البرامج | `subscription_plans`, `customer_subscriptions`, `subscription_usages`, `wash_credits`, `gifts`, `loyalty_tiers`, `loyalty_entries`, `loyalty_rewards`, `referrals` |
| المال | `ledger_accounts`, `ledger_transactions`, `ledger_entries`, `payments`, `payment_gateways` |
| التواصل والمحتوى | `notifications`, `notification_campaigns`, `banners`, `content_pages`, `faqs` |
| النظام | `settings` (JSON لكل مفتاح), `audit_log` (غير قابل للتعديل) |

المبالغ كلها **أعداد صحيحة بالدينار العراقي** (`bigint`)، والأوقات `timestamptz` وتُعرض بتوقيت بغداد.

## ضمانات السلامة داخل القاعدة

| الضمان | الآلية |
|---|---|
| طلب نشط واحد لكل كابتن | `orders_one_active_per_captain` فهرس جزئي فريد |
| عرض معلّق واحد لكل طلب ولكل كابتن | `dispatch_one_pending_per_order`, `dispatch_one_pending_per_captain` |
| عدم تكرار الطلب عند الضغط المزدوج | `orders_client_key` (مفتاح idempotency من الواجهة) |
| عدم احتساب رد البوابة مرتين | `payments_gateway_ref` فريد |
| استخدام الاشتراك مرة لكل طلب | `subscription_usage_once` |
| مكافأة الكابتن مرة لكل فترة | `captain_reward_once` |
| وردية مفتوحة واحدة | `captain_one_open_shift` |
| سجلات لا تُعدَّل | trigger `forbid_change()` يمنع UPDATE/DELETE على `ledger_transactions`, `ledger_entries`, `loyalty_entries`, `audit_log`، ويمنع حذف `ledger_accounts` |

## الدفتر المالي المزدوج

- **`ledger_accounts`**: حساب لكل (مالك، نوع). الزبون: `wallet`. الكابتن: `available` (يقبل السالب = نقد بذمته)، `pending` (أرباح معلّقة)، `withdrawal_hold`. النظام: `escrow`, `company_revenue`, `promo_expense`, `deferred_revenue`, `gift_liability`, `gateway_clearing`, `captain_payouts`, `rewards_expense`, `refund_expense`, `adjustments`. القيد `CHECK (allow_negative OR balance >= 0)` يمنع الرصيد السالب في القاعدة نفسها.
- **`ledger_transactions`**: معاملة لها `kind` ومفتاح فريد `key` (مثل `order:{id}:settle`) فلا تُسجَّل مرتين، ومرتبطة بالطلب/الدفعة/السحب، ومن نفّذها ولماذا.
- **`ledger_entries`**: سطور المعاملة؛ مجموعها **صفر دائماً** (trigger مؤجل `ledger_check_balanced` عند COMMIT). كل سطر يحفظ الرصيد بعده.
- **`post_ledger_transaction()`**: الدالة الوحيدة للكتابة؛ تقفل الحسابات بترتيب ثابت (لا deadlock) وتحدّث الأرصدة.
- **`ledger_integrity`**: عرض يقارن كل رصيد بمجموع سطوره ويتحقق من توازن كل معاملة؛ يظهر في «الملخص المالي» بالإدارة.

### أمثلة القيود (غسلة 10,000 د.ع، عمولة 20%)

| الحالة | السطور |
|---|---|
| دفع من المحفظة عند الطلب | محفظة الزبون −10,000 / escrow +10,000 |
| إكمال طلب محفظة/بوابة | escrow −10,000 / أرباح الكابتن المعلّقة +8,000 / إيرادات الشركة +2,000 |
| إكمال طلب نقدي (النقد مع الكابتن) | رصيد الكابتن المتاح −2,000 / إيرادات الشركة +2,000 |
| تسوية نقدية في المكتب | captain_payouts −2,000 / رصيد الكابتن +2,000 |
| تحرير الأرباح بعد المهلة | معلّقة −8,000 / متاحة +8,000 |
| طلب سحب ثم صرفه | متاحة → withdrawal_hold → captain_payouts |
| إلغاء قبل الوصول | escrow −10,000 / محفظة الزبون +10,000 (+ إرجاع كود الخصم والنقاط) |
| خصم بكود | الفرق يُقيَّد على `promo_expense` فيبقى ربح الكابتن على السعر الكامل |

## الفهارس والأداء
- مواقع الكباتن: فهرس على `(lat, lng)` مع تصفية أولية بمربع إحداثيات ثم `haversine_m()`؛ يكفي لآلاف الكباتن. للتوسع الكبير يمكن الانتقال إلى PostGIS دون تغيير الواجهات.
- `captain_location_history` يُنظَّف دورياً حسب `location_history_days`.
- كل القوائم في الإدارة مُرقّمة الصفحات وبفلاتر مفهرسة (الحالة، التاريخ، الهاتف، رقم الطلب).
