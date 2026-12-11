-- Branches (franchises): a city run by a partner. The branch owns its zones, captains and orders; its staff
-- see only their branch. Orders without a branch belong to the head office.
CREATE TABLE branches (
  id                   serial PRIMARY KEY,
  name_ar              text NOT NULL,
  name_en              text NOT NULL,
  governorate          text NOT NULL,
  status               text NOT NULL DEFAULT 'soon' CHECK (status IN ('soon', 'live', 'paused')),
  owner_name           text,
  owner_phone          text,
  support_phone        text,
  support_whatsapp     text,
  mrcar_share_percent  numeric(5,2) NOT NULL DEFAULT 15 CHECK (mrcar_share_percent BETWEEN 0 AND 100),
  notes                text,
  launched_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE zones    ADD COLUMN IF NOT EXISTS branch_id int REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE admins   ADD COLUMN IF NOT EXISTS branch_id int REFERENCES branches(id) ON DELETE RESTRICT;
ALTER TABLE captains ADD COLUMN IF NOT EXISTS branch_id int REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE orders   ADD COLUMN IF NOT EXISTS branch_id int REFERENCES branches(id);
ALTER TABLE users    ADD COLUMN IF NOT EXISTS branch_id int REFERENCES branches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS orders_branch_idx   ON orders(branch_id, created_at DESC) WHERE branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS captains_branch_idx ON captains(branch_id) WHERE branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_branch_idx    ON users(branch_id) WHERE branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS zones_branch_idx    ON zones(branch_id) WHERE branch_id IS NOT NULL;

-- A branch's own price (else the general price) and the services it does not offer.
CREATE TABLE branch_prices (
  branch_id        int NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  service_id       int NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  vehicle_type_id  int NOT NULL REFERENCES vehicle_types(id) ON DELETE CASCADE,
  price            int NOT NULL CHECK (price >= 0),
  PRIMARY KEY (branch_id, service_id, vehicle_type_id)
);
CREATE TABLE branch_services_off (
  branch_id   int NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  service_id  int NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (branch_id, service_id)
);

-- Monthly account between mrcar and the branch owner. The branch's captains collect the cash; mrcar receives
-- card / wallet / company payments. due_amount > 0: the branch pays mrcar; < 0: mrcar pays the branch.
CREATE SEQUENCE branch_statement_no_seq START 1001;
CREATE TABLE branch_statements (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_no         text UNIQUE NOT NULL DEFAULT ('BS' || nextval('branch_statement_no_seq')),
  branch_id            int NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  period_start         date NOT NULL,
  period_end           date NOT NULL,          -- inclusive
  orders_count         int NOT NULL,
  revenue              bigint NOT NULL,
  cash                 bigint NOT NULL,
  electronic           bigint NOT NULL,
  captain_earnings     bigint NOT NULL,
  mrcar_share_percent  numeric(5,2) NOT NULL,
  mrcar_share          bigint NOT NULL,
  branch_net           bigint NOT NULL,
  due_amount           bigint NOT NULL,
  status               text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'void')),
  paid_at              timestamptz,
  paid_method          text,
  paid_ref             text,
  void_reason          text,
  created_by           uuid REFERENCES admins(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start)
);
CREATE UNIQUE INDEX branch_statements_period_uq ON branch_statements(branch_id, period_start, period_end) WHERE status <> 'void';

-- Customers who asked to be told when a "coming soon" branch opens.
CREATE TABLE branch_waitlist (
  branch_id    int NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  notified_at  timestamptz,
  PRIMARY KEY (branch_id, user_id)
);

-- A ready role for a branch's manager; the head office can change it or make others.
INSERT INTO admin_roles(key, name_ar, name_en, permissions, is_system) VALUES
  ('branch_manager', 'مدير فرع', 'Branch manager',
    ARRAY['dashboard.view','map.view','orders.view','orders.manage','customers.view','customers.manage','captains.view','captains.manage',
          'captains.finance','zones.manage','branch.statements'], false)
ON CONFLICT (key) DO NOTHING;
