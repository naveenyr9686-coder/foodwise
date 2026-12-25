-- FoodWise Supplemental Setup for Existing Supabase Project (iywsvnqkgbivxqwqhutr)
-- Adds missing donations, charities, audit_logs, system_runs tables, photo columns, RLS policies, and Storage buckets.
-- Safe and idempotent to run in Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Add missing photo/avatar columns to existing profiles & food_items tables
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.food_items ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Ensure authenticated users can insert their own profile row if trigger was added later
DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- 2. Verified Charities Directory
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

-- 3. Surplus Food Donations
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

-- 4. Governance Audit Logs & System Cron Metadata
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

CREATE TABLE IF NOT EXISTS public.system_runs (
  key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Row-Level Security (RLS)
ALTER TABLE public.charities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users read approved charities" ON public.charities;
CREATE POLICY "Authenticated users read approved charities" ON public.charities
  FOR SELECT USING (status = 'approved');

DROP POLICY IF EXISTS "Authenticated users submit charity applications" ON public.charities;
CREATE POLICY "Authenticated users submit charity applications" ON public.charities
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND status = 'pending');

DROP POLICY IF EXISTS "Users read own donations" ON public.donations;
CREATE POLICY "Users read own donations" ON public.donations
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own donations" ON public.donations;
CREATE POLICY "Users insert own donations" ON public.donations
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own donations" ON public.donations;
CREATE POLICY "Users update own donations" ON public.donations
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 6. Storage Buckets & Owner RLS Policies (Food Item Photos + Profile Avatars)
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

-- 7. Seed Approved Charities for Donations
INSERT INTO public.charities (
  id, name, neighborhood, address, latitude, longitude, distance_km,
  accepted_categories, operating_hours, contact_phone, contact_email, description, status
) VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'Greenleaf Community Food Bank',
    'Indiranagar & East District',
    '142 12th Main Road, HAL 2nd Stage, Bengaluru 560008',
    12.9716, 77.6412, 1.8,
    ARRAY['Fruits', 'Vegetables', 'Bakery', 'Grains', 'Pantry Staples', 'Dairy'],
    'Daily 08:00 AM – 08:00 PM',
    '+91 80 4123 8910',
    'intake@greenleaffoodbank.org',
    'Refrigerated community pantry distributing fresh produce, dairy, and artisanal baked goods to 420+ local families weekly.',
    'approved'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Harvest Table Soup Kitchen',
    'Koramangala South',
    '88 5th Cross, 4th Block, Koramangala, Bengaluru 560034',
    12.9352, 77.6245, 3.1,
    ARRAY['Vegetables', 'Proteins', 'Grains', 'Pantry Staples', 'Condiments'],
    'Mon–Sat 07:30 AM – 06:30 PM',
    '+91 80 4892 3301',
    'kitchen@harvesttable.org',
    'Hot meal kitchen turning surplus fresh vegetables, legumes, and proteins into nutritious community dinners every evening.',
    'approved'
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'Sage & Cedar Senior Meals',
    'Jayanagar Central',
    '214 11th Main, 3rd Block, Jayanagar, Bengaluru 560011',
    12.9299, 77.5824, 4.4,
    ARRAY['Dairy', 'Fruits', 'Bakery', 'Beverages', 'Snacks'],
    'Tue–Sun 09:00 AM – 05:00 PM',
    '+91 80 4419 7720',
    'care@sagecedarmeals.org',
    'Dedicated nutritional care network delivering sealed dairy, fresh fruit, and wholesome snacks to homebound seniors.',
    'approved'
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'Meadowbrook Youth Pantry',
    'Malleshwaram North',
    '56 Sampige Road, Malleshwaram, Bengaluru 560003',
    13.0031, 77.5643, 5.6,
    ARRAY['Grains', 'Pantry Staples', 'Snacks', 'Beverages', 'Frozen'],
    'Mon–Fri 10:00 AM – 07:00 PM',
    '+91 80 4607 1182',
    'hello@meadowbrookpantry.org',
    'Student and youth community hub accepting shelf-stable staples, healthy snacks, and frozen berries.',
    'pending'
  )
ON CONFLICT (id) DO NOTHING;
