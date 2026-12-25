import { Calendar as CalendarIcon, Check, ChevronLeft, ChevronRight, HeartHandshake, Sprout, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import { formatLocalizedDate, getDaysRemainingClient, TranslationPack } from '../i18n';
import type { FoodItem, SupportedLanguage } from '../types';
import { EmptyState } from './ui/MotionPrimitives';

interface CalendarTimelineViewProps {
  items: FoodItem[];
  t: TranslationPack;
  language: SupportedLanguage;
  onItemAction: (itemId: string, action: 'consume' | 'waste') => Promise<void>;
  onOpenDonateModal: (item: FoodItem) => void;
}

export function CalendarTimelineView({
  items,
  t,
  language,
  onItemAction,
  onOpenDonateModal,
}: CalendarTimelineViewProps) {
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<'today' | '3day' | '7day' | 'expired'>('3day');

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const monthLabel = cursorDate.toLocaleDateString(
    language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-US',
    { month: 'long', year: 'numeric' }
  );

  const itemsByDate = useMemo(() => {
    const map = new Map<string, FoodItem[]>();
    for (const item of items) {
      const list = map.get(item.expiryDate) || [];
      list.push(item);
      map.set(item.expiryDate, list);
    }
    return map;
  }, [items]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [year, month]);

  const timelineItems = useMemo(() => {
    if (selectedDay) {
      return (itemsByDate.get(selectedDay) || []).sort((a, b) => a.name.localeCompare(b.name));
    }
    return items
      .filter((item) => {
        const diff = getDaysRemainingClient(item.expiryDate);
        if (timelineFilter === 'today') return diff === 0;
        if (timelineFilter === '3day') return diff >= 0 && diff <= 3;
        if (timelineFilter === '7day') return diff >= 0 && diff <= 7;
        if (timelineFilter === 'expired') return diff < 0;
        return true;
      })
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [items, itemsByDate, selectedDay, timelineFilter]);

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.calendarTitle}</h2>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Click any date to inspect expiring items or filter by upcoming timeframe
          </p>
        </div>
        {selectedDay && (
          <button
            type="button"
            onClick={() => setSelectedDay(null)}
            className="px-3.5 py-2 bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#1E3529] dark:hover:bg-[#274636] text-xs font-semibold text-[#1A241E] dark:text-[#EDF3EE] rounded-lg cursor-pointer self-start"
          >
            Clear Date Filter ({formatLocalizedDate(selectedDay, language)})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Monthly Calendar Grid */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-6">
          <div className="flex items-center justify-between border-b border-white/60 dark:border-[#244031] pb-4 mb-4">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-[#1B4332] dark:text-[#84A98C]" />
              <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">{monthLabel}</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCursorDate(new Date(year, month - 1, 1))}
                className="p-1.5 hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg text-[#4A5A4F] dark:text-[#9BB0A3] cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDay(null);
                }}
                className="px-2.5 py-1 text-xs font-medium bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#1E3529] dark:hover:bg-[#274636] rounded-md text-[#1A241E] dark:text-[#EDF3EE] cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCursorDate(new Date(year, month + 1, 1))}
                className="p-1.5 hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg text-[#4A5A4F] dark:text-[#9BB0A3] cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#6B7A70] dark:text-[#9BB0A3] pb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateStr || !cell.dayNum) {
                return <div key={`empty_${idx}`} className="h-20 rounded-lg bg-[#FBF9F4]/50 dark:bg-[#102018]/40" />;
              }
              const dayItems = itemsByDate.get(cell.dateStr) || [];
              const isToday = cell.dateStr === todayStr;
              const isSelected = cell.dateStr === selectedDay;
              const diff = getDaysRemainingClient(cell.dateStr);

              const hasExpired = dayItems.length > 0 && diff < 0;
              const hasUrgent = dayItems.length > 0 && diff >= 0 && diff <= 3;

              return (
                <motion.button
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDay(isSelected ? null : cell.dateStr)}
                  className={`h-20 p-2 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] border-[#143325] dark:border-[#84A98C]/50 shadow-md'
                      : isToday
                        ? 'bg-[#E9F0EA]/85 dark:bg-[#1E3B2C] border-[#84A98C] dark:border-[#52796F] text-[#143325] dark:text-[#EDF3EE]'
                        : 'bg-white/60 dark:bg-[#15281E]/75 hover:bg-[#EFEAE0]/80 dark:hover:bg-[#1D3529] border-white/70 dark:border-[#244031] text-[#1A241E] dark:text-[#EDF3EE]'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {cell.dayNum}
                    </span>
                    {dayItems.length > 0 && (
                      <span
                        className={`font-mono text-[10px] font-bold tabular-nums ${
                          isSelected
                            ? 'text-[#D2E0D5]'
                            : hasExpired
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                              : hasUrgent
                                ? 'text-[#B45309] dark:text-[#FCD34D]'
                                : 'text-[#2D6A4F] dark:text-[#84A98C]'
                        }`}
                      >
                        {dayItems.length}
                      </span>
                    )}
                  </div>
                  {dayItems.length > 0 && (
                    <div
                      className={`text-[10px] truncate w-full ${
                        isSelected ? 'text-[#E9F0EA]' : 'text-[#526056] dark:text-[#9BB0A3]'
                      }`}
                    >
                      {dayItems[0].name}
                    </div>
                  )}
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Timeline List View */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 flex flex-col">
          <div className="flex flex-col gap-3 border-b border-white/60 dark:border-[#244031] pb-4 mb-3">
            <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
              {selectedDay
                ? `Expiring on ${formatLocalizedDate(selectedDay, language)}`
                : 'Expiry Timeline'}
            </h3>
            {!selectedDay && (
              <div className="flex items-center gap-1 p-1 bg-[#EFEAE0] dark:bg-[#182E22] rounded-lg self-start">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: '3day', label: '3-Day' },
                    { id: '7day', label: '7-Day' },
                    { id: 'expired', label: 'Expired' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTimelineFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      timelineFilter === tab.id
                        ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                        : 'text-[#526056] dark:text-[#9BB0A3] hover:text-[#1A241E] dark:hover:text-[#EDF3EE]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 divide-y divide-[#EFEAE0] dark:divide-[#213B2D] overflow-y-auto max-h-[470px]">
            {timelineItems.length === 0 ? (
              <EmptyState
                icon={Sprout}
                title="No items in this window"
                description="Select another calendar date or switch timeframe tabs to inspect upcoming expiry dates."
              />
            ) : (
              timelineItems.map((item) => {
                const days = getDaysRemainingClient(item.expiryDate);
                const isExpired = days < 0;
                const statusText = isExpired
                  ? `${t.statusExpired} (${Math.abs(days)}d ago)`
                  : days === 0
                    ? t.statusToday
                    : `${days}d left`;

                return (
                  <div key={item.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                        {item.name}
                      </p>
                      <p className="text-xs font-mono text-[#6B7A70] dark:text-[#9BB0A3] tabular-nums mt-0.5">
                        {item.quantity} {item.unit} · {formatLocalizedDate(item.expiryDate, language)} ·{' '}
                        <span
                          className={
                            isExpired || days === 0
                              ? 'text-[#B91C1C] dark:text-[#FCA5A5] font-semibold'
                              : days <= 3
                                ? 'text-[#B45309] dark:text-[#FCD34D] font-semibold'
                                : 'text-[#2D6A4F] dark:text-[#84A98C] font-semibold'
                          }
                        >
                          {statusText}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onItemAction(item.id, 'consume')}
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
                        onClick={() => void onItemAction(item.id, 'waste')}
                        title={t.actionDiscard}
                        className="p-1.5 text-[#B45309] dark:text-[#FCD34D] hover:bg-[#FEF3C7] dark:hover:bg-[#3A2714] rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
