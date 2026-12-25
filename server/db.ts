import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdminOverview,
  AppNotification,
  AuditLog,
  CategoryBreakdownPoint,
  Charity,
  DashboardMetrics,
  DietaryPreference,
  Donation,
  DonationOutreachAttempt,
  FoodCategory,
  FoodItem,
  MonthlyTrendPoint,
  NotificationType,
  StorageLocation,
  SupportedCurrency,
  SupportedLanguage,
  UserProfile,
  UserRole,
} from '../src/types';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

export interface DatabaseState {
  users: StoredUser[];
  foodItems: FoodItem[];
  charities: Charity[];
  donations: Donation[];
  auditLogs: AuditLog[];
  notifications?: AppNotification[];
  outreachLogsByDonationId?: Record<
    string,
    { aiHandled: boolean; aiSummary: string; outreachLog: DonationOutreachAttempt[] }
  >;
  lastCronRun?: AdminOverview['lastCronRun'];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'foodwise.json');
const TOKEN_SECRET = process.env.JWT_SECRET || 'foodwise-production-super-secret-key-2026';

function todayOffsetDate(daysOffset: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function monthOffsetIso(monthsAgo: number, day = 15): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - monthsAgo);
  d.setDate(day);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 12000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface TokenPayload {
  userId: string;
  email: string;
  role: UserRole;
  exp: number;
}

export function signToken(user: Pick<UserProfile, 'id' | 'email' | 'role'>): string {
  const payload: TokenPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, signature] = parts;
    const expected = crypto
      .createHmac('sha256', TOKEN_SECRET)
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: StoredUser): UserProfile {
  const { passwordHash: _ph, passwordSalt: _ps, ...profile } = user;
  const firstName = (profile.fullName || 'Household').split(' ')[0];
  return {
    ...profile,
    householdName: profile.householdName || `${firstName}'s Kitchen`,
    householdSize: profile.householdSize || 3,
    dietaryPreference: profile.dietaryPreference || 'Vegetarian',
    defaultStorageLocation: profile.defaultStorageLocation || 'Refrigerator',
    weeklyWasteTargetKg: profile.weeklyWasteTargetKg ?? 0.5,
    bio: profile.bio || 'Zero-waste home kitchen tracking seasonal produce and surplus food.',
  };
}

function createSeedData(): DatabaseState {
  const customerId = 'usr_customer_demo_01';
  const adminId = 'usr_admin_demo_01';
  const household2Id = 'usr_household_02';

  const customerPw = hashPassword('password123');
  const adminPw = hashPassword('admin123');
  const household2Pw = hashPassword('password123');

  const users: StoredUser[] = [
    {
      id: customerId,
      email: 'customer@foodwise.org',
      fullName: 'Ananya Rao',
      role: 'customer',
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      expiryAlertDays: 3,
      emailAlertsEnabled: true,
      shareAnonymousImpact: true,
      householdName: 'Rao Botanical Kitchen',
      householdSize: 3,
      dietaryPreference: 'Vegetarian',
      defaultStorageLocation: 'Refrigerator',
      weeklyWasteTargetKg: 0.5,
      bio: 'Reducing weekly produce waste through batch cooking and local food bank donations.',
      createdAt: monthOffsetIso(6, 2),
      passwordHash: customerPw.hash,
      passwordSalt: customerPw.salt,
    },
    {
      id: adminId,
      email: 'admin@foodwise.org',
      fullName: 'Vikram Menon',
      role: 'admin',
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      expiryAlertDays: 3,
      emailAlertsEnabled: true,
      shareAnonymousImpact: false,
      householdName: 'FoodWise Operations Hub',
      householdSize: 2,
      dietaryPreference: 'Omnivore',
      defaultStorageLocation: 'Pantry',
      weeklyWasteTargetKg: 0.3,
      bio: 'Community food safety verifier & partner charity network coordinator.',
      createdAt: monthOffsetIso(8, 1),
      passwordHash: adminPw.hash,
      passwordSalt: adminPw.salt,
    },
    {
      id: household2Id,
      email: 'maya.lin@foodwise.org',
      fullName: 'Maya Lin',
      role: 'customer',
      preferredLanguage: 'en',
      preferredCurrency: 'INR',
      expiryAlertDays: 3,
      emailAlertsEnabled: true,
      shareAnonymousImpact: true,
      householdName: 'Lin Family Pantry',
      householdSize: 4,
      dietaryPreference: 'Pescatarian',
      defaultStorageLocation: 'Refrigerator',
      weeklyWasteTargetKg: 0.6,
      bio: 'Family pantry tracker focused on zero-waste lunches.',
      createdAt: monthOffsetIso(4, 10),
      passwordHash: household2Pw.hash,
      passwordSalt: household2Pw.salt,
    },
  ];

  const foodItems: FoodItem[] = [
    // Active items for Customer Demo
    {
      id: 'item_01',
      userId: customerId,
      name: 'Organic Baby Spinach',
      category: 'Vegetables',
      quantity: 1,
      unit: 'bag (250g)',
      weightKg: 0.25,
      estimatedValue: 4.5,
      expiryDate: todayOffsetDate(0), // Today
      storageLocation: 'Refrigerator',
      barcode: '0041220576197',
      status: 'active',
      createdAt: todayOffsetDate(-4),
      updatedAt: todayOffsetDate(-4),
    },
    {
      id: 'item_02',
      userId: customerId,
      name: 'Greek Plain Yogurt',
      category: 'Dairy',
      quantity: 2,
      unit: 'tubs',
      weightKg: 0.9,
      estimatedValue: 7.2,
      expiryDate: todayOffsetDate(0), // Today
      storageLocation: 'Refrigerator',
      barcode: '0894700010045',
      status: 'active',
      createdAt: todayOffsetDate(-7),
      updatedAt: todayOffsetDate(-7),
    },
    {
      id: 'item_03',
      userId: customerId,
      name: 'Artisan Sourdough Boule',
      category: 'Bakery',
      quantity: 1,
      unit: 'loaf',
      weightKg: 0.65,
      estimatedValue: 6.5,
      expiryDate: todayOffsetDate(1), // Soon
      storageLocation: 'Countertop',
      status: 'active',
      createdAt: todayOffsetDate(-3),
      updatedAt: todayOffsetDate(-3),
    },
    {
      id: 'item_04',
      userId: customerId,
      name: 'Heirloom Roma Tomatoes',
      category: 'Vegetables',
      quantity: 6,
      unit: 'pcs',
      weightKg: 0.75,
      estimatedValue: 4.8,
      expiryDate: todayOffsetDate(2), // Soon
      storageLocation: 'Countertop',
      status: 'active',
      createdAt: todayOffsetDate(-3),
      updatedAt: todayOffsetDate(-3),
    },
    {
      id: 'item_05',
      userId: customerId,
      name: 'Hass Avocados',
      category: 'Fruits',
      quantity: 3,
      unit: 'pcs',
      weightKg: 0.55,
      estimatedValue: 5.4,
      expiryDate: todayOffsetDate(2), // Soon
      storageLocation: 'Countertop',
      status: 'active',
      createdAt: todayOffsetDate(-2),
      updatedAt: todayOffsetDate(-2),
    },
    {
      id: 'item_06',
      userId: customerId,
      name: 'Pasture-Raised Eggs',
      category: 'Proteins',
      quantity: 12,
      unit: 'pcs',
      weightKg: 0.72,
      estimatedValue: 6.9,
      expiryDate: todayOffsetDate(5),
      storageLocation: 'Refrigerator',
      status: 'active',
      createdAt: todayOffsetDate(-5),
      updatedAt: todayOffsetDate(-5),
    },
    {
      id: 'item_07',
      userId: customerId,
      name: 'Oat Milk Barista Blend',
      category: 'Beverages',
      quantity: 2,
      unit: 'cartons',
      weightKg: 2.0,
      estimatedValue: 8.6,
      expiryDate: todayOffsetDate(8),
      storageLocation: 'Refrigerator',
      barcode: '0011110085689',
      status: 'active',
      createdAt: todayOffsetDate(-6),
      updatedAt: todayOffsetDate(-6),
    },
    {
      id: 'item_08',
      userId: customerId,
      name: 'Rolled Heritage Oats',
      category: 'Grains',
      quantity: 1,
      unit: 'jar (1kg)',
      weightKg: 1.0,
      estimatedValue: 5.8,
      expiryDate: todayOffsetDate(45),
      storageLocation: 'Pantry',
      status: 'active',
      createdAt: todayOffsetDate(-12),
      updatedAt: todayOffsetDate(-12),
    },
    {
      id: 'item_09',
      userId: customerId,
      name: 'Red Lentils (Masoor Dal)',
      category: 'Pantry Staples',
      quantity: 2,
      unit: 'packs',
      weightKg: 1.5,
      estimatedValue: 6.2,
      expiryDate: todayOffsetDate(90),
      storageLocation: 'Pantry',
      status: 'active',
      createdAt: todayOffsetDate(-14),
      updatedAt: todayOffsetDate(-14),
    },
    {
      id: 'item_10',
      userId: customerId,
      name: 'Wild Blueberries',
      category: 'Frozen',
      quantity: 1,
      unit: 'bag',
      weightKg: 0.6,
      estimatedValue: 5.9,
      expiryDate: todayOffsetDate(60),
      storageLocation: 'Freezer',
      status: 'active',
      createdAt: todayOffsetDate(-10),
      updatedAt: todayOffsetDate(-10),
    },
    {
      id: 'item_11',
      userId: customerId,
      name: 'Basil Pesto Jar',
      category: 'Condiments',
      quantity: 1,
      unit: 'jar',
      weightKg: 0.22,
      estimatedValue: 4.9,
      expiryDate: todayOffsetDate(-1), // Expired item for safety guard & urgent review
      storageLocation: 'Refrigerator',
      status: 'active',
      createdAt: todayOffsetDate(-16),
      updatedAt: todayOffsetDate(-16),
    },
    {
      id: 'item_12',
      userId: customerId,
      name: 'Roasted Almonds',
      category: 'Snacks',
      quantity: 1,
      unit: 'pouch',
      weightKg: 0.35,
      estimatedValue: 7.5,
      expiryDate: todayOffsetDate(24),
      storageLocation: 'Pantry',
      status: 'active',
      createdAt: todayOffsetDate(-9),
      updatedAt: todayOffsetDate(-9),
    },

    // Historical Saved & Wasted items across the last 5 months for rich Analytics
    {
      id: 'hist_01',
      userId: customerId,
      name: 'Honeycrisp Apples',
      category: 'Fruits',
      quantity: 6,
      unit: 'pcs',
      weightKg: 1.2,
      estimatedValue: 6.4,
      expiryDate: todayOffsetDate(-4),
      storageLocation: 'Refrigerator',
      status: 'consumed',
      resolvedAt: monthOffsetIso(0, 4),
      createdAt: monthOffsetIso(0, 1),
      updatedAt: monthOffsetIso(0, 4),
    },
    {
      id: 'hist_02',
      userId: customerId,
      name: 'Surplus Whole Grain Loaves',
      category: 'Bakery',
      quantity: 3,
      unit: 'loaves',
      weightKg: 1.8,
      estimatedValue: 14.5,
      expiryDate: todayOffsetDate(-2),
      storageLocation: 'Countertop',
      status: 'donated',
      resolvedAt: monthOffsetIso(0, 8),
      createdAt: monthOffsetIso(0, 5),
      updatedAt: monthOffsetIso(0, 8),
    },
    {
      id: 'hist_03',
      userId: customerId,
      name: 'Fresh Cilantro Bunch',
      category: 'Vegetables',
      quantity: 1,
      unit: 'bunch',
      weightKg: 0.15,
      estimatedValue: 1.8,
      expiryDate: todayOffsetDate(-6),
      storageLocation: 'Refrigerator',
      status: 'wasted',
      resolvedAt: monthOffsetIso(0, 6),
      createdAt: monthOffsetIso(0, 1),
      updatedAt: monthOffsetIso(0, 6),
    },
    {
      id: 'hist_04',
      userId: customerId,
      name: 'Organic Milk & Paneer Pack',
      category: 'Dairy',
      quantity: 2,
      unit: 'packs',
      weightKg: 1.6,
      estimatedValue: 11.2,
      expiryDate: monthOffsetIso(1, 20).slice(0, 10),
      storageLocation: 'Refrigerator',
      status: 'consumed',
      resolvedAt: monthOffsetIso(1, 18),
      createdAt: monthOffsetIso(1, 10),
      updatedAt: monthOffsetIso(1, 18),
    },
    {
      id: 'hist_05',
      userId: customerId,
      name: 'Farmhouse Vegetable Crate',
      category: 'Vegetables',
      quantity: 1,
      unit: 'crate',
      weightKg: 2.8,
      estimatedValue: 16.0,
      expiryDate: monthOffsetIso(1, 22).slice(0, 10),
      storageLocation: 'Refrigerator',
      status: 'donated',
      resolvedAt: monthOffsetIso(1, 19),
      createdAt: monthOffsetIso(1, 12),
      updatedAt: monthOffsetIso(1, 19),
    },
    {
      id: 'hist_06',
      userId: customerId,
      name: 'Strawberries Punnet',
      category: 'Fruits',
      quantity: 1,
      unit: 'punnet',
      weightKg: 0.45,
      estimatedValue: 4.9,
      expiryDate: monthOffsetIso(1, 14).slice(0, 10),
      storageLocation: 'Refrigerator',
      status: 'wasted',
      resolvedAt: monthOffsetIso(1, 15),
      createdAt: monthOffsetIso(1, 9),
      updatedAt: monthOffsetIso(1, 15),
    },
    {
      id: 'hist_07',
      userId: customerId,
      name: 'Chickpeas & Basmati Rice',
      category: 'Grains',
      quantity: 2,
      unit: 'bags',
      weightKg: 3.0,
      estimatedValue: 12.5,
      expiryDate: monthOffsetIso(2, 26).slice(0, 10),
      storageLocation: 'Pantry',
      status: 'consumed',
      resolvedAt: monthOffsetIso(2, 20),
      createdAt: monthOffsetIso(2, 5),
      updatedAt: monthOffsetIso(2, 20),
    },
    {
      id: 'hist_08',
      userId: customerId,
      name: 'Mixed Salad Greens',
      category: 'Vegetables',
      quantity: 1,
      unit: 'box',
      weightKg: 0.4,
      estimatedValue: 4.5,
      expiryDate: monthOffsetIso(2, 12).slice(0, 10),
      storageLocation: 'Refrigerator',
      status: 'wasted',
      resolvedAt: monthOffsetIso(2, 13),
      createdAt: monthOffsetIso(2, 6),
      updatedAt: monthOffsetIso(2, 13),
    },
    {
      id: 'hist_09',
      userId: customerId,
      name: 'Tofu & Edamame Bundle',
      category: 'Proteins',
      quantity: 3,
      unit: 'packs',
      weightKg: 1.4,
      estimatedValue: 11.8,
      expiryDate: monthOffsetIso(3, 21).slice(0, 10),
      storageLocation: 'Refrigerator',
      status: 'consumed',
      resolvedAt: monthOffsetIso(3, 18),
      createdAt: monthOffsetIso(3, 8),
      updatedAt: monthOffsetIso(3, 18),
    },
    {
      id: 'hist_10',
      userId: customerId,
      name: 'Multigrain Bagels',
      category: 'Bakery',
      quantity: 2,
      unit: 'packs',
      weightKg: 1.1,
      estimatedValue: 8.4,
      expiryDate: monthOffsetIso(4, 18).slice(0, 10),
      storageLocation: 'Countertop',
      status: 'donated',
      resolvedAt: monthOffsetIso(4, 15),
      createdAt: monthOffsetIso(4, 11),
      updatedAt: monthOffsetIso(4, 15),
    },
    {
      id: 'hist_11',
      userId: customerId,
      name: 'Almond Yogurt',
      category: 'Dairy',
      quantity: 1,
      unit: 'tub',
      weightKg: 0.5,
      estimatedValue: 5.5,
      expiryDate: monthOffsetIso(4, 12).slice(0, 10),
      storageLocation: 'Refrigerator',
      status: 'wasted',
      resolvedAt: monthOffsetIso(4, 14),
      createdAt: monthOffsetIso(4, 4),
      updatedAt: monthOffsetIso(4, 14),
    },
    {
      id: 'hist_12',
      userId: household2Id,
      name: 'Organic Quinoa Packs',
      category: 'Grains',
      quantity: 2,
      unit: 'bags',
      weightKg: 1.0,
      estimatedValue: 9.0,
      expiryDate: todayOffsetDate(1),
      storageLocation: 'Pantry',
      status: 'active',
      createdAt: todayOffsetDate(-3),
      updatedAt: todayOffsetDate(-3),
    },
  ];

  const charities: Charity[] = [
    {
      id: 'chr_01',
      name: 'Greenleaf Community Food Bank',
      neighborhood: 'Indiranagar & East District',
      address: '142 12th Main Road, HAL 2nd Stage, Bengaluru 560008',
      latitude: 12.9716,
      longitude: 77.6412,
      distanceKm: 1.8,
      acceptedCategories: ['Fruits', 'Vegetables', 'Bakery', 'Grains', 'Pantry Staples', 'Dairy'],
      operatingHours: 'Daily 08:00 AM – 08:00 PM',
      contactPhone: '+1 (555) 234-8910',
      contactEmail: 'intake@greenleaffoodbank.org',
      description: 'Refrigerated community pantry distributing fresh produce, dairy, and artisanal baked goods to 420+ local families weekly.',
      status: 'approved',
      createdAt: monthOffsetIso(6, 1),
    },
    {
      id: 'chr_02',
      name: 'Harvest Table Soup Kitchen',
      neighborhood: 'Koramangala South',
      address: '88 5th Cross, 4th Block, Koramangala, Bengaluru 560034',
      latitude: 12.9352,
      longitude: 77.6245,
      distanceKm: 3.1,
      acceptedCategories: ['Vegetables', 'Proteins', 'Grains', 'Pantry Staples', 'Condiments'],
      operatingHours: 'Mon–Sat 07:30 AM – 06:30 PM',
      contactPhone: '+1 (555) 892-3301',
      contactEmail: 'kitchen@harvesttable.org',
      description: 'Hot meal kitchen turning surplus fresh vegetables, legumes, and proteins into nutritious community dinners every evening.',
      status: 'approved',
      createdAt: monthOffsetIso(5, 12),
    },
    {
      id: 'chr_03',
      name: 'Sage & Cedar Senior Meals',
      neighborhood: 'Jayanagar Central',
      address: '214 11th Main, 3rd Block, Jayanagar, Bengaluru 560011',
      latitude: 12.9299,
      longitude: 77.5824,
      distanceKm: 4.4,
      acceptedCategories: ['Dairy', 'Fruits', 'Bakery', 'Beverages', 'Snacks'],
      operatingHours: 'Tue–Sun 09:00 AM – 05:00 PM',
      contactPhone: '+1 (555) 419-7720',
      contactEmail: 'care@sagecedarmeals.org',
      description: 'Dedicated nutritional care network delivering sealed dairy, fresh fruit, and wholesome snacks to homebound seniors.',
      status: 'approved',
      createdAt: monthOffsetIso(4, 19),
    },
    {
      id: 'chr_04',
      name: 'Meadowbrook Youth Pantry',
      neighborhood: 'Malleshwaram North',
      address: '56 Sampige Road, Malleshwaram, Bengaluru 560003',
      latitude: 13.0031,
      longitude: 77.5643,
      distanceKm: 5.6,
      acceptedCategories: ['Grains', 'Pantry Staples', 'Snacks', 'Beverages', 'Frozen'],
      operatingHours: 'Mon–Fri 10:00 AM – 07:00 PM',
      contactPhone: '+1 (555) 607-1182',
      contactEmail: 'hello@meadowbrookpantry.org',
      description: 'Student and youth community hub accepting shelf-stable staples, healthy snacks, and frozen berries.',
      status: 'pending',
      createdAt: todayOffsetDate(-2),
    },
  ];

  const donations: Donation[] = [
    {
      id: 'don_01',
      userId: customerId,
      userName: 'Ananya Rao',
      charityId: 'chr_01',
      charityName: 'Greenleaf Community Food Bank',
      itemId: 'hist_02',
      itemName: 'Surplus Whole Grain Loaves',
      category: 'Bakery',
      quantityLabel: '3 loaves',
      weightKg: 1.8,
      estimatedValue: 14.5,
      expiryDate: todayOffsetDate(-2),
      pickupWindow: 'Today, 05:00 PM – 07:00 PM',
      notes: 'Freshly sliced and sealed in paper bags.',
      status: 'completed',
      createdAt: monthOffsetIso(0, 7),
      updatedAt: monthOffsetIso(0, 8),
    },
    {
      id: 'don_02',
      userId: customerId,
      userName: 'Ananya Rao',
      charityId: 'chr_02',
      charityName: 'Harvest Table Soup Kitchen',
      itemId: 'hist_05',
      itemName: 'Farmhouse Vegetable Crate',
      category: 'Vegetables',
      quantityLabel: '1 crate',
      weightKg: 2.8,
      estimatedValue: 16.0,
      expiryDate: monthOffsetIso(1, 22).slice(0, 10),
      pickupWindow: 'Morning 09:00 AM – 11:00 AM',
      notes: 'Assorted carrots, zucchini, and bell peppers.',
      status: 'completed',
      createdAt: monthOffsetIso(1, 18),
      updatedAt: monthOffsetIso(1, 19),
    },
    {
      id: 'don_03',
      userId: household2Id,
      userName: 'Maya Lin',
      charityId: 'chr_01',
      charityName: 'Greenleaf Community Food Bank',
      itemId: 'item_12_ext',
      itemName: 'Organic Quinoa Packs',
      category: 'Grains',
      quantityLabel: '2 bags',
      weightKg: 1.0,
      estimatedValue: 9.0,
      expiryDate: todayOffsetDate(1),
      pickupWindow: 'Tomorrow, 10:00 AM – 12:00 PM',
      notes: 'Unopened factory-sealed bags.',
      status: 'requested',
      createdAt: todayOffsetDate(-1),
      updatedAt: todayOffsetDate(-1),
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'aud_01',
      actorId: adminId,
      actorEmail: 'admin@foodwise.org',
      action: 'CHARITY_APPROVED',
      entityType: 'charity',
      entityId: 'chr_03',
      details: 'Verified food safety handling certificate for Sage & Cedar Senior Meals.',
      createdAt: todayOffsetDate(-3),
    },
    {
      id: 'aud_02',
      actorId: customerId,
      actorEmail: 'customer@foodwise.org',
      action: 'DONATION_COMPLETED',
      entityType: 'donation',
      entityId: 'don_01',
      details: 'Completed surplus donation of Surplus Whole Grain Loaves (1.8 kg) to Greenleaf Community Food Bank.',
      createdAt: todayOffsetDate(-2),
    },
    {
      id: 'aud_03',
      actorId: adminId,
      actorEmail: 'admin@foodwise.org',
      action: 'CRON_EXPIRY_SCAN',
      entityType: 'system',
      details: 'Automated daily expiry scan dispatched 2 urgent today reminders and 3 upcoming 3-day alerts.',
      createdAt: todayOffsetDate(-1),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'ntf_seed_01',
      userId: customerId,
      title: 'Expires Today: Organic Baby Spinach & Greek Yogurt',
      message: '2 active items reach their shelf-life date today. Rescue with an AI recipe or log consumption.',
      type: 'expiry_today',
      targetTab: 'recipes',
      read: false,
      createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    },
    {
      id: 'ntf_seed_02',
      userId: customerId,
      title: 'Upcoming 3-Day Window Alert',
      message: 'Artisan Sourdough Boule and Heirloom Roma Tomatoes expire within your 3-day window.',
      type: 'expiry_soon',
      targetTab: 'calendar',
      read: false,
      createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    },
    {
      id: 'ntf_seed_03',
      userId: customerId,
      title: 'Donation Completed: Greenleaf Community Food Bank',
      message: 'Surplus Whole Grain Loaves (1.8 kg) verified as received by Greenleaf Community Food Bank.',
      type: 'donation',
      targetTab: 'donations',
      read: true,
      createdAt: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
    },
    {
      id: 'ntf_seed_admin_01',
      userId: adminId,
      title: 'New Charity Verification Pending',
      message: 'Meadowbrook Youth Pantry submitted food safety credentials for review.',
      type: 'system',
      targetTab: 'admin',
      read: false,
      createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
  ];

  return {
    users,
    foodItems,
    charities,
    donations,
    auditLogs,
    notifications,
    lastCronRun: {
      ranAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      remindersTriggered: 5,
      expiringTodayCount: 2,
      expiringSoonCount: 3,
    },
  };
}

let cachedState: DatabaseState | null = null;

export function readDb(): DatabaseState {
  if (cachedState) return cachedState;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seeded = createSeedData();
    writeDb(seeded);
    return seeded;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as DatabaseState;
    if (!Array.isArray(parsed.notifications)) {
      parsed.notifications = createSeedData().notifications || [];
      writeDb(parsed);
    }
    cachedState = parsed;
    return cachedState;
  } catch {
    const seeded = createSeedData();
    writeDb(seeded);
    return seeded;
  }
}

export function writeDb(state: DatabaseState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
  cachedState = state;
}

export function addAuditLog(
  db: DatabaseState,
  actor: Pick<UserProfile, 'id' | 'email'>,
  action: string,
  entityType: string,
  details: string,
  entityId?: string
): void {
  db.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    actorId: actor.id,
    actorEmail: actor.email,
    action,
    entityType,
    entityId,
    details,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 200) {
    db.auditLogs = db.auditLogs.slice(0, 200);
  }
}

export function getDaysRemaining(expiryDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parts = expiryDateStr.split('-').map(Number);
  if (parts.length !== 3) return 0;
  const expiry = new Date(parts[0], parts[1] - 1, parts[2]);
  expiry.setHours(0, 0, 0, 0);
  return Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeDashboardMetrics(userId: string, alertWindowDays = 3): DashboardMetrics {
  const db = readDb();
  const userItems = db.foodItems.filter((item) => item.userId === userId);
  const activeItems = userItems.filter((item) => item.status === 'active');

  let expiringToday = 0;
  let expiringSoon = 0;
  let expiredItems = 0;

  for (const item of activeItems) {
    const diff = getDaysRemaining(item.expiryDate);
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

  // Average 2.5 kg CO2e prevented per kg of food rescued
  const co2AvoidedKg = Number((foodSavedKg * 2.5).toFixed(1));

  // Build 6-month trend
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

  // Category breakdown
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

export function addNotification(
  db: DatabaseState,
  input: {
    userId: string;
    title: string;
    message: string;
    type: NotificationType;
    targetTab: AppNotification['targetTab'];
  }
): AppNotification {
  if (!Array.isArray(db.notifications)) {
    db.notifications = [];
  }
  const ntf: AppNotification = {
    id: `ntf_${crypto.randomBytes(6).toString('hex')}`,
    userId: input.userId,
    title: input.title,
    message: input.message,
    type: input.type,
    targetTab: input.targetTab,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(ntf);
  if (db.notifications.length > 250) {
    db.notifications = db.notifications.slice(0, 250);
  }
  return ntf;
}

export function ensureUserNotifications(userId: string): AppNotification[] {
  const db = readDb();
  const list = (db.notifications || []).filter((n) => n.userId === userId);
  if (list.length > 0) return list;

  // Generate starter notifications dynamically from user's active pantry items
  const user = db.users.find((u) => u.id === userId);
  const alertWindow = user?.expiryAlertDays ?? 3;
  const active = db.foodItems.filter((i) => i.userId === userId && i.status === 'active');
  const dueToday = active.filter((i) => getDaysRemaining(i.expiryDate) === 0);
  const dueSoon = active.filter((i) => {
    const diff = getDaysRemaining(i.expiryDate);
    return diff > 0 && diff <= alertWindow;
  });

  if (dueToday.length > 0) {
    addNotification(db, {
      userId,
      title: `Expires Today: ${dueToday.map((i) => i.name).slice(0, 2).join(' & ')}`,
      message: `${dueToday.length} pantry item(s) expire today. Cook an AI rescue dish or schedule a donation.`,
      type: 'expiry_today',
      targetTab: 'recipes',
    });
  }
  if (dueSoon.length > 0) {
    addNotification(db, {
      userId,
      title: `Upcoming ${alertWindow}-Day Shelf-Life Alert`,
      message: `${dueSoon.length} item(s) including ${dueSoon[0].name} expire within ${alertWindow} days.`,
      type: 'expiry_soon',
      targetTab: 'calendar',
    });
  }
  if (dueToday.length === 0 && dueSoon.length === 0) {
    addNotification(db, {
      userId,
      title: 'Welcome to FoodWise Pantry Monitor',
      message: 'Add groceries or scan a barcode to start tracking shelf-life alerts and waste savings.',
      type: 'system',
      targetTab: 'inventory',
    });
  }
  writeDb(db);
  return (db.notifications || []).filter((n) => n.userId === userId);
}

export function updateUserSettings(
  userId: string,
  updates: Partial<{
    fullName: string;
    avatarUrl: string | null;
    preferredLanguage: SupportedLanguage;
    preferredCurrency: SupportedCurrency;
    expiryAlertDays: number;
    emailAlertsEnabled: boolean;
    shareAnonymousImpact: boolean;
    householdName: string;
    householdSize: number;
    dietaryPreference: DietaryPreference;
    defaultStorageLocation: StorageLocation;
    weeklyWasteTargetKg: number;
    bio: string;
  }>
): UserProfile | null {
  const db = readDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  if (typeof updates.fullName === 'string' && updates.fullName.trim()) {
    user.fullName = updates.fullName.trim();
  }
  if (updates.avatarUrl === null) {
    user.avatarUrl = undefined;
  } else if (typeof updates.avatarUrl === 'string' && updates.avatarUrl.trim()) {
    user.avatarUrl = updates.avatarUrl.trim();
  }
  if (updates.preferredLanguage && ['en', 'kn', 'hi'].includes(updates.preferredLanguage)) {
    user.preferredLanguage = updates.preferredLanguage;
  }
  if (updates.preferredCurrency && ['USD', 'INR', 'EUR'].includes(updates.preferredCurrency)) {
    user.preferredCurrency = updates.preferredCurrency;
  }
  if (typeof updates.expiryAlertDays === 'number' && updates.expiryAlertDays >= 1 && updates.expiryAlertDays <= 14) {
    user.expiryAlertDays = updates.expiryAlertDays;
  }
  if (typeof updates.emailAlertsEnabled === 'boolean') {
    user.emailAlertsEnabled = updates.emailAlertsEnabled;
  }
  if (typeof updates.shareAnonymousImpact === 'boolean') {
    user.shareAnonymousImpact = updates.shareAnonymousImpact;
  }
  if (typeof updates.householdName === 'string' && updates.householdName.trim()) {
    user.householdName = updates.householdName.trim();
  }
  if (typeof updates.householdSize === 'number' && updates.householdSize >= 1 && updates.householdSize <= 20) {
    user.householdSize = Math.round(updates.householdSize);
  }
  if (
    updates.dietaryPreference &&
    ['Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Gluten-Free'].includes(updates.dietaryPreference)
  ) {
    user.dietaryPreference = updates.dietaryPreference;
  }
  if (
    updates.defaultStorageLocation &&
    ['Refrigerator', 'Freezer', 'Pantry', 'Countertop'].includes(updates.defaultStorageLocation)
  ) {
    user.defaultStorageLocation = updates.defaultStorageLocation;
  }
  if (typeof updates.weeklyWasteTargetKg === 'number' && updates.weeklyWasteTargetKg >= 0 && updates.weeklyWasteTargetKg <= 25) {
    user.weeklyWasteTargetKg = Number(updates.weeklyWasteTargetKg.toFixed(2));
  }
  if (typeof updates.bio === 'string') {
    user.bio = updates.bio.trim().slice(0, 280);
  }
  writeDb(db);
  return sanitizeUser(user);
}

export function getCatalogBarcodeFallback(code: string): {
  name: string;
  category: FoodCategory;
  weightKg: number;
  unit: string;
  estimatedValueUsd?: number;
} | null {
  const catalog: Record<
    string,
    { name: string; category: FoodCategory; weightKg: number; unit: string; estimatedValueUsd?: number }
  > = {
    '0041220576197': { name: 'Organic Baby Spinach', category: 'Vegetables', weightKg: 0.25, unit: 'bag', estimatedValueUsd: 2.2 },
    '0894700010045': { name: 'Greek Plain Yogurt', category: 'Dairy', weightKg: 0.45, unit: 'tub', estimatedValueUsd: 3.1 },
    '0011110085689': { name: 'Oat Milk Barista Blend', category: 'Beverages', weightKg: 1.0, unit: 'carton', estimatedValueUsd: 3.4 },
    '8901058000290': { name: 'Whole Wheat Atta Flour', category: 'Grains', weightKg: 1.0, unit: 'pack', estimatedValueUsd: 1.1 },
    '3017620422003': { name: 'Hazelnut Cocoa Spread', category: 'Condiments', weightKg: 0.4, unit: 'jar', estimatedValueUsd: 4.5 },
    '5449000000996': { name: 'Sparkling Botanical Tonic', category: 'Beverages', weightKg: 0.5, unit: 'bottle', estimatedValueUsd: 1.2 },
    '0078742123455': { name: 'Artisanal Sourdough Loaf', category: 'Bakery', weightKg: 0.6, unit: 'loaf', estimatedValueUsd: 3.5 },
    '8901262010016': { name: 'Amul Malai Fresh Paneer', category: 'Dairy', weightKg: 0.2, unit: 'pack', estimatedValueUsd: 1.25 },
    '8901262150118': { name: 'Amul Taaza Toned Milk', category: 'Dairy', weightKg: 1.0, unit: 'carton', estimatedValueUsd: 0.9 },
    '8901725121112': { name: 'Aashirvaad Shudh Chakki Atta', category: 'Grains', weightKg: 5.0, unit: 'bag', estimatedValueUsd: 3.2 },
    '8901648910015': { name: 'Mother Dairy Classic Dahi', category: 'Dairy', weightKg: 0.4, unit: 'tub', estimatedValueUsd: 0.75 },
    '8901491101837': { name: 'Quaker Rolled Oats', category: 'Grains', weightKg: 1.0, unit: 'pack', estimatedValueUsd: 2.3 },
  };

  if (catalog[code]) return catalog[code];
  const padded = code.length === 12 ? `0${code}` : code;
  if (catalog[padded]) return catalog[padded];
  const unpadded = code.startsWith('0') && code.length === 13 ? code.slice(1) : code;
  return catalog[unpadded] || null;
}
