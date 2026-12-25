-- FoodWise Production PostgreSQL Schema (Supabase / PostgreSQL)
-- Includes Row-Level Security (RLS) for strict household data isolation.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')) DEFAULT 'customer',
  preferred_language TEXT NOT NULL CHECK (preferred_language IN ('en', 'kn', 'hi')) DEFAULT 'en',
  preferred_currency TEXT NOT NULL CHECK (preferred_currency IN ('USD', 'INR', 'EUR')) DEFAULT 'USD',
  expiry_alert_days INTEGER NOT NULL DEFAULT 3,
  email_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS food_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'pcs',
  weight_kg NUMERIC(10, 3) NOT NULL DEFAULT 0.5,
  estimated_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  expiry_date DATE NOT NULL,
  storage_location TEXT NOT NULL DEFAULT 'Refrigerator',
  barcode TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'consumed', 'wasted', 'donated')) DEFAULT 'active',
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS charities (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude NUMERIC(9, 6),
  longitude NUMERIC(9, 6),
  accepted_categories TEXT[] NOT NULL DEFAULT '{}',
  operating_hours TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS donations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  charity_id UUID NOT NULL REFERENCES charities(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity_label TEXT NOT NULL,
  weight_kg NUMERIC(10, 3) NOT NULL,
  pickup_window TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('requested', 'accepted', 'collected', 'completed')) DEFAULT 'requested',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row-Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE charities ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Users read own profile" ON users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Customers manage own inventory" ON food_items
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Customers manage own donations" ON donations
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Public reads approved charities" ON charities
  FOR SELECT USING (status = 'approved');
