-- FoodWise Demo Seed Script (Supabase / PostgreSQL)
-- Run after 002_supabase_full_schema.sql.
-- Seeds verified partner charities immediately and provides a helper to seed demo pantry data for any user UUID.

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

-- Helper function to populate rich demo pantry items, historical savings, donations, and notifications for a household
CREATE OR REPLACE FUNCTION public.seed_demo_household_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item_donated UUID := uuid_generate_v4();
  v_item_donated_2 UUID := uuid_generate_v4();
BEGIN
  IF EXISTS (SELECT 1 FROM public.food_items WHERE user_id = p_user_id) THEN
    RETURN;
  END IF;

  INSERT INTO public.food_items (
    user_id, name, category, quantity, unit, weight_kg, estimated_value, expiry_date, storage_location, barcode, status, resolved_at, created_at
  ) VALUES
    (p_user_id, 'Organic Baby Spinach', 'Vegetables', 1, 'bag (250g)', 0.25, 4.5, CURRENT_DATE, 'Refrigerator', '0041220576197', 'active', NULL, NOW() - INTERVAL '4 days'),
    (p_user_id, 'Greek Plain Yogurt', 'Dairy', 2, 'tubs', 0.90, 7.2, CURRENT_DATE, 'Refrigerator', '0894700010045', 'active', NULL, NOW() - INTERVAL '7 days'),
    (p_user_id, 'Artisan Sourdough Boule', 'Bakery', 1, 'loaf', 0.65, 6.5, CURRENT_DATE + 1, 'Countertop', NULL, 'active', NULL, NOW() - INTERVAL '3 days'),
    (p_user_id, 'Heirloom Roma Tomatoes', 'Vegetables', 6, 'pcs', 0.75, 4.8, CURRENT_DATE + 2, 'Countertop', NULL, 'active', NULL, NOW() - INTERVAL '3 days'),
    (p_user_id, 'Hass Avocados', 'Fruits', 3, 'pcs', 0.55, 5.4, CURRENT_DATE + 2, 'Countertop', NULL, 'active', NULL, NOW() - INTERVAL '2 days'),
    (p_user_id, 'Pasture-Raised Eggs', 'Proteins', 12, 'pcs', 0.72, 6.9, CURRENT_DATE + 5, 'Refrigerator', NULL, 'active', NULL, NOW() - INTERVAL '5 days'),
    (p_user_id, 'Oat Milk Barista Blend', 'Beverages', 2, 'cartons', 2.00, 8.6, CURRENT_DATE + 8, 'Refrigerator', '0011110085689', 'active', NULL, NOW() - INTERVAL '6 days'),
    (p_user_id, 'Rolled Heritage Oats', 'Grains', 1, 'jar (1kg)', 1.00, 5.8, CURRENT_DATE + 45, 'Pantry', NULL, 'active', NULL, NOW() - INTERVAL '12 days'),
    (p_user_id, 'Red Lentils (Masoor Dal)', 'Pantry Staples', 2, 'packs', 1.50, 6.2, CURRENT_DATE + 90, 'Pantry', NULL, 'active', NULL, NOW() - INTERVAL '14 days'),
    (p_user_id, 'Wild Blueberries', 'Frozen', 1, 'bag', 0.60, 5.9, CURRENT_DATE + 60, 'Freezer', NULL, 'active', NULL, NOW() - INTERVAL '10 days'),
    (p_user_id, 'Basil Pesto Jar', 'Condiments', 1, 'jar', 0.22, 4.9, CURRENT_DATE - 1, 'Refrigerator', NULL, 'active', NULL, NOW() - INTERVAL '16 days'),
    (p_user_id, 'Roasted Almonds', 'Snacks', 1, 'pouch', 0.35, 7.5, CURRENT_DATE + 24, 'Pantry', NULL, 'active', NULL, NOW() - INTERVAL '9 days'),
    -- Historical consumed / wasted items for 6-month analytics
    (p_user_id, 'Honeycrisp Apples', 'Fruits', 6, 'pcs', 1.20, 6.4, CURRENT_DATE - 4, 'Refrigerator', NULL, 'consumed', NOW() - INTERVAL '4 days', NOW() - INTERVAL '9 days'),
    (p_user_id, 'Fresh Cilantro Bunch', 'Vegetables', 1, 'bunch', 0.15, 1.8, CURRENT_DATE - 6, 'Refrigerator', NULL, 'wasted', NOW() - INTERVAL '6 days', NOW() - INTERVAL '10 days'),
    (p_user_id, 'Organic Milk & Paneer Pack', 'Dairy', 2, 'packs', 1.60, 11.2, CURRENT_DATE - 32, 'Refrigerator', NULL, 'consumed', NOW() - INTERVAL '32 days', NOW() - INTERVAL '39 days'),
    (p_user_id, 'Chickpeas & Basmati Rice', 'Grains', 2, 'bags', 3.00, 12.5, CURRENT_DATE - 62, 'Pantry', NULL, 'consumed', NOW() - INTERVAL '62 days', NOW() - INTERVAL '75 days'),
    (p_user_id, 'Tofu & Edamame Bundle', 'Proteins', 3, 'packs', 1.40, 11.8, CURRENT_DATE - 92, 'Refrigerator', NULL, 'consumed', NOW() - INTERVAL '92 days', NOW() - INTERVAL '100 days');

  INSERT INTO public.food_items (
    id, user_id, name, category, quantity, unit, weight_kg, estimated_value, expiry_date, storage_location, status, resolved_at, created_at
  ) VALUES
    (v_item_donated, p_user_id, 'Surplus Whole Grain Loaves', 'Bakery', 3, 'loaves', 1.80, 14.5, CURRENT_DATE - 2, 'Countertop', 'donated', NOW() - INTERVAL '2 days', NOW() - INTERVAL '5 days'),
    (v_item_donated_2, p_user_id, 'Farmhouse Vegetable Crate', 'Vegetables', 1, 'crate', 2.80, 16.0, CURRENT_DATE - 35, 'Refrigerator', 'donated', NOW() - INTERVAL '35 days', NOW() - INTERVAL '40 days');

  INSERT INTO public.donations (
    user_id, user_name, charity_id, charity_name, item_id, item_name, category, quantity_label, weight_kg, estimated_value, expiry_date, pickup_window, notes, status, created_at
  ) VALUES
    (
      p_user_id, 'Ananya Rao', '11111111-1111-4111-8111-111111111101', 'Greenleaf Community Food Bank',
      v_item_donated, 'Surplus Whole Grain Loaves', 'Bakery', '3 loaves', 1.80, 14.5, CURRENT_DATE - 2,
      'Today, 05:00 PM – 07:00 PM', 'Freshly sliced and sealed in paper bags.', 'completed', NOW() - INTERVAL '2 days'
    ),
    (
      p_user_id, 'Ananya Rao', '11111111-1111-4111-8111-111111111102', 'Harvest Table Soup Kitchen',
      v_item_donated_2, 'Farmhouse Vegetable Crate', 'Vegetables', '1 crate', 2.80, 16.0, CURRENT_DATE - 35,
      'Morning 09:00 AM – 11:00 AM', 'Assorted carrots, zucchini, and bell peppers.', 'completed', NOW() - INTERVAL '35 days'
    );

  INSERT INTO public.notifications (user_id, title, message, type, target_tab, read, created_at)
  VALUES
    (p_user_id, 'Expires Today: Organic Baby Spinach & Greek Yogurt', '2 active items reach their shelf-life date today. Rescue with an AI recipe or log consumption.', 'expiry_today', 'recipes', false, NOW() - INTERVAL '45 minutes'),
    (p_user_id, 'Upcoming 3-Day Window Alert', 'Artisan Sourdough Boule and Heirloom Roma Tomatoes expire within your 3-day window.', 'expiry_soon', 'calendar', false, NOW() - INTERVAL '3 hours'),
    (p_user_id, 'Donation Completed: Greenleaf Community Food Bank', 'Surplus Whole Grain Loaves (1.8 kg) verified as received by Greenleaf Community Food Bank.', 'donation', 'donations', true, NOW() - INTERVAL '26 hours');
END;
$$;
