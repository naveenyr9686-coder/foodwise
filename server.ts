import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  addAuditLog,
  addNotification,
  computeDashboardMetrics,
  ensureUserNotifications,
  getCatalogBarcodeFallback,
  getDaysRemaining,
  hashPassword,
  readDb,
  sanitizeUser,
  signToken,
  updateUserSettings,
  verifyPassword,
  verifyToken,
  writeDb,
} from './server/db';
import { evaluateCharityContactCall, generateZeroWasteRecipes } from './server/gemini';
import {
  computeMetricsFromItems,
  createAdminSupabaseClient,
  createAnonSupabaseClient,
  createUserSupabaseClient,
  getDaysRemainingFromDateStr,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  mapAuditLogRow,
  mapCharityRow,
  mapDonationRow,
  mapFoodItemRow,
  mapNotificationRow,
  mapProfileRow,
} from './server/supabase';
import {
  DONATION_SUGGESTION_MIN_DAYS,
  getCharityDistanceKm,
  getSurplusDonationSuggestions,
  rankCharitiesForItem,
} from './src/lib/charityMatcher';
import { estimateShelfLife } from './src/lib/shelfLife';
import {
  AdminOverview,
  Charity,
  Donation,
  DonationOutreachAttempt,
  DonationStatus,
  FOOD_CATEGORIES,
  FoodCategory,
  FoodItem,
  StorageLocation,
  UserProfile,
  UserRole,
} from './src/types';

dotenv.config({ quiet: true });

interface AuthContext {
  userId: string;
  email: string;
  role: UserRole;
  accessToken?: string;
}

interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, and WebP images up to 5 MB are supported.'));
      return;
    }
    cb(null, true);
  },
});

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const rawToken = header?.startsWith('Bearer ') ? header.slice(7) : queryToken;

  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // Allow signed local/demo session tokens (even when Supabase public keys are active)
  const localPayload = verifyToken(rawToken);
  if (localPayload) {
    req.auth = {
      userId: localPayload.userId,
      email: localPayload.email,
      role: localPayload.role,
    };
    next();
    return;
  }

  if (isSupabaseConfigured()) {
    try {
      const anon = createAnonSupabaseClient();
      const { data, error } = await anon.auth.getUser(rawToken);
      if (error || !data.user) {
        res.status(401).json({ error: 'Invalid or expired Supabase session.' });
        return;
      }

      const userClient = createUserSupabaseClient(rawToken);
      const { data: profile } = await userClient
        .from('profiles')
        .select('role, email')
        .eq('id', data.user.id)
        .maybeSingle();

      const role: UserRole = profile?.role === 'admin' ? 'admin' : 'customer';
      req.auth = {
        userId: data.user.id,
        email: profile?.email || data.user.email || '',
        role,
        accessToken: rawToken,
      };
      next();
      return;
    } catch {
      res.status(401).json({ error: 'Unable to verify Supabase session.' });
      return;
    }
  }

  res.status(401).json({ error: 'Invalid or expired session token.' });
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

function mapOpenFoodFactsCategory(tags: string[] | undefined): FoodCategory {
  if (!tags || tags.length === 0) return 'Pantry Staples';
  const joined = tags.join(' ').toLowerCase();
  if (joined.includes('dairy') || joined.includes('milk') || joined.includes('yogurt') || joined.includes('cheese')) return 'Dairy';
  if (joined.includes('fruit') || joined.includes('berry') || joined.includes('apple')) return 'Fruits';
  if (joined.includes('vegetable') || joined.includes('spinach') || joined.includes('tomato')) return 'Vegetables';
  if (joined.includes('bread') || joined.includes('bakery') || joined.includes('pastry')) return 'Bakery';
  if (joined.includes('grain') || joined.includes('cereal') || joined.includes('oat') || joined.includes('rice')) return 'Grains';
  if (joined.includes('meat') || joined.includes('fish') || joined.includes('egg') || joined.includes('tofu')) return 'Proteins';
  if (joined.includes('beverage') || joined.includes('drink') || joined.includes('juice')) return 'Beverages';
  if (joined.includes('sauce') || joined.includes('condiment') || joined.includes('spread')) return 'Condiments';
  if (joined.includes('frozen')) return 'Frozen';
  if (joined.includes('snack') || joined.includes('nut') || joined.includes('chip')) return 'Snacks';
  return 'Pantry Staples';
}

async function fetchOrProvisionSupabaseProfile(
  userId: string,
  email: string,
  fullNameHint: string,
  accessToken: string
): Promise<UserProfile> {
  const userClient = createUserSupabaseClient(accessToken);
  const { data: existing } = await userClient
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (existing) {
    return mapProfileRow(existing as Record<string, unknown>);
  }

  const firstName = fullNameHint.split(' ')[0] || 'Household';
  const defaultRow = {
    id: userId,
    email: email.toLowerCase(),
    full_name: fullNameHint || email.split('@')[0],
    role: 'customer',
    household_name: `${firstName}'s Kitchen`,
    preferred_currency: 'INR',
  };

  if (isSupabaseAdminConfigured()) {
    const admin = createAdminSupabaseClient();
    const { data: inserted } = await admin
      .from('profiles')
      .upsert(defaultRow, { onConflict: 'id' })
      .select('*')
      .single();
    if (inserted) return mapProfileRow(inserted as Record<string, unknown>);
  } else {
    const { data: userInserted } = await userClient
      .from('profiles')
      .upsert(defaultRow, { onConflict: 'id' })
      .select('*')
      .maybeSingle();
    if (userInserted) return mapProfileRow(userInserted as Record<string, unknown>);
  }

  return mapProfileRow({
    ...defaultRow,
    created_at: new Date().toISOString(),
  });
}

async function writeSupabaseAuditLog(
  actor: { id: string; email: string },
  action: string,
  entityType: string,
  details: string,
  entityId?: string
): Promise<void> {
  if (!isSupabaseAdminConfigured()) return;
  try {
    const admin = createAdminSupabaseClient();
    await admin.from('audit_logs').insert({
      actor_id: actor.id,
      actor_email: actor.email,
      action,
      entity_type: entityType,
      entity_id: entityId || null,
      details,
    });
  } catch {
    // Non-blocking audit logging
  }
}

const authRateLimitCooldowns = new Map<string, number>();

function getRemainingCooldownSeconds(key: string): number {
  const until = authRateLimitCooldowns.get(key);
  if (!until) return 0;
  const remaining = Math.ceil((until - Date.now()) / 1000);
  if (remaining <= 0) {
    authRateLimitCooldowns.delete(key);
    return 0;
  }
  return remaining;
}

function setAuthCooldownSeconds(key: string, seconds: number): void {
  const clamped = Math.max(5, Math.min(300, Math.round(seconds)));
  authRateLimitCooldowns.set(key, Date.now() + clamped * 1000);
}

function extractRetryAfterFromMessage(rawMessage: string): number {
  const secMatch = rawMessage.match(/(\d+)\s*seconds?/i);
  if (secMatch) {
    return Math.max(5, Math.min(300, Number(secMatch[1])));
  }
  const minMatch = rawMessage.match(/(\d+)\s*minutes?/i);
  if (minMatch) {
    return Math.max(30, Math.min(300, Number(minMatch[1]) * 60));
  }
  return 60;
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runAuthWithBurstBackoff<T extends { error?: { message?: string; status?: number } | null }>(
  operation: () => Promise<T>,
  allowRetryOnEmailLimit = false
): Promise<T> {
  const first = await operation();
  const errMsg = first.error?.message?.toLowerCase() || '';
  const isRateLimited =
    first.error?.status === 429 ||
    errMsg.includes('rate limit') ||
    errMsg.includes('too many requests') ||
    errMsg.includes('over_email_send_rate_limit');

  if (!isRateLimited) {
    return first;
  }

  // Only auto-retry short burst limits (avoid burning email quota on over_email_send_rate_limit)
  const isEmailQuotaError = errMsg.includes('email') || errMsg.includes('over_email_send_rate_limit');
  if (isEmailQuotaError && !allowRetryOnEmailLimit) {
    return first;
  }

  await delayMs(1200);
  return operation();
}

function formatSupabaseAuthError(
  rawMessage: string,
  statusHint?: number
): { status: number; message: string; retryAfterSeconds?: number; isRateLimit?: boolean } {
  const lower = rawMessage.toLowerCase();
  if (
    statusHint === 429 ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('over_email_send_rate_limit')
  ) {
    const retryAfterSeconds = extractRetryAfterFromMessage(rawMessage);
    return {
      status: 429,
      isRateLimit: true,
      retryAfterSeconds,
      message:
        `Supabase email rate limit reached (retry available in ${retryAfterSeconds}s). To disable this cap for real signups, turn OFF "Confirm email" in Supabase Dashboard -> Authentication -> Providers -> Email (or add SUPABASE_SERVICE_ROLE_KEY in .env). You can also use "Try Customer Demo" / "Try Admin Demo" immediately.`,
    };
  }
  if (lower.includes('email not confirmed')) {
    return {
      status: 401,
      message:
        'Email not confirmed in Supabase. Check your inbox or turn off "Confirm email" in Supabase Dashboard -> Authentication -> Providers -> Email.',
    };
  }
  if (lower.includes('already')) {
    return { status: 409, message: rawMessage };
  }
  return { status: 400, message: rawMessage };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const localUploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  if (!fs.existsSync(localUploadsDir)) {
    fs.mkdirSync(localUploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(localUploadsDir));

  // Ensure local demo/fallback store is always initialized
  readDb();

  // --- SYSTEM HEALTH ---
  app.get('/api/health', async (_req: Request, res: Response) => {
    const supabaseActive = isSupabaseConfigured();
    if (!supabaseActive) {
      res.json({
        ok: true,
        mode: 'local',
        adminConfigured: false,
      });
      return;
    }

    const anon = createAnonSupabaseClient();
    const tables = ['profiles', 'food_items', 'charities', 'donations', 'notifications'] as const;
    const checks = await Promise.all(
      tables.map(async (tbl) => {
        const { error } = await anon.from(tbl).select('id').limit(1);
        return { table: tbl, missing: error?.code === 'PGRST205' };
      })
    );
    const missingTables = checks.filter((c) => c.missing).map((c) => c.table);

    res.json({
      ok: true,
      mode: 'supabase',
      adminConfigured: isSupabaseAdminConfigured(),
      missingTables,
    });
  });

  // --- AUTH ROUTES ---
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const { email, password, fullName } = req.body || {};
    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'Full name, email, and password are required.' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanName = String(fullName).trim();

    if (isSupabaseConfigured()) {
      try {
        const anon = createAnonSupabaseClient();
        if (isSupabaseAdminConfigured()) {
          const admin = createAdminSupabaseClient();
          const { error: createErr } = await admin.auth.admin.createUser({
            email: normalizedEmail,
            password: String(password),
            email_confirm: true,
            user_metadata: { full_name: cleanName },
          });
          if (createErr) {
            const formatted = formatSupabaseAuthError(createErr.message, (createErr as { status?: number }).status);
            if (formatted.status === 429 && formatted.retryAfterSeconds) {
              res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
            }
            res.status(formatted.status).json({
              error: formatted.message,
              retryAfterSeconds: formatted.retryAfterSeconds,
            });
            return;
          }
          const { data: signedIn, error: signInErr } = await runAuthWithBurstBackoff(() =>
            anon.auth.signInWithPassword({
              email: normalizedEmail,
              password: String(password),
            })
          );
          if (signInErr || !signedIn.session || !signedIn.user) {
            const formatted = formatSupabaseAuthError(
              signInErr?.message || 'Unable to sign in newly registered user.',
              (signInErr as { status?: number } | null)?.status
            );
            if (formatted.status === 429 && formatted.retryAfterSeconds) {
              res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
            }
            res.status(formatted.status).json({
              error: formatted.message,
              retryAfterSeconds: formatted.retryAfterSeconds,
            });
            return;
          }
          const profile = await fetchOrProvisionSupabaseProfile(
            signedIn.user.id,
            normalizedEmail,
            cleanName,
            signedIn.session.access_token
          );
          await writeSupabaseAuditLog(
            { id: profile.id, email: profile.email },
            'USER_REGISTERED',
            'user',
            `New household account created for ${normalizedEmail}`,
            profile.id
          );
          res.status(201).json({
            token: signedIn.session.access_token,
            refreshToken: signedIn.session.refresh_token,
            user: profile,
          });
          return;
        }

        const activeSignupCooldown =
          getRemainingCooldownSeconds(`signup:${normalizedEmail}`) ||
          getRemainingCooldownSeconds('signup:__global_email__');
        if (activeSignupCooldown > 0) {
          res.setHeader('Retry-After', String(activeSignupCooldown));
          res.status(429).json({
            error: `Supabase email signup cooldown active. Retry in ${activeSignupCooldown}s, or use "Try Customer Demo" / "Try Admin Demo" right away.`,
            retryAfterSeconds: activeSignupCooldown,
          });
          return;
        }

        const { data: signUpData, error: signUpErr } = await runAuthWithBurstBackoff(
          () =>
            anon.auth.signUp({
              email: normalizedEmail,
              password: String(password),
              options: { data: { full_name: cleanName } },
            }),
          false
        );
        if (signUpErr) {
          const formatted = formatSupabaseAuthError(signUpErr.message, (signUpErr as { status?: number }).status);
          if (formatted.status === 429 && formatted.retryAfterSeconds) {
            setAuthCooldownSeconds(`signup:${normalizedEmail}`, formatted.retryAfterSeconds);
            setAuthCooldownSeconds('signup:__global_email__', formatted.retryAfterSeconds);
            res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
          }
          res.status(formatted.status).json({
            error: formatted.message,
            retryAfterSeconds: formatted.retryAfterSeconds,
          });
          return;
        }
        if (!signUpData.session || !signUpData.user) {
          res.status(202).json({
            confirmationRequired: true,
            error: 'Account created. Please check your email to confirm before signing in.',
          });
          return;
        }
        const profile = await fetchOrProvisionSupabaseProfile(
          signUpData.user.id,
          normalizedEmail,
          cleanName,
          signUpData.session.access_token
        );
        res.status(201).json({
          token: signUpData.session.access_token,
          refreshToken: signUpData.session.refresh_token,
          user: profile,
        });
        return;
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
        return;
      }
    }

    const db = readDb();
    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const { hash, salt } = hashPassword(String(password));
    const firstName = cleanName.split(' ')[0] || 'Household';
    const newUser = {
      id: `usr_${crypto.randomBytes(6).toString('hex')}`,
      email: normalizedEmail,
      fullName: cleanName,
      role: 'customer' as const,
      preferredLanguage: 'en' as const,
      preferredCurrency: 'INR' as const,
      expiryAlertDays: 3,
      emailAlertsEnabled: true,
      shareAnonymousImpact: true,
      householdName: `${firstName}'s Kitchen`,
      householdSize: 2,
      dietaryPreference: 'Vegetarian' as const,
      defaultStorageLocation: 'Refrigerator' as const,
      weeklyWasteTargetKg: 0.5,
      bio: 'Zero-waste kitchen workspace.',
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
    };
    db.users.push(newUser);
    addNotification(db, {
      userId: newUser.id,
      title: 'Welcome to FoodWise',
      message: 'Your household pantry workspace is ready. Add items or scan a barcode to start.',
      type: 'system',
      targetTab: 'inventory',
    });
    addAuditLog(db, newUser, 'USER_REGISTERED', 'user', `New household account created for ${normalizedEmail}`, newUser.id);
    writeDb(db);

    const token = signToken(newUser);
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const normalizedEmail = String(email).trim().toLowerCase();

    if (isSupabaseConfigured()) {
      const isBuiltinDemoAdmin = normalizedEmail === 'admin@foodwise.org' && String(password) === 'admin123';
      const isBuiltinDemoCustomer = normalizedEmail === 'customer@foodwise.org' && String(password) === 'password123';

      // When service role key is not configured, built-in admin demo uses local seeded workspace so Admin Console works without RLS/service key errors
      if (isBuiltinDemoAdmin && !isSupabaseAdminConfigured()) {
        const db = readDb();
        const adminUser = db.users.find((u) => u.email.toLowerCase() === 'admin@foodwise.org');
        if (adminUser && verifyPassword(String(password), adminUser.passwordHash, adminUser.passwordSalt)) {
          const token = signToken(adminUser);
          res.json({ token, user: sanitizeUser(adminUser), authMode: 'demo-local' });
          return;
        }
      }

      try {
        const loginCooldown = getRemainingCooldownSeconds(`login:${normalizedEmail}`);
        if (loginCooldown > 0 && !isBuiltinDemoAdmin && !isBuiltinDemoCustomer) {
          res.setHeader('Retry-After', String(loginCooldown));
          res.status(429).json({
            error: `Too many login attempts for ${normalizedEmail}. Retry in ${loginCooldown}s.`,
            retryAfterSeconds: loginCooldown,
          });
          return;
        }

        const anon = createAnonSupabaseClient();
        const { data, error } = await runAuthWithBurstBackoff(() =>
          anon.auth.signInWithPassword({
            email: normalizedEmail,
            password: String(password),
          })
        );
        if (error || !data.session || !data.user) {
          if (isBuiltinDemoAdmin || isBuiltinDemoCustomer) {
            const db = readDb();
            const demoUser = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
            if (demoUser && verifyPassword(String(password), demoUser.passwordHash, demoUser.passwordSalt)) {
              const token = signToken(demoUser);
              res.json({ token, user: sanitizeUser(demoUser), authMode: 'demo-local' });
              return;
            }
          }
          const formatted = formatSupabaseAuthError(
            error?.message || 'Invalid email or password.',
            (error as { status?: number } | null)?.status
          );
          if (formatted.status === 429 && formatted.retryAfterSeconds) {
            setAuthCooldownSeconds(`login:${normalizedEmail}`, formatted.retryAfterSeconds);
            res.setHeader('Retry-After', String(formatted.retryAfterSeconds));
          }
          res.status(formatted.status === 400 ? 401 : formatted.status).json({
            error: formatted.message,
            retryAfterSeconds: formatted.retryAfterSeconds,
          });
          return;
        }
        const profile = await fetchOrProvisionSupabaseProfile(
          data.user.id,
          normalizedEmail,
          String(data.user.user_metadata?.full_name || normalizedEmail.split('@')[0]),
          data.session.access_token
        );
        res.json({
          token: data.session.access_token,
          refreshToken: data.session.refresh_token,
          user: profile,
        });
        return;
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed.' });
        return;
      }
    }

    const db = readDb();
    const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user || !verifyPassword(String(password), user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signToken(user);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/demo', async (req: Request, res: Response) => {
    const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'customer';
    const targetEmail = role === 'admin' ? 'admin@foodwise.org' : 'customer@foodwise.org';
    const targetPassword = role === 'admin' ? 'admin123' : 'password123';
    const targetName = role === 'admin' ? 'Vikram Menon' : 'Ananya Rao';

    if (isSupabaseConfigured() && (role === 'customer' || isSupabaseAdminConfigured())) {
      try {
        const anon = createAnonSupabaseClient();
        let { data, error } = await anon.auth.signInWithPassword({
          email: targetEmail,
          password: targetPassword,
        });

        if ((error || !data.session) && isSupabaseAdminConfigured()) {
          const admin = createAdminSupabaseClient();
          await admin.auth.admin.createUser({
            email: targetEmail,
            password: targetPassword,
            email_confirm: true,
            user_metadata: { full_name: targetName },
          });
          const retry = await anon.auth.signInWithPassword({
            email: targetEmail,
            password: targetPassword,
          });
          data = retry.data;
          error = retry.error;
        }

        if (data?.session && data?.user) {
          if (isSupabaseAdminConfigured()) {
            const admin = createAdminSupabaseClient();
            await admin
              .from('profiles')
              .upsert(
                {
                  id: data.user.id,
                  email: targetEmail,
                  full_name: targetName,
                  role,
                  household_name: role === 'admin' ? 'FoodWise Operations Hub' : 'Rao Botanical Kitchen',
                  preferred_currency: 'INR',
                },
                { onConflict: 'id' }
              );
            if (role === 'customer') {
              await admin.rpc('seed_demo_household_data', { p_user_id: data.user.id });
            }
          }

          const profile = await fetchOrProvisionSupabaseProfile(
            data.user.id,
            targetEmail,
            targetName,
            data.session.access_token
          );
          res.json({
            token: data.session.access_token,
            refreshToken: data.session.refresh_token,
            user: profile,
          });
          return;
        }
      } catch {
        // Fall through to seeded local demo account if Supabase demo account is not provisioned yet
      }
    }

    const db = readDb();
    const user = db.users.find((u) => u.email === targetEmail);
    if (!user) {
      res.status(404).json({ error: 'Demo account unavailable.' });
      return;
    }
    const token = signToken(user);
    res.json({ token, user: sanitizeUser(user), authMode: 'demo-local' });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const user = await fetchOrProvisionSupabaseProfile(
        req.auth.userId,
        req.auth.email,
        req.auth.email.split('@')[0],
        req.auth.accessToken
      );
      res.json({ user });
      return;
    }

    const db = readDb();
    const user = db.users.find((u) => u.id === req.auth?.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  // --- IMAGE UPLOAD ROUTES (SUPABASE STORAGE + LOCAL FALLBACK) ---
  app.post('/api/upload/:bucket', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const bucketParam = req.params.bucket;
    if (bucketParam !== 'food-image' && bucketParam !== 'avatar') {
      res.status(400).json({ error: 'Unsupported upload target.' });
      return;
    }

    uploadMiddleware.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        res.status(400).json({
          error: uploadErr instanceof Error ? uploadErr.message : 'Invalid image upload.',
        });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Image file is required.' });
        return;
      }

      const ext = EXT_BY_MIME[file.mimetype] || 'jpg';
      const bucketName = bucketParam === 'avatar' ? 'avatars' : 'pantry-items';
      const fileName =
        bucketParam === 'avatar'
          ? `avatar-${Date.now()}.${ext}`
          : `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      const objectPath = `${req.auth!.userId}/${fileName}`;

      if (isSupabaseConfigured() && req.auth?.accessToken) {
        try {
          if (isSupabaseAdminConfigured()) {
            const admin = createAdminSupabaseClient();
            await admin.storage.createBucket(bucketName, { public: true }).catch(() => undefined);
          }

          const userClient = createUserSupabaseClient(req.auth.accessToken);
          const { error: storageErr } = await userClient.storage
            .from(bucketName)
            .upload(objectPath, file.buffer, {
              contentType: file.mimetype,
              upsert: true,
            });

          if (storageErr) {
            res.status(400).json({ error: storageErr.message });
            return;
          }

          const { data: pubData } = userClient.storage.from(bucketName).getPublicUrl(objectPath);
          const publicUrl = pubData.publicUrl;

          if (bucketParam === 'avatar') {
            await userClient
              .from('profiles')
              .update({ avatar_url: publicUrl })
              .eq('id', req.auth.userId);
          }

          res.json({ url: publicUrl, bucket: bucketName, path: objectPath });
          return;
        } catch (err) {
          res.status(500).json({ error: err instanceof Error ? err.message : 'Supabase Storage upload failed.' });
          return;
        }
      }

      // Local Disk Fallback for preview before Supabase keys are added
      try {
        const targetDir = path.join(localUploadsDir, bucketName, req.auth!.userId);
        fs.mkdirSync(targetDir, { recursive: true });
        const diskPath = path.join(targetDir, fileName);
        fs.writeFileSync(diskPath, file.buffer);
        const url = `/uploads/${bucketName}/${req.auth!.userId}/${fileName}`;
        if (bucketParam === 'avatar') {
          updateUserSettings(req.auth!.userId, { avatarUrl: url });
        }
        res.json({ url, bucket: bucketName, path: objectPath });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
      }
    });
  });

  // --- DASHBOARD METRICS ---
  app.get('/api/dashboard/metrics', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const [{ data: profile }, { data: rows, error }] = await Promise.all([
        userClient.from('profiles').select('expiry_alert_days').eq('id', req.auth.userId).maybeSingle(),
        userClient.from('food_items').select('*').eq('user_id', req.auth.userId),
      ]);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      const items = (rows || []).map((r) => mapFoodItemRow(r as Record<string, unknown>));
      res.json(computeMetricsFromItems(items, Number(profile?.expiry_alert_days ?? 3)));
      return;
    }

    const db = readDb();
    const user = db.users.find((u) => u.id === req.auth?.userId);
    const alertDays = user?.expiryAlertDays ?? 3;
    const metrics = computeDashboardMetrics(req.auth!.userId, alertDays);
    res.json(metrics);
  });

  // --- INVENTORY CRUD ---
  app.get('/api/inventory', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const includeHistory = req.query.includeHistory === 'true';

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      let query = userClient
        .from('food_items')
        .select('*')
        .eq('user_id', req.auth.userId)
        .order('expiry_date', { ascending: true });
      if (!includeHistory) {
        query = query.eq('status', 'active');
      }
      const { data, error } = await query;
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ items: (data || []).map((r) => mapFoodItemRow(r as Record<string, unknown>)) });
      return;
    }

    const db = readDb();
    const items = db.foodItems
      .filter((item) => item.userId === req.auth!.userId && (includeHistory || item.status === 'active'))
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    res.json({ items });
  });

  app.post('/api/inventory', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { name, category, quantity, unit, weightKg, estimatedValue, expiryDate, storageLocation, barcode, imageUrl } =
      req.body || {};
    if (!name || !String(name).trim()) {
      res.status(400).json({ error: 'Item name is required.' });
      return;
    }
    const cleanName = String(name).trim();
    const prelimEstimate = estimateShelfLife({ name: cleanName });
    const validCategory: FoodCategory = FOOD_CATEGORIES.includes(category)
      ? category
      : prelimEstimate.suggestedCategory || 'Pantry Staples';
    const validLocation: StorageLocation = ['Refrigerator', 'Freezer', 'Pantry', 'Countertop'].includes(storageLocation)
      ? storageLocation
      : prelimEstimate.suggestedLocation || 'Refrigerator';
    const resolvedExpiryDate =
      typeof expiryDate === 'string' && expiryDate.trim().length >= 10
        ? expiryDate.trim().slice(0, 10)
        : estimateShelfLife({
            name: cleanName,
            category: validCategory,
            storageLocation: validLocation,
          }).expiryDate;

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const insertRow: Record<string, unknown> = {
        user_id: req.auth.userId,
        name: cleanName,
        category: validCategory,
        quantity: Math.max(0.1, Number(quantity) || 1),
        unit: String(unit || 'pcs').trim(),
        weight_kg: Math.max(0.05, Number(weightKg) || 0.5),
        estimated_value: Math.max(0, Number(estimatedValue) || 0),
        expiry_date: resolvedExpiryDate,
        storage_location: validLocation,
        barcode: barcode ? String(barcode).trim() : null,
        status: 'active',
      };
      if (imageUrl) {
        insertRow.image_url = String(imageUrl).trim();
      }

      let { data: created, error } = await userClient
        .from('food_items')
        .insert(insertRow)
        .select('*')
        .single();

      if (error?.code === 'PGRST204' && 'image_url' in insertRow) {
        delete insertRow.image_url;
        const retry = await userClient.from('food_items').insert(insertRow).select('*').single();
        created = retry.data;
        error = retry.error;
      }

      if (error || !created) {
        res.status(400).json({ error: error?.message || 'Unable to create food item.' });
        return;
      }
      const newItem = mapFoodItemRow(created as Record<string, unknown>);
      const { data: profile } = await userClient
        .from('profiles')
        .select('expiry_alert_days')
        .eq('id', req.auth.userId)
        .maybeSingle();
      const alertDays = Number(profile?.expiry_alert_days ?? 3);
      const daysLeft = getDaysRemainingFromDateStr(newItem.expiryDate);

      if (daysLeft === 0) {
        await userClient.from('notifications').insert({
          user_id: req.auth.userId,
          title: `Expires Today: ${newItem.name}`,
          message: `${newItem.name} (${newItem.quantity} ${newItem.unit}) expires today. Rescue it soon!`,
          type: 'expiry_today',
          target_tab: 'recipes',
        });
      } else if (daysLeft > 0 && daysLeft <= alertDays) {
        await userClient.from('notifications').insert({
          user_id: req.auth.userId,
          title: `Expiring in ${daysLeft}d: ${newItem.name}`,
          message: `Added ${newItem.name} within your ${alertDays}-day alert window.`,
          type: 'expiry_soon',
          target_tab: 'calendar',
        });
      }

      res.status(201).json({ item: newItem });
      return;
    }

    const db = readDb();
    const now = new Date().toISOString();
    const newItem: FoodItem = {
      id: `item_${crypto.randomBytes(6).toString('hex')}`,
      userId: req.auth!.userId,
      name: cleanName,
      category: validCategory,
      quantity: Math.max(0.1, Number(quantity) || 1),
      unit: String(unit || 'pcs').trim(),
      weightKg: Math.max(0.05, Number(weightKg) || 0.5),
      estimatedValue: Math.max(0, Number(estimatedValue) || 4.0),
      expiryDate: resolvedExpiryDate,
      storageLocation: validLocation,
      barcode: barcode ? String(barcode).trim() : undefined,
      imageUrl: imageUrl ? String(imageUrl).trim() : undefined,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    db.foodItems.unshift(newItem);
    const owner = db.users.find((u) => u.id === req.auth!.userId);
    const alertDays = owner?.expiryAlertDays ?? 3;
    const daysLeft = getDaysRemaining(newItem.expiryDate);
    if (daysLeft === 0) {
      addNotification(db, {
        userId: req.auth!.userId,
        title: `Expires Today: ${newItem.name}`,
        message: `${newItem.name} (${newItem.quantity} ${newItem.unit}) expires today. Rescue it soon!`,
        type: 'expiry_today',
        targetTab: 'recipes',
      });
    } else if (daysLeft > 0 && daysLeft <= alertDays) {
      addNotification(db, {
        userId: req.auth!.userId,
        title: `Expiring in ${daysLeft}d: ${newItem.name}`,
        message: `Added ${newItem.name} within your ${alertDays}-day alert window.`,
        type: 'expiry_soon',
        targetTab: 'calendar',
      });
    }
    writeDb(db);
    res.status(201).json({ item: newItem });
  });

  app.put('/api/inventory/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { name, category, quantity, unit, weightKg, estimatedValue, expiryDate, storageLocation, barcode, imageUrl } =
      req.body || {};

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof name === 'string' && name.trim()) updates.name = name.trim();
      if (FOOD_CATEGORIES.includes(category)) updates.category = category;
      if (quantity !== undefined) updates.quantity = Math.max(0.1, Number(quantity) || 1);
      if (typeof unit === 'string' && unit.trim()) updates.unit = unit.trim();
      if (weightKg !== undefined) updates.weight_kg = Math.max(0.05, Number(weightKg) || 0.5);
      if (estimatedValue !== undefined) updates.estimated_value = Math.max(0, Number(estimatedValue) || 0);
      if (typeof expiryDate === 'string' && expiryDate.length >= 10) updates.expiry_date = expiryDate.slice(0, 10);
      if (['Refrigerator', 'Freezer', 'Pantry', 'Countertop'].includes(storageLocation)) {
        updates.storage_location = storageLocation;
      }
      if (barcode !== undefined) updates.barcode = barcode ? String(barcode).trim() : null;
      if (imageUrl !== undefined && imageUrl !== '') updates.image_url = String(imageUrl).trim();

      let { data: updated, error } = await userClient
        .from('food_items')
        .update(updates)
        .eq('id', req.params.id)
        .eq('user_id', req.auth.userId)
        .select('*')
        .maybeSingle();

      if (error?.code === 'PGRST204' && 'image_url' in updates) {
        delete updates.image_url;
        const retry = await userClient
          .from('food_items')
          .update(updates)
          .eq('id', req.params.id)
          .eq('user_id', req.auth.userId)
          .select('*')
          .maybeSingle();
        updated = retry.data;
        error = retry.error;
      }

      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Food item not found.' });
        return;
      }
      res.json({ item: mapFoodItemRow(updated as Record<string, unknown>) });
      return;
    }

    const db = readDb();
    const item = db.foodItems.find((i) => i.id === req.params.id && i.userId === req.auth!.userId);
    if (!item) {
      res.status(404).json({ error: 'Food item not found.' });
      return;
    }
    if (typeof name === 'string' && name.trim()) item.name = name.trim();
    if (FOOD_CATEGORIES.includes(category)) item.category = category;
    if (quantity !== undefined) item.quantity = Math.max(0.1, Number(quantity) || 1);
    if (typeof unit === 'string' && unit.trim()) item.unit = unit.trim();
    if (weightKg !== undefined) item.weightKg = Math.max(0.05, Number(weightKg) || 0.5);
    if (estimatedValue !== undefined) item.estimatedValue = Math.max(0, Number(estimatedValue) || 0);
    if (typeof expiryDate === 'string' && expiryDate.length >= 10) item.expiryDate = expiryDate.slice(0, 10);
    if (['Refrigerator', 'Freezer', 'Pantry', 'Countertop'].includes(storageLocation)) item.storageLocation = storageLocation;
    if (barcode !== undefined) item.barcode = barcode ? String(barcode).trim() : undefined;
    if (imageUrl !== undefined) item.imageUrl = imageUrl ? String(imageUrl).trim() : undefined;
    item.updatedAt = new Date().toISOString();

    writeDb(db);
    res.json({ item });
  });

  app.post('/api/inventory/:id/action', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const action = req.body?.action;
    if (!['consume', 'waste'].includes(action)) {
      res.status(400).json({ error: 'Action must be consume or waste.' });
      return;
    }

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const now = new Date().toISOString();
      const { data: updated, error } = await userClient
        .from('food_items')
        .update({
          status: action === 'consume' ? 'consumed' : 'wasted',
          resolved_at: now,
          updated_at: now,
        })
        .eq('id', req.params.id)
        .eq('user_id', req.auth.userId)
        .select('*')
        .maybeSingle();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Food item not found.' });
        return;
      }
      res.json({ item: mapFoodItemRow(updated as Record<string, unknown>) });
      return;
    }

    const db = readDb();
    const item = db.foodItems.find((i) => i.id === req.params.id && i.userId === req.auth!.userId);
    if (!item) {
      res.status(404).json({ error: 'Food item not found.' });
      return;
    }
    item.status = action === 'consume' ? 'consumed' : 'wasted';
    item.resolvedAt = new Date().toISOString();
    item.updatedAt = item.resolvedAt;
    writeDb(db);
    res.json({ item });
  });

  app.delete('/api/inventory/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data: deleted, error } = await userClient
        .from('food_items')
        .delete()
        .eq('id', req.params.id)
        .eq('user_id', req.auth.userId)
        .select('id');
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (!deleted || deleted.length === 0) {
        res.status(404).json({ error: 'Food item not found.' });
        return;
      }
      res.json({ deleted: true });
      return;
    }

    const db = readDb();
    const index = db.foodItems.findIndex((i) => i.id === req.params.id && i.userId === req.auth!.userId);
    if (index === -1) {
      res.status(404).json({ error: 'Food item not found.' });
      return;
    }
    db.foodItems.splice(index, 1);
    writeDb(db);
    res.json({ deleted: true });
  });

  // --- BARCODE LOOKUP (OPEN FOOD FACTS + LOCAL FALLBACK) ---
  function parseProductWeightKg(quantityText?: string, qtyNum?: number | string, qtyUnit?: string): number {
    const numVal = Number(qtyNum);
    const unitLower = String(qtyUnit || '').trim().toLowerCase();
    if (Number.isFinite(numVal) && numVal > 0 && unitLower) {
      if (unitLower === 'kg' || unitLower === 'l' || unitLower === 'lt' || unitLower === 'liter' || unitLower === 'litre') {
        return Number(Math.max(0.05, Math.min(25, numVal)).toFixed(2));
      }
      if (unitLower === 'g' || unitLower === 'gr' || unitLower === 'gm' || unitLower === 'ml') {
        return Number(Math.max(0.05, Math.min(25, numVal / 1000)).toFixed(2));
      }
    }
    if (quantityText) {
      const m = quantityText.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(kg|g|gm|ml|l|lt|oz|lb)\b/);
      if (m) {
        const val = parseFloat(m[1].replace(',', '.'));
        const u = m[2];
        if (Number.isFinite(val) && val > 0) {
          if (u === 'kg' || u === 'l' || u === 'lt') return Number(Math.max(0.05, val).toFixed(2));
          if (u === 'g' || u === 'gm' || u === 'ml') return Number(Math.max(0.05, val / 1000).toFixed(2));
          if (u === 'oz') return Number(Math.max(0.05, val * 0.02835).toFixed(2));
          if (u === 'lb') return Number(Math.max(0.05, val * 0.4536).toFixed(2));
        }
      }
    }
    return 0.5;
  }

  function estimateValueUsdForProduct(category: FoodCategory, weightKg: number): number {
    const perKgUsd: Record<FoodCategory, number> = {
      Dairy: 3.5,
      Vegetables: 2.2,
      Fruits: 2.8,
      Bakery: 4.0,
      Proteins: 6.5,
      Beverages: 2.0,
      Grains: 1.6,
      'Pantry Staples': 2.5,
      Condiments: 5.0,
      Frozen: 4.5,
      Snacks: 4.8,
    };
    return Number(Math.max(0.6, (perKgUsd[category] || 3.0) * weightKg).toFixed(2));
  }

  app.get('/api/barcode/:code', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const code = String(req.params.code || '').replace(/[^0-9]/g, '');
    if (!code || code.length < 6) {
      res.status(400).json({ error: 'Invalid barcode format.' });
      return;
    }

    const fallback = getCatalogBarcodeFallback(code);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const response = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,quantity,product_quantity,product_quantity_unit,categories_tags,image_front_small_url,image_front_url`,
        {
          signal: controller.signal,
          headers: { 'User-Agent': 'FoodWise/1.0' },
        }
      );
      clearTimeout(timeout);
      if (response.ok) {
        const data = (await response.json()) as {
          status?: number;
          product?: {
            product_name?: string;
            brands?: string;
            quantity?: string;
            product_quantity?: number | string;
            product_quantity_unit?: string;
            categories_tags?: string[];
            image_front_small_url?: string;
            image_front_url?: string;
          };
        };
        if (data.status === 1 && data.product?.product_name) {
          const brandPrefix = data.product.brands ? `${data.product.brands.split(',')[0].trim()} ` : '';
          const fullName = `${brandPrefix}${data.product.product_name}`.trim();
          const detectedCategory = mapOpenFoodFactsCategory(data.product.categories_tags);
          const weightKg = parseProductWeightKg(
            data.product.quantity,
            data.product.product_quantity,
            data.product.product_quantity_unit
          );
          const est = estimateShelfLife({ name: fullName, category: detectedCategory });
          res.json({
            found: true,
            source: 'openfoodfacts',
            barcode: code,
            name: fullName,
            category: detectedCategory,
            unit: data.product.quantity || 'pack',
            weightKg,
            estimatedValueUsd: estimateValueUsdForProduct(detectedCategory, weightKg),
            imageUrl: data.product.image_front_small_url || data.product.image_front_url || undefined,
            suggestedLocation: est.suggestedLocation || 'Pantry',
            estimatedShelfLifeDays: est.daysAhead,
            estimatedExpiryDate: est.expiryDate,
            expiryReason: est.reason,
          });
          return;
        }
      }
    } catch {
      // Fallback below
    }

    if (fallback) {
      const est = estimateShelfLife({ name: fallback.name, category: fallback.category });
      res.json({
        found: true,
        source: 'catalog',
        barcode: code,
        ...fallback,
        estimatedValueUsd: fallback.estimatedValueUsd ?? estimateValueUsdForProduct(fallback.category, fallback.weightKg),
        suggestedLocation: est.suggestedLocation || 'Pantry',
        estimatedShelfLifeDays: est.daysAhead,
        estimatedExpiryDate: est.expiryDate,
        expiryReason: est.reason,
      });
      return;
    }

    res.json({ found: false, barcode: code });
  });

  // --- AI RECIPE SUGGESTIONS ---
  app.post('/api/recipes/suggest', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const focusIds: string[] = Array.isArray(req.body?.itemIds) ? req.body.itemIds : [];
    const dietary = typeof req.body?.dietary === 'string' ? req.body.dietary : 'Balanced';

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const [{ data: profile }, { data: rows }] = await Promise.all([
        userClient.from('profiles').select('preferred_language').eq('id', req.auth.userId).maybeSingle(),
        userClient
          .from('food_items')
          .select('*')
          .eq('user_id', req.auth.userId)
          .eq('status', 'active')
          .order('expiry_date', { ascending: true }),
      ]);
      const language = (['en', 'kn', 'hi'].includes(String(profile?.preferred_language))
        ? profile?.preferred_language
        : 'en') as 'en' | 'kn' | 'hi';

      const activeItems = (rows || [])
        .map((r) => mapFoodItemRow(r as Record<string, unknown>))
        .filter((i) => getDaysRemainingFromDateStr(i.expiryDate) >= 0);

      const prioritized =
        focusIds.length > 0
          ? activeItems.filter((i) => focusIds.includes(i.id))
          : activeItems.filter((i) => getDaysRemainingFromDateStr(i.expiryDate) <= 4);
      const expiringSeed = prioritized.length > 0 ? prioritized : activeItems.slice(0, 4);
      const result = await generateZeroWasteRecipes(expiringSeed, activeItems, dietary, language);
      res.json(result);
      return;
    }

    const db = readDb();
    const user = db.users.find((u) => u.id === req.auth!.userId);
    const language = user?.preferredLanguage || 'en';

    const activeItems = db.foodItems
      .filter((i) => i.userId === req.auth!.userId && i.status === 'active' && getDaysRemaining(i.expiryDate) >= 0)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

    const prioritized =
      focusIds.length > 0
        ? activeItems.filter((i) => focusIds.includes(i.id))
        : activeItems.filter((i) => getDaysRemaining(i.expiryDate) <= 4);

    const expiringSeed = prioritized.length > 0 ? prioritized : activeItems.slice(0, 4);
    const result = await generateZeroWasteRecipes(expiringSeed, activeItems, dietary, language);
    res.json(result);
  });

  // --- CHARITIES & DONATIONS ---
  app.get('/api/charities', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      if (req.auth.role === 'admin' && isSupabaseAdminConfigured()) {
        const admin = createAdminSupabaseClient();
        const { data, error } = await admin.from('charities').select('*').order('created_at', { ascending: false });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ charities: (data || []).map((r) => mapCharityRow(r as Record<string, unknown>)) });
        return;
      }

      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data, error } = await userClient
        .from('charities')
        .select('*')
        .eq('status', 'approved')
        .order('distance_km', { ascending: true });
      if (error) {
        if (error.code === 'PGRST205') {
          const fallbackCharities = readDb().charities.filter((c) => c.status === 'approved');
          res.json({
            charities: fallbackCharities,
            setupRequired: 'Run database/migrations/003_complete_foodwise_donations_and_storage.sql in Supabase SQL Editor.',
          });
          return;
        }
        res.status(500).json({ error: error.message });
        return;
      }
      const mapped = (data || []).map((r) => mapCharityRow(r as Record<string, unknown>));
      res.json({ charities: mapped.length > 0 ? mapped : readDb().charities.filter((c) => c.status === 'approved') });
      return;
    }

    const db = readDb();
    const charities =
      req.auth?.role === 'admin'
        ? db.charities
        : db.charities.filter((c) => c.status === 'approved');
    res.json({ charities });
  });

  app.get('/api/charities/suggestions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const minDaysRaw = Number(req.query.minDays);
    const minDays = Number.isFinite(minDaysRaw) && minDaysRaw >= 0 ? minDaysRaw : DONATION_SUGGESTION_MIN_DAYS;
    const targetItemId = typeof req.query.itemId === 'string' ? req.query.itemId.trim() : '';
    const latRaw = Number(req.query.lat);
    const lngRaw = Number(req.query.lng);
    const userCoords =
      Number.isFinite(latRaw) && Number.isFinite(lngRaw) ? { lat: latRaw, lng: lngRaw } : null;

    let activeItems: FoodItem[] = [];
    let approvedCharities: Charity[] = [];

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const [{ data: itemRows, error: itemErr }, { data: charityRows, error: charityErr }] = await Promise.all([
        userClient
          .from('food_items')
          .select('*')
          .eq('user_id', req.auth.userId)
          .eq('status', 'active')
          .order('expiry_date', { ascending: true }),
        userClient
          .from('charities')
          .select('*')
          .eq('status', 'approved')
          .order('distance_km', { ascending: true }),
      ]);

      if (itemErr) {
        res.status(500).json({ error: itemErr.message });
        return;
      }

      activeItems = (itemRows || []).map((r) => mapFoodItemRow(r as Record<string, unknown>));
      if (!charityErr && charityRows && charityRows.length > 0) {
        approvedCharities = charityRows.map((r) => mapCharityRow(r as Record<string, unknown>));
      } else {
        approvedCharities = readDb().charities.filter((c) => c.status === 'approved');
      }
    } else {
      const db = readDb();
      activeItems = db.foodItems.filter((i) => i.userId === req.auth!.userId && i.status === 'active');
      approvedCharities = db.charities.filter((c) => c.status === 'approved');
    }

    if (targetItemId) {
      activeItems = activeItems.filter((i) => i.id === targetItemId);
    }

    const suggestions = getSurplusDonationSuggestions(activeItems, approvedCharities, minDays, userCoords);
    res.json({ minDays, suggestions });
  });

  app.post('/api/charities/apply', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { name, neighborhood, address, acceptedCategories, operatingHours, contactPhone, contactEmail, description } =
      req.body || {};
    if (!name || !address || !contactEmail) {
      res.status(400).json({ error: 'Organization name, address, and contact email are required.' });
      return;
    }
    const categories = Array.isArray(acceptedCategories)
      ? acceptedCategories.filter((c: FoodCategory) => FOOD_CATEGORIES.includes(c))
      : ['Vegetables', 'Fruits', 'Pantry Staples'];
    const cleanCategories = categories.length > 0 ? categories : ['Pantry Staples'];

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data: created, error } = await userClient
        .from('charities')
        .insert({
          name: String(name).trim(),
          neighborhood: String(neighborhood || 'Central District').trim(),
          address: String(address).trim(),
          latitude: 12.9716 + (Math.random() - 0.5) * 0.04,
          longitude: 77.5946 + (Math.random() - 0.5) * 0.04,
          distance_km: Number((1.5 + Math.random() * 5).toFixed(1)),
          accepted_categories: cleanCategories,
          operating_hours: String(operatingHours || 'Mon–Sat 09:00 AM – 06:00 PM').trim(),
          contact_phone: String(contactPhone || '+91 80 4300 4400').trim(),
          contact_email: String(contactEmail).trim(),
          description: String(description || 'Community surplus food distribution partner.').trim(),
          status: 'pending',
        })
        .select('*')
        .single();
      if (error || !created) {
        res.status(400).json({ error: error?.message || 'Unable to submit charity application.' });
        return;
      }
      const charity = mapCharityRow(created as Record<string, unknown>);
      await writeSupabaseAuditLog(
        { id: req.auth.userId, email: req.auth.email },
        'CHARITY_APPLIED',
        'charity',
        `New charity partner application submitted: ${charity.name}`,
        charity.id
      );
      res.status(201).json({ charity });
      return;
    }

    const db = readDb();
    const newCharity: Charity = {
      id: `chr_${crypto.randomBytes(6).toString('hex')}`,
      name: String(name).trim(),
      neighborhood: String(neighborhood || 'Central District').trim(),
      address: String(address).trim(),
      latitude: 12.9716 + (Math.random() - 0.5) * 0.04,
      longitude: 77.5946 + (Math.random() - 0.5) * 0.04,
      distanceKm: Number((1.5 + Math.random() * 5).toFixed(1)),
      acceptedCategories: cleanCategories,
      operatingHours: String(operatingHours || 'Mon–Sat 09:00 AM – 06:00 PM').trim(),
      contactPhone: String(contactPhone || '+91 80 4300 4400').trim(),
      contactEmail: String(contactEmail).trim(),
      description: String(description || 'Community surplus food distribution partner.').trim(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    db.charities.unshift(newCharity);
    addAuditLog(
      db,
      { id: req.auth!.userId, email: req.auth!.email },
      'CHARITY_APPLIED',
      'charity',
      `New charity partner application submitted: ${newCharity.name}`,
      newCharity.id
    );
    writeDb(db);
    res.status(201).json({ charity: newCharity });
  });

  function hydrateDonationOutreach(list: Donation[]): Donation[] {
    const db = readDb();
    const map = db.outreachLogsByDonationId || {};
    return list.map((don) => {
      const meta = map[don.id];
      if (!meta && !don.outreachLog) return don;
      return {
        ...don,
        aiHandled: don.aiHandled ?? meta?.aiHandled,
        aiSummary: don.aiSummary ?? meta?.aiSummary,
        outreachLog: don.outreachLog ?? meta?.outreachLog,
      };
    });
  }

  app.get('/api/donations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      if (req.auth.role === 'admin' && isSupabaseAdminConfigured()) {
        const admin = createAdminSupabaseClient();
        const { data, error } = await admin.from('donations').select('*').order('created_at', { ascending: false });
        if (error) {
          res.status(500).json({ error: error.message });
          return;
        }
        res.json({ donations: hydrateDonationOutreach((data || []).map((r) => mapDonationRow(r as Record<string, unknown>))) });
        return;
      }

      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data, error } = await userClient
        .from('donations')
        .select('*')
        .eq('user_id', req.auth.userId)
        .order('created_at', { ascending: false });
      if (error) {
        if (error.code === 'PGRST205') {
          const fallbackDonations = readDb().donations.filter((d) => d.userId === req.auth!.userId);
          res.json({
            donations: hydrateDonationOutreach(fallbackDonations),
            setupRequired: 'Run database/migrations/003_complete_foodwise_donations_and_storage.sql in Supabase SQL Editor.',
          });
          return;
        }
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ donations: hydrateDonationOutreach((data || []).map((r) => mapDonationRow(r as Record<string, unknown>))) });
      return;
    }

    const db = readDb();
    const donations =
      req.auth?.role === 'admin'
        ? db.donations
        : db.donations.filter((d) => d.userId === req.auth!.userId);
    res.json({ donations: hydrateDonationOutreach(donations) });
  });

  app.post('/api/donations/ai-dispatch', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { itemId, charityId: preferredCharityId, pickupWindow, notes, lat, lng } = req.body || {};
    if (!itemId) {
      res.status(400).json({ error: 'Food item is required for AI charity outreach.' });
      return;
    }

    const cleanWindow = String(pickupWindow || 'Today, 05:00 PM – 07:00 PM').trim();
    const cleanNotes = notes ? String(notes).trim() : '';
    const userCoords =
      Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
        ? { lat: Number(lat), lng: Number(lng) }
        : null;

    let item: FoodItem | null = null;
    let donorName = req.auth!.email;
    let approvedCharities: Charity[] = [];
    const usingSupabase = Boolean(isSupabaseConfigured() && req.auth?.accessToken);

    if (usingSupabase) {
      const userClient = createUserSupabaseClient(req.auth!.accessToken!);
      const [{ data: itemRow }, { data: charityRows, error: charityErr }, { data: profileRow }] = await Promise.all([
        userClient
          .from('food_items')
          .select('*')
          .eq('id', itemId)
          .eq('user_id', req.auth!.userId)
          .eq('status', 'active')
          .maybeSingle(),
        userClient.from('charities').select('*').eq('status', 'approved').order('distance_km', { ascending: true }),
        userClient.from('profiles').select('full_name').eq('id', req.auth!.userId).maybeSingle(),
      ]);

      if (!itemRow) {
        res.status(404).json({ error: 'Active food item not found in your pantry.' });
        return;
      }
      item = mapFoodItemRow(itemRow as Record<string, unknown>);
      donorName = String(profileRow?.full_name || req.auth!.email);
      approvedCharities =
        !charityErr && charityRows && charityRows.length > 0
          ? charityRows.map((r) => mapCharityRow(r as Record<string, unknown>))
          : readDb().charities.filter((c) => c.status === 'approved');
    } else {
      const db = readDb();
      const foundItem = db.foodItems.find(
        (i) => i.id === itemId && i.userId === req.auth!.userId && i.status === 'active'
      );
      if (!foundItem) {
        res.status(404).json({ error: 'Active food item not found in your pantry.' });
        return;
      }
      item = foundItem;
      const user = db.users.find((u) => u.id === req.auth!.userId);
      donorName = user?.fullName || req.auth!.email;
      approvedCharities = db.charities.filter((c) => c.status === 'approved');
    }

    const daysLeft = usingSupabase
      ? getDaysRemainingFromDateStr(item.expiryDate)
      : getDaysRemaining(item.expiryDate);
    if (daysLeft < 0) {
      res.status(400).json({
        error: 'Food safety guard: Expired items cannot be donated to charities. Please discard safely.',
      });
      return;
    }

    if (approvedCharities.length === 0) {
      res.status(400).json({ error: 'No verified partner charities are currently available.' });
      return;
    }

    // Build sequential call queue: preferred charity first (if provided & approved), then ranked remaining one by one
    const rankedMatches = rankCharitiesForItem(item, approvedCharities, userCoords);
    const rankedCharities = rankedMatches.map((m) => m.charity);
    const preferred = preferredCharityId
      ? approvedCharities.find((c) => c.id === preferredCharityId)
      : undefined;
    const orderedQueue: Charity[] = preferred
      ? [preferred, ...rankedCharities.filter((c) => c.id !== preferred.id)]
      : rankedCharities;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const sendEvent = (event: string, payload: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      sendEvent('queue', {
        itemName: item.name,
        category: item.category,
        total: orderedQueue.length,
        queue: orderedQueue.map((c, idx) => ({
          step: idx + 1,
          charityId: c.id,
          charityName: c.name,
          neighborhood: c.neighborhood,
          contactPhone: c.contactPhone,
          contactEmail: c.contactEmail,
          distanceKm: getCharityDistanceKm(c, userCoords),
          acceptsCategory: c.acceptedCategories.includes(item!.category),
          operatingHours: c.operatingHours,
        })),
      });

      const outreachLog: DonationOutreachAttempt[] = [];
      let acceptedCharity: Charity | null = null;
      let confirmedWindow = cleanWindow;
      let acceptedDecisionReason = '';

      for (let i = 0; i < orderedQueue.length; i++) {
        if (closed) break;
        const targetCharity = orderedQueue[i];
        const distKm = getCharityDistanceKm(targetCharity, userCoords);

        sendEvent('calling', {
          step: i + 1,
          total: orderedQueue.length,
          charityId: targetCharity.id,
          charityName: targetCharity.name,
          contactPhone: targetCharity.contactPhone,
          contactEmail: targetCharity.contactEmail,
          distanceKm: distKm,
        });

        const evaluation = await evaluateCharityContactCall({
          item,
          charity: targetCharity,
          distanceKm: distKm,
          pickupWindow: cleanWindow,
          notes: cleanNotes,
          donorName,
          stepNumber: i + 1,
          totalQueue: orderedQueue.length,
          previousAttempts: outreachLog,
        });

        const attempt: DonationOutreachAttempt = {
          step: i + 1,
          charityId: targetCharity.id,
          charityName: targetCharity.name,
          contactPhone: targetCharity.contactPhone,
          contactEmail: targetCharity.contactEmail,
          neighborhood: targetCharity.neighborhood,
          distanceKm: distKm,
          acceptedCategoryMatch: targetCharity.acceptedCategories.includes(item.category),
          outcome: evaluation.outcome,
          aiPitch: evaluation.aiPitch,
          charityResponse: evaluation.charityResponse,
          aiDecisionReason: evaluation.aiDecisionReason,
          attemptedAt: new Date().toISOString(),
        };
        outreachLog.push(attempt);

        sendEvent('attempt', {
          step: i + 1,
          total: orderedQueue.length,
          attempt,
        });

        if (evaluation.outcome === 'accepted') {
          acceptedCharity = targetCharity;
          confirmedWindow = evaluation.confirmedPickupWindow || cleanWindow;
          acceptedDecisionReason = evaluation.aiDecisionReason;
          break;
        }

        if (i < orderedQueue.length - 1 && !closed) {
          sendEvent('next', {
            fromCharity: targetCharity.name,
            nextStep: i + 2,
            nextCharity: orderedQueue[i + 1].name,
            nextPhone: orderedQueue[i + 1].contactPhone,
          });
          await new Promise((resolve) => setTimeout(resolve, 450));
        }
      }

      if (closed) {
        if (!res.writableEnded) res.end();
        return;
      }

      if (!acceptedCharity) {
        sendEvent('exhausted', {
          accepted: false,
          outreachLog,
          message: `AI contacted all ${orderedQueue.length} verified charities one by one, but none could confirm this pickup window yet. Try adjusting the pickup window or notes.`,
        });
        res.end();
        return;
      }

      const aiSummary = `AI contacted ${outreachLog.length} charity partner${outreachLog.length === 1 ? '' : 's'} sequentially; confirmed with ${acceptedCharity.name} (${acceptedCharity.contactPhone}). ${acceptedDecisionReason}`;
      const now = new Date().toISOString();
      const combinedNotes = cleanNotes
        ? `${cleanNotes} · [AI Dispatch] ${aiSummary}`
        : `[AI Dispatch] ${aiSummary}`;

      let savedDonation: Donation | null = null;
      let updatedItem: FoodItem = {
        ...item,
        status: 'donated',
        resolvedAt: now,
        updatedAt: now,
      };

      if (usingSupabase) {
        const userClient = createUserSupabaseClient(req.auth!.accessToken!);
        const { data: updatedItemRow, error: updErr } = await userClient
          .from('food_items')
          .update({ status: 'donated', resolved_at: now, updated_at: now })
          .eq('id', item.id)
          .eq('user_id', req.auth!.userId)
          .select('*')
          .single();
        if (updErr || !updatedItemRow) {
          throw new Error(updErr?.message || 'Unable to reserve pantry item for donation.');
        }
        updatedItem = mapFoodItemRow(updatedItemRow as Record<string, unknown>);

        const { data: donationRow, error: donErr } = await userClient
          .from('donations')
          .insert({
            user_id: req.auth!.userId,
            user_name: donorName,
            charity_id: acceptedCharity.id,
            charity_name: acceptedCharity.name,
            item_id: item.id,
            item_name: item.name,
            category: item.category,
            quantity_label: `${item.quantity} ${item.unit}`,
            weight_kg: item.weightKg,
            estimated_value: item.estimatedValue,
            expiry_date: item.expiryDate,
            pickup_window: confirmedWindow,
            notes: combinedNotes,
            status: 'accepted',
          })
          .select('*')
          .single();

        const db = readDb();
        db.outreachLogsByDonationId = db.outreachLogsByDonationId || {};

        if (donErr?.code === 'PGRST205') {
          savedDonation = {
            id: `don_${crypto.randomBytes(6).toString('hex')}`,
            userId: req.auth!.userId,
            userName: donorName,
            charityId: acceptedCharity.id,
            charityName: acceptedCharity.name,
            itemId: item.id,
            itemName: item.name,
            category: item.category,
            quantityLabel: `${item.quantity} ${item.unit}`,
            weightKg: item.weightKg,
            estimatedValue: item.estimatedValue,
            expiryDate: item.expiryDate,
            pickupWindow: confirmedWindow,
            notes: cleanNotes || undefined,
            status: 'accepted',
            aiHandled: true,
            aiSummary,
            outreachLog,
            createdAt: now,
            updatedAt: now,
          };
          db.donations.unshift(savedDonation);
          db.outreachLogsByDonationId[savedDonation.id] = {
            aiHandled: true,
            aiSummary,
            outreachLog,
          };
          writeDb(db);
        } else if (donErr || !donationRow) {
          throw new Error(donErr?.message || 'Unable to save AI-dispatched donation.');
        } else {
          savedDonation = {
            ...mapDonationRow(donationRow as Record<string, unknown>),
            aiHandled: true,
            aiSummary,
            outreachLog,
          };
          db.outreachLogsByDonationId[savedDonation.id] = {
            aiHandled: true,
            aiSummary,
            outreachLog,
          };
          writeDb(db);
        }

        await userClient.from('notifications').insert({
          user_id: req.auth!.userId,
          title: `AI Confirmed Pickup: ${item.name}`,
          message: `${acceptedCharity.name} (${acceptedCharity.contactPhone}) accepted your donation for ${confirmedWindow}.`,
          type: 'donation',
          target_tab: 'donations',
        });
        await writeSupabaseAuditLog(
          { id: req.auth!.userId, email: req.auth!.email },
          'AI_DONATION_DISPATCHED',
          'donation',
          `AI called ${outreachLog.length} charity contact(s) sequentially; ${acceptedCharity.name} accepted ${item.name}.`,
          savedDonation.id
        );
      } else {
        const db = readDb();
        const dbItem = db.foodItems.find(
          (i) => i.id === item!.id && i.userId === req.auth!.userId && i.status === 'active'
        );
        if (dbItem) {
          dbItem.status = 'donated';
          dbItem.resolvedAt = now;
          dbItem.updatedAt = now;
          updatedItem = dbItem;
        }
        savedDonation = {
          id: `don_${crypto.randomBytes(6).toString('hex')}`,
          userId: req.auth!.userId,
          userName: donorName,
          charityId: acceptedCharity.id,
          charityName: acceptedCharity.name,
          itemId: item.id,
          itemName: item.name,
          category: item.category,
          quantityLabel: `${item.quantity} ${item.unit}`,
          weightKg: item.weightKg,
          estimatedValue: item.estimatedValue,
          expiryDate: item.expiryDate,
          pickupWindow: confirmedWindow,
          notes: cleanNotes || undefined,
          status: 'accepted',
          aiHandled: true,
          aiSummary,
          outreachLog,
          createdAt: now,
          updatedAt: now,
        };
        db.donations.unshift(savedDonation);
        db.outreachLogsByDonationId = db.outreachLogsByDonationId || {};
        db.outreachLogsByDonationId[savedDonation.id] = {
          aiHandled: true,
          aiSummary,
          outreachLog,
        };
        addNotification(db, {
          userId: req.auth!.userId,
          title: `AI Confirmed Pickup: ${item.name}`,
          message: `${acceptedCharity.name} (${acceptedCharity.contactPhone}) accepted your donation for ${confirmedWindow}.`,
          type: 'donation',
          targetTab: 'donations',
        });
        addAuditLog(
          db,
          { id: req.auth!.userId, email: req.auth!.email },
          'AI_DONATION_DISPATCHED',
          'donation',
          `AI called ${outreachLog.length} charity contact(s) sequentially; ${acceptedCharity.name} accepted ${item.name}.`,
          savedDonation.id
        );
        writeDb(db);
      }

      sendEvent('completed', {
        accepted: true,
        donation: savedDonation,
        item: updatedItem,
        outreachLog,
        aiSummary,
      });
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to complete AI charity dispatch.';
      sendEvent('error', { error: message });
      if (!res.writableEnded) res.end();
    }
  });

  app.post('/api/donations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { itemId, charityId, pickupWindow, notes } = req.body || {};
    if (!itemId || !charityId) {
      res.status(400).json({ error: 'Food item and destination charity are required.' });
      return;
    }

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const [{ data: itemRow }, { data: charityRow, error: charityErr }, { data: profileRow }] = await Promise.all([
        userClient
          .from('food_items')
          .select('*')
          .eq('id', itemId)
          .eq('user_id', req.auth.userId)
          .eq('status', 'active')
          .maybeSingle(),
        userClient.from('charities').select('*').eq('id', charityId).eq('status', 'approved').maybeSingle(),
        userClient.from('profiles').select('full_name').eq('id', req.auth.userId).maybeSingle(),
      ]);

      if (!itemRow) {
        res.status(404).json({ error: 'Active food item not found in your pantry.' });
        return;
      }
      const item = mapFoodItemRow(itemRow as Record<string, unknown>);
      if (getDaysRemainingFromDateStr(item.expiryDate) < 0) {
        res.status(400).json({
          error: 'Food safety guard: Expired items cannot be donated to charities. Please discard safely.',
        });
        return;
      }

      const fallbackCharity =
        !charityRow || charityErr?.code === 'PGRST205'
          ? readDb().charities.find((c) => c.id === charityId && c.status === 'approved')
          : undefined;
      if (!charityRow && !fallbackCharity) {
        res.status(400).json({ error: 'Selected charity is not verified or unavailable.' });
        return;
      }
      const charity = charityRow
        ? mapCharityRow(charityRow as Record<string, unknown>)
        : fallbackCharity!;
      const now = new Date().toISOString();

      const { data: updatedItemRow, error: updErr } = await userClient
        .from('food_items')
        .update({ status: 'donated', resolved_at: now, updated_at: now })
        .eq('id', item.id)
        .eq('user_id', req.auth.userId)
        .select('*')
        .single();
      if (updErr || !updatedItemRow) {
        res.status(400).json({ error: updErr?.message || 'Unable to reserve pantry item for donation.' });
        return;
      }

      const { data: donationRow, error: donErr } = await userClient
        .from('donations')
        .insert({
          user_id: req.auth.userId,
          user_name: String(profileRow?.full_name || req.auth.email),
          charity_id: charity.id,
          charity_name: charity.name,
          item_id: item.id,
          item_name: item.name,
          category: item.category,
          quantity_label: `${item.quantity} ${item.unit}`,
          weight_kg: item.weightKg,
          estimated_value: item.estimatedValue,
          expiry_date: item.expiryDate,
          pickup_window: String(pickupWindow || 'Today, 05:00 PM – 07:00 PM').trim(),
          notes: notes ? String(notes).trim() : null,
          status: 'requested',
        })
        .select('*')
        .single();

      if (donErr?.code === 'PGRST205') {
        const db = readDb();
        const donation = {
          id: `don_${crypto.randomBytes(6).toString('hex')}`,
          userId: req.auth.userId,
          userName: String(profileRow?.full_name || req.auth.email),
          charityId: charity.id,
          charityName: charity.name,
          itemId: item.id,
          itemName: item.name,
          category: item.category,
          quantityLabel: `${item.quantity} ${item.unit}`,
          weightKg: item.weightKg,
          estimatedValue: item.estimatedValue,
          expiryDate: item.expiryDate,
          pickupWindow: String(pickupWindow || 'Today, 05:00 PM – 07:00 PM').trim(),
          notes: notes ? String(notes).trim() : undefined,
          status: 'requested' as DonationStatus,
          createdAt: now,
          updatedAt: now,
        };
        db.donations.unshift(donation);
        writeDb(db);
        await userClient.from('notifications').insert({
          user_id: req.auth.userId,
          title: `Donation Scheduled: ${item.name}`,
          message: `Pickup request sent to ${charity.name} (${donation.pickupWindow}).`,
          type: 'donation',
          target_tab: 'donations',
        });
        res.status(201).json({
          donation,
          item: mapFoodItemRow(updatedItemRow as Record<string, unknown>),
        });
        return;
      }

      if (donErr || !donationRow) {
        res.status(400).json({ error: donErr?.message || 'Unable to create donation record.' });
        return;
      }

      const donation = mapDonationRow(donationRow as Record<string, unknown>);
      await userClient.from('notifications').insert({
        user_id: req.auth.userId,
        title: `Donation Scheduled: ${item.name}`,
        message: `Pickup request sent to ${charity.name} (${donation.pickupWindow}).`,
        type: 'donation',
        target_tab: 'donations',
      });
      await writeSupabaseAuditLog(
        { id: req.auth.userId, email: req.auth.email },
        'DONATION_REQUESTED',
        'donation',
        `Requested donation of ${item.name} (${item.weightKg} kg) to ${charity.name}`,
        donation.id
      );

      res.status(201).json({
        donation,
        item: mapFoodItemRow(updatedItemRow as Record<string, unknown>),
      });
      return;
    }

    const db = readDb();
    const item = db.foodItems.find((i) => i.id === itemId && i.userId === req.auth!.userId && i.status === 'active');
    if (!item) {
      res.status(404).json({ error: 'Active food item not found in your pantry.' });
      return;
    }

    // Strict Food Safety Guard: Expired foods cannot be listed for donation
    if (getDaysRemaining(item.expiryDate) < 0) {
      res.status(400).json({
        error: 'Food safety guard: Expired items cannot be donated to charities. Please discard safely.',
      });
      return;
    }

    const charity = db.charities.find((c) => c.id === charityId && c.status === 'approved');
    if (!charity) {
      res.status(400).json({ error: 'Selected charity is not verified or unavailable.' });
      return;
    }

    const user = db.users.find((u) => u.id === req.auth!.userId);
    const now = new Date().toISOString();

    item.status = 'donated';
    item.resolvedAt = now;
    item.updatedAt = now;

    const donation = {
      id: `don_${crypto.randomBytes(6).toString('hex')}`,
      userId: req.auth!.userId,
      userName: user?.fullName || req.auth!.email,
      charityId: charity.id,
      charityName: charity.name,
      itemId: item.id,
      itemName: item.name,
      category: item.category,
      quantityLabel: `${item.quantity} ${item.unit}`,
      weightKg: item.weightKg,
      estimatedValue: item.estimatedValue,
      expiryDate: item.expiryDate,
      pickupWindow: String(pickupWindow || 'Today, 05:00 PM – 07:00 PM').trim(),
      notes: notes ? String(notes).trim() : undefined,
      status: 'requested' as DonationStatus,
      createdAt: now,
      updatedAt: now,
    };

    db.donations.unshift(donation);
    addNotification(db, {
      userId: req.auth!.userId,
      title: `Donation Scheduled: ${item.name}`,
      message: `Pickup request sent to ${charity.name} (${donation.pickupWindow}).`,
      type: 'donation',
      targetTab: 'donations',
    });
    addAuditLog(
      db,
      { id: req.auth!.userId, email: req.auth!.email },
      'DONATION_REQUESTED',
      'donation',
      `Requested donation of ${item.name} (${item.weightKg} kg) to ${charity.name}`,
      donation.id
    );
    writeDb(db);
    res.status(201).json({ donation, item });
  });

  app.patch('/api/donations/:id/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const nextStatus = req.body?.status as DonationStatus;
    if (!['requested', 'accepted', 'collected', 'completed'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid donation status.' });
      return;
    }

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const client =
        req.auth.role === 'admin' && isSupabaseAdminConfigured()
          ? createAdminSupabaseClient()
          : createUserSupabaseClient(req.auth.accessToken);

      const { data: existing } = await client.from('donations').select('*').eq('id', req.params.id).maybeSingle();
      if (!existing) {
        res.status(404).json({ error: 'Donation record not found.' });
        return;
      }
      if (req.auth.role !== 'admin' && existing.user_id !== req.auth.userId) {
        res.status(403).json({ error: 'Not authorized to update this donation.' });
        return;
      }

      const { data: updated, error } = await client
        .from('donations')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', req.params.id)
        .select('*')
        .single();
      if (error || !updated) {
        res.status(400).json({ error: error?.message || 'Unable to update donation status.' });
        return;
      }
      const donation = mapDonationRow(updated as Record<string, unknown>);
      const notifier = isSupabaseAdminConfigured() ? createAdminSupabaseClient() : client;
      await notifier.from('notifications').insert({
        user_id: donation.userId,
        title: `Donation ${nextStatus}: ${donation.itemName}`,
        message: `${donation.charityName} handoff status updated to ${nextStatus}.`,
        type: 'donation',
        target_tab: 'donations',
      });
      await writeSupabaseAuditLog(
        { id: req.auth.userId, email: req.auth.email },
        `DONATION_${nextStatus.toUpperCase()}`,
        'donation',
        `Updated donation ${donation.itemName} to ${nextStatus}`,
        donation.id
      );
      res.json({ donation });
      return;
    }

    const db = readDb();
    const donation = db.donations.find((d) => d.id === req.params.id);
    if (!donation) {
      res.status(404).json({ error: 'Donation record not found.' });
      return;
    }
    if (req.auth!.role !== 'admin' && donation.userId !== req.auth!.userId) {
      res.status(403).json({ error: 'Not authorized to update this donation.' });
      return;
    }
    donation.status = nextStatus;
    donation.updatedAt = new Date().toISOString();
    addNotification(db, {
      userId: donation.userId,
      title: `Donation ${nextStatus}: ${donation.itemName}`,
      message: `${donation.charityName} handoff status updated to ${nextStatus}.`,
      type: 'donation',
      targetTab: 'donations',
    });
    addAuditLog(
      db,
      { id: req.auth!.userId, email: req.auth!.email },
      `DONATION_${nextStatus.toUpperCase()}`,
      'donation',
      `Updated donation ${donation.itemName} to ${nextStatus}`,
      donation.id
    );
    writeDb(db);
    res.json({ donation });
  });

  // --- NOTIFICATIONS ---
  app.get('/api/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data, error } = await userClient
        .from('notifications')
        .select('*')
        .eq('user_id', req.auth.userId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.json({ notifications: (data || []).map((r) => mapNotificationRow(r as Record<string, unknown>)) });
      return;
    }

    const notifications = ensureUserNotifications(req.auth!.userId)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ notifications });
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const readFlag = typeof req.body?.read === 'boolean' ? req.body.read : true;

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data: updated, error } = await userClient
        .from('notifications')
        .update({ read: readFlag })
        .eq('id', req.params.id)
        .eq('user_id', req.auth.userId)
        .select('*')
        .maybeSingle();
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      res.json({ notification: mapNotificationRow(updated as Record<string, unknown>) });
      return;
    }

    const db = readDb();
    const ntf = (db.notifications || []).find(
      (n) => n.id === req.params.id && n.userId === req.auth!.userId
    );
    if (!ntf) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    ntf.read = readFlag;
    writeDb(db);
    res.json({ notification: ntf });
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const { data, error } = await userClient
        .from('notifications')
        .update({ read: true })
        .eq('user_id', req.auth.userId)
        .eq('read', false)
        .select('id');
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ updatedCount: (data || []).length });
      return;
    }

    const db = readDb();
    let updatedCount = 0;
    for (const ntf of db.notifications || []) {
      if (ntf.userId === req.auth!.userId && !ntf.read) {
        ntf.read = true;
        updatedCount += 1;
      }
    }
    writeDb(db);
    res.json({ updatedCount });
  });

  // --- SETTINGS & EXPORT ---
  app.get('/api/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const user = await fetchOrProvisionSupabaseProfile(
        req.auth.userId,
        req.auth.email,
        req.auth.email.split('@')[0],
        req.auth.accessToken
      );
      res.json({ user });
      return;
    }

    const db = readDb();
    const user = db.users.find((u) => u.id === req.auth!.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body || {};

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const updates: Record<string, unknown> = {};
      if (typeof body.fullName === 'string' && body.fullName.trim()) updates.full_name = body.fullName.trim();
      if (body.avatarUrl === null) updates.avatar_url = null;
      else if (typeof body.avatarUrl === 'string' && body.avatarUrl.trim()) updates.avatar_url = body.avatarUrl.trim();
      if (['en', 'kn', 'hi'].includes(body.preferredLanguage)) updates.preferred_language = body.preferredLanguage;
      if (['USD', 'INR', 'EUR'].includes(body.preferredCurrency)) updates.preferred_currency = body.preferredCurrency;
      if (typeof body.expiryAlertDays === 'number' && body.expiryAlertDays >= 1 && body.expiryAlertDays <= 14) {
        updates.expiry_alert_days = body.expiryAlertDays;
      }
      if (typeof body.emailAlertsEnabled === 'boolean') updates.email_alerts_enabled = body.emailAlertsEnabled;
      if (typeof body.shareAnonymousImpact === 'boolean') updates.share_anonymous_impact = body.shareAnonymousImpact;
      if (typeof body.householdName === 'string' && body.householdName.trim()) {
        updates.household_name = body.householdName.trim();
      }
      if (typeof body.householdSize === 'number' && body.householdSize >= 1 && body.householdSize <= 20) {
        updates.household_size = Math.round(body.householdSize);
      }
      if (['Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Gluten-Free'].includes(body.dietaryPreference)) {
        updates.dietary_preference = body.dietaryPreference;
      }
      if (['Refrigerator', 'Freezer', 'Pantry', 'Countertop'].includes(body.defaultStorageLocation)) {
        updates.default_storage_location = body.defaultStorageLocation;
      }
      if (typeof body.weeklyWasteTargetKg === 'number' && body.weeklyWasteTargetKg >= 0 && body.weeklyWasteTargetKg <= 25) {
        updates.weekly_waste_target_kg = Number(body.weeklyWasteTargetKg.toFixed(2));
      }
      if (typeof body.bio === 'string') updates.bio = body.bio.trim().slice(0, 280);

      let { data: updated, error } = await userClient
        .from('profiles')
        .update(updates)
        .eq('id', req.auth.userId)
        .select('*')
        .maybeSingle();

      if (error?.code === 'PGRST204' && 'avatar_url' in updates) {
        delete updates.avatar_url;
        const retry = await userClient
          .from('profiles')
          .update(updates)
          .eq('id', req.auth.userId)
          .select('*')
          .maybeSingle();
        updated = retry.data;
        error = retry.error;
      }

      if (error || !updated) {
        res.status(400).json({ error: error?.message || 'Unable to update settings.' });
        return;
      }
      res.json({ user: mapProfileRow(updated as Record<string, unknown>) });
      return;
    }

    const updated = updateUserSettings(req.auth!.userId, body);
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: updated });
  });

  app.get('/api/export/csv', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const scopeParam = typeof req.query.scope === 'string' ? req.query.scope : 'all';
    const scope: 'all' | 'inventory' | 'waste' =
      scopeParam === 'inventory' || scopeParam === 'waste' ? scopeParam : 'all';

    let items: FoodItem[] = [];
    let currency: 'USD' | 'INR' | 'EUR' = 'INR';
    let alertDays = 3;
    let householdLabel = req.auth!.email;

    if (isSupabaseConfigured() && req.auth?.accessToken) {
      const userClient = createUserSupabaseClient(req.auth.accessToken);
      const [{ data: profile }, { data, error }] = await Promise.all([
        userClient
          .from('profiles')
          .select('preferred_currency, expiry_alert_days, household_name, full_name')
          .eq('id', req.auth.userId)
          .maybeSingle(),
        userClient
          .from('food_items')
          .select('*')
          .eq('user_id', req.auth.userId)
          .order('expiry_date', { ascending: true }),
      ]);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      items = (data || []).map((r) => mapFoodItemRow(r as Record<string, unknown>));
      if (profile?.preferred_currency === 'USD' || profile?.preferred_currency === 'EUR' || profile?.preferred_currency === 'INR') {
        currency = profile.preferred_currency;
      }
      alertDays = Number(profile?.expiry_alert_days ?? 3);
      householdLabel = String(profile?.household_name || profile?.full_name || req.auth.email);
    } else {
      const db = readDb();
      const user = db.users.find((u) => u.id === req.auth!.userId);
      items = db.foodItems
        .filter((i) => i.userId === req.auth!.userId)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      currency = user?.preferredCurrency || 'INR';
      alertDays = user?.expiryAlertDays ?? 3;
      householdLabel = user?.householdName || user?.fullName || req.auth!.email;
    }

    const rate = currency === 'INR' ? 84 : currency === 'EUR' ? 0.92 : 1;
    const formatMoney = (usd: number) =>
      currency === 'INR' ? Math.round(usd * rate) : Number((usd * rate).toFixed(2));
    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const row = (cols: unknown[]) => cols.map(escapeCsv).join(',');

    const lines: string[] = [];
    const metrics = computeMetricsFromItems(items, alertDays);

    if (scope === 'all' || scope === 'waste') {
      lines.push(row(['=== FOODWISE HOUSEHOLD WASTE & DIVERSION REPORT ===']));
      lines.push(row(['Household', householdLabel, 'Generated At', new Date().toISOString(), 'Currency', currency]));
      lines.push('');
      lines.push(row(['Summary Metric', 'Value']));
      lines.push(row(['Active Pantry Items', metrics.totalFoodItems]));
      lines.push(row(['Expiring Today', metrics.expiringToday]));
      lines.push(row([`Expiring Within ${alertDays} Days`, metrics.expiringSoon]));
      lines.push(row(['Expired Active Items', metrics.expiredItems]));
      lines.push(row(['Food Rescued (Items)', metrics.foodSavedCount]));
      lines.push(row(['Food Rescued (kg)', metrics.foodSavedKg]));
      lines.push(row(['Food Wasted (Items)', metrics.foodWastedCount]));
      lines.push(row(['Food Wasted (kg)', metrics.foodWastedKg]));
      lines.push(row([`Money Saved (${currency})`, formatMoney(metrics.moneySaved)]));
      lines.push(row(['Waste Reduction Rate (%)', metrics.wasteReductionPct]));
      lines.push(row(['CO2e Prevented (kg)', metrics.co2AvoidedKg]));
      lines.push('');
      lines.push(row(['=== MONTHLY WASTE & SAVINGS TREND ===']));
      lines.push(row(['Month', 'Saved (kg)', 'Wasted (kg)', `Money Saved (${currency})`]));
      for (const m of metrics.monthlyTrends) {
        lines.push(row([m.month, m.savedKg, m.wastedKg, formatMoney(m.moneySaved)]));
      }
      lines.push('');
      lines.push(row(['=== CATEGORY BREAKDOWN ===']));
      lines.push(row(['Category', 'Active Items', 'Saved (kg)', 'Wasted (kg)']));
      for (const c of metrics.categoryBreakdown) {
        lines.push(row([c.category, c.activeCount, c.savedKg, c.wastedKg]));
      }
      if (scope === 'all') lines.push('');
    }

    if (scope === 'all' || scope === 'inventory') {
      if (scope === 'all') {
        lines.push(row(['=== CURRENT & RESOLVED PANTRY INVENTORY ===']));
      }
      lines.push(
        row([
          'ID',
          'Name',
          'Category',
          'Quantity',
          'Unit',
          'Weight(kg)',
          `EstimatedValue(${currency})`,
          'ExpiryDate',
          'Location',
          'Status',
          'Barcode',
          'ResolvedAt',
        ])
      );
      for (const i of items) {
        lines.push(
          row([
            i.id,
            i.name,
            i.category,
            i.quantity,
            i.unit,
            i.weightKg,
            formatMoney(i.estimatedValue),
            i.expiryDate,
            i.storageLocation,
            i.status,
            i.barcode || '',
            i.resolvedAt || '',
          ])
        );
      }
    }

    const csv = lines.join('\n');
    const filename =
      scope === 'waste'
        ? 'foodwise-waste-report.csv'
        : scope === 'inventory'
          ? 'foodwise-inventory-export.csv'
          : 'foodwise-inventory-and-waste-report.csv';

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  // --- ADMIN ROUTES (STRICTLY GUARDED) ---
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && isSupabaseAdminConfigured() && req.auth?.accessToken) {
      const admin = createAdminSupabaseClient();
      const [
        { count: userCount },
        { data: foodRows },
        { data: charityRows },
        { data: donationRows },
        { data: auditRows },
        { data: cronRow },
      ] = await Promise.all([
        admin.from('profiles').select('*', { count: 'exact', head: true }),
        admin.from('food_items').select('status, weight_kg'),
        admin.from('charities').select('*').order('created_at', { ascending: false }),
        admin.from('donations').select('*').order('created_at', { ascending: false }),
        admin.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50),
        admin.from('system_runs').select('payload').eq('key', 'last_cron_run').maybeSingle(),
      ]);

      const items = foodRows || [];
      const activeItems = items.filter((i) => i.status === 'active');
      const savedItems = items.filter((i) => i.status === 'consumed' || i.status === 'donated');
      const wastedItems = items.filter((i) => i.status === 'wasted');
      const charities = (charityRows || []).map((r) => mapCharityRow(r as Record<string, unknown>));
      const donations = (donationRows || []).map((r) => mapDonationRow(r as Record<string, unknown>));
      const auditLogs = (auditRows || []).map((r) => mapAuditLogRow(r as Record<string, unknown>));

      const overview: AdminOverview = {
        stats: {
          totalUsers: userCount || 0,
          totalActiveItems: activeItems.length,
          totalSavedKg: Number(savedItems.reduce((s, i) => s + Number(i.weight_kg || 0.5), 0).toFixed(2)),
          totalWastedKg: Number(wastedItems.reduce((s, i) => s + Number(i.weight_kg || 0.5), 0).toFixed(2)),
          pendingCharities: charities.filter((c) => c.status === 'pending').length,
          approvedCharities: charities.filter((c) => c.status === 'approved').length,
          activeDonations: donations.filter((d) => d.status !== 'completed').length,
          completedDonations: donations.filter((d) => d.status === 'completed').length,
        },
        charities,
        donations,
        auditLogs,
        lastCronRun: (cronRow?.payload as AdminOverview['lastCronRun']) || undefined,
      };
      res.json(overview);
      return;
    }

    const db = readDb();
    const activeItems = db.foodItems.filter((i) => i.status === 'active');
    const savedItems = db.foodItems.filter((i) => i.status === 'consumed' || i.status === 'donated');
    const wastedItems = db.foodItems.filter((i) => i.status === 'wasted');

    const overview: AdminOverview = {
      stats: {
        totalUsers: db.users.length,
        totalActiveItems: activeItems.length,
        totalSavedKg: Number(savedItems.reduce((s, i) => s + (i.weightKg || 0.5), 0).toFixed(2)),
        totalWastedKg: Number(wastedItems.reduce((s, i) => s + (i.weightKg || 0.5), 0).toFixed(2)),
        pendingCharities: db.charities.filter((c) => c.status === 'pending').length,
        approvedCharities: db.charities.filter((c) => c.status === 'approved').length,
        activeDonations: db.donations.filter((d) => d.status !== 'completed').length,
        completedDonations: db.donations.filter((d) => d.status === 'completed').length,
      },
      charities: db.charities,
      donations: db.donations,
      auditLogs: db.auditLogs.slice(0, 50),
      lastCronRun: db.lastCronRun,
    };
    res.json(overview);
  });

  app.patch('/api/admin/charities/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const status = req.body?.status;
    if (!['approved', 'rejected', 'pending'].includes(status)) {
      res.status(400).json({ error: 'Invalid charity status.' });
      return;
    }

    if (isSupabaseConfigured() && isSupabaseAdminConfigured() && req.auth?.accessToken) {
      const admin = createAdminSupabaseClient();
      const { data: updated, error } = await admin
        .from('charities')
        .update({ status })
        .eq('id', req.params.id)
        .select('*')
        .maybeSingle();
      if (error || !updated) {
        res.status(404).json({ error: error?.message || 'Charity not found.' });
        return;
      }
      const charity = mapCharityRow(updated as Record<string, unknown>);
      await writeSupabaseAuditLog(
        { id: req.auth!.userId, email: req.auth!.email },
        `CHARITY_${status.toUpperCase()}`,
        'charity',
        `Administrator marked ${charity.name} as ${status}.`,
        charity.id
      );
      res.json({ charity });
      return;
    }

    const db = readDb();
    const charity = db.charities.find((c) => c.id === req.params.id);
    if (!charity) {
      res.status(404).json({ error: 'Charity not found.' });
      return;
    }
    charity.status = status;
    addAuditLog(
      db,
      { id: req.auth!.userId, email: req.auth!.email },
      `CHARITY_${status.toUpperCase()}`,
      'charity',
      `Administrator marked ${charity.name} as ${status}.`,
      charity.id
    );
    writeDb(db);
    res.json({ charity });
  });

  app.post('/api/admin/cron/expiry-check', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    if (isSupabaseConfigured() && isSupabaseAdminConfigured() && req.auth?.accessToken) {
      const admin = createAdminSupabaseClient();
      const { data: activeRows, error } = await admin
        .from('food_items')
        .select('user_id, expiry_date')
        .eq('status', 'active');
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }

      let expiringTodayCount = 0;
      let expiringSoonCount = 0;
      const affectedUsers = new Set<string>();

      for (const row of activeRows || []) {
        const diff = getDaysRemainingFromDateStr(String(row.expiry_date));
        if (diff === 0) {
          expiringTodayCount += 1;
          affectedUsers.add(String(row.user_id));
        } else if (diff > 0 && diff <= 3) {
          expiringSoonCount += 1;
          affectedUsers.add(String(row.user_id));
        }
      }

      const lastCronRun = {
        ranAt: new Date().toISOString(),
        remindersTriggered: expiringTodayCount + expiringSoonCount,
        expiringTodayCount,
        expiringSoonCount,
      };

      const notificationsToInsert = Array.from(affectedUsers).map((uid) => ({
        user_id: uid,
        title: 'Daily Expiry Digest Dispatched',
        message: 'Pantry expiry check found items expiring soon. Review your timeline to prevent waste.',
        type: 'expiry_soon',
        target_tab: 'calendar',
      }));

      if (notificationsToInsert.length > 0) {
        await admin.from('notifications').insert(notificationsToInsert);
      }
      await admin
        .from('system_runs')
        .upsert({ key: 'last_cron_run', payload: lastCronRun, updated_at: new Date().toISOString() });
      await writeSupabaseAuditLog(
        { id: req.auth!.userId, email: req.auth!.email },
        'CRON_EXPIRY_SCAN',
        'system',
        `Manual expiry scan completed across ${affectedUsers.size} households: ${expiringTodayCount} due today, ${expiringSoonCount} due within 3 days.`
      );

      res.json({ lastCronRun });
      return;
    }

    const db = readDb();
    let expiringTodayCount = 0;
    let expiringSoonCount = 0;
    const affectedUsers = new Set<string>();

    for (const item of db.foodItems) {
      if (item.status !== 'active') continue;
      const diff = getDaysRemaining(item.expiryDate);
      if (diff === 0) {
        expiringTodayCount += 1;
        affectedUsers.add(item.userId);
      } else if (diff > 0 && diff <= 3) {
        expiringSoonCount += 1;
        affectedUsers.add(item.userId);
      }
    }

    const remindersTriggered = expiringTodayCount + expiringSoonCount;
    db.lastCronRun = {
      ranAt: new Date().toISOString(),
      remindersTriggered,
      expiringTodayCount,
      expiringSoonCount,
    };

    for (const uid of affectedUsers) {
      addNotification(db, {
        userId: uid,
        title: 'Daily Expiry Digest Dispatched',
        message: 'Pantry expiry check found items expiring soon. Review your timeline to prevent waste.',
        type: 'expiry_soon',
        targetTab: 'calendar',
      });
    }

    addAuditLog(
      db,
      { id: req.auth!.userId, email: req.auth!.email },
      'CRON_EXPIRY_SCAN',
      'system',
      `Manual expiry scan completed across ${affectedUsers.size} households: ${expiringTodayCount} due today, ${expiringSoonCount} due within 3 days.`
    );
    writeDb(db);
    res.json({ lastCronRun: db.lastCronRun });
  });

  // --- VITE / STATIC FRONTEND ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      plugins: hmrDisabled
        ? [
            {
              name: 'foodwise-disable-hmr-client-ws',
              enforce: 'post',
              transform(code, id) {
                if (id.includes('vite/dist/client/client.mjs')) {
                  return code
                    .replace('console.debug("[vite] connecting...");', '')
                    .replace(
                      'transport.connect(createHMRHandler(handleMessage));',
                      '/* HMR WebSocket disabled by server configuration */'
                    );
                }
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // In middlewareMode, Vite defers client dependency optimization until the first
    // browser request arrives. Pre-initialize and warm the client entry before binding
    // the port so dependency bundling completes before pre-warming and initial render.
    const prewarmViteClient = async (): Promise<void> => {
      const clientEnv = vite.environments?.client;
      const optimizer = clientEnv?.depsOptimizer;
      if (optimizer) {
        await optimizer.init();
        if (optimizer.scanProcessing) {
          await optimizer.scanProcessing;
        }
        const pendingDeps = Object.values(optimizer.metadata.discovered ?? {})
          .map((dep) => dep.processing)
          .filter((p): p is Promise<void> => Boolean(p));
        if (pendingDeps.length > 0) {
          await Promise.allSettled(pendingDeps);
        }
      }
      await vite.warmupRequest('/src/main.tsx');
    };

    await Promise.race([
      prewarmViteClient().catch((err) => {
        console.warn('Vite pre-warm skipped:', err instanceof Error ? err.message : err);
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 25000)),
    ]);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    const modeLabel = isSupabaseConfigured() ? 'Supabase PostgreSQL + Auth + Storage' : 'Local JSON Mode (add Supabase env keys to switch)';
    console.log(`FoodWise server running on http://localhost:${PORT} [${modeLabel}]`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
