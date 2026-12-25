import {
  Camera,
  Check,
  Edit3,
  HeartHandshake,
  PackageOpen,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENCY_META,
  formatCurrency,
  formatLocalizedDate,
  getDaysRemainingClient,
  TranslationPack,
} from '../i18n';
import { apiRequest, uploadImageFile } from '../lib/api';
import { DONATION_SUGGESTION_MIN_DAYS, rankCharitiesForItem } from '../lib/charityMatcher';
import { estimateShelfLife } from '../lib/shelfLife';
import {
  Charity,
  FOOD_CATEGORIES,
  FoodCategory,
  FoodItem,
  StorageLocation,
  SupportedCurrency,
  SupportedLanguage,
} from '../types';
import { BarcodeLookupResult, BarcodeScannerModal } from './BarcodeScannerModal';
import { EmptyState } from './ui/MotionPrimitives';

interface InventoryViewProps {
  items: FoodItem[];
  charities: Charity[];
  t: TranslationPack;
  language: SupportedLanguage;
  currency: SupportedCurrency;
  alertDays: number;
  initialSearchQuery?: string;
  defaultStorageLocation?: StorageLocation;
  onRefresh: () => Promise<void>;
  onItemAction: (itemId: string, action: 'consume' | 'waste') => Promise<void>;
  onOpenDonateModal: (item: FoodItem, charityId?: string) => void;
}

const STORAGE_LOCATIONS: StorageLocation[] = ['Refrigerator', 'Freezer', 'Pantry', 'Countertop'];

export function InventoryView({
  items,
  charities,
  t,
  language,
  currency,
  alertDays,
  initialSearchQuery = '',
  defaultStorageLocation = 'Refrigerator',
  onRefresh,
  onItemAction,
  onOpenDonateModal,
}: InventoryViewProps) {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'today' | 'soon' | 'fresh' | 'expired'>('all');
  const [sortBy, setSortBy] = useState<'expiry' | 'name' | 'value'>('expiry');

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const [formOpen, setFormOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FoodItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const currencyMeta = CURRENCY_META[currency] || CURRENCY_META.INR;
  const formatInputVal = (usdAmt: number) =>
    currency === 'INR'
      ? String(Math.round(usdAmt * currencyMeta.rate))
      : (usdAmt * currencyMeta.rate).toFixed(2);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<FoodCategory>('Vegetables');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [weightKg, setWeightKg] = useState('0.5');
  const [estimatedValue, setEstimatedValue] = useState(() => formatInputVal(4.5));
  const [expiryDate, setExpiryDate] = useState(() => estimateShelfLife({ category: 'Vegetables', storageLocation: defaultStorageLocation }).expiryDate);
  const [storageLocation, setStorageLocation] = useState<StorageLocation>(defaultStorageLocation);
  const [barcode, setBarcode] = useState('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [manualExpiryOverride, setManualExpiryOverride] = useState(false);
  const [manualCategoryOverride, setManualCategoryOverride] = useState(false);
  const [manualLocationOverride, setManualLocationOverride] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const shelfEstimate = useMemo(
    () => estimateShelfLife({ name, category, storageLocation }),
    [name, category, storageLocation]
  );

  function openCreateModal() {
    const initialCategory: FoodCategory = 'Vegetables';
    const initialEst = estimateShelfLife({ category: initialCategory, storageLocation: defaultStorageLocation });
    setEditingItem(null);
    setName('');
    setCategory(initialCategory);
    setQuantity('1');
    setUnit('pcs');
    setWeightKg('0.5');
    setEstimatedValue(formatInputVal(4.5));
    setExpiryDate(initialEst.expiryDate);
    setStorageLocation(defaultStorageLocation);
    setBarcode('');
    setImageUrl('');
    setManualExpiryOverride(false);
    setManualCategoryOverride(false);
    setManualLocationOverride(false);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(item: FoodItem) {
    setEditingItem(item);
    setName(item.name);
    setCategory(item.category);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setWeightKg(String(item.weightKg));
    setEstimatedValue(formatInputVal(item.estimatedValue));
    setExpiryDate(item.expiryDate);
    setStorageLocation(item.storageLocation);
    setBarcode(item.barcode || '');
    setImageUrl(item.imageUrl || '');
    setManualExpiryOverride(true);
    setManualCategoryOverride(true);
    setManualLocationOverride(true);
    setFormError(null);
    setFormOpen(true);
  }

  function handleNameChange(nextName: string) {
    setName(nextName);
    if (!editingItem) {
      const prelim = estimateShelfLife({ name: nextName });
      const nextCat = !manualCategoryOverride && prelim.suggestedCategory ? prelim.suggestedCategory : category;
      const nextLoc = !manualLocationOverride && prelim.suggestedLocation ? prelim.suggestedLocation : storageLocation;
      if (!manualCategoryOverride && prelim.suggestedCategory) {
        setCategory(prelim.suggestedCategory);
      }
      if (!manualLocationOverride && prelim.suggestedLocation) {
        setStorageLocation(prelim.suggestedLocation);
      }
      if (!manualExpiryOverride) {
        const finalEst = estimateShelfLife({ name: nextName, category: nextCat, storageLocation: nextLoc });
        setExpiryDate(finalEst.expiryDate);
      }
    }
  }

  function handleCategoryChange(nextCategory: FoodCategory) {
    setCategory(nextCategory);
    setManualCategoryOverride(true);
    if (!manualExpiryOverride) {
      const est = estimateShelfLife({ name, category: nextCategory, storageLocation });
      setExpiryDate(est.expiryDate);
    }
  }

  function handleLocationChange(nextLocation: StorageLocation) {
    setStorageLocation(nextLocation);
    setManualLocationOverride(true);
    if (!manualExpiryOverride) {
      const est = estimateShelfLife({ name, category, storageLocation: nextLocation });
      setExpiryDate(est.expiryDate);
    }
  }

  function handleExpiryChange(nextDate: string) {
    setExpiryDate(nextDate);
    setManualExpiryOverride(true);
  }

  function handleResetAutoExpiry() {
    setExpiryDate(shelfEstimate.expiryDate);
    setManualExpiryOverride(false);
  }

  function handleBarcodeDetected(res: BarcodeLookupResult) {
    setScannerOpen(false);
    setEditingItem(null);
    const detectedName = res.name || '';
    const prelim = estimateShelfLife({ name: detectedName, category: res.category });
    const detectedCat = res.category || prelim.suggestedCategory || 'Pantry Staples';
    const detectedLoc = res.suggestedLocation || prelim.suggestedLocation || 'Pantry';
    const finalEst = estimateShelfLife({ name: detectedName, category: detectedCat, storageLocation: detectedLoc });
    const hasQrPrintedExpiry = Boolean(res.expiryReason?.toLowerCase().includes('qr code'));

    setName(detectedName);
    setCategory(detectedCat);
    setQuantity(String(res.quantity || 1));
    setUnit(res.unit || 'pack');
    setWeightKg(String(res.weightKg || 0.5));
    setEstimatedValue(formatInputVal(res.estimatedValueUsd ?? 2.5));
    setStorageLocation(detectedLoc);
    setExpiryDate(res.estimatedExpiryDate || finalEst.expiryDate);
    setBarcode(res.barcode);
    setImageUrl(res.imageUrl || '');
    setManualExpiryOverride(hasQrPrintedExpiry);
    setManualCategoryOverride(Boolean(res.category));
    setManualLocationOverride(Boolean(res.suggestedLocation));
    setFormError(null);
    setFormOpen(true);
  }

  async function handleQuickAddScanned(res: BarcodeLookupResult) {
    const detectedName = res.name || `Item #${res.barcode}`;
    const prelim = estimateShelfLife({ name: detectedName, category: res.category });
    const detectedCat = res.category || prelim.suggestedCategory || 'Pantry Staples';
    const detectedLoc = res.suggestedLocation || prelim.suggestedLocation || 'Pantry';
    const finalEst = estimateShelfLife({ name: detectedName, category: detectedCat, storageLocation: detectedLoc });

    await apiRequest('/api/inventory', {
      method: 'POST',
      body: JSON.stringify({
        name: detectedName,
        category: detectedCat,
        quantity: res.quantity || 1,
        unit: res.unit || 'pack',
        weightKg: res.weightKg || 0.5,
        estimatedValue: res.estimatedValueUsd ?? 2.5,
        expiryDate: res.estimatedExpiryDate || finalEst.expiryDate,
        storageLocation: detectedLoc,
        barcode: res.barcode || undefined,
        imageUrl: res.imageUrl || undefined,
      }),
    });
    await onRefresh();
  }

  async function handleFoodPhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadingImage(true);
    try {
      const res = await uploadImageFile('food-image', file);
      setImageUrl(res.url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to upload food photo.');
    } finally {
      setUploadingImage(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const enteredValue = Number(estimatedValue) || 0;
      const baseUsdValue = Number((enteredValue / currencyMeta.rate).toFixed(4));
      const payload = {
        name,
        category,
        quantity: Number(quantity) || 1,
        unit,
        weightKg: Number(weightKg) || 0.5,
        estimatedValue: baseUsdValue,
        expiryDate,
        storageLocation,
        barcode: barcode || undefined,
        imageUrl: imageUrl || undefined,
      };
      if (editingItem) {
        await apiRequest(`/api/inventory/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/inventory', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save item.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(itemId: string) {
    await apiRequest(`/api/inventory/${itemId}`, { method: 'DELETE' });
    await onRefresh();
  }

  const filteredItems = useMemo(() => {
    return items
      .filter((item) => {
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          if (
            !item.name.toLowerCase().includes(q) &&
            !item.category.toLowerCase().includes(q) &&
            !(item.barcode || '').includes(q)
          ) {
            return false;
          }
        }
        if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
          return false;
        }
        const days = getDaysRemainingClient(item.expiryDate);
        if (statusFilter === 'today') return days === 0;
        if (statusFilter === 'soon') return days > 0 && days <= alertDays;
        if (statusFilter === 'fresh') return days > alertDays;
        if (statusFilter === 'expired') return days < 0;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'value') return b.estimatedValue - a.estimatedValue;
        return a.expiryDate.localeCompare(b.expiryDate);
      });
  }, [items, searchQuery, categoryFilter, statusFilter, sortBy, alertDays]);

  const inputClass =
    'w-full px-3.5 py-2 text-sm bg-[#FBF9F4] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]';
  const selectClass =
    'px-3 py-2 text-xs bg-white/75 dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]';

  return (
    <div className="space-y-6">
      {/* Header & Action Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.navInventory}</h2>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">{t.pantrySubtitle}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="px-4 py-2 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScanBarcode className="w-4 h-4" />
            <span>{t.scanBarcode}</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addFoodItem}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#6B7A70] dark:text-[#9BB0A3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search food or barcode..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white/75 dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className={selectClass}
            aria-label="Filter by category"
          >
            <option value="ALL">All 11 Categories</option>
            {FOOD_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t.categories[cat]}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'expiry' | 'name' | 'value')}
            className={selectClass}
            aria-label="Sort inventory"
          >
            <option value="expiry">Sort: Nearest Expiry</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="value">Sort: Highest Value</option>
          </select>
        </div>

        {/* Interactive Segmented Status Filter */}
        <div className="flex items-center gap-1 p-1 bg-[#EFEAE0]/75 dark:bg-[#182E22] backdrop-blur-sm border border-white/60 dark:border-[#2C4B3A] rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'today', label: 'Today' },
              { id: 'soon', label: `${alertDays}-Day` },
              { id: 'fresh', label: t.statusFresh },
              { id: 'expired', label: t.statusExpired },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#FFFEFB] dark:bg-[#2D6A4F] text-[#1B4332] dark:text-[#FBF9F4] shadow-xs'
                  : 'text-[#526056] dark:text-[#9BB0A3] hover:text-[#1A241E] dark:hover:text-[#EDF3EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pantry Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <EmptyState
            icon={PackageOpen}
            title="No matching pantry items"
            description="Try adjusting your search or filter, or add groceries manually or via barcode scan."
            actionLabel={searchQuery ? 'Clear Search' : t.addFoodItem}
            onAction={() => {
              if (searchQuery) {
                setSearchQuery('');
              } else {
                openCreateModal();
              }
            }}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/60 dark:border-[#244031] bg-[#FBF9F4]/60 dark:bg-[#14271D]/70 text-[11px] font-semibold text-[#5E6D63] dark:text-[#9BB0A3]">
                  <th className="py-3 px-4">Item & Location</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Qty / Weight</th>
                  <th className="py-3 px-4 text-right">Value</th>
                  <th className="py-3 px-4">Expiry & Countdown</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAE0]/70 dark:divide-[#213B2D] text-sm">
                {filteredItems.map((item) => {
                  const days = getDaysRemainingClient(item.expiryDate);
                  const isExpired = days < 0;
                  const isToday = days === 0;
                  const isSoon = days > 0 && days <= alertDays;

                  const countdownLabel = isExpired
                    ? `${t.statusExpired} · ${Math.abs(days)}d ago`
                    : isToday
                      ? t.statusToday
                      : `${days}d left`;

                  const countdownTone = isExpired
                    ? 'text-[#991B1B] dark:text-[#FCA5A5]'
                    : isToday
                      ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                      : isSoon
                        ? 'text-[#B45309] dark:text-[#FCD34D]'
                        : 'text-[#2D6A4F] dark:text-[#84A98C]';

                  const isEligibleEarlyDonation = item.status === 'active' && days > DONATION_SUGGESTION_MIN_DAYS;
                  const topCharityMatch = isEligibleEarlyDonation
                    ? rankCharitiesForItem(item, charities)[0] || null
                    : null;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[#FBF9F4] dark:hover:bg-[#193024]/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-10 h-10 rounded-xl object-cover border border-white/60 dark:border-[#2C4B3A] shrink-0 shadow-xs"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-[#E9F0EA]/80 dark:bg-[#1E3B2C] border border-[#C6D8C9]/70 dark:border-[#2C4B3A] flex items-center justify-center shrink-0">
                              <Utensils className="w-4 h-4 text-[#52796F] dark:text-[#84A98C]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1A241E] dark:text-[#EDF3EE] truncate">
                              {item.name}
                            </div>
                            <div className="text-xs text-[#6B7A70] dark:text-[#9BB0A3] font-mono">
                              {item.storageLocation}
                              {item.barcode ? ` · #${item.barcode}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#4A5A4F] dark:text-[#B6C7BC]">
                        {t.categories[item.category]}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-[#1A241E] dark:text-[#EDF3EE] tabular-nums">
                        {item.quantity} {item.unit} · {item.weightKg} kg
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-[#1A241E] dark:text-[#EDF3EE] tabular-nums">
                        {formatCurrency(item.estimatedValue, currency)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs text-[#4A5A4F] dark:text-[#B6C7BC] font-mono tabular-nums">
                          {formatLocalizedDate(item.expiryDate, language)}
                        </div>
                        <div className={`text-xs font-semibold font-mono tabular-nums ${countdownTone}`}>
                          {countdownLabel}
                        </div>
                        {topCharityMatch && (
                          <button
                            type="button"
                            onClick={() => onOpenDonateModal(item, topCharityMatch.charity.id)}
                            className="mt-1 text-[11px] font-medium text-[#1B4332] dark:text-[#9FD3B2] hover:underline flex items-center gap-1 cursor-pointer text-left"
                            title={`Suggested nearby charity for unconsumed >5d surplus`}
                          >
                            <HeartHandshake className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[200px]">
                              Suggest: {topCharityMatch.charity.name} ({topCharityMatch.distanceKm} km)
                            </span>
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void onItemAction(item.id, 'consume')}
                            title={t.actionConsumed}
                            className="p-1.5 text-[#1B4332] dark:text-[#CBE3D2] bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] rounded-md transition-colors cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          {!isExpired && (
                            <button
                              type="button"
                              onClick={() => onOpenDonateModal(item, topCharityMatch?.charity.id)}
                              title={
                                topCharityMatch
                                  ? `${t.actionDonate} · ${topCharityMatch.charity.name}`
                                  : t.actionDonate
                              }
                              className="p-1.5 text-[#1A241E] dark:text-[#EDF3EE] bg-[#EFEAE0] hover:bg-[#DED8C9] dark:bg-[#21382B] dark:hover:bg-[#2B4837] rounded-md transition-colors cursor-pointer"
                            >
                              <HeartHandshake className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onItemAction(item.id, 'waste')}
                            title={t.actionDiscard}
                            className="p-1.5 text-[#B45309] dark:text-[#FCD34D] hover:bg-[#FEF3C7] dark:hover:bg-[#3A2714] rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title={t.actionEdit}
                            className="p-1.5 text-[#526056] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item.id)}
                            title={t.actionDelete}
                            className="p-1.5 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] rounded-md transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Food Item Modal */}
      <AnimatePresence>
        {formOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#102A1E]/45 dark:bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg glass-panel rounded-2xl p-6 space-y-5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#EFEAE0] dark:border-[#244031] pb-4">
                <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
                  {editingItem ? 'Edit Food Item' : 'Add Custom Food Item'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="p-1.5 text-[#5E6D63] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div className="text-xs text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#3B181A] border border-[#FECACA] dark:border-[#991B1B] rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <form onSubmit={handleSaveItem} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                    Food Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g. Organic Greek Yogurt, Paneer, Spinach, Basmati Rice"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => handleCategoryChange(e.target.value as FoodCategory)}
                      className={inputClass}
                    >
                      {FOOD_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {t.categories[c]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                      Storage Location
                    </label>
                    <select
                      value={storageLocation}
                      onChange={(e) => handleLocationChange(e.target.value as StorageLocation)}
                      className={inputClass}
                    >
                      {STORAGE_LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                      Quantity
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      required
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder="pcs, packs"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                      Weight (kg)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0.05"
                      required
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                      Value ({currencyMeta.symbol})
                    </label>
                    <input
                      type="number"
                      step={currency === 'INR' ? '1' : '0.1'}
                      min="0"
                      required
                      value={estimatedValue}
                      onChange={(e) => setEstimatedValue(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC]">
                        Expiry Date
                      </label>
                      {!manualExpiryOverride ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2D6A4F] dark:text-[#84A98C]">
                          <Sparkles className="w-3 h-3" />
                          <span>Auto-detected</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleResetAutoExpiry}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Auto (+{shelfEstimate.daysAhead}d)</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="date"
                      required
                      value={expiryDate}
                      onChange={(e) => handleExpiryChange(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                    <p className="mt-1 text-[11px] text-[#5E6D63] dark:text-[#9BB0A3] truncate">
                      {!manualExpiryOverride
                        ? `+${shelfEstimate.daysAhead}d · ${shelfEstimate.reason}`
                        : `Custom date · Auto estimate is +${shelfEstimate.daysAhead}d`}
                    </p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC]">
                        Barcode / QR (Optional)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setFormOpen(false);
                          setScannerOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline cursor-pointer"
                      >
                        <ScanBarcode className="w-3 h-3" />
                        <span>Scan with Camera</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="EAN / UPC / QR"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1.5">
                    Item Photo (Optional · Supabase Storage)
                  </label>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FBF9F4]/80 dark:bg-[#13241B] border border-[#DED8C9] dark:border-[#2C4B3A]">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={name || 'Food preview'}
                        className="w-14 h-14 rounded-xl object-cover border border-[#C6D8C9] dark:border-[#345C46] shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#E9F0EA]/70 dark:bg-[#1E3B2C] flex items-center justify-center shrink-0">
                        <Camera className="w-5 h-5 text-[#52796F] dark:text-[#84A98C]" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-[#1A241E] dark:text-[#EDF3EE]">
                        {imageUrl ? 'Photo attached to pantry record' : 'Attach a quick photo of packaging or produce'}
                      </p>
                      <p className="text-[11px] text-[#6B7A70] dark:text-[#9BB0A3]">
                        JPG, PNG, or WebP · Max 5 MB
                      </p>
                    </div>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleFoodPhotoSelected(e)}
                      className="hidden"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => photoInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {uploadingImage ? 'Uploading...' : imageUrl ? 'Replace' : 'Upload'}
                      </button>
                      {imageUrl && (
                        <button
                          type="button"
                          onClick={() => setImageUrl('')}
                          className="p-1.5 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3B181A] rounded-lg cursor-pointer"
                          title="Remove photo"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EFEAE0] dark:border-[#244031]">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-[#526056] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg cursor-pointer"
                  >
                    {t.actionCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploadingImage}
                    className="px-4 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : t.actionSave}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR & Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerOpen}
        currency={currency}
        language={language}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
        onQuickAdd={handleQuickAddScanned}
      />
    </div>
  );
}
