-- Pharmly database schema (PostgreSQL)
-- Multi-tenant: every business table carries pharmacy_id and every query must filter by it.
-- Safe to run repeatedly (uses IF NOT EXISTS).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS pharmacies (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    text NOT NULL,
  phone                   text,
  email                   text,
  address                 text,
  currency                text NOT NULL DEFAULT 'ZMW',
  timezone                text NOT NULL DEFAULT 'Africa/Lusaka',
  -- Tax is configurable per pharmacy and is never hardcoded in application code.
  tax_enabled             boolean NOT NULL DEFAULT false,
  tax_rate                numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  -- Business category (pharmacy, agro, cosmetics, ...). Configuration lives in src/lib/business.
  business_type           text NOT NULL DEFAULT 'pharmacy',
  plan                    text NOT NULL DEFAULT 'trial',
  subscription_status     text NOT NULL DEFAULT 'trialing'
                            CHECK (subscription_status IN ('trialing', 'active', 'past_due', 'cancelled')),
  subscription_expires_at timestamptz,
  active                  boolean NOT NULL DEFAULT true,
  created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id   uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('owner', 'pharmacist', 'cashier', 'inventory_manager')),
  active        boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- Emails are unique across the platform so a login maps to exactly one pharmacy.
  CONSTRAINT users_email_unique UNIQUE (email)
);
CREATE INDEX IF NOT EXISTS users_pharmacy_idx ON users (pharmacy_id);

CREATE TABLE IF NOT EXISTS sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS products (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id       uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  name              text NOT NULL,
  generic_name      text,
  brand_name        text,
  category          text,
  manufacturer      text,
  barcode           text,
  sku               text NOT NULL,
  dosage_form       text,
  strength          text,
  pack_size         text,
  selling_price     numeric(12,2) NOT NULL CHECK (selling_price >= 0),
  min_stock         integer NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  prescription_class text NOT NULL DEFAULT 'otc'
                      CHECK (prescription_class IN ('otc', 'prescription', 'controlled')),
  description       text,
  active            boolean NOT NULL DEFAULT true,
  -- Business-specific fields that have no dedicated column (e.g. shade, active ingredient).
  attributes        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_sku_unique UNIQUE (pharmacy_id, sku)
);
CREATE UNIQUE INDEX IF NOT EXISTS products_barcode_unique
  ON products (pharmacy_id, barcode) WHERE barcode IS NOT NULL;

-- Batch-level stock. FEFO (first expiry, first out) is applied by ordering on expiry_date.
CREATE TABLE IF NOT EXISTS batches (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id    uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  product_id     uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  batch_number   text NOT NULL,
  quantity       integer NOT NULL CHECK (quantity >= 0),
  purchase_price numeric(12,2) NOT NULL CHECK (purchase_price >= 0),
  manufactured_on date,
  -- Nullable: some business types (e.g. cosmetics) do not track expiry for every batch.
  expiry_date    date,
  supplier       text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT batches_unique_number UNIQUE (product_id, batch_number)
);
CREATE INDEX IF NOT EXISTS batches_fefo_idx ON batches (pharmacy_id, product_id, expiry_date);

CREATE TABLE IF NOT EXISTS stock_movements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id     uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  product_id      uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  batch_id        uuid REFERENCES batches(id) ON DELETE SET NULL,
  quantity_change integer NOT NULL,
  movement_type   text NOT NULL CHECK (movement_type IN ('receipt', 'sale', 'refund', 'adjustment')),
  reference       text,
  user_id         uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON stock_movements (pharmacy_id, product_id, created_at);

CREATE TABLE IF NOT EXISTS customers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  name        text NOT NULL,
  phone       text,
  email       text,
  address     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customers_pharmacy_idx ON customers (pharmacy_id);

CREATE TABLE IF NOT EXISTS sales (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id  uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  reference    text NOT NULL,
  customer_id  uuid REFERENCES customers(id) ON DELETE SET NULL,
  cashier_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  status       text NOT NULL DEFAULT 'completed'
                 CHECK (status IN ('pending', 'completed', 'cancelled', 'refunded')),
  subtotal     numeric(12,2) NOT NULL,
  discount     numeric(12,2) NOT NULL DEFAULT 0,
  tax          numeric(12,2) NOT NULL DEFAULT 0,
  total        numeric(12,2) NOT NULL,
  amount_paid  numeric(12,2) NOT NULL,
  -- Business-specific sale details, e.g. buyer name or prescription confirmation.
  metadata     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sales_reference_unique UNIQUE (pharmacy_id, reference)
);
CREATE INDEX IF NOT EXISTS sales_pharmacy_date_idx ON sales (pharmacy_id, created_at);

CREATE TABLE IF NOT EXISTS sale_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id  uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  sale_id      uuid NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id   uuid REFERENCES products(id) ON DELETE SET NULL,
  batch_id     uuid REFERENCES batches(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  batch_number text NOT NULL,
  quantity     integer NOT NULL CHECK (quantity > 0),
  unit_price   numeric(12,2) NOT NULL,
  -- Cost is captured at sale time from the batch so profit uses the real purchase cost.
  unit_cost    numeric(12,2) NOT NULL,
  line_total   numeric(12,2) NOT NULL,
  -- Snapshot of the product's descriptive details at sale time, e.g. "Shade 04 · 50ml".
  details      text
);
CREATE INDEX IF NOT EXISTS sale_items_sale_idx ON sale_items (sale_id);

CREATE TABLE IF NOT EXISTS payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  sale_id     uuid NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  method      text NOT NULL CHECK (method IN ('cash', 'mobile_money', 'card', 'bank_transfer')),
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  reference   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_pharmacy_idx ON audit_logs (pharmacy_id, created_at);

-- ---------------------------------------------------------------------------
-- Upgrades for databases created before multi-business support.
-- Every statement is safe to run more than once.
-- ---------------------------------------------------------------------------
ALTER TABLE pharmacies ADD COLUMN IF NOT EXISTS business_type text NOT NULL DEFAULT 'pharmacy';
ALTER TABLE products   ADD COLUMN IF NOT EXISTS attributes jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE sales      ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS details text;
ALTER TABLE batches    ALTER COLUMN expiry_date DROP NOT NULL;
