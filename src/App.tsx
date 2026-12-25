import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCheck,
  ChefHat,
  Clock,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  Sprout,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminView } from './components/AdminView';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthLanding } from './components/AuthLanding';
import { CalendarTimelineView } from './components/CalendarTimelineView';
import { DashboardView } from './components/DashboardView';
import { DonationsView } from './components/DonationsView';
import { InventoryView } from './components/InventoryView';
import { RecipesView } from './components/RecipesView';
import { SettingsView } from './components/SettingsView';
import {
  AmbientBotanicalBackdrop,
  BotanicalMark,
  EmptyState,
  fadeSlideUp,
  WorkspaceSkeleton,
} from './components/ui/MotionPrimitives';
import { TRANSLATIONS } from './i18n';
import { apiRequest, getFreshAuthToken, setStoredToken, syncSupabaseBrowserSession } from './lib/api';
import type {
  AppNotification,
  Charity,
  DashboardMetrics,
  Donation,
  FoodItem,
  SupportedLanguage,
  UserProfile,
} from './types';

type ActiveTab =
  | 'overview'
  | 'inventory'
  | 'calendar'
  | 'recipes'
  | 'donations'
  | 'analytics'
  | 'settings'
  | 'admin';

const THEME_STORAGE_KEY = 'foodwise_theme';
const SIDEBAR_STORAGE_KEY = 'foodwise_sidebar_collapsed';

function formatRelativeNotificationTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [items, setItems] = useState<FoodItem[]>([]);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [charities, setCharities] = useState<Charity[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [donatePreselect, setDonatePreselect] = useState<FoodItem | null>(null);
  const [donateCharityPreselect, setDonateCharityPreselect] = useState<string | null>(null);
  const [inventorySearchSeed, setInventorySearchSeed] = useState<string>('');

  // Global search bar & notification dropdown state
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const notifBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(sidebarCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  // Close dropdowns on outside click & support `/` search hotkey
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (notifBoxRef.current && !notifBoxRef.current.contains(target)) {
        setNotifOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setNotifOpen(false);
      }
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [invRes, metRes, chrRes, donRes, ntfRes] = await Promise.all([
        apiRequest<{ items: FoodItem[] }>('/api/inventory'),
        apiRequest<DashboardMetrics>('/api/dashboard/metrics'),
        apiRequest<{ charities: Charity[] }>('/api/charities'),
        apiRequest<{ donations: Donation[] }>('/api/donations'),
        apiRequest<{ notifications: AppNotification[] }>('/api/notifications'),
      ]);
      setItems(invRes.items || []);
      setMetrics(metRes);
      setCharities(chrRes.charities || []);
      setDonations(donRes.donations || []);
      setNotifications(ntfRes.notifications || []);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    async function restoreSession() {
      const token = await getFreshAuthToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
        setUser(res.user);
        setActiveTab(res.user.role === 'admin' ? 'admin' : 'overview');
        await loadWorkspaceData();
      } catch {
        setStoredToken(null);
      } finally {
        setBooting(false);
      }
    }
    void restoreSession();
  }, [loadWorkspaceData]);

  async function handleAuthenticated(loggedInUser: UserProfile) {
    setUser(loggedInUser);
    setActiveTab(loggedInUser.role === 'admin' ? 'admin' : 'overview');
    await loadWorkspaceData();
  }

  function handleLogout() {
    setStoredToken(null);
    void syncSupabaseBrowserSession(undefined);
    setUser(null);
    setItems([]);
    setMetrics(null);
    setDonations([]);
    setNotifications([]);
  }

  async function handleItemAction(itemId: string, action: 'consume' | 'waste') {
    await apiRequest(`/api/inventory/${itemId}/action`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    await loadWorkspaceData();
  }

  async function handleQuickLanguageChange(lang: SupportedLanguage) {
    if (!user) return;
    const res = await apiRequest<{ user: UserProfile }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ preferredLanguage: lang }),
    });
    setUser(res.user);
  }

  async function handleToggleNotificationRead(id: string, read: boolean) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read } : n)));
    await apiRequest(`/api/notifications/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ read }),
    });
  }

  async function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
  }

  function handleOpenDonateModal(item: FoodItem, charityId?: string) {
    setDonatePreselect(item);
    setDonateCharityPreselect(charityId || null);
    setActiveTab('donations');
  }

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const visibleNotifications = useMemo(
    () => (notifFilter === 'unread' ? notifications.filter((n) => !n.read) : notifications),
    [notifications, notifFilter]
  );

  const lang = user?.preferredLanguage || 'en';
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = useMemo(() => {
    const base: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'overview', label: t.navOverview, icon: LayoutDashboard },
      { id: 'inventory', label: t.navInventory, icon: Package },
      { id: 'calendar', label: t.navCalendar, icon: Calendar },
      { id: 'recipes', label: t.navRecipes, icon: ChefHat },
      { id: 'donations', label: t.navDonations, icon: HeartHandshake },
      { id: 'analytics', label: t.navAnalytics, icon: BarChart3 },
      { id: 'settings', label: t.navSettings, icon: Settings },
    ];
    if (user?.role === 'admin') {
      base.unshift({ id: 'admin', label: t.navAdmin, icon: ShieldCheck });
    }
    return base;
  }, [t, user?.role]);

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return { items: [] as FoodItem[], charities: [] as Charity[], views: [] as typeof navItems };
    return {
      items: items
        .filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.category.toLowerCase().includes(q) ||
            i.storageLocation.toLowerCase().includes(q) ||
            (i.barcode || '').includes(q)
        )
        .slice(0, 4),
      charities: charities
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.neighborhood.toLowerCase().includes(q)
        )
        .slice(0, 3),
      views: navItems.filter((n) => n.label.toLowerCase().includes(q)).slice(0, 3),
    };
  }, [globalQuery, items, charities, navItems]);

  const hasSearchResults =
    searchResults.items.length > 0 || searchResults.charities.length > 0 || searchResults.views.length > 0;

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F5F2EB] dark:bg-[#0D1913] relative flex items-center justify-center">
        <AmbientBotanicalBackdrop />
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative z-10 glass-panel rounded-2xl px-6 py-4 flex items-center gap-3 text-[#1B4332] dark:text-[#EDF3EE]"
        >
          <BotanicalMark className="w-8 h-8" />
          <span className="text-sm font-semibold">Loading FoodWise...</span>
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthLanding
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          onAuthenticated={(u) => void handleAuthenticated(u)}
        />
      </MotionConfig>
    );
  }

  const userInitials = user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  const mobileBottomTabs = navItems.slice(0, 5);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F5F2EB] dark:bg-[#0D1913] text-[#1A241E] dark:text-[#EDF3EE] relative flex transition-colors">
        <AmbientBotanicalBackdrop />

        {/* Collapsible Desktop Frosted Glass Sidebar */}
        <motion.aside
          animate={{ width: sidebarCollapsed ? 78 : 256 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="hidden lg:flex shrink-0 flex-col justify-between bg-[#EFEAE0]/65 dark:bg-[#102018]/80 backdrop-blur-xl border-r border-white/60 dark:border-[#244031] shadow-[4px_0_24px_-12px_rgba(20,51,37,0.08)] p-3.5 relative z-20 no-print overflow-hidden"
        >
          <div className="space-y-5">
            <div className={`flex items-center ${sidebarCollapsed ? 'justify-center flex-col gap-2' : 'justify-between px-1.5'} pt-1`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <BotanicalMark className="w-8 h-8 shrink-0" />
                {!sidebarCollapsed && (
                  <div className="min-w-0">
                    <span className="block text-base font-bold tracking-tight text-[#143325] dark:text-[#EDF3EE] truncate">
                      FoodWise
                    </span>
                    <span className="block text-[11px] text-[#5E6D63] dark:text-[#9BB0A3] truncate">
                      {user.householdName || (user.role === 'admin' ? 'Administrator' : 'Household Workspace')}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-lg text-[#526056] dark:text-[#9BB0A3] hover:bg-white/55 dark:hover:bg-[#1D3529] hover:text-[#143325] dark:hover:text-[#EDF3EE] transition-colors cursor-pointer shrink-0"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>

            <nav className="space-y-1">
              {navItems.map((nav) => {
                const Icon = nav.icon;
                const active = activeTab === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    title={sidebarCollapsed ? nav.label : undefined}
                    onClick={() => setActiveTab(nav.id)}
                    className={`relative w-full ${
                      sidebarCollapsed ? 'px-0 py-2.5 justify-center' : 'px-3 py-2.5 gap-3'
                    } rounded-lg text-xs font-semibold flex items-center transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-[#FBF9F4]'
                        : 'text-[#4A5A4F] dark:text-[#A9BCB0] hover:bg-white/45 dark:hover:bg-[#193024] hover:text-[#143325] dark:hover:text-[#EDF3EE]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="activeNavIndicator"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-[#1B4332] dark:bg-[#2D6A4F] shadow-[0_6px_16px_-4px_rgba(27,67,50,0.35)]"
                      />
                    )}
                    <Icon
                      className={`relative z-10 w-4 h-4 shrink-0 ${
                        active ? 'text-[#84A98C] dark:text-[#CBE3D2]' : 'text-[#52796F] dark:text-[#84A98C]'
                      }`}
                    />
                    {!sidebarCollapsed && <span className="relative z-10 truncate">{nav.label}</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Account Footer */}
          <div className="border-t border-white/60 dark:border-[#244031] pt-3.5 space-y-2.5">
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                title={`${user.fullName} (${user.email})`}
                className="w-9 h-9 mx-auto rounded-xl bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] text-xs font-bold flex items-center justify-center cursor-pointer overflow-hidden"
              >
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.fullName} className="w-full h-full object-cover" />
                ) : (
                  userInitials || 'FW'
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/45 dark:hover:bg-[#193024] transition-colors cursor-pointer flex items-center gap-2.5"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="w-8 h-8 rounded-lg object-cover border border-white/60 dark:border-[#2C4B3A] shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-lg bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] text-[11px] font-bold flex items-center justify-center shrink-0">
                    {userInitials || 'FW'}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#143325] dark:text-[#EDF3EE] truncate">{user.fullName}</p>
                  <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#9BB0A3] truncate">{user.email}</p>
                </div>
              </button>
            )}

            <motion.button
              whileTap={{ scale: 0.98 }}
              type="button"
              title={sidebarCollapsed ? t.signOut : undefined}
              onClick={handleLogout}
              className={`w-full ${
                sidebarCollapsed ? 'justify-center px-0' : 'px-3 gap-2'
              } py-2 text-xs font-medium text-[#526056] dark:text-[#9BB0A3] hover:text-[#991B1B] dark:hover:text-[#FCA5A5] hover:bg-[#FEF2F2]/75 dark:hover:bg-[#3B181A]/65 rounded-lg flex items-center transition-colors cursor-pointer`}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span>{t.signOut}</span>}
            </motion.button>
          </div>
        </motion.aside>

        {/* Mobile Drawer Navigation */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-[#102A1E]/40 dark:bg-black/60 backdrop-blur-xs lg:hidden flex no-print"
            >
              <motion.div
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="w-64 bg-[#F5F2EB]/95 dark:bg-[#102018]/95 backdrop-blur-xl border-r border-white/60 dark:border-[#244031] p-5 flex flex-col justify-between h-full"
              >
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <BotanicalMark className="w-7 h-7" />
                      <div>
                        <span className="block text-sm font-bold text-[#143325] dark:text-[#EDF3EE]">FoodWise</span>
                        <span className="block text-[10px] text-[#5E6D63] dark:text-[#9BB0A3] truncate max-w-[140px]">
                          {user.householdName || user.fullName}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(false)}
                      className="p-1.5 hover:bg-white/60 dark:hover:bg-[#1D3529] rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <nav className="space-y-1">
                    {navItems.map((nav) => {
                      const Icon = nav.icon;
                      const active = activeTab === nav.id;
                      return (
                        <button
                          key={nav.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(nav.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-3 cursor-pointer ${
                            active
                              ? 'bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4]'
                              : 'text-[#4A5A4F] dark:text-[#A9BCB0] hover:bg-white/50 dark:hover:bg-[#193024]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{nav.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                <div className="space-y-2 border-t border-white/60 dark:border-[#244031] pt-3">
                  <button
                    type="button"
                    onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    className="w-full px-3 py-2 text-xs font-medium text-[#1B4332] dark:text-[#9FD3B2] hover:bg-white/50 dark:hover:bg-[#193024] rounded-lg flex items-center gap-2 cursor-pointer"
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3 py-2 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] rounded-lg flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t.signOut}</span>
                  </button>
                </div>
              </motion.div>
              <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 flex flex-col relative z-10">
          {/* Top Frosted Glass Header Bar */}
          <header className="bg-[#FBF9F4]/65 dark:bg-[#102018]/80 backdrop-blur-xl border-b border-white/60 dark:border-[#244031] px-4 sm:px-6 md:px-8 py-3.5 flex items-center justify-between gap-3 sticky top-0 z-30 no-print shadow-[0_4px_20px_-10px_rgba(20,51,37,0.06)]">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 hover:bg-white/60 dark:hover:bg-[#1D3529] rounded-lg text-[#1B4332] dark:text-[#9FD3B2] cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0 hidden sm:block">
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="group flex items-center gap-2.5 text-left rounded-xl px-2 py-1 -ml-2 hover:bg-white/55 dark:hover:bg-[#193024]/80 transition-colors cursor-pointer"
                  title="Go to FoodWise Overview"
                >
                  <div className="relative shrink-0">
                    <BotanicalMark className="w-7 h-7 shadow-[0_4px_12px_-3px_rgba(27,67,50,0.38)] rounded-[9px]" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#84A98C] ring-2 ring-[#FBF9F4] dark:ring-[#102018]" />
                  </div>
                  <div className="min-w-0 leading-none">
                    <p className="text-sm font-extrabold tracking-tight text-[#143325] dark:text-[#EDF3EE] flex items-center gap-0.5 truncate">
                      <span>Food</span>
                      <span className="text-[#2D6A4F] dark:text-[#84A98C]">Wise</span>
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Global Search Bar */}
            <div ref={searchBoxRef} className="relative flex-1 max-w-md">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#6B7A70] dark:text-[#9BB0A3] absolute left-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={globalQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setGlobalQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search pantry, charities, or views... (/)"
                  aria-label="Global workspace search"
                  className="w-full pl-8.5 pr-8 py-1.5 text-xs bg-white/75 dark:bg-[#14271D]/85 text-[#1A241E] dark:text-[#EDF3EE] placeholder:text-[#78887D] dark:placeholder:text-[#779182] border border-[#DED8C9]/85 dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C] transition-colors"
                />
                {globalQuery && (
                  <button
                    type="button"
                    onClick={() => setGlobalQuery('')}
                    aria-label="Clear global search"
                    className="absolute right-2 p-0.5 text-[#6B7A70] dark:text-[#9BB0A3] hover:text-[#143325] dark:hover:text-[#EDF3EE] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <AnimatePresence>
                {searchFocused && globalQuery.trim().length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.16 }}
                    className="absolute left-0 right-0 mt-2 glass-panel rounded-xl shadow-xl p-2 z-50 max-h-80 overflow-y-auto space-y-2"
                  >
                    {!hasSearchResults ? (
                      <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3] px-3 py-4 text-center">
                        No pantry items, charities, or views match &ldquo;{globalQuery}&rdquo;
                      </p>
                    ) : (
                      <>
                        {searchResults.items.length > 0 && (
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E6D63] dark:text-[#84A98C] px-2.5 py-1">
                              Pantry Items
                            </p>
                            {searchResults.items.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setInventorySearchSeed(item.name);
                                  setActiveTab('inventory');
                                  setSearchFocused(false);
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#E9F0EA]/80 dark:hover:bg-[#1E3B2C] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                                    {item.name}
                                  </p>
                                  <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#9BB0A3] truncate">
                                    {item.category} · {item.storageLocation}
                                  </p>
                                </div>
                                <span className="text-[11px] font-mono text-[#2D6A4F] dark:text-[#84A98C] shrink-0">
                                  exp {item.expiryDate}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {searchResults.charities.length > 0 && (
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E6D63] dark:text-[#84A98C] px-2.5 py-1">
                              Verified Charities
                            </p>
                            {searchResults.charities.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setActiveTab('donations');
                                  setSearchFocused(false);
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#E9F0EA]/80 dark:hover:bg-[#1E3B2C] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                              >
                                <span className="text-xs font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                                  {c.name}
                                </span>
                                <span className="text-[11px] font-mono text-[#52796F] dark:text-[#84A98C] shrink-0">
                                  {c.neighborhood}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {searchResults.views.length > 0 && (
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E6D63] dark:text-[#84A98C] px-2.5 py-1">
                              Navigate
                            </p>
                            {searchResults.views.map((v) => {
                              const VIcon = v.icon;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveTab(v.id);
                                    setSearchFocused(false);
                                  }}
                                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#E9F0EA]/80 dark:hover:bg-[#1E3B2C] flex items-center gap-2 text-xs font-medium text-[#1A241E] dark:text-[#EDF3EE] transition-colors cursor-pointer"
                                >
                                  <VIcon className="w-3.5 h-3.5 text-[#52796F] dark:text-[#84A98C]" />
                                  <span>{v.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Quick Multilingual Switcher */}
              <div className="hidden xl:flex items-center gap-1 p-1 bg-[#EFEAE0]/75 dark:bg-[#193024] backdrop-blur-md border border-white/60 dark:border-[#2C4B3A] rounded-lg">
                {(
                  [
                    { code: 'en', label: 'EN' },
                    { code: 'kn', label: 'ಕನ್ನಡ' },
                    { code: 'hi', label: 'हिंदी' },
                  ] as const
                ).map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => void handleQuickLanguageChange(l.code)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      lang === l.code
                        ? 'bg-[#FFFEFB]/90 dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                        : 'text-[#526056] dark:text-[#9BB0A3] hover:text-[#143325] dark:hover:text-[#EDF3EE]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              {/* Dark / Light Theme Switch Button */}
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                title={theme === 'dark' ? 'Switch to Eco Light theme' : 'Switch to Forest Night theme'}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="p-2 rounded-lg bg-[#EFEAE0]/75 dark:bg-[#193024] border border-white/60 dark:border-[#2C4B3A] text-[#1B4332] dark:text-[#9FD3B2] hover:bg-white/80 dark:hover:bg-[#223F30] transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {/* Notification Dropdown with Read/Unread Status */}
              <div ref={notifBoxRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Open notifications"
                  className="relative p-2 rounded-lg bg-[#EFEAE0]/75 dark:bg-[#193024] border border-white/60 dark:border-[#2C4B3A] text-[#1B4332] dark:text-[#9FD3B2] hover:bg-white/80 dark:hover:bg-[#223F30] transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B91C1C] text-[#FBF9F4] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notifOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.18 }}
                      className="absolute right-0 mt-2 w-80 sm:w-96 glass-panel rounded-2xl shadow-2xl p-4 z-50 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/60 dark:border-[#244031] pb-3">
                        <div>
                          <h3 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE]">Notifications</h3>
                          <p className="text-[11px] font-mono text-[#6B7A70] dark:text-[#9BB0A3] tabular-nums">
                            {unreadCount} unread alert(s)
                          </p>
                        </div>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleMarkAllRead()}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] rounded-md flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCheck className="w-3 h-3" />
                            <span>Mark all read</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 p-0.5 bg-[#EFEAE0]/80 dark:bg-[#193024] rounded-lg self-start w-fit">
                        {(
                          [
                            { id: 'all', label: `All (${notifications.length})` },
                            { id: 'unread', label: `Unread (${unreadCount})` },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setNotifFilter(tab.id)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                              notifFilter === tab.id
                                ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                                : 'text-[#526056] dark:text-[#9BB0A3]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="max-h-72 overflow-y-auto divide-y divide-[#EFEAE0]/70 dark:divide-[#213B2D]">
                        {visibleNotifications.length === 0 ? (
                          <EmptyState
                            icon={Sprout}
                            title="All caught up"
                            description={
                              notifFilter === 'unread'
                                ? 'You have no unread pantry or donation alerts.'
                                : 'No notifications recorded yet.'
                            }
                          />
                        ) : (
                          visibleNotifications.map((ntf) => {
                            const TypeIcon =
                              ntf.type === 'expiry_today'
                                ? AlertTriangle
                                : ntf.type === 'expiry_soon'
                                  ? Clock
                                  : ntf.type === 'donation'
                                    ? HeartHandshake
                                    : Sprout;
                            const iconTone =
                              ntf.type === 'expiry_today'
                                ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                                : ntf.type === 'expiry_soon'
                                  ? 'text-[#B45309] dark:text-[#FCD34D]'
                                  : 'text-[#2D6A4F] dark:text-[#84A98C]';

                            return (
                              <div
                                key={ntf.id}
                                className={`py-2.5 px-2 rounded-lg transition-colors flex items-start gap-2.5 ${
                                  !ntf.read ? 'bg-[#E9F0EA]/45 dark:bg-[#193326]/70' : ''
                                }`}
                              >
                                <TypeIcon className={`w-4 h-4 mt-0.5 shrink-0 ${iconTone}`} />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!ntf.read) void handleToggleNotificationRead(ntf.id, true);
                                    setActiveTab(ntf.targetTab as ActiveTab);
                                    setNotifOpen(false);
                                  }}
                                  className="flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <p
                                    className={`text-xs leading-snug ${
                                      !ntf.read
                                        ? 'font-bold text-[#143325] dark:text-[#EDF3EE]'
                                        : 'font-medium text-[#4A5A4F] dark:text-[#9BB0A3]'
                                    }`}
                                  >
                                    {ntf.title}
                                  </p>
                                  <p className="text-[11px] text-[#5E6D63] dark:text-[#89A092] mt-0.5 line-clamp-2">
                                    {ntf.message}
                                  </p>
                                  <p className="text-[10px] font-mono text-[#6B7A70] dark:text-[#779182] mt-1 tabular-nums">
                                    {formatRelativeNotificationTime(ntf.createdAt)} · {!ntf.read ? 'Unread' : 'Read'}
                                  </p>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleNotificationRead(ntf.id, !ntf.read)}
                                  title={ntf.read ? 'Mark as unread' : 'Mark as read'}
                                  aria-label={ntf.read ? 'Mark as unread' : 'Mark as read'}
                                  className="p-1.5 text-[10px] font-semibold text-[#52796F] dark:text-[#84A98C] hover:bg-white/60 dark:hover:bg-[#223F30] rounded-md cursor-pointer shrink-0"
                                >
                                  <span
                                    className={`block w-2 h-2 rounded-full ${
                                      !ntf.read
                                        ? 'bg-[#1B4332] dark:bg-[#84A98C]'
                                        : 'border border-[#84A98C] dark:border-[#52796F]'
                                    }`}
                                  />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => setActiveTab('inventory')}
                className="hidden sm:inline-flex px-3.5 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_6px_16px_-4px_rgba(27,67,50,0.35)]"
              >
                {t.addFoodItem}
              </motion.button>
            </div>
          </header>

          {/* View Container */}
          <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 md:px-8 pt-6 pb-24 lg:pb-8">
            {loadingData && !metrics ? (
              <WorkspaceSkeleton />
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  variants={fadeSlideUp}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                >
                  {activeTab === 'overview' && metrics && (
                    <DashboardView
                      metrics={metrics}
                      items={items}
                      charities={charities}
                      t={t}
                      language={lang}
                      currency={user.preferredCurrency}
                      alertDays={user.expiryAlertDays}
                      theme={theme}
                      onItemAction={(id, action) => void handleItemAction(id, action)}
                      onNavigate={(tab) => setActiveTab(tab as ActiveTab)}
                      onOpenDonateModal={handleOpenDonateModal}
                    />
                  )}

                  {activeTab === 'inventory' && (
                    <InventoryView
                      items={items}
                      charities={charities}
                      t={t}
                      language={lang}
                      currency={user.preferredCurrency}
                      alertDays={user.expiryAlertDays}
                      initialSearchQuery={inventorySearchSeed}
                      defaultStorageLocation={user.defaultStorageLocation}
                      onRefresh={loadWorkspaceData}
                      onItemAction={handleItemAction}
                      onOpenDonateModal={handleOpenDonateModal}
                    />
                  )}

                  {activeTab === 'calendar' && (
                    <CalendarTimelineView
                      items={items}
                      t={t}
                      language={lang}
                      onItemAction={handleItemAction}
                      onOpenDonateModal={handleOpenDonateModal}
                    />
                  )}

                  {activeTab === 'recipes' && (
                    <RecipesView
                      items={items}
                      t={t}
                      onItemAction={handleItemAction}
                    />
                  )}

                  {activeTab === 'donations' && (
                    <DonationsView
                      items={items}
                      charities={charities}
                      donations={donations}
                      t={t}
                      language={lang}
                      currency={user.preferredCurrency}
                      preselectedItem={donatePreselect}
                      preselectedCharityId={donateCharityPreselect}
                      onClearPreselected={() => {
                        setDonatePreselect(null);
                        setDonateCharityPreselect(null);
                      }}
                      onRefresh={loadWorkspaceData}
                    />
                  )}

                  {activeTab === 'analytics' && metrics && (
                    <AnalyticsView
                      metrics={metrics}
                      user={user}
                      t={t}
                      currency={user.preferredCurrency}
                      theme={theme}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <SettingsView
                      user={user}
                      items={items}
                      t={t}
                      theme={theme}
                      onThemeChange={setTheme}
                      onUserUpdated={(updated) => setUser(updated)}
                    />
                  )}

                  {activeTab === 'admin' && user.role === 'admin' && (
                    <AdminView t={t} language={lang} />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FBF9F4]/85 dark:bg-[#102018]/90 backdrop-blur-xl border-t border-white/60 dark:border-[#244031] px-2 py-1.5 flex items-center justify-around no-print shadow-[0_-4px_20px_-8px_rgba(20,51,37,0.12)]"
        >
          {mobileBottomTabs.map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg min-w-[56px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[#1B4332] dark:text-[#9FD3B2] bg-[#E9F0EA]/80 dark:bg-[#1E3B2C]'
                    : 'text-[#5E6D63] dark:text-[#9BB0A3]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-semibold truncate max-w-[64px]">{nav.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </MotionConfig>
  );
}
