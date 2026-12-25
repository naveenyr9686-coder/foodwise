-- FoodWise Production Supabase Schema (PostgreSQL + Auth + RLS + Storage)
-- Idempotent migration: safe to execute on a fresh Supabase project.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Household & User Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL DEFAULT 'Household Member',
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')) DEFAULT 'customer',
  avatar_url TEXT,
  household_name TEXT,
  household_size INTEGER NOT NULL DEFAULT 3,
  dietary_preference TEXT NOT NULL CHECK (dietary_preference IN ('Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Gluten-Free')) DEFAULT 'Vegetarian',
  default_storage_location TEXT NOT NULL CHECK (default_storage_location IN ('Refrigerator', 'Freezer', 'Pantry', 'Countertop')) DEFAULT 'Refrigerator',
  weekly_waste_target_kg NUMERIC(6, 2) NOT NULL DEFAULT 0.5,
  bio TEXT,
  preferred_language TEXT NOT NULL CHECK (preferred_language IN ('en', 'kn', 'hi')) DEFAULT 'en',
  preferred_currency TEXT NOT NULL CHECK (preferred_currency IN ('USD', 'INR', 'EUR')) DEFAULT 'INR',
  expiry_alert_days INTEGER NOT NULL DEFAULT 3,
  email_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  share_anonymous_impact BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Pantry Food Inventory
CREATE TABLE IF NOT EXISTS public.food_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'pcs',
  weight_kg NUMERIC(10, 3) NOT NULL DEFAULT 0.5,
  estimated_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  expiry_date DATE NOT NULL,
  storage_location TEXT NOT NULL DEFAULT 'Refrigerator',
  barcode TEXT,
  image_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'consumed', 'wasted', 'donated')) DEFAULT 'active',
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_food_items_user_status_expiry
  ON public.food_items (user_id, status, expiry_date);

-- 3. Verified Charities Directory
CREATE TABLE IF NOT EXISTS public.charities (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude NUMERIC(9, 6) NOT NULL DEFAULT 12.9716,
  longitude NUMERIC(9, 6) NOT NULL DEFAULT 77.5946,
  distance_km NUMERIC(6, 2) NOT NULL DEFAULT 2.5,
  accepted_categories TEXT[] NOT NULL DEFAULT '{}',
  operating_hours TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Surplus Food Donations
CREATE TABLE IF NOT EXISTS public.donations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL DEFAULT '',
  charity_id UUID NOT NULL REFERENCES public.charities(id) ON DELETE CASCADE,
  charity_name TEXT NOT NULL DEFAULT '',
  item_id UUID NOT NULL REFERENCES public.food_items(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity_label TEXT NOT NULL,
  weight_kg NUMERIC(10, 3) NOT NULL,
  estimated_value NUMERIC(10, 2) NOT NULL DEFAULT 0,
  expiry_date DATE NOT NULL,
  pickup_window TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('requested', 'accepted', 'collected', 'completed')) DEFAULT 'requested',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_donations_user_created
  ON public.donations (user_id, created_at DESC);

-- 5. Household Expiry & Donation Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('expiry_today', 'expiry_soon', 'donation', 'system')) DEFAULT 'system',
  target_tab TEXT NOT NULL DEFAULT 'overview',
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

-- 6. Governance Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. System Cron Run Metadata
CREATE TABLE IF NOT EXISTS public.system_runs (
  key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent non-service clients from escalating profile role
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'authenticated' THEN
    NEW.role := OLD.role;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- Auto-create profile and welcome notification on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_first_name TEXT;
BEGIN
  v_full_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1));
  v_first_name := split_part(v_full_name, ' ', 1);

  INSERT INTO public.profiles (
    id, email, full_name, role, household_name, preferred_currency
  ) VALUES (
    NEW.id,
    LOWER(NEW.email),
    v_full_name,
    'customer',
    v_first_name || '''s Kitchen',
    'INR'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.notifications (user_id, title, message, type, target_tab)
  VALUES (
    NEW.id,
    'Welcome to FoodWise',
    'Your household pantry workspace is ready. Add items or scan a barcode to start.',
    'system',
    'inventory'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Enable Row-Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_runs ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Food Items Policies
DROP POLICY IF EXISTS "Users manage own food items" ON public.food_items;
CREATE POLICY "Users manage own food items" ON public.food_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Charities Policies
DROP POLICY IF EXISTS "Authenticated users read approved charities" ON public.charities;
CREATE POLICY "Authenticated users read approved charities" ON public.charities
  FOR SELECT USING (status = 'approved');

DROP POLICY IF EXISTS "Authenticated users submit charity applications" ON public.charities;
CREATE POLICY "Authenticated users submit charity applications" ON public.charities
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND status = 'pending');

-- Donations Policies
DROP POLICY IF EXISTS "Users read own donations" ON public.donations;
CREATE POLICY "Users read own donations" ON public.donations
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own donations" ON public.donations;
CREATE POLICY "Users insert own donations" ON public.donations
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own donations" ON public.donations;
CREATE POLICY "Users update own donations" ON public.donations
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Notifications Policies
DROP POLICY IF EXISTS "Users manage own notifications" ON public.notifications;
CREATE POLICY "Users manage own notifications" ON public.notifications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Storage Buckets & Policies (Food Item Photos + Profile Avatars)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('pantry-items', 'pantry-items', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read pantry item photos" ON storage.objects;
CREATE POLICY "Public read pantry item photos" ON storage.objects
  FOR SELECT USING (bucket_id IN ('pantry-items', 'avatars'));

DROP POLICY IF EXISTS "Users upload own pantry and avatar photos" ON storage.objects;
CREATE POLICY "Users upload own pantry and avatar photos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('pantry-items', 'avatars')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users update own pantry and avatar photos" ON storage.objects;
CREATE POLICY "Users update own pantry and avatar photos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('pantry-items', 'avatars')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users delete own pantry and avatar photos" ON storage.objects;
CREATE POLICY "Users delete own pantry and avatar photos" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('pantry-items', 'avatars')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
