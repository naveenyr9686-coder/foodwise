import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppNotification,
  AuditLog,
  CategoryBreakdownPoint,
  Charity,
  DashboardMetrics,
  DietaryPreference,
  Donation,
  FoodCategory,
  FoodItem,
  MonthlyTrendPoint,
  StorageLocation,
  SupportedCurrency,
  SupportedLanguage,
  UserProfile,
} from '../src/types';

export function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  return (
    Boolean(url) &&
    Boolean(anonKey) &&
    !url.includes('your-project-ref') &&
    !anonKey.includes('your-supabase-anon-key')
  );
}

export function isSupabaseAdminConfigured(): boolean {
  const { url, serviceRoleKey } = getSupabaseEnv();
  return (
    isSupabaseConfigured() &&
    Boolean(url) &&
    Boolean(serviceRoleKey) &&
    !serviceRoleKey.includes('your-supabase-service-role-key')
  );
}

export function createAnonSupabaseClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseEnv();
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  const { url, anonKey } = getSupabaseEnv();
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export function createAdminSupabaseClient(): SupabaseClient {
  const { url, serviceRoleKey, anonKey } = getSupabaseEnv();
  return createClient(url, serviceRoleKey || anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getDaysRemainingFromDateStr(expiryDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parts = expiryDateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return 0;
  const expiry = new Date(parts[0], parts[1] - 1, parts[2]);
  expiry.setHours(0, 0, 0, 0);
  return Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeMetricsFromItems(userItems: FoodItem[], alertWindowDays = 3): DashboardMetrics {
  const activeItems = userItems.filter((item) => item.status === 'active');

  let expiringToday = 0;
  let expiringSoon = 0;
  let expiredItems = 0;

  for (const item of activeItems) {
    const diff = getDaysRemainingFromDateStr(item.expiryDate);
    if (diff < 0) {
      expiredItems += 1;
    } else if (diff === 0) {
      expiringToday += 1;
    } else if (diff <= alertWindowDays) {
      expiringSoon += 1;
    }
  }

  const savedItems = userItems.filter((item) => item.status === 'consumed' || item.status === 'donated');
  const wastedItems = userItems.filter((item) => item.status === 'wasted');

  const foodSavedCount = savedItems.length;
  const foodSavedKg = Number(savedItems.reduce((sum, i) => sum + (i.weightKg || 0.5), 0).toFixed(2));
  const foodWastedCount = wastedItems.length;
  const foodWastedKg = Number(wastedItems.reduce((sum, i) => sum + (i.weightKg || 0.5), 0).toFixed(2));
  const moneySaved = Number(savedItems.reduce((sum, i) => sum + (i.estimatedValue || 0), 0).toFixed(2));

  const totalResolved = foodSavedCount + foodWastedCount;
  const wasteReductionPct =
    totalResolved > 0 ? Math.round((foodSavedCount / totalResolved) * 100) : 100;

  const co2AvoidedKg = Number((foodSavedKg * 2.5).toFixed(1));

  const monthlyTrends: MonthlyTrendPoint[] = [];
  for (let m = 5; m >= 0; m--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - m);
    const ym = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString('en-US', { month: 'short' });

    const monthResolved = userItems.filter((i) => {
      if (i.status === 'active') return false;
      const dt = (i.resolvedAt || i.updatedAt || i.createdAt).slice(0, 7);
      return dt === ym;
    });

    const savedMonth = monthResolved.filter((i) => i.status === 'consumed' || i.status === 'donated');
    const wastedMonth = monthResolved.filter((i) => i.status === 'wasted');

    monthlyTrends.push({
      month: label,
      savedKg: Number(savedMonth.reduce((s, i) => s + (i.weightKg || 0.5), 0).toFixed(2)),
      wastedKg: Number(wastedMonth.reduce((s, i) => s + (i.weightKg || 0.5), 0).toFixed(2)),
      moneySaved: Number(savedMonth.reduce((s, i) => s + (i.estimatedValue || 0), 0).toFixed(2)),
    });
  }

  const catMap = new Map<string, CategoryBreakdownPoint>();
  for (const item of userItems) {
    const existing = catMap.get(item.category) || {
      category: item.category,
      savedKg: 0,
      wastedKg: 0,
      activeCount: 0,
    };
    if (item.status === 'active') {
      existing.activeCount += 1;
    } else if (item.status === 'consumed' || item.status === 'donated') {
      existing.savedKg = Number((existing.savedKg + (item.weightKg || 0.5)).toFixed(2));
    } else if (item.status === 'wasted') {
      existing.wastedKg = Number((existing.wastedKg + (item.weightKg || 0.5)).toFixed(2));
    }
    catMap.set(item.category, existing);
  }

  return {
    totalFoodItems: activeItems.length,
    expiringToday,
    expiringSoon,
    expiredItems,
    foodSavedCount,
    foodSavedKg,
    foodWastedCount,
    foodWastedKg,
    moneySaved,
    wasteReductionPct,
    co2AvoidedKg,
    monthlyTrends,
    categoryBreakdown: Array.from(catMap.values()).filter(
      (c) => c.activeCount > 0 || c.savedKg > 0 || c.wastedKg > 0
    ),
  };
}

export function mapProfileRow(row: Record<string, unknown>): UserProfile {
  const fullName = String(row.full_name || 'Household Member');
  const firstName = fullName.split(' ')[0] || 'Household';
  return {
    id: String(row.id),
    email: String(row.email || ''),
    fullName,
    role: row.role === 'admin' ? 'admin' : 'customer',
    avatarUrl: row.avatar_url ? String(row.avatar_url) : undefined,
    preferredLanguage: (['en', 'kn', 'hi'].includes(String(row.preferred_language))
      ? row.preferred_language
      : 'en') as SupportedLanguage,
    preferredCurrency: (['USD', 'INR', 'EUR'].includes(String(row.preferred_currency))
      ? row.preferred_currency
      : 'INR') as SupportedCurrency,
    expiryAlertDays: Number(row.expiry_alert_days ?? 3),
    emailAlertsEnabled: Boolean(row.email_alerts_enabled ?? true),
    shareAnonymousImpact: Boolean(row.share_anonymous_impact ?? true),
    householdName: row.household_name ? String(row.household_name) : `${firstName}'s Kitchen`,
    householdSize: Number(row.household_size ?? 3),
    dietaryPreference: (row.dietary_preference || 'Vegetarian') as DietaryPreference,
    defaultStorageLocation: (row.default_storage_location || 'Refrigerator') as StorageLocation,
    weeklyWasteTargetKg: Number(row.weekly_waste_target_kg ?? 0.5),
    bio: row.bio ? String(row.bio) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapFoodItemRow(row: Record<string, unknown>): FoodItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    category: String(row.category) as FoodCategory,
    quantity: Number(row.quantity ?? 1),
    unit: String(row.unit || 'pcs'),
    weightKg: Number(row.weight_kg ?? 0.5),
    estimatedValue: Number(row.estimated_value ?? 0),
    expiryDate: String(row.expiry_date).slice(0, 10),
    storageLocation: (row.storage_location || 'Refrigerator') as StorageLocation,
    barcode: row.barcode ? String(row.barcode) : undefined,
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    status: (row.status || 'active') as FoodItem['status'],
    resolvedAt: row.resolved_at ? String(row.resolved_at) : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapCharityRow(row: Record<string, unknown>): Charity {
  return {
    id: String(row.id),
    name: String(row.name),
    neighborhood: String(row.neighborhood || ''),
    address: String(row.address || ''),
    latitude: Number(row.latitude ?? 12.9716),
    longitude: Number(row.longitude ?? 77.5946),
    distanceKm: Number(row.distance_km ?? 2.5),
    acceptedCategories: Array.isArray(row.accepted_categories)
      ? (row.accepted_categories as FoodCategory[])
      : ['Pantry Staples'],
    operatingHours: String(row.operating_hours || 'Daily 09:00 AM – 06:00 PM'),
    contactPhone: String(row.contact_phone || ''),
    contactEmail: String(row.contact_email || ''),
    description: String(row.description || ''),
    status: (row.status || 'pending') as Charity['status'],
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapDonationRow(row: Record<string, unknown>): Donation {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userName: String(row.user_name || ''),
    charityId: String(row.charity_id),
    charityName: String(row.charity_name || ''),
    itemId: String(row.item_id),
    itemName: String(row.item_name || ''),
    category: String(row.category || 'Pantry Staples') as FoodCategory,
    quantityLabel: String(row.quantity_label || '1 pack'),
    weightKg: Number(row.weight_kg ?? 0.5),
    estimatedValue: Number(row.estimated_value ?? 0),
    expiryDate: String(row.expiry_date || new Date().toISOString()).slice(0, 10),
    pickupWindow: String(row.pickup_window || ''),
    notes: row.notes ? String(row.notes) : undefined,
    status: (row.status || 'requested') as Donation['status'],
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export function mapNotificationRow(row: Record<string, unknown>): AppNotification {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    message: String(row.message),
    type: (row.type || 'system') as AppNotification['type'],
    targetTab: (row.target_tab || 'overview') as AppNotification['targetTab'],
    read: Boolean(row.read),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapAuditLogRow(row: Record<string, unknown>): AuditLog {
  return {
    id: String(row.id),
    actorId: String(row.actor_id || ''),
    actorEmail: String(row.actor_email || ''),
    action: String(row.action || ''),
    entityType: String(row.entity_type || ''),
    entityId: row.entity_id ? String(row.entity_id) : undefined,
    details: String(row.details || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}
