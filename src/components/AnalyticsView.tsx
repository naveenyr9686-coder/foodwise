import { BarChart3, Download, Leaf, Printer, Recycle, Sprout } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, TranslationPack } from '../i18n';
import { downloadCsvReport } from '../lib/api';
import type { DashboardMetrics, SupportedCurrency, UserProfile } from '../types';
import { EmptyState } from './ui/MotionPrimitives';

interface AnalyticsViewProps {
  metrics: DashboardMetrics;
  user: UserProfile;
  t: TranslationPack;
  currency: SupportedCurrency;
  theme?: 'light' | 'dark';
}

export function AnalyticsView({ metrics, user, t, currency, theme = 'light' }: AnalyticsViewProps) {
  const [downloading, setDownloading] = useState(false);
  const [trendRange, setTrendRange] = useState<'3m' | '6m'>('6m');
  const [categoryMetric, setCategoryMetric] = useState<'both' | 'saved' | 'wasted'>('both');

  const isDark = theme === 'dark';

  const trendData = useMemo(
    () => (trendRange === '3m' ? metrics.monthlyTrends.slice(-3) : metrics.monthlyTrends),
    [metrics.monthlyTrends, trendRange]
  );

  async function handleDownloadCsv() {
    setDownloading(true);
    try {
      await downloadCsvReport('all');
    } finally {
      setDownloading(false);
    }
  }

  function handlePrintReport() {
    window.print();
  }

  const axisTickColor = isDark ? '#9BB0A3' : '#5E6D63';
  const gridStroke = isDark ? '#244031' : '#EFEAE0';
  const tooltipStyle = {
    backgroundColor: isDark ? 'rgba(19, 36, 27, 0.94)' : '#FFFEFB',
    border: isDark ? '1px solid rgba(132, 169, 140, 0.28)' : '1px solid #DED8C9',
    color: isDark ? '#EDF3EE' : '#1A241E',
    borderRadius: '10px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.analyticsTitle}</h2>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Track rescued food mass, financial recovery, and export printable household audit reports
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadCsv()}
            className="px-4 py-2 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Exporting...' : 'Download Inventory & Waste CSV'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#398061] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Print PDF Audit</span>
          </button>
        </div>
      </div>

      {/* Household Zero-Waste Scorecard */}
      <section className="glass-panel rounded-2xl p-6 print-card space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/60 dark:border-[#244031] pb-4">
          <div>
            <p className="text-xs font-medium text-[#52796F] dark:text-[#84A98C] flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5" />
              <span>Household Zero-Waste Audit Scorecard</span>
            </p>
            <h3 className="text-lg font-bold text-[#143325] dark:text-[#EDF3EE] mt-0.5">
              {user.householdName || user.fullName} · {user.email}
            </h3>
          </div>
          <p className="font-mono text-xs text-[#6B7A70] dark:text-[#9BB0A3] tabular-nums">
            Generated {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="glass-panel-warm rounded-xl p-4">
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">Waste Reduction Rate</p>
            <p className="text-2xl font-bold font-mono text-[#1B4332] dark:text-[#9FD3B2] tabular-nums mt-1">
              {metrics.wasteReductionPct}%
            </p>
          </div>
          <div className="glass-panel-warm rounded-xl p-4">
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] flex items-center gap-1">
              <Recycle className="w-3.5 h-3.5 text-[#52796F]" />
              <span>Total Food Rescued</span>
            </p>
            <p className="text-2xl font-bold font-mono text-[#1B4332] dark:text-[#9FD3B2] tabular-nums mt-1">
              {metrics.foodSavedKg} kg
            </p>
          </div>
          <div className="glass-panel-warm rounded-xl p-4">
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">Grocery Money Saved</p>
            <p className="text-2xl font-bold font-mono text-[#1B4332] dark:text-[#9FD3B2] tabular-nums mt-1">
              {formatCurrency(metrics.moneySaved, currency)}
            </p>
          </div>
          <div className="glass-panel-sage rounded-xl p-4">
            <p className="text-xs text-[#5E6D63] dark:text-[#A9C4B0] flex items-center gap-1">
              <Leaf className="w-3.5 h-3.5 text-[#2D6A4F] dark:text-[#84A98C]" />
              <span>CO₂e Prevented</span>
            </p>
            <p className="text-2xl font-bold font-mono text-[#2D6A4F] dark:text-[#CBE3D2] tabular-nums mt-1">
              {metrics.co2AvoidedKg} kg
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-panel rounded-2xl p-6 print-card space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
                Monthly Food Saved vs. Wasted (kg)
              </h3>
              <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                Household diversion trajectory
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#EFEAE0]/80 dark:bg-[#193024] rounded-lg border border-white/60 dark:border-[#2C4B3A] no-print shrink-0">
              {(['3m', '6m'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTrendRange(r)}
                  className={`px-2.5 py-1 text-[11px] font-semibold uppercase rounded-md cursor-pointer transition-colors ${
                    trendRange === r
                      ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                      : 'text-[#5E6D63] dark:text-[#9BB0A3]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="anaSaved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={isDark ? '#84A98C' : '#1B4332'} stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#84A98C" stopOpacity={0.04} />
                  </linearGradient>
                  <linearGradient id="anaWasted" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={isDark ? '#F59E0B' : '#B45309'} stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#B45309" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="savedKg"
                  name="Saved (kg)"
                  stroke={isDark ? '#84A98C' : '#1B4332'}
                  strokeWidth={2.2}
                  fill="url(#anaSaved)"
                />
                <Area
                  type="monotone"
                  dataKey="wastedKg"
                  name="Wasted (kg)"
                  stroke={isDark ? '#F59E0B' : '#B45309'}
                  strokeWidth={2}
                  fill="url(#anaWasted)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="glass-panel rounded-2xl p-6 print-card space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">Category Breakdown (kg)</h3>
              <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                Compare saved vs. wasted weight across food groups
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#EFEAE0]/80 dark:bg-[#193024] rounded-lg border border-white/60 dark:border-[#2C4B3A] no-print shrink-0">
              {(
                [
                  { id: 'both', label: 'All' },
                  { id: 'saved', label: 'Saved' },
                  { id: 'wasted', label: 'Wasted' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategoryMetric(opt.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                    categoryMetric === opt.id
                      ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                      : 'text-[#5E6D63] dark:text-[#9BB0A3]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {metrics.categoryBreakdown.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No category data yet"
              description="Log consumed, donated, or wasted items to visualize waste diversion by food group."
            />
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.categoryBreakdown} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 10, fill: axisTickColor }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: axisTickColor }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {(categoryMetric === 'both' || categoryMetric === 'saved') && (
                    <Bar dataKey="savedKg" name="Saved (kg)" fill={isDark ? '#84A98C' : '#1B4332'} radius={[4, 4, 0, 0]} />
                  )}
                  {(categoryMetric === 'both' || categoryMetric === 'wasted') && (
                    <Bar dataKey="wastedKg" name="Wasted (kg)" fill={isDark ? '#F59E0B' : '#D97706'} radius={[4, 4, 0, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
