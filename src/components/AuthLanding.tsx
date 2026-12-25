import { ArrowRight, CalendarClock, ChefHat, Clock, HeartHandshake, Leaf, Moon, ShieldCheck, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { ApiError, authRequestWithRetry, setStoredToken, syncSupabaseBrowserSession } from '../lib/api';
import type { UserProfile } from '../types';
import { AmbientBotanicalBackdrop, BotanicalMark } from './ui/MotionPrimitives';

interface AuthLandingProps {
  onAuthenticated: (user: UserProfile) => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
}

const PREVIEW_SHELF = [
  { name: 'Organic Baby Spinach', category: 'Vegetables', window: 'Expires today', tone: 'text-[#B91C1C] dark:text-[#FCA5A5]' },
  { name: 'Artisan Sourdough Boule', category: 'Bakery', window: '1 day left', tone: 'text-[#B45309] dark:text-[#FCD34D]' },
  { name: 'Heirloom Roma Tomatoes', category: 'Vegetables', window: '2 days left', tone: 'text-[#B45309] dark:text-[#FCD34D]' },
  { name: 'Pasture-Raised Eggs', category: 'Proteins', window: '5 days left', tone: 'text-[#2D6A4F] dark:text-[#84A98C]' },
];

export function AuthLanding({ onAuthenticated, theme = 'light', onToggleTheme }: AuthLandingProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('customer@foodwise.org');
  const [password, setPassword] = useState('password123');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || cooldownSeconds > 0) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { fullName, email, password };
      const res = await authRequestWithRetry<{
        token?: string;
        refreshToken?: string;
        user?: UserProfile;
        confirmationRequired?: boolean;
        error?: string;
      }>(endpoint, body, {
        maxRetries: 2,
        maxAutoWaitSeconds: 5,
        onWaiting: (waitSec) => {
          setNotice(`Rate limit detected — retrying automatically in ${waitSec}s...`);
        },
      });
      if (res.confirmationRequired || !res.token || !res.user) {
        setNotice(res.error || 'Account created. Check your email to confirm, then sign in.');
        setMode('login');
        return;
      }
      setStoredToken(res.token);
      await syncSupabaseBrowserSession(res.token, res.refreshToken);
      onAuthenticated(res.user);
    } catch (err) {
      setNotice(null);
      if (err instanceof ApiError && err.status === 429 && err.retryAfterSeconds) {
        setCooldownSeconds(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(role: 'customer' | 'admin') {
    if (loading) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await authRequestWithRetry<{ token: string; refreshToken?: string; user: UserProfile }>(
        '/api/auth/demo',
        { role },
        { maxRetries: 1, maxAutoWaitSeconds: 4 }
      );
      setStoredToken(res.token);
      await syncSupabaseBrowserSession(res.token, res.refreshToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-white/75 dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]';

  return (
    <div className="min-h-screen bg-[#F5F2EB] dark:bg-[#0D1913] text-[#1A241E] dark:text-[#EDF3EE] relative flex flex-col transition-colors">
      <AmbientBotanicalBackdrop />

      {/* Top Frosted Glass Header */}
      <header className="sticky top-0 z-20 w-full bg-[#FBF9F4]/60 dark:bg-[#102018]/75 backdrop-blur-xl border-b border-white/60 dark:border-[#244031]">
        <div className="w-full max-w-[1360px] mx-auto px-6 md:px-10 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <BotanicalMark className="w-8 h-8 shrink-0" />
            <span className="text-lg font-bold tracking-tight text-[#1B4332] dark:text-[#EDF3EE] whitespace-nowrap">
              FoodWise
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A5A4F] dark:text-[#9BB0A3]">
            <a href="#workflow" className="hover:text-[#1B4332] dark:hover:text-[#EDF3EE] transition-colors whitespace-nowrap shrink-0">
              Expiry Tracking
            </a>
            <a href="#workflow" className="hover:text-[#1B4332] dark:hover:text-[#EDF3EE] transition-colors whitespace-nowrap shrink-0">
              AI Recipes
            </a>
            <a href="#workflow" className="hover:text-[#1B4332] dark:hover:text-[#EDF3EE] transition-colors whitespace-nowrap shrink-0">
              Charity Network
            </a>
            <a href="#workflow" className="hover:text-[#1B4332] dark:hover:text-[#EDF3EE] transition-colors whitespace-nowrap shrink-0">
              Audit Reports
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle theme"
                className="p-2 rounded-lg bg-[#EFEAE0]/80 dark:bg-[#193024] border border-white/60 dark:border-[#2C4B3A] text-[#1B4332] dark:text-[#9FD3B2] hover:bg-white/80 dark:hover:bg-[#213B2D] transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              type="button"
              onClick={() => handleDemoLogin('customer')}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-[0_6px_16px_-4px_rgba(27,67,50,0.35)]"
            >
              Try Customer Demo
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Split Hero + Auth Workspace */}
      <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-6 md:px-10 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
        {/* Left Editorial Botanical Showcase */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 flex flex-col justify-between gap-8"
        >
          <div className="space-y-5">
            <p className="text-xs font-medium text-[#52796F] dark:text-[#84A98C] tracking-wide">
              Household Pantry Intelligence · English / ಕನ್ನಡ / हिंदी
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#143325] dark:text-[#EDF3EE] leading-[1.12] max-w-2xl text-balance">
              Rescue every ingredient before it turns into waste.
            </h1>
            <p className="text-base text-[#4A5A4F] dark:text-[#B6C7BC] max-w-xl leading-relaxed">
              FoodWise monitors pantry shelf-life, scans product barcodes, crafts AI zero-waste recipes around what expires first, and connects verified surplus groceries to local charities.
            </p>
          </div>

          {/* Animated Frosted Glass Pantry Preview Surface */}
          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="glass-panel rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-white/60 dark:border-[#244031] pb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1B4332] dark:text-[#EDF3EE]">Live Shelf-Life Monitor</h2>
                <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                  Automated daily countdown across 11 categories
                </p>
              </div>
              <span className="font-mono text-xs font-medium text-[#2D6A4F] dark:text-[#84A98C] tabular-nums">
                86% Waste Reduction
              </span>
            </div>

            <div className="divide-y divide-[#EFEAE0]/70 dark:divide-[#213B2D]">
              {PREVIEW_SHELF.map((row, idx) => (
                <motion.div
                  key={row.name}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  whileHover={{ x: 4 }}
                  transition={{ delay: 0.14 + idx * 0.08, duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1A241E] dark:text-[#EDF3EE] truncate">{row.name}</p>
                    <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3]">{row.category}</p>
                  </div>
                  <span className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${row.tone}`}>
                    {row.window}
                  </span>
                </motion.div>
              ))}
            </div>
          </motion.div>

          {/* 3-Step Glass Mechanism Strip */}
          <div id="workflow" className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-2">
            {[
              {
                icon: CalendarClock,
                title: 'Barcode & Expiry Alerts',
                desc: 'Scan UPC barcodes with Open Food Facts lookup and view monthly expiry timelines.',
              },
              {
                icon: ChefHat,
                title: 'AI Zero-Waste Kitchen',
                desc: 'Generate tailored recipes prioritizing ingredients due today or within 3 days.',
              },
              {
                icon: HeartHandshake,
                title: 'Verified Donations',
                desc: 'Match safe, unexpired surplus food to vetted neighborhood food banks with directions.',
              },
            ].map((card, i) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.title}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -3 }}
                  transition={{ delay: 0.2 + i * 0.07, duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="glass-panel-warm rounded-xl p-4 space-y-2"
                >
                  <Icon className="w-5 h-5 text-[#1B4332] dark:text-[#84A98C]" />
                  <h3 className="text-sm font-semibold text-[#1A241E] dark:text-[#EDF3EE]">{card.title}</h3>
                  <p className="text-xs text-[#526056] dark:text-[#9BB0A3] leading-relaxed">{card.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </motion.section>

        {/* Right Frosted Glass Sign-In / Instant Demo Panel */}
        <motion.aside
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 flex flex-col justify-center"
        >
          <div className="glass-panel rounded-2xl p-7 sm:p-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">
                  {mode === 'login' ? 'Sign in to FoodWise' : 'Create Household Account'}
                </h2>
                <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-1">
                  Role-isolated pantry & analytics workspace
                </p>
              </div>
              <div className="flex bg-[#EFEAE0]/80 dark:bg-[#193024] backdrop-blur-sm p-1 rounded-lg border border-white/60 dark:border-[#2C4B3A]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                      : 'text-[#5E6D63] dark:text-[#9BB0A3] hover:text-[#1A241E] dark:hover:text-[#EDF3EE]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                      : 'text-[#5E6D63] dark:text-[#9BB0A3] hover:text-[#1A241E] dark:hover:text-[#EDF3EE]'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-[#FEF2F2]/90 dark:bg-[#3B181A] border border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5] text-xs px-3.5 py-2.5 rounded-lg space-y-2">
                <p>{error}</p>
                {cooldownSeconds > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#FECACA]/60 dark:border-[#991B1B]/60">
                    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Retry-After: {cooldownSeconds}s</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDemoLogin('admin')}
                      className="font-semibold underline hover:opacity-80 cursor-pointer"
                    >
                      Open Admin Demo Now
                    </button>
                  </div>
                )}
              </div>
            )}

            {notice && (
              <div className="bg-[#E9F0EA]/90 dark:bg-[#1E3B2C] border border-[#C6D8C9] dark:border-[#345C46] text-[#1B4332] dark:text-[#CBE3D2] text-xs px-3.5 py-2.5 rounded-lg">
                {notice}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    className={inputClass}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@foodwise.org"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                />
              </div>

              <motion.button
                whileHover={{ scale: cooldownSeconds > 0 ? 1 : 1.01 }}
                whileTap={{ scale: cooldownSeconds > 0 ? 1 : 0.98 }}
                type="submit"
                disabled={loading || cooldownSeconds > 0}
                className="w-full py-2.5 px-4 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-[0_8px_18px_-6px_rgba(27,67,50,0.45)]"
              >
                <span>
                  {cooldownSeconds > 0
                    ? `Rate Limited — Retry in ${cooldownSeconds}s`
                    : loading
                      ? 'Signing in...'
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                </span>
                {cooldownSeconds === 0 && <ArrowRight className="w-4 h-4" />}
              </motion.button>
            </form>

            <div className="border-t border-white/60 dark:border-[#244031] pt-5 space-y-3">
              <p className="text-xs font-medium text-[#526056] dark:text-[#9BB0A3]">
                Instant One-Click Demo Access
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('customer')}
                  className="px-3.5 py-2.5 bg-[#E9F0EA]/80 hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Leaf className="w-3.5 h-3.5 shrink-0" />
                  <span>Try Customer Demo</span>
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('admin')}
                  className="px-3.5 py-2.5 bg-[#EFEAE0]/80 hover:bg-[#E3DDD0] dark:bg-[#193024] dark:hover:bg-[#213B2D] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Try Admin Demo</span>
                </motion.button>
              </div>
              <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#89A092] tabular-nums">
                Customer: customer@foodwise.org / password123 · Admin: admin@foodwise.org / admin123
              </p>
            </div>
          </div>
        </motion.aside>
      </main>
    </div>
  );
}
