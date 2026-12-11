-- ============================================================================
-- مركار | MARKAR — database schema
-- Money is stored as BIGINT Iraqi dinars (IQD has no minor unit in practice).
-- Every financial movement goes through the double-entry ledger at the bottom
-- of this file; ledger rows are append-only (enforced by triggers).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- helpers ---
CREATE OR REPLACE FUNCTION haversine_m(lat1 double precision, lng1 double precision,
                                       lat2 double precision, lng2 double precision)
RETURNS double precision LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: append-only table', TG_OP, TG_TABLE_NAME;
END $$;

-- --------------------------------------------------------------- settings ---
CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid
);

-- ------------------------------------------------------------ admin staff ---
CREATE TABLE admin_roles (
  id           serial PRIMARY KEY,
  key          text UNIQUE NOT NULL,
  name_ar      text NOT NULL,
  name_en      text NOT NULL,
  permissions  text[] NOT NULL DEFAULT '{}',
  is_system    boolean NOT NULL DEFAULT false
);

CREATE TABLE admins (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL,
  email          text UNIQUE NOT NULL,
  password_hash  text NOT NULL,
  role_id        int NOT NULL REFERENCES admin_roles(id),
  is_active      boolean NOT NULL DEFAULT true,
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  admin_id    uuid REFERENCES admins(id),
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  reason      text,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity ON audit_log(entity, entity_id);
CREATE INDEX audit_log_created ON audit_log(created_at DESC);
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- ----------------------------------------------------------- loyalty tiers ---
CREATE TABLE loyalty_tiers (
  id                 serial PRIMARY KEY,
  key                text UNIQUE NOT NULL,
  name_ar            text NOT NULL,
  name_en            text NOT NULL,
  min_points         int NOT NULL DEFAULT 0,      -- lifetime points needed
  discount_percent   numeric(5,2) NOT NULL DEFAULT 0,
  points_multiplier  numeric(4,2) NOT NULL DEFAULT 1,
  color              text NOT NULL DEFAULT '#9CA3AF',
  perks_ar           text,
  perks_en           text,
  sort               int NOT NULL DEFAULT 0
);

-- --------------------------------------------------------------- customers ---
CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone            text UNIQUE NOT NULL,
  name             text,
  email            text,
  locale           text NOT NULL DEFAULT 'ar',
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  referral_code    text UNIQUE NOT NULL,
  referred_by      uuid REFERENCES users(id),
  points_balance   int NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  lifetime_points  int NOT NULL DEFAULT 0,
  tier_id          int REFERENCES loyalty_tiers(id),
  suspended_reason text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz
);

-- ----------------------------------------------------------------- zones ---
CREATE TABLE zones (
  id                serial PRIMARY KEY,
  name_ar           text NOT NULL,
  name_en           text NOT NULL,
  governorate       text NOT NULL DEFAULT 'بغداد',
  kind              text NOT NULL DEFAULT 'service' CHECK (kind IN ('service','blocked')),
  polygon           jsonb NOT NULL,                 -- [[lat,lng], ...]
  min_lat double precision, max_lat double precision,
  min_lng double precision, max_lng double precision,
  is_active         boolean NOT NULL DEFAULT true,
  accepting_orders  boolean NOT NULL DEFAULT true,
  hours             jsonb,                          -- {"0":[["08:00","22:00"]], ...} Asia/Baghdad, null = always
  required_captains int NOT NULL DEFAULT 0,
  color             text NOT NULL DEFAULT '#12B5CB',
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------- captains ---
CREATE TABLE captains (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone             text UNIQUE NOT NULL,
  name              text NOT NULL DEFAULT '',
  photo_url         text,
  status            text NOT NULL DEFAULT 'pending_review'
                    CHECK (status IN ('pending_review','active','suspended')),
  status_reason     text,
  vehicle           jsonb NOT NULL DEFAULT '{}',   -- {kind, make, model, plate, color}
  national_id       text,
  rating_avg        numeric(3,2) NOT NULL DEFAULT 0,
  rating_count      int NOT NULL DEFAULT 0,
  commission_type   text CHECK (commission_type IN ('percent','fixed')),  -- null = default
  commission_value  numeric(10,2),
  schedule          jsonb,                          -- null = no restriction
  is_online         boolean NOT NULL DEFAULT false,
  online_since      timestamptz,
  lat               double precision,
  lng               double precision,
  heading           double precision,
  speed             double precision,
  accuracy          double precision,
  location_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX captains_online ON captains(is_online, status) WHERE is_online;
CREATE INDEX captains_latlng ON captains(lat, lng) WHERE is_online;

CREATE TABLE captain_zones (
  captain_id  uuid REFERENCES captains(id) ON DELETE CASCADE,
  zone_id     int REFERENCES zones(id) ON DELETE CASCADE,
  PRIMARY KEY (captain_id, zone_id)
);

CREATE TABLE captain_documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id   uuid NOT NULL REFERENCES captains(id) ON DELETE CASCADE,
  kind         text NOT NULL,     -- national_id, driving_license, vehicle_registration, photo, other
  file_path    text NOT NULL,
  mime         text,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note         text,
  reviewed_by  uuid REFERENCES admins(id),
  uploaded_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at  timestamptz
);

CREATE TABLE captain_shifts (
  id          bigserial PRIMARY KEY,
  captain_id  uuid NOT NULL REFERENCES captains(id) ON DELETE CASCADE,
  started_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz
);
CREATE UNIQUE INDEX captain_one_open_shift ON captain_shifts(captain_id) WHERE ended_at IS NULL;
CREATE INDEX captain_shifts_time ON captain_shifts(captain_id, started_at);

-- ------------------------------------------------------- auth & sessions ---
CREATE TABLE otp_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        text NOT NULL,
  audience     text NOT NULL CHECK (audience IN ('customer','captain')),
  code_hash    text NOT NULL,
  attempts     int NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  ip           text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_phone ON otp_codes(phone, audience, created_at DESC);

CREATE TABLE sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type  text NOT NULL CHECK (subject_type IN ('customer','captain','admin')),
  subject_id    uuid NOT NULL,
  refresh_hash  text NOT NULL,
  device_name   text,
  user_agent    text,
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX sessions_subject ON sessions(subject_type, subject_id);

CREATE TABLE push_subscriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type  text NOT NULL,
  subject_id    uuid NOT NULL,
  endpoint      text UNIQUE NOT NULL,
  keys          jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subject ON push_subscriptions(subject_type, subject_id);

-- ----------------------------------------------------------- catalogue ---
CREATE TABLE vehicle_types (
  id        serial PRIMARY KEY,
  key       text UNIQUE NOT NULL,
  name_ar   text NOT NULL,
  name_en   text NOT NULL,
  icon      text NOT NULL DEFAULT 'sedan',
  sort      int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE services (
  id              serial PRIMARY KEY,
  key             text UNIQUE NOT NULL,
  kind            text NOT NULL DEFAULT 'main' CHECK (kind IN ('main','addon')),
  name_ar         text NOT NULL,
  name_en         text NOT NULL,
  description_ar  text,
  description_en  text,
  duration_min    int NOT NULL DEFAULT 30,
  image_url       text,
  badge_ar        text,
  badge_en        text,
  sort            int NOT NULL DEFAULT 0,
  is_active       boolean NOT NULL DEFAULT true
);

CREATE TABLE service_prices (
  service_id       int REFERENCES services(id) ON DELETE CASCADE,
  vehicle_type_id  int REFERENCES vehicle_types(id) ON DELETE CASCADE,
  price            bigint NOT NULL CHECK (price >= 0),
  PRIMARY KEY (service_id, vehicle_type_id)
);

CREATE TABLE customer_vehicles (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_type_id  int NOT NULL REFERENCES vehicle_types(id),
  make             text NOT NULL,
  model            text NOT NULL,
  year             int,
  color            text,
  plate            text,
  nickname         text,
  is_default       boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);
CREATE INDEX customer_vehicles_user ON customer_vehicles(user_id) WHERE deleted_at IS NULL;

CREATE TABLE addresses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label         text NOT NULL DEFAULT 'other' CHECK (label IN ('home','work','other')),
  title         text NOT NULL,
  lat           double precision NOT NULL,
  lng           double precision NOT NULL,
  address_text  text,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);

-- ------------------------------------------------------------- promos ---
CREATE TABLE promo_codes (
  id              serial PRIMARY KEY,
  code            text UNIQUE NOT NULL,
  title_ar        text,
  title_en        text,
  kind            text NOT NULL CHECK (kind IN ('percent','fixed')),
  value           numeric(12,2) NOT NULL CHECK (value > 0),
  max_discount    bigint,
  min_order       bigint NOT NULL DEFAULT 0,
  max_uses        int,
  per_user_limit  int NOT NULL DEFAULT 1,
  used_count      int NOT NULL DEFAULT 0,
  starts_at       timestamptz,
  ends_at         timestamptz,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------- subscriptions ---
CREATE TABLE subscription_plans (
  id                serial PRIMARY KEY,
  name_ar           text NOT NULL,
  name_en           text NOT NULL,
  description_ar    text,
  description_en    text,
  price             bigint NOT NULL CHECK (price >= 0),
  washes            int NOT NULL CHECK (washes > 0),
  duration_days     int NOT NULL CHECK (duration_days > 0),
  vehicle_type_ids  int[] NOT NULL DEFAULT '{}',   -- empty = all
  service_ids       int[] NOT NULL DEFAULT '{}',   -- services covered (main + addons)
  terms_ar          text,
  terms_en          text,
  is_featured       boolean NOT NULL DEFAULT false,
  is_active         boolean NOT NULL DEFAULT true,
  is_renewable      boolean NOT NULL DEFAULT true,
  is_giftable       boolean NOT NULL DEFAULT true,
  sort              int NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);

CREATE TABLE customer_subscriptions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id),
  plan_id           int NOT NULL REFERENCES subscription_plans(id),
  plan_snapshot     jsonb NOT NULL,
  washes_total      int NOT NULL,
  washes_used       int NOT NULL DEFAULT 0,
  unit_value        bigint NOT NULL,            -- deferred revenue released per wash
  starts_at         timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','exhausted','cancelled')),
  auto_renew        boolean NOT NULL DEFAULT false,
  source            text NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase','gift','admin','renewal')),
  gift_id           uuid,
  reminder_sent_at  timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (washes_used >= 0 AND washes_used <= washes_total)
);
CREATE INDEX customer_subscriptions_user ON customer_subscriptions(user_id, status);

-- One-off wash entitlements (gifted washes, loyalty rewards, packages).
CREATE TABLE wash_credits (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users(id),
  service_id       int NOT NULL REFERENCES services(id),
  vehicle_type_id  int REFERENCES vehicle_types(id),   -- null = any
  unit_value       bigint NOT NULL,
  funding          text NOT NULL CHECK (funding IN ('deferred','promo')),
  source           text NOT NULL CHECK (source IN ('gift','loyalty','admin','package')),
  status           text NOT NULL DEFAULT 'available' CHECK (status IN ('available','used','expired')),
  order_id         uuid,
  gift_id          uuid,
  expires_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wash_credits_user ON wash_credits(user_id, status);

-- --------------------------------------------------------------- orders ---
CREATE SEQUENCE order_no_seq START 100001;

CREATE TABLE orders (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no          text UNIQUE NOT NULL DEFAULT ('MK' || nextval('order_no_seq')),
  user_id           uuid NOT NULL REFERENCES users(id),
  vehicle_id        uuid REFERENCES customer_vehicles(id),
  vehicle_type_id   int NOT NULL REFERENCES vehicle_types(id),
  vehicle_snapshot  jsonb NOT NULL,
  service_id        int NOT NULL REFERENCES services(id),
  addon_ids         int[] NOT NULL DEFAULT '{}',
  items             jsonb NOT NULL,              -- price lines snapshot
  lat               double precision NOT NULL,
  lng               double precision NOT NULL,
  address_text      text,
  notes             text,
  zone_id           int REFERENCES zones(id),
  status            text NOT NULL CHECK (status IN (
                      'awaiting_payment','received','searching','no_captain','accepted',
                      'en_route','arrived','washing','completed','closed','cancelled')),
  payment_method    text NOT NULL CHECK (payment_method IN ('cash','wallet','gateway','subscription','credit')),
  payment_status    text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN
                      ('unpaid','pending','paid','refunded','partially_refunded','failed')),
  gateway           text,
  subtotal          bigint NOT NULL,
  promo_discount    bigint NOT NULL DEFAULT 0,
  tier_discount     bigint NOT NULL DEFAULT 0,
  points_discount   bigint NOT NULL DEFAULT 0,
  total             bigint NOT NULL CHECK (total >= 0),   -- what the customer pays
  refunded_amount   bigint NOT NULL DEFAULT 0,
  promo_id          int REFERENCES promo_codes(id),
  points_redeemed   int NOT NULL DEFAULT 0,
  subscription_id   uuid REFERENCES customer_subscriptions(id),
  credit_id         uuid REFERENCES wash_credits(id),
  captain_id        uuid REFERENCES captains(id),
  gross_value       bigint NOT NULL DEFAULT 0,  -- value the captain commission is based on
  commission        bigint,
  captain_earning   bigint,
  dispatch_attempts int NOT NULL DEFAULT 0,
  dispatch_round    int NOT NULL DEFAULT 1,
  excluded_captains uuid[] NOT NULL DEFAULT '{}',
  client_key        text,
  search_started_at timestamptz,
  eta_seconds       int,
  distance_m        int,
  cancel_reason     text,
  cancelled_by      text,
  issue_flag        text,
  rating            smallint CHECK (rating BETWEEN 1 AND 5),
  rating_comment    text,
  rated_at          timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  paid_at           timestamptz,
  accepted_at       timestamptz,
  en_route_at       timestamptz,
  arrived_at        timestamptz,
  started_at        timestamptz,
  completed_at      timestamptz,
  closed_at         timestamptz,
  cancelled_at      timestamptz,
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_user ON orders(user_id, created_at DESC);
CREATE UNIQUE INDEX orders_client_key ON orders(user_id, client_key) WHERE client_key IS NOT NULL;
CREATE INDEX orders_captain ON orders(captain_id, created_at DESC);
CREATE INDEX orders_status ON orders(status, created_at DESC);
CREATE INDEX orders_created ON orders(created_at DESC);
-- A captain can never hold two active jobs at once.
CREATE UNIQUE INDEX orders_one_active_per_captain ON orders(captain_id)
  WHERE status IN ('accepted','en_route','arrived','washing');

CREATE TABLE order_events (
  id          bigserial PRIMARY KEY,
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status      text NOT NULL,
  actor_type  text NOT NULL,      -- system | customer | captain | admin
  actor_id    uuid,
  note        text,
  data        jsonb,
  lat         double precision,
  lng         double precision,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_order ON order_events(order_id, id);

CREATE TABLE dispatch_offers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  captain_id    uuid NOT NULL REFERENCES captains(id),
  attempt       int NOT NULL,
  round         int NOT NULL DEFAULT 1,
  distance_m    int NOT NULL,
  eta_seconds   int,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired','cancelled')),
  decline_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  responded_at  timestamptz,
  UNIQUE (order_id, captain_id, round)
);
-- An order is offered to exactly one captain at a time, and a captain sees one offer at a time.
CREATE UNIQUE INDEX dispatch_one_pending_per_order ON dispatch_offers(order_id) WHERE status = 'pending';
CREATE UNIQUE INDEX dispatch_one_pending_per_captain ON dispatch_offers(captain_id) WHERE status = 'pending';
CREATE INDEX dispatch_offers_expiry ON dispatch_offers(expires_at) WHERE status = 'pending';
CREATE INDEX dispatch_offers_captain ON dispatch_offers(captain_id, created_at DESC);

CREATE TABLE captain_location_history (
  id           bigserial PRIMARY KEY,
  captain_id   uuid NOT NULL REFERENCES captains(id) ON DELETE CASCADE,
  order_id     uuid REFERENCES orders(id) ON DELETE SET NULL,
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  recorded_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX captain_location_history_order ON captain_location_history(order_id, recorded_at) WHERE order_id IS NOT NULL;
CREATE INDEX captain_location_history_captain ON captain_location_history(captain_id, recorded_at DESC);

CREATE TABLE promo_redemptions (
  id          bigserial PRIMARY KEY,
  promo_id    int NOT NULL REFERENCES promo_codes(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  order_id    uuid UNIQUE NOT NULL REFERENCES orders(id),
  amount      bigint NOT NULL,
  reversed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscription_usages (
  id               bigserial PRIMARY KEY,
  subscription_id  uuid NOT NULL REFERENCES customer_subscriptions(id),
  order_id         uuid NOT NULL REFERENCES orders(id),
  used_at          timestamptz NOT NULL DEFAULT now(),
  reversed_at      timestamptz
);
-- One live usage per order: a wash entitlement can never be consumed twice by the same order.
CREATE UNIQUE INDEX subscription_usage_once ON subscription_usages(order_id) WHERE reversed_at IS NULL;

-- ----------------------------------------------------------------- gifts ---
CREATE TABLE gifts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text UNIQUE NOT NULL,
  sender_id        uuid NOT NULL REFERENCES users(id),
  recipient_phone  text NOT NULL,
  recipient_id     uuid REFERENCES users(id),
  kind             text NOT NULL CHECK (kind IN ('wash','subscription','balance','package')),
  service_id       int REFERENCES services(id),
  vehicle_type_id  int REFERENCES vehicle_types(id),
  plan_id          int REFERENCES subscription_plans(id),
  quantity         int NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 20),
  amount           bigint NOT NULL,                -- what the sender paid
  unit_value       bigint NOT NULL DEFAULT 0,
  message          text,
  status           text NOT NULL DEFAULT 'awaiting_payment'
                   CHECK (status IN ('awaiting_payment','pending','claimed','expired','refunded','cancelled')),
  payment_method   text NOT NULL DEFAULT 'wallet',
  expires_at       timestamptz NOT NULL,
  claimed_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gifts_recipient ON gifts(recipient_phone, status);
CREATE INDEX gifts_sender ON gifts(sender_id, created_at DESC);

-- --------------------------------------------------------------- loyalty ---
CREATE TABLE loyalty_entries (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id),
  points      int NOT NULL CHECK (points <> 0),
  reason      text NOT NULL,   -- order, subscription, referral, redeem_order, redeem_order_reversal, reward, admin, expiry
  ref_id      text NOT NULL,   -- idempotency within (user, reason)
  note        text,
  balance_after int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, reason, ref_id)
);
CREATE TRIGGER loyalty_entries_append_only BEFORE UPDATE OR DELETE ON loyalty_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE loyalty_rewards (
  id               serial PRIMARY KEY,
  name_ar          text NOT NULL,
  name_en          text NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('wash','wallet')),
  points_cost      int NOT NULL CHECK (points_cost > 0),
  service_id       int REFERENCES services(id),
  vehicle_type_id  int REFERENCES vehicle_types(id),
  amount           bigint NOT NULL DEFAULT 0,
  min_tier_id      int REFERENCES loyalty_tiers(id),
  is_active        boolean NOT NULL DEFAULT true,
  sort             int NOT NULL DEFAULT 0
);

CREATE TABLE referrals (
  referee_id   uuid PRIMARY KEY REFERENCES users(id),
  referrer_id  uuid NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  rewarded_at  timestamptz
);

-- -------------------------------------------------------- captain rewards ---
CREATE TABLE captain_reward_rules (
  id          serial PRIMARY KEY,
  name_ar     text NOT NULL,
  name_en     text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('orders_count','rating','online_hours','campaign')),
  period      text NOT NULL CHECK (period IN ('daily','weekly','monthly','campaign')),
  threshold   numeric(10,2) NOT NULL DEFAULT 0,
  min_orders  int NOT NULL DEFAULT 0,
  amount      bigint NOT NULL CHECK (amount > 0),
  starts_at   timestamptz,
  ends_at     timestamptz,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE captain_reward_grants (
  id              bigserial PRIMARY KEY,
  rule_id         int REFERENCES captain_reward_rules(id),
  captain_id      uuid NOT NULL REFERENCES captains(id),
  period_key      text NOT NULL,
  amount          bigint NOT NULL,
  metric          numeric(12,2),
  transaction_id  uuid,
  granted_by      uuid REFERENCES admins(id),
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX captain_reward_once ON captain_reward_grants(rule_id, captain_id, period_key) WHERE rule_id IS NOT NULL;

CREATE TABLE withdrawals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id    uuid NOT NULL REFERENCES captains(id),
  amount        bigint NOT NULL CHECK (amount > 0),
  method        text NOT NULL,          -- cash_office, zaincash, bank, qi_card
  details       jsonb NOT NULL DEFAULT '{}',
  status        text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','paid','rejected')),
  note          text,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  processed_at  timestamptz,
  processed_by  uuid REFERENCES admins(id)
);

-- -------------------------------------------------------------- payments ---
CREATE TABLE payment_gateways (
  key         text PRIMARY KEY,
  name_ar     text NOT NULL,
  name_en     text NOT NULL,
  is_enabled  boolean NOT NULL DEFAULT false,
  config      jsonb NOT NULL DEFAULT '{}',     -- non-secret settings; secrets live in env
  sort        int NOT NULL DEFAULT 0
);

CREATE TABLE payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id),
  purpose       text NOT NULL CHECK (purpose IN ('order','topup','subscription','gift')),
  ref_id        text,                         -- order id / plan id / gift id
  gateway       text NOT NULL REFERENCES payment_gateways(key),
  amount        bigint NOT NULL CHECK (amount > 0),
  status        text NOT NULL DEFAULT 'created' CHECK (status IN ('created','pending','succeeded','failed','cancelled')),
  gateway_ref   text,
  checkout_url  text,
  raw           jsonb,
  verified_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_user ON payments(user_id, created_at DESC);
CREATE UNIQUE INDEX payments_gateway_ref ON payments(gateway, gateway_ref) WHERE gateway_ref IS NOT NULL;

-- --------------------------------------------------------- notifications ---
CREATE TABLE notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_type  text NOT NULL CHECK (recipient_type IN ('customer','captain','admin')),
  recipient_id    uuid,                 -- null for admin = all staff
  kind            text NOT NULL,
  title           text NOT NULL,
  body            text NOT NULL,
  data            jsonb NOT NULL DEFAULT '{}',
  campaign_id     uuid,
  read_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_recipient ON notifications(recipient_type, recipient_id, created_at DESC);

CREATE TABLE notification_campaigns (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience          text NOT NULL CHECK (audience IN ('all_customers','all_captains','customers','captains','segment')),
  target_ids        uuid[] NOT NULL DEFAULT '{}',
  segment           jsonb,
  title             text NOT NULL,
  body              text NOT NULL,
  data              jsonb NOT NULL DEFAULT '{}',
  scheduled_at      timestamptz NOT NULL DEFAULT now(),
  status            text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','sending','sent','cancelled')),
  recipients_count  int,
  created_by        uuid REFERENCES admins(id),
  sent_at           timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- --------------------------------------------------------------- content ---
CREATE TABLE banners (
  id           serial PRIMARY KEY,
  placement    text NOT NULL DEFAULT 'home' CHECK (placement IN ('home','offers')),
  title_ar     text NOT NULL,
  title_en     text NOT NULL,
  subtitle_ar  text,
  subtitle_en  text,
  image_url    text,
  cta_ar       text,
  cta_en       text,
  link         text,          -- in-app route, e.g. /subscriptions or promo:CODE
  promo_code   text,
  theme        text NOT NULL DEFAULT 'ink',
  sort         int NOT NULL DEFAULT 0,
  starts_at    timestamptz,
  ends_at      timestamptz,
  is_active    boolean NOT NULL DEFAULT true
);

CREATE TABLE content_pages (
  key         text PRIMARY KEY,   -- terms, privacy, about, contact
  title_ar    text NOT NULL,
  title_en    text NOT NULL,
  body_ar     text NOT NULL DEFAULT '',
  body_en     text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE faqs (
  id        serial PRIMARY KEY,
  q_ar      text NOT NULL,
  a_ar      text NOT NULL,
  q_en      text NOT NULL,
  a_en      text NOT NULL,
  sort      int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

-- ============================================================== LEDGER ===
-- Double-entry: every transaction's entries sum to zero; balances are a
-- cached running total maintained only by post_ledger_transaction().
CREATE TABLE ledger_accounts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type      text NOT NULL CHECK (owner_type IN ('customer','captain','system')),
  owner_id        uuid,                                 -- null for system accounts
  kind            text NOT NULL,
  balance         bigint NOT NULL DEFAULT 0,
  allow_negative  boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (allow_negative OR balance >= 0)
);
CREATE UNIQUE INDEX ledger_accounts_owner ON ledger_accounts(owner_type, COALESCE(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), kind);

CREATE TABLE ledger_transactions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind             text NOT NULL,
  idempotency_key  text UNIQUE NOT NULL,
  order_id         uuid,
  description      text NOT NULL,
  reason           text,
  actor_type       text NOT NULL DEFAULT 'system',
  actor_id         uuid,
  meta             jsonb NOT NULL DEFAULT '{}',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_transactions_order ON ledger_transactions(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX ledger_transactions_created ON ledger_transactions(created_at DESC);

CREATE TABLE ledger_entries (
  id              bigserial PRIMARY KEY,
  transaction_id  uuid NOT NULL REFERENCES ledger_transactions(id),
  account_id      uuid NOT NULL REFERENCES ledger_accounts(id),
  amount          bigint NOT NULL CHECK (amount <> 0),
  balance_after   bigint NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_account ON ledger_entries(account_id, id DESC);
CREATE INDEX ledger_entries_tx ON ledger_entries(transaction_id);

CREATE TRIGGER ledger_transactions_append_only BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Balanced-transaction check, run at commit.
CREATE OR REPLACE FUNCTION ledger_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s bigint;
BEGIN
  SELECT COALESCE(sum(amount), 0) INTO s FROM ledger_entries WHERE transaction_id = NEW.transaction_id;
  IF s <> 0 THEN
    RAISE EXCEPTION 'ledger transaction % is unbalanced (%)', NEW.transaction_id, s;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_check_balanced();

-- Balances may only change together with a ledger entry: the cached balance must
-- always equal the sum of the account's entries.
CREATE OR REPLACE FUNCTION ledger_guard_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.balance IS DISTINCT FROM OLD.balance AND current_setting('markar.ledger_posting', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'ledger balances can only change through post_ledger_transaction()';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ledger_accounts_guard BEFORE UPDATE ON ledger_accounts
  FOR EACH ROW EXECUTE FUNCTION ledger_guard_balance();
CREATE TRIGGER ledger_accounts_no_delete BEFORE DELETE ON ledger_accounts
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Posts a balanced set of entries atomically. Accounts are locked in id order (no deadlocks).
-- Returns the transaction id; an already-used idempotency key returns the existing transaction.
CREATE OR REPLACE FUNCTION post_ledger_transaction(
  p_kind text, p_key text, p_description text, p_entries jsonb,
  p_order_id uuid DEFAULT NULL, p_reason text DEFAULT NULL,
  p_actor_type text DEFAULT 'system', p_actor_id uuid DEFAULT NULL, p_meta jsonb DEFAULT '{}'
) RETURNS TABLE (transaction_id uuid, created boolean) LANGUAGE plpgsql AS $$
DECLARE
  v_tx uuid;
  v_sum bigint;
  e record;
  v_bal bigint;
BEGIN
  SELECT COALESCE(sum((x->>'amount')::bigint), 0) INTO v_sum FROM jsonb_array_elements(p_entries) x;
  IF v_sum <> 0 THEN RAISE EXCEPTION 'unbalanced ledger entries (sum %)', v_sum; END IF;
  IF jsonb_array_length(p_entries) < 2 THEN RAISE EXCEPTION 'a ledger transaction needs at least two entries'; END IF;

  INSERT INTO ledger_transactions(kind, idempotency_key, order_id, description, reason, actor_type, actor_id, meta)
  VALUES (p_kind, p_key, p_order_id, p_description, p_reason, p_actor_type, p_actor_id, p_meta)
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_tx;

  IF v_tx IS NULL THEN
    SELECT id INTO v_tx FROM ledger_transactions WHERE idempotency_key = p_key;
    RETURN QUERY SELECT v_tx, false;
    RETURN;
  END IF;

  PERFORM 1 FROM ledger_accounts
   WHERE id IN (SELECT (x->>'account')::uuid FROM jsonb_array_elements(p_entries) x)
   ORDER BY id FOR UPDATE;

  PERFORM set_config('markar.ledger_posting', 'on', true);
  FOR e IN SELECT (x->>'account')::uuid AS account, (x->>'amount')::bigint AS amount
             FROM jsonb_array_elements(p_entries) x LOOP
    IF e.amount = 0 THEN CONTINUE; END IF;
    UPDATE ledger_accounts SET balance = balance + e.amount WHERE id = e.account RETURNING balance INTO v_bal;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger account % not found', e.account; END IF;
    INSERT INTO ledger_entries(transaction_id, account_id, amount, balance_after) VALUES (v_tx, e.account, e.amount, v_bal);
  END LOOP;
  PERFORM set_config('markar.ledger_posting', 'off', true);

  RETURN QUERY SELECT v_tx, true;
END $$;

-- Audit query: any row returned means a cached balance disagrees with its entries.
CREATE OR REPLACE VIEW ledger_integrity AS
  SELECT a.id, a.owner_type, a.owner_id, a.kind, a.balance,
         COALESCE((SELECT sum(amount) FROM ledger_entries e WHERE e.account_id = a.id), 0) AS entries_sum
    FROM ledger_accounts a
   WHERE a.balance <> COALESCE((SELECT sum(amount) FROM ledger_entries e WHERE e.account_id = a.id), 0);

-- ------------------------------------------------------- migrations meta ---
CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
