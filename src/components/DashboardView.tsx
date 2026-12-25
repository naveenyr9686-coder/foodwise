import {
  AlertTriangle,
  ChefHat,
  Clock,
  HeartHandshake,
  Leaf,
  Package,
  PiggyBank,
  Recycle,
  Sprout,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CURRENCY_META,
  formatCurrency,
  formatLocalizedDate,
  getDaysRemainingClient,
  TranslationPack,
} from '../i18n';
import type { Charity, DashboardMetrics, FoodItem, SupportedCurrency, SupportedLanguage } from '../types';
import { ExpiryHeatmapCard } from './ExpiryHeatmapCard';
import { SurplusDonationSuggestions } from './SurplusDonationSuggestions';
import { AnimatedCounter, EmptyState, StaggerItem } from './ui/MotionPrimitives';

interface DashboardViewProps {
  metrics: DashboardMetrics;
  items: FoodItem[];
  charities: Charity[];
  t: TranslationPack;
  language: SupportedLanguage;
  currency: SupportedCurrency;
  alertDays: number;
  theme?: 'light' | 'dark';
  onItemAction: (itemId: string, action: 'consume' | 'waste') => void;
  onNavigate: (tab: string) => void;
  onOpenDonateModal: (item: FoodItem, charityId?: string) => void;
}

export function DashboardView({
  metrics,
  items,
  charities,
  t,
  language,
  currency,
  alertDays,
  theme = 'light',
  onItemAction,
  onNavigate,
  onOpenDonateModal,
}: DashboardViewProps) {
  const [chartWindow, setChartWindow] = useState<'3m' | '6m'>('6m');
  const [showSavedSeries, setShowSavedSeries] = useState(true);
  const [showWastedSeries, setShowWastedSeries] = useState(true);

  const isDark = theme === 'dark';
  const currencyMeta = CURRENCY_META[currency] || CURRENCY_META.USD;
  const convertedMoneySaved = Number((metrics.moneySaved * currencyMeta.rate).toFixed(currency === 'INR' ? 0 : 2));

  const urgentItems = items
    .filter((i) => getDaysRemainingClient(i.expiryDate) <= alertDays)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    .slice(0, 6);

  const trendData = useMemo(
    () => (chartWindow === '3m' ? metrics.monthlyTrends.slice(-3) : metrics.monthlyTrends),
    [metrics.monthlyTrends, chartWindow]
  );

  const metricCards = [
    {
      label: t.metricTotalItems,
      value: metrics.totalFoodItems,
      decimals: 0,
      subtext: 'Active pantry items',
      icon: Package,
      accent: 'text-[#1B4332] dark:text-[#9FD3B2]',
      surface: 'glass-panel',
    },
    {
      label: t.metricExpiringToday,
      value: metrics.expiringToday,
      decimals: 0,
      subtext: 'Requires action today',
      icon: AlertTriangle,
      accent: metrics.expiringToday > 0 ? 'text-[#B91C1C] dark:text-[#FCA5A5]' : 'text-[#2D6A4F] dark:text-[#84A98C]',
      surface: metrics.expiringToday > 0
        ? 'bg-[#FEF7F6]/75 dark:bg-[#3B181A]/65 backdrop-blur-xl border border-[#FECACA]/70 dark:border-[#991B1B]/45 shadow-[0_10px_28px_-12px_rgba(185,28,28,0.14)]'
        : 'glass-panel',
    },
    {
      label: t.metricExpiringSoon,
      value: metrics.expiringSoon,
      decimals: 0,
      subtext: `Within ${alertDays}-day window`,
      icon: Clock,
      accent: metrics.expiringSoon > 0 ? 'text-[#B45309] dark:text-[#FCD34D]' : 'text-[#2D6A4F] dark:text-[#84A98C]',
      surface: 'glass-panel',
    },
    {
      label: t.metricExpiredItems,
      value: metrics.expiredItems,
      decimals: 0,
      subtext: 'Past shelf-life date',
      icon: Trash2,
      accent: metrics.expiredItems > 0 ? 'text-[#991B1B] dark:text-[#FCA5A5]' : 'text-[#52796F] dark:text-[#84A98C]',
      surface: 'glass-panel',
    },
    {
      label: t.metricFoodSaved,
      value: metrics.foodSavedCount,
      decimals: 0,
      subtext: `${metrics.foodSavedKg} kg consumed or donated`,
      icon: Sprout,
      accent: 'text-[#1B4332] dark:text-[#9FD3B2]',
      surface: 'glass-panel-sage',
    },
    {
      label: t.metricFoodWasted,
      value: metrics.foodWastedCount,
      decimals: 0,
      subtext: `${metrics.foodWastedKg} kg discarded`,
      icon: Recycle,
      accent: 'text-[#6B7A70] dark:text-[#A9BCB0]',
      surface: 'glass-panel',
    },
    {
      label: t.metricMoneySaved,
      value: convertedMoneySaved,
      decimals: currency === 'INR' ? 0 : 2,
      prefix: currencyMeta.symbol,
      subtext: 'Recovered grocery value',
      icon: PiggyBank,
      accent: 'text-[#1B4332] dark:text-[#9FD3B2]',
      surface: 'glass-panel-sage',
    },
    {
      label: t.metricWasteReduction,
      value: metrics.wasteReductionPct,
      decimals: 0,
      suffix: '%',
      subtext: `${metrics.co2AvoidedKg} kg CO₂e prevented`,
      icon: Leaf,
      accent: 'text-[#1B4332]',
      surface: 'glass-panel-forest text-[#FBF9F4]',
      darkCard: true,
    },
  ];

  return (
    <div className="space-y-8">
      {/* 8 Real-Time Metrics Grid */}
      <section aria-label="Household Metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {metricCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <StaggerItem key={card.label} index={idx}>
                <div
                  className={`${card.surface} rounded-xl p-5 flex flex-col justify-between gap-3 h-full transition-colors`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-medium ${
                        card.darkCard ? 'text-[#D2E0D5]' : 'text-[#526056] dark:text-[#9BB0A3]'
                      }`}
                    >
                      {card.label}
                    </span>
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        card.darkCard ? 'text-[#84A98C]' : card.accent
                      }`}
                    />
                  </div>
                  <div
                    className={`text-2xl sm:text-3xl font-bold tracking-tight font-mono tabular-nums ${
                      card.darkCard ? 'text-[#FBF9F4]' : card.accent
                    }`}
                  >
                    <AnimatedCounter
                      value={card.value}
                      decimals={card.decimals}
                      prefix={card.prefix}
                      suffix={card.suffix}
                    />
                  </div>
                  <p
                    className={`text-xs font-mono tabular-nums ${
                      card.darkCard ? 'text-[#A9C4B0]' : 'text-[#6B7A70] dark:text-[#89A092]'
                    }`}
                  >
                    {card.subtext}
                  </p>
                </div>
              </StaggerItem>
            );
          })}
        </div>
      </section>

      {/* Main Split: Immediate Attention Queue + Monthly Rescue Trajectory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Urgent Queue */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 glass-panel rounded-2xl p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-4 border-b border-white/60 dark:border-[#244031] pb-4 mb-2">
              <div>
                <h2 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">{t.urgentQueueTitle}</h2>
                <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                  Expiring today, within {alertDays} days, or awaiting safe disposal
                </p>
              </div>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => onNavigate('recipes')}
                className="px-3.5 py-2 bg-[#E9F0EA]/85 hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ChefHat className="w-3.5 h-3.5" />
                <span>Rescue with AI</span>
              </motion.button>
            </div>

            {urgentItems.length === 0 ? (
              <EmptyState
                icon={Sprout}
                title="Your pantry is in great shape"
                description={`No active ingredients are expiring within the next ${alertDays} days.`}
                actionLabel="Browse Full Pantry"
                onAction={() => onNavigate('inventory')}
              />
            ) : (
              <div className="divide-y divide-[#EFEAE0]/75 dark:divide-[#213B2D]">
                {urgentItems.map((item, idx) => {
                  const days = getDaysRemainingClient(item.expiryDate);
                  const isExpired = days < 0;
                  const isToday = days === 0;
                  const statusLabel = isExpired
                    ? `${t.statusExpired} (${Math.abs(days)}d ago)`
                    : isToday
                      ? t.statusToday
                      : `${days}d left`;
                  const statusColor = isExpired
                    ? 'text-[#991B1B] dark:text-[#FCA5A5]'
                    : isToday
                      ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                      : 'text-[#B45309] dark:text-[#FCD34D]';

                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.04, duration: 0.25 }}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                            {item.name}
                          </span>
                        </div>
                        <p className="text-xs text-[#6B7A70] dark:text-[#9BB0A3] font-mono tabular-nums mt-0.5">
                          {t.categories[item.category]} · {item.quantity} {item.unit} ·{' '}
                          {formatLocalizedDate(item.expiryDate, language)} ·{' '}
                          <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <motion.button
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          onClick={() => onItemAction(item.id, 'consume')}
                          className="px-2.5 py-1.5 text-xs font-medium bg-[#E9F0EA]/85 hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {t.actionConsumed}
                        </motion.button>
                        {!isExpired && (
                          <motion.button
                            whileTap={{ scale: 0.95 }}
                            type="button"
                            onClick={() => onOpenDonateModal(item)}
                            className="px-2.5 py-1.5 text-xs font-medium bg-[#EFEAE0]/85 hover:bg-[#DED8C9] dark:bg-[#21382B] dark:hover:bg-[#2B4837] text-[#1A241E] dark:text-[#EDF3EE] rounded-md transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1"
                          >
                            <HeartHandshake className="w-3 h-3" />
                            <span>{t.actionDonate}</span>
                          </motion.button>
                        )}
                        <motion.button
                          whileTap={{ scale: 0.95 }}
                          type="button"
                          onClick={() => onItemAction(item.id, 'waste')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {t.actionDiscard}
                        </motion.button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-white/60 dark:border-[#244031] pt-4 mt-2 flex items-center justify-between text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
            <span>
              Total pantry value tracked:{' '}
              <strong className="font-mono text-[#1A241E] dark:text-[#EDF3EE] tabular-nums">
                {formatCurrency(
                  items.reduce((s, i) => s + (i.estimatedValue || 0), 0),
                  currency
                )}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline cursor-pointer"
            >
              View full pantry →
            </button>
          </div>
        </motion.section>

        {/* Interactive Monthly Impact Chart */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 glass-panel rounded-2xl p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-start justify-between gap-3 border-b border-white/60 dark:border-[#244031] pb-4 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">{t.monthlyImpactTitle}</h2>
                <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">Kilograms saved vs. wasted</p>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-[#EFEAE0]/80 dark:bg-[#193024] rounded-lg border border-white/60 dark:border-[#2C4B3A] shrink-0">
                {(['3m', '6m'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setChartWindow(w)}
                    className={`px-2 py-1 text-[11px] font-semibold uppercase rounded-md cursor-pointer transition-colors ${
                      chartWindow === w
                        ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                        : 'text-[#5E6D63] dark:text-[#9BB0A3]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive series toggle */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (showSavedSeries && !showWastedSeries) return;
                    setShowSavedSeries((v) => !v);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-opacity cursor-pointer flex items-center gap-1.5 ${
                    showSavedSeries
                      ? 'bg-[#E9F0EA]/85 dark:bg-[#1E3B2C] border-[#C6D8C9] dark:border-[#345C46] text-[#1B4332] dark:text-[#CBE3D2]'
                      : 'opacity-45 bg-transparent border-[#DED8C9] dark:border-[#2C4B3A] text-[#6B7A70]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#1B4332] dark:bg-[#84A98C]" />
                  <span>Saved kg</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showWastedSeries && !showSavedSeries) return;
                    setShowWastedSeries((v) => !v);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-opacity cursor-pointer flex items-center gap-1.5 ${
                    showWastedSeries
                      ? 'bg-[#FEF7EC]/85 dark:bg-[#3A2714]/65 border-[#FDE68A] dark:border-[#78350F] text-[#B45309] dark:text-[#FCD34D]'
                      : 'opacity-45 bg-transparent border-[#DED8C9] dark:border-[#2C4B3A] text-[#6B7A70]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-[#B45309] dark:bg-[#F59E0B]" />
                  <span>Wasted kg</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="text-xs font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline cursor-pointer whitespace-nowrap"
              >
                Full Report →
              </button>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashSavedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={isDark ? '#84A98C' : '#1B4332'} stopOpacity={0.38} />
                      <stop offset="95%" stopColor={isDark ? '#84A98C' : '#84A98C'} stopOpacity={0.04} />
                    </linearGradient>
                    <linearGradient id="dashWastedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={isDark ? '#F59E0B' : '#B45309'} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={isDark ? '#F59E0B' : '#B45309'} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#284536' : '#DED8C9'}
                    strokeOpacity={0.55}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: isDark ? '#9BB0A3' : '#5E6D63' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: isDark ? '#9BB0A3' : '#5E6D63' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? 'rgba(19, 36, 27, 0.94)' : 'rgba(255, 254, 251, 0.92)',
                      backdropFilter: 'blur(12px)',
                      border: isDark ? '1px solid rgba(132, 169, 140, 0.28)' : '1px solid rgba(255, 255, 255, 0.7)',
                      color: isDark ? '#EDF3EE' : '#1A241E',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  {showSavedSeries && (
                    <Area
                      type="monotone"
                      dataKey="savedKg"
                      name="Saved (kg)"
                      stroke={isDark ? '#84A98C' : '#1B4332'}
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#dashSavedGrad)"
                    />
                  )}
                  {showWastedSeries && (
                    <Area
                      type="monotone"
                      dataKey="wastedKg"
                      name="Wasted (kg)"
                      stroke={isDark ? '#F59E0B' : '#B45309'}
                      strokeWidth={1.8}
                      fillOpacity={1}
                      fill="url(#dashWastedGrad)"
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-panel-warm rounded-xl p-4 mt-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#526056] dark:text-[#9BB0A3]">Environmental Footprint Saved</p>
              <p className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] font-mono tabular-nums mt-0.5">
                {metrics.co2AvoidedKg} kg CO₂e avoided
              </p>
            </div>
            <span className="text-xs text-[#52796F] dark:text-[#84A98C] font-medium flex items-center gap-1">
              <Leaf className="w-3.5 h-3.5" />
              <span>2.5 kg CO₂e / kg</span>
            </span>
          </div>
        </motion.section>
      </div>

      {/* Monthly Spoilage Risk Heatmap (Recharts) */}
      <ExpiryHeatmapCard
        items={items}
        t={t}
        language={language}
        currency={currency}
        alertDays={alertDays}
        theme={theme}
        onItemAction={onItemAction}
        onOpenDonateModal={onOpenDonateModal}
        onNavigate={onNavigate}
      />

      {/* Nearby Charity Donation Suggestions (>5 days until expiry) */}
      <SurplusDonationSuggestions
        items={items}
        charities={charities}
        t={t}
        language={language}
        currency={currency}
        onDonateSuggestion={onOpenDonateModal}
        onNavigate={onNavigate}
      />
    </div>
  );
}
