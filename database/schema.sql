CREATE TABLE IF NOT EXISTS customer_accounts (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE customer_accounts ADD COLUMN IF NOT EXISTS phone TEXT;

CREATE TABLE IF NOT EXISTS site_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO site_settings (setting_key, setting_value)
VALUES ('saturday_spread_available', 'true'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit_price_rand NUMERIC(10, 2) NOT NULL,
  deal_id TEXT,
  flavour TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  total_rand NUMERIC(10, 2) NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additive columns keep this script safe for databases created from earlier versions.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'pickup';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS estimated_wait_minutes INTEGER;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sauce_option TEXT NOT NULL DEFAULT 'none';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_provider TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_reference TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS yoco_checkout_id TEXT;

CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_created_at_idx ON orders (status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS orders_yoco_checkout_id_idx
  ON orders (yoco_checkout_id) WHERE yoco_checkout_id IS NOT NULL;


CREATE TABLE IF NOT EXISTS menu_items (
  item_key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  price_rand NUMERIC(10,2) NOT NULL CHECK (price_rand > 0),
  description TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO menu_items (item_key,title,price_rand,description) VALUES
('quarter_chicken_chips','Quarter chicken & chips',50,'A quarter flame-grilled chicken served with golden chips.'),
('half_chicken_chips','Half chicken & chips',90,'Half a flame-grilled chicken with a generous portion of chips.'),
('full_chicken_chips','Full chicken & chips',150,'A whole flame-grilled chicken served with chips.'),
('smoked_sausage_chips','Juicy smoked sausage & chips',35,'Smoky, juicy sausages served with golden chips.'),
('quarter_chicken_sausage_chips','Combo: quarter chicken, sausage & chips',65,'A quarter chicken, smoked sausage and chips.'),
('half_chicken_two_sausages_chips','Half chicken, 2 sausages & chips',120,'Half a flame-grilled chicken, two sausages and chips.'),
('full_chicken_four_sausages_chips','Full chicken, 4 sausages & chips',210,'A full chicken, four smoked sausages and chips.')
ON CONFLICT (item_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price_rand NUMERIC(10, 2) NOT NULL CHECK (price_rand > 0),
  original_price_rand NUMERIC(10, 2),
  image_url TEXT,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    original_price_rand IS NULL OR
    (original_price_rand > price_rand AND original_price_rand > 0)
  ),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS deals_active_created_at_idx ON deals (active, created_at DESC);

CREATE TABLE IF NOT EXISTS order_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS order_events_order_created_idx
  ON order_events (order_id, created_at ASC);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
