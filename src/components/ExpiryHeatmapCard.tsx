import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  HeartHandshake,
  Sprout,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCurrency,
  formatLocalizedDate,
  getDaysRemainingClient,
  TranslationPack,
} from '../i18n';
import type { FoodItem, StorageLocation, SupportedCurrency, SupportedLanguage } from '../types';

type RiskTier = 'none' | 'safe' | 'elevated' | 'critical';

interface HeatmapCellDatum {
  col: number; // 0 = Sun .. 6 = Sat
  row: number; // 0 .. totalWeeks - 1
  dayNum: number;
  dateStr: string;
  count: number;
  weightKg: number;
  valueUsd: number;
  daysFromToday: number;
  isToday: boolean;
  riskTier: RiskTier;
  riskScore: number;
  items: FoodItem[];
}

interface ExpiryHeatmapCardProps {
  items: FoodItem[];
  t: TranslationPack;
  language: SupportedLanguage;
  currency: SupportedCurrency;
  alertDays: number;
  theme?: 'light' | 'dark';
  onItemAction: (itemId: string, action: 'consume' | 'waste') => void;
  onOpenDonateModal: (item: FoodItem) => void;
  onNavigate: (tab: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toLocalIsoDate(dt: Date): string {
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getTileStyle(
  tier: RiskTier,
  count: number,
  isDark: boolean
): { fill: string; stroke: string; text: string; badgeText: string } {
  if (tier === 'none' || count === 0) {
    return isDark
      ? { fill: '#14261D', stroke: '#223B2E', text: '#84A090', badgeText: '#6F8B7B' }
      : { fill: '#F5F2EB', stroke: '#E0DACB', text: '#5E6D63', badgeText: '#8A968E' };
  }

  if (tier === 'critical') {
    const highDensity = count >= 2;
    return isDark
      ? {
          fill: highDensity ? '#6B2125' : '#4A1A1D',
          stroke: highDensity ? '#EF4444' : '#B91C1C',
          text: '#FEE2E2',
          badgeText: '#FCA5A5',
        }
      : {
          fill: highDensity ? '#FECACA' : '#FEE2E2',
          stroke: highDensity ? '#DC2626' : '#EF4444',
          text: '#7F1D1D',
          badgeText: '#991B1B',
        };
  }

  if (tier === 'elevated') {
    const highDensity = count >= 2;
    return isDark
      ? {
          fill: highDensity ? '#5E3612' : '#452A11',
          stroke: highDensity ? '#F59E0B' : '#B45309',
          text: '#FEF3C7',
          badgeText: '#FCD34D',
        }
      : {
          fill: highDensity ? '#FDE68A' : '#FEF3C7',
          stroke: highDensity ? '#D97706' : '#F59E0B',
          text: '#78350F',
          badgeText: '#B45309',
        };
  }

  // 'safe' (> alertDays away)
  const highDensity = count >= 2;
  return isDark
    ? {
        fill: highDensity ? '#234F39' : '#1B3B2B',
        stroke: highDensity ? '#529671' : '#33654B',
        text: '#D9EFE0',
        badgeText: '#9FD3B2',
      }
    : {
        fill: highDensity ? '#C3E2CB' : '#E2EFE5',
        stroke: highDensity ? '#52796F' : '#84A98C',
        text: '#143325',
        badgeText: '#1B4332',
      };
}

function getRiskLabel(tier: RiskTier, daysFromToday: number): string {
  if (tier === 'none') return 'No expiring items';
  if (daysFromToday < 0) return 'Expired';
  if (daysFromToday === 0) return 'Expires today';
  if (tier === 'elevated') return `High spoilage risk (${daysFromToday}d)`;
  return `Scheduled (${daysFromToday}d)`;
}

export function ExpiryHeatmapCard({
  items,
  t,
  language,
  currency,
  alertDays,
  theme = 'light',
  onItemAction,
  onOpenDonateModal,
  onNavigate,
}: ExpiryHeatmapCardProps) {
  const isDark = theme === 'dark';
  const todayStr = toLocalIsoDate(new Date());

  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [storageFilter, setStorageFilter] = useState<'All' | StorageLocation>('All');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartSize, setChartSize] = useState<{ width: number; height: number }>({
    width: 680,
    height: 290,
  });

  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setChartSize({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const locale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-US';
  const monthLabel = cursorDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (item.status !== 'active') return false;
      if (storageFilter !== 'All' && item.storageLocation !== storageFilter) return false;
      return true;
    });
  }, [items, storageFilter]);

  const { cells, totalWeeks, monthItemsCount, monthRiskWeightKg, monthRiskValueUsd, hotspotDays } =
    useMemo(() => {
      const itemsByDate = new Map<string, FoodItem[]>();
      for (const item of filteredItems) {
        const key = item.expiryDate.slice(0, 10);
        const list = itemsByDate.get(key) || [];
        list.push(item);
        itemsByDate.set(key, list);
      }

      const firstWeekday = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const weeks = Math.ceil((firstWeekday + daysInMonth) / 7);

      const builtCells: HeatmapCellDatum[] = [];
      let totalCount = 0;
      let totalKg = 0;
      let totalUsd = 0;

      for (let d = 1; d <= daysInMonth; d++) {
        const offset = firstWeekday + d - 1;
        const col = offset % 7;
        const row = Math.floor(offset / 7);
        const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
        const dayItems = (itemsByDate.get(dateStr) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
        const count = dayItems.length;
        const weightKg = Number(dayItems.reduce((s, i) => s + (i.weightKg || 0), 0).toFixed(2));
        const valueUsd = Number(dayItems.reduce((s, i) => s + (i.estimatedValue || 0), 0).toFixed(2));
        const daysFromToday = getDaysRemainingClient(dateStr);

        let riskTier: RiskTier = 'none';
        let riskScore = 0;
        if (count > 0) {
          totalCount += count;
          totalKg += weightKg;
          totalUsd += valueUsd;
          if (daysFromToday <= 0) {
            riskTier = 'critical';
            riskScore = 100 + count * 10;
          } else if (daysFromToday <= alertDays) {
            riskTier = 'elevated';
            riskScore = 60 + count * 8 + (alertDays - daysFromToday);
          } else {
            riskTier = 'safe';
            riskScore = 20 + count * 4;
          }
        }

        builtCells.push({
          col,
          row,
          dayNum: d,
          dateStr,
          count,
          weightKg,
          valueUsd,
          daysFromToday,
          isToday: dateStr === todayStr,
          riskTier,
          riskScore,
          items: dayItems,
        });
      }

      const sortedHotspots = builtCells
        .filter((c) => c.count > 0)
        .sort((a, b) => {
          if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
          return a.dateStr.localeCompare(b.dateStr);
        })
        .slice(0, 4);

      return {
        cells: builtCells,
        totalWeeks: weeks,
        monthItemsCount: totalCount,
        monthRiskWeightKg: Number(totalKg.toFixed(2)),
        monthRiskValueUsd: Number(totalUsd.toFixed(2)),
        hotspotDays: sortedHotspots,
      };
    }, [filteredItems, year, month, monthPrefix, alertDays, todayStr]);

  const activeSelectedCell = useMemo(() => {
    if (!selectedDate) return null;
    return cells.find((c) => c.dateStr === selectedDate) || null;
  }, [cells, selectedDate]);

  // Compute responsive tile width/height from the Recharts container geometry
  const plotLeftPadding = 34; // YAxis width (30) + left margin (4)
  const plotRightPadding = 12;
  const plotTopPadding = 30; // XAxis height (~22) + top margin (8)
  const plotBottomPadding = 8;
  const tileWidth = Math.max(
    26,
    Math.floor((chartSize.width - plotLeftPadding - plotRightPadding) / 7) - 6
  );
  const tileHeight = Math.max(
    32,
    Math.floor((chartSize.height - plotTopPadding - plotBottomPadding) / Math.max(totalWeeks, 5)) - 6
  );

  const renderHeatmapTile = (shapeProps: unknown) => {
    const props = shapeProps as {
      cx?: number;
      cy?: number;
      payload?: HeatmapCellDatum;
    };
    const { cx, cy, payload } = props;
    if (cx == null || cy == null || !payload) return <g />;

    const x = cx - tileWidth / 2;
    const y = cy - tileHeight / 2;
    const isSelected = payload.dateStr === selectedDate;
    const palette = getTileStyle(payload.riskTier, payload.count, isDark);

    const strokeColor = isSelected
      ? isDark
        ? '#EDF3EE'
        : '#143325'
      : payload.isToday
        ? isDark
          ? '#84A98C'
          : '#1B4332'
        : palette.stroke;
    const strokeWidth = isSelected ? 2.2 : payload.isToday ? 1.8 : 1;

    return (
      <g
        transform={`translate(${x}, ${y})`}
        onClick={() => setSelectedDate(isSelected ? null : payload.dateStr)}
        role="button"
        tabIndex={0}
        aria-label={`${formatLocalizedDate(payload.dateStr, language)}: ${payload.count} expiring items`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedDate(isSelected ? null : payload.dateStr);
          }
        }}
        className="cursor-pointer focus:outline-none"
      >
        <rect
          width={tileWidth}
          height={tileHeight}
          rx={8}
          ry={8}
          fill={palette.fill}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
        />
        <text
          x={7}
          y={14}
          fontSize={10.5}
          fontWeight={payload.isToday ? 700 : 600}
          fontFamily="JetBrains Mono, monospace"
          fill={palette.text}
        >
          {payload.dayNum}
        </text>
        {payload.isToday && tileWidth >= 58 && (
          <text
            x={tileWidth - 6}
            y={13}
            textAnchor="end"
            fontSize={8.5}
            fontWeight={700}
            fill={isDark ? '#9FD3B2' : '#1B4332'}
          >
            Today
          </text>
        )}
        {payload.count > 0 && tileHeight >= 34 && (
          <text
            x={tileWidth / 2}
            y={tileHeight - 7}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
            fill={palette.badgeText}
          >
            {tileWidth >= 54 ? `${payload.count} ${payload.count === 1 ? 'item' : 'items'}` : `${payload.count}`}
          </text>
        )}
      </g>
    );
  };

  return (
    <section
      aria-label="Monthly Spoilage Risk Heatmap"
      className="glass-panel rounded-2xl p-6"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-white/60 dark:border-[#244031] pb-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-[#1B4332] dark:text-[#9FD3B2]" />
            <h2 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
              Monthly Expiry Risk Heatmap
            </h2>
          </div>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Visualize upcoming food spoilage density across {monthLabel} · Click any date tile to inspect or rescue
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Storage zone filter */}
          <div className="flex items-center gap-1 p-0.5 bg-[#EFEAE0]/80 dark:bg-[#193024] rounded-lg border border-white/60 dark:border-[#2C4B3A] overflow-x-auto">
            {(['All', 'Refrigerator', 'Freezer', 'Pantry', 'Countertop'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setStorageFilter(loc)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  storageFilter === loc
                    ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                    : 'text-[#5E6D63] dark:text-[#9BB0A3] hover:text-[#1A241E] dark:hover:text-[#EDF3EE]'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          {/* Month stepper */}
          <div className="flex items-center gap-1 bg-[#EFEAE0]/80 dark:bg-[#193024] p-0.5 rounded-lg border border-white/60 dark:border-[#2C4B3A] shrink-0">
            <button
              type="button"
              onClick={() => {
                setCursorDate(new Date(year, month - 1, 1));
                setSelectedDate(null);
              }}
              className="p-1.5 hover:bg-[#FFFEFB] dark:hover:bg-[#274B38] rounded-md text-[#4A5A4F] dark:text-[#CBE3D2] cursor-pointer transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(null);
              }}
              className="px-2.5 py-1 text-[11px] font-semibold text-[#1B4332] dark:text-[#EDF3EE] hover:bg-[#FFFEFB] dark:hover:bg-[#274B38] rounded-md cursor-pointer transition-colors whitespace-nowrap"
            >
              {monthLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                setCursorDate(new Date(year, month + 1, 1));
                setSelectedDate(null);
              }}
              className="p-1.5 hover:bg-[#FFFEFB] dark:hover:bg-[#274B38] rounded-md text-[#4A5A4F] dark:text-[#CBE3D2] cursor-pointer transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Recharts Calendar Heatmap Matrix */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#F5F2EB] dark:bg-[#14261D] border border-[#E0DACB] dark:border-[#223B2E]" />
                <span>None</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#C3E2CB] dark:bg-[#234F39] border border-[#52796F] dark:border-[#529671]" />
                <span>Safe (&gt;{alertDays}d)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#FDE68A] dark:bg-[#5E3612] border border-[#D97706]" />
                <span>Elevated (1–{alertDays}d)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#FECACA] dark:bg-[#6B2125] border border-[#DC2626] dark:border-[#EF4444]" />
                <span>Today / Expired</span>
              </span>
            </div>

            <span className="font-mono tabular-nums text-[11px]">
              {monthItemsCount} items · {monthRiskWeightKg} kg · {formatCurrency(monthRiskValueUsd, currency)}
            </span>
          </div>

          <div
            ref={chartBoxRef}
            className="w-full"
            style={{ height: totalWeeks >= 6 ? 320 : 280 }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 12, bottom: 8, left: 4 }}>
                <XAxis
                  type="number"
                  dataKey="col"
                  domain={[-0.5, 6.5]}
                  ticks={[0, 1, 2, 3, 4, 5, 6]}
                  tickFormatter={(val: number) => WEEKDAYS[val] ?? ''}
                  orientation="top"
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                  height={22}
                  tick={{ fontSize: 11, fontWeight: 600, fill: isDark ? '#9BB0A3' : '#5E6D63' }}
                />
                <YAxis
                  type="number"
                  dataKey="row"
                  domain={[-0.5, totalWeeks - 0.5]}
                  ticks={Array.from({ length: totalWeeks }, (_, idx) => idx)}
                  tickFormatter={(val: number) => `W${val + 1}`}
                  reversed
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                  width={30}
                  tick={{
                    fontSize: 10,
                    fontFamily: 'JetBrains Mono, monospace',
                    fill: isDark ? '#7A9485' : '#8A968E',
                  }}
                />
                <Tooltip
                  cursor={false}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const cell = payload[0]?.payload as HeatmapCellDatum | undefined;
                    if (!cell) return null;

                    return (
                      <div
                        className="rounded-xl px-3.5 py-2.5 text-xs shadow-lg min-w-[210px] max-w-[260px]"
                        style={{
                          backgroundColor: isDark ? 'rgba(19, 36, 27, 0.96)' : 'rgba(255, 254, 251, 0.96)',
                          border: isDark
                            ? '1px solid rgba(132, 169, 140, 0.32)'
                            : '1px solid rgba(222, 216, 201, 0.95)',
                          color: isDark ? '#EDF3EE' : '#1A241E',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-black/5 dark:border-white/10">
                          <span className="font-bold">
                            {formatLocalizedDate(cell.dateStr, language)}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums opacity-80">
                            {cell.count} {cell.count === 1 ? 'item' : 'items'}
                          </span>
                        </div>
                        <p
                          className={`text-[11px] font-semibold mb-1.5 ${
                            cell.riskTier === 'critical'
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                              : cell.riskTier === 'elevated'
                                ? 'text-[#B45309] dark:text-[#FCD34D]'
                                : cell.riskTier === 'safe'
                                  ? 'text-[#1B4332] dark:text-[#9FD3B2]'
                                  : 'text-[#6B7A70] dark:text-[#9BB0A3]'
                          }`}
                        >
                          {getRiskLabel(cell.riskTier, cell.daysFromToday)}
                        </p>
                        {cell.count > 0 ? (
                          <div className="space-y-1">
                            {cell.items.slice(0, 3).map((item) => (
                              <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="truncate">{item.name}</span>
                                <span className="font-mono tabular-nums opacity-75 shrink-0">
                                  {item.weightKg} kg
                                </span>
                              </div>
                            ))}
                            {cell.items.length > 3 && (
                              <p className="text-[10px] opacity-70">
                                +{cell.items.length - 3} more · click tile to inspect
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] opacity-75">No spoilage risk recorded for this date.</p>
                        )}
                      </div>
                    );
                  }}
                />
                <Scatter data={cells} shape={renderHeatmapTile} isAnimationActive={false} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Selected Day / Spoilage Hotspot Inspector */}
        <div className="lg:col-span-4 lg:border-l border-white/60 dark:border-[#244031] lg:pl-6 space-y-4">
          {activeSelectedCell ? (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EFEAE0] dark:border-[#213B2D]">
                <div>
                  <p className="text-xs font-medium text-[#52796F] dark:text-[#84A98C]">
                    Selected Expiry Date
                  </p>
                  <h3 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] mt-0.5">
                    {formatLocalizedDate(activeSelectedCell.dateStr, language)}
                  </h3>
                  <p className="text-[11px] font-mono tabular-nums text-[#6B7A70] dark:text-[#9BB0A3] mt-0.5">
                    {getRiskLabel(activeSelectedCell.riskTier, activeSelectedCell.daysFromToday)} ·{' '}
                    {activeSelectedCell.weightKg} kg
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#1E3529] dark:hover:bg-[#274B38] text-[#1A241E] dark:text-[#EDF3EE] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                >
                  Month Summary
                </button>
              </div>

              {activeSelectedCell.items.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <Sprout className="w-6 h-6 mx-auto text-[#52796F] dark:text-[#84A98C]" />
                  <p className="text-sm font-semibold text-[#143325] dark:text-[#EDF3EE]">
                    Zero spoilage risk on this date
                  </p>
                  <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                    No active {storageFilter === 'All' ? 'pantry' : storageFilter.toLowerCase()} items expire on{' '}
                    {formatLocalizedDate(activeSelectedCell.dateStr, language)}.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFEAE0] dark:divide-[#213B2D] max-h-[245px] overflow-y-auto pr-1">
                  {activeSelectedCell.items.map((item) => {
                    const isExpired = activeSelectedCell.daysFromToday < 0;
                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-[#6B7A70] dark:text-[#9BB0A3]">
                            {item.quantity} {item.unit} · {item.storageLocation} ·{' '}
                            {formatCurrency(item.estimatedValue, currency)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onItemAction(item.id, 'consume')}
                            title={t.actionConsumed}
                            className="p-1.5 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] rounded-md cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          {!isExpired && (
                            <button
                              type="button"
                              onClick={() => onOpenDonateModal(item)}
                              title={t.actionDonate}
                              className="p-1.5 bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#21382B] dark:hover:bg-[#2B4837] text-[#1A241E] dark:text-[#EDF3EE] rounded-md cursor-pointer"
                            >
                              <HeartHandshake className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onItemAction(item.id, 'waste')}
                            title={t.actionDiscard}
                            className="p-1.5 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="pb-3 border-b border-[#EFEAE0] dark:border-[#213B2D]">
                <p className="text-xs font-medium text-[#52796F] dark:text-[#84A98C]">
                  {monthLabel} Risk Hotspots
                </p>
                <h3 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE] mt-0.5">
                  Peak Spoilage Windows
                </h3>
                <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
                  Click a hotspot below or any tile on the heatmap to act on items.
                </p>
              </div>

              {hotspotDays.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <Sprout className="w-6 h-6 mx-auto text-[#52796F] dark:text-[#84A98C]" />
                  <p className="text-sm font-semibold text-[#143325] dark:text-[#EDF3EE]">
                    No expirations this month
                  </p>
                  <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
                    Switch months, clear the zone filter, or add groceries in Pantry.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFEAE0] dark:divide-[#213B2D]">
                  {hotspotDays.map((day) => {
                    const RiskIcon =
                      day.riskTier === 'critical'
                        ? AlertTriangle
                        : day.riskTier === 'elevated'
                          ? Clock
                          : Sprout;
                    const riskColor =
                      day.riskTier === 'critical'
                        ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                        : day.riskTier === 'elevated'
                          ? 'text-[#B45309] dark:text-[#FCD34D]'
                          : 'text-[#1B4332] dark:text-[#9FD3B2]';

                    return (
                      <button
                        key={day.dateStr}
                        type="button"
                        onClick={() => setSelectedDate(day.dateStr)}
                        className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-[#EFEAE0]/50 dark:hover:bg-[#1A3326]/60 rounded-lg px-2 -mx-2 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <RiskIcon className={`w-3.5 h-3.5 shrink-0 ${riskColor}`} />
                            <span className="text-xs font-semibold text-[#1A241E] dark:text-[#EDF3EE]">
                              {formatLocalizedDate(day.dateStr, language)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B7A70] dark:text-[#9BB0A3] truncate mt-0.5">
                            {day.items.map((i) => i.name).join(', ')}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`font-mono text-xs font-bold tabular-nums ${riskColor}`}>
                            {day.count} {day.count === 1 ? 'item' : 'items'}
                          </p>
                          <p className="font-mono text-[10px] tabular-nums text-[#6B7A70] dark:text-[#9BB0A3]">
                            {day.weightKg} kg
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-[#EFEAE0] dark:border-[#213B2D] flex items-center justify-between text-xs">
                <span className="text-[#5E6D63] dark:text-[#9BB0A3]">Need full timeline?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('calendar')}
                  className="font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Open Calendar →
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
