export type UserRole = 'customer' | 'admin';
export type SupportedLanguage = 'en' | 'kn' | 'hi';
export type SupportedCurrency = 'USD' | 'INR' | 'EUR';

export const FOOD_CATEGORIES = [
  'Fruits',
  'Vegetables',
  'Dairy',
  'Bakery',
  'Grains',
  'Proteins',
  'Beverages',
  'Condiments',
  'Frozen',
  'Snacks',
  'Pantry Staples',
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export type FoodItemStatus = 'active' | 'consumed' | 'wasted' | 'donated';
export type StorageLocation = 'Refrigerator' | 'Freezer' | 'Pantry' | 'Countertop';

export type DietaryPreference = 'Omnivore' | 'Vegetarian' | 'Vegan' | 'Pescatarian' | 'Gluten-Free';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl?: string;
  preferredLanguage: SupportedLanguage;
  preferredCurrency: SupportedCurrency;
  expiryAlertDays: number;
  emailAlertsEnabled: boolean;
  shareAnonymousImpact: boolean;
  householdName?: string;
  householdSize?: number;
  dietaryPreference?: DietaryPreference;
  defaultStorageLocation?: StorageLocation;
  weeklyWasteTargetKg?: number;
  bio?: string;
  createdAt: string;
}

export type NotificationType = 'expiry_today' | 'expiry_soon' | 'donation' | 'system';

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  targetTab: 'overview' | 'inventory' | 'calendar' | 'recipes' | 'donations' | 'analytics' | 'settings' | 'admin';
  read: boolean;
  createdAt: string;
}

export interface FoodItem {
  id: string;
  userId: string;
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  weightKg: number;
  estimatedValue: number;
  expiryDate: string; // YYYY-MM-DD
  storageLocation: StorageLocation;
  barcode?: string;
  imageUrl?: string;
  status: FoodItemStatus;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CharityStatus = 'pending' | 'approved' | 'rejected';

export interface Charity {
  id: string;
  name: string;
  neighborhood: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  acceptedCategories: FoodCategory[];
  operatingHours: string;
  contactPhone: string;
  contactEmail: string;
  description: string;
  status: CharityStatus;
  createdAt: string;
}

export type DonationStatus = 'requested' | 'accepted' | 'collected' | 'completed';

export type CharityOutreachOutcome = 'accepted' | 'declined' | 'no_answer';

export interface DonationOutreachAttempt {
  step: number;
  charityId: string;
  charityName: string;
  contactPhone: string;
  contactEmail: string;
  neighborhood: string;
  distanceKm: number;
  acceptedCategoryMatch: boolean;
  outcome: CharityOutreachOutcome;
  aiPitch: string;
  charityResponse: string;
  aiDecisionReason: string;
  attemptedAt: string;
}

export interface Donation {
  id: string;
  userId: string;
  userName: string;
  charityId: string;
  charityName: string;
  itemId: string;
  itemName: string;
  category: FoodCategory;
  quantityLabel: string;
  weightKg: number;
  estimatedValue: number;
  expiryDate: string;
  pickupWindow: string;
  notes?: string;
  status: DonationStatus;
  aiHandled?: boolean;
  aiSummary?: string;
  outreachLog?: DonationOutreachAttempt[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface MonthlyTrendPoint {
  month: string;
  savedKg: number;
  wastedKg: number;
  moneySaved: number;
}

export interface CategoryBreakdownPoint {
  category: string;
  savedKg: number;
  wastedKg: number;
  activeCount: number;
}

export interface DashboardMetrics {
  totalFoodItems: number;
  expiringToday: number;
  expiringSoon: number;
  expiredItems: number;
  foodSavedCount: number;
  foodSavedKg: number;
  foodWastedCount: number;
  foodWastedKg: number;
  moneySaved: number;
  wasteReductionPct: number;
  co2AvoidedKg: number;
  monthlyTrends: MonthlyTrendPoint[];
  categoryBreakdown: CategoryBreakdownPoint[];
}

export interface RecipeSuggestion {
  id: string;
  title: string;
  summary: string;
  prepTimeMinutes: number;
  cookTimeMinutes: number;
  servings: number;
  expiringIngredientsUsed: string[];
  additionalIngredients: string[];
  steps: string[];
  wasteReductionTip: string;
  source: 'gemini' | 'fallback';
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    totalActiveItems: number;
    totalSavedKg: number;
    totalWastedKg: number;
    pendingCharities: number;
    approvedCharities: number;
    activeDonations: number;
    completedDonations: number;
  };
  charities: Charity[];
  donations: Donation[];
  auditLogs: AuditLog[];
  lastCronRun?: {
    ranAt: string;
    remindersTriggered: number;
    expiringTodayCount: number;
    expiringSoonCount: number;
  };
}
