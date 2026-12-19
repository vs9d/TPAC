-- Company accounts: a business books washes for its cars and pays one invoice a month.
CREATE TABLE IF NOT EXISTS companies (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                text NOT NULL,
  contact_name        text,
  phone               text,
  email               text,
  address             text,
  tax_no              text,
  discount_percent    numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 50),
  credit_limit        bigint NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),   -- 0 = no limit on what may be owed
  payment_terms_days  int NOT NULL DEFAULT 15 CHECK (payment_terms_days BETWEEN 0 AND 90),
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

-- A customer belongs to at most one company. Managers see everything and manage cars and people;
-- members book the company's cars and see their own orders.
CREATE TABLE IF NOT EXISTS company_members (
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL UNIQUE REFERENCES users(id),
  role        text NOT NULL DEFAULT 'member' CHECK (role IN ('manager','member')),
  added_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);

-- A company car is a saved vehicle that belongs to the company (user_id = who added it).
ALTER TABLE customer_vehicles ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES companies(id);
CREATE INDEX IF NOT EXISTS customer_vehicles_company ON customer_vehicles(company_id) WHERE company_id IS NOT NULL AND deleted_at IS NULL;

CREATE SEQUENCE IF NOT EXISTS invoice_no_seq START 1001;
CREATE TABLE IF NOT EXISTS company_invoices (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no        text UNIQUE NOT NULL DEFAULT ('INV' || nextval('invoice_no_seq')),
  company_id        uuid NOT NULL REFERENCES companies(id),
  period_start      date NOT NULL,
  period_end        date NOT NULL,
  orders_count      int NOT NULL,
  subtotal          bigint NOT NULL,
  discount          bigint NOT NULL,
  refunds           bigint NOT NULL DEFAULT 0,
  total             bigint NOT NULL CHECK (total >= 0),
  status            text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','paid','void')),
  company_snapshot  jsonb NOT NULL,
  issued_at         timestamptz NOT NULL DEFAULT now(),
  due_at            timestamptz NOT NULL,
  paid_at           timestamptz,
  paid_method       text,
  paid_ref          text,
  voided_at         timestamptz,
  void_reason       text,
  issued_by         uuid
);
CREATE INDEX IF NOT EXISTS company_invoices_company ON company_invoices(company_id, issued_at DESC);

-- Orders charged to a company's account.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES companies(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS company_discount bigint NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoice_id uuid REFERENCES company_invoices(id);
CREATE INDEX IF NOT EXISTS orders_company ON orders(company_id, created_at DESC) WHERE company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_uninvoiced ON orders(company_id) WHERE company_id IS NOT NULL AND invoice_id IS NULL;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('cash','wallet','gateway','subscription','credit','company'));

-- What companies owe for finished washes (negative = owed), and the money they paid us.
INSERT INTO ledger_accounts(owner_type, owner_id, kind, allow_negative) VALUES
  ('system', NULL, 'company_receivable', true),
  ('system', NULL, 'company_receipts', true)
ON CONFLICT DO NOTHING;

INSERT INTO settings(key, value) VALUES ('companies', '{"auto_invoice": true}') ON CONFLICT (key) DO NOTHING;
