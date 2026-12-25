import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  LocateFixed,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Plus,
  ShieldAlert,
  Sparkles,
  Sprout,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  formatCurrency,
  formatLocalizedDate,
  getDaysRemainingClient,
  TranslationPack,
} from '../i18n';
import { apiRequest, DispatchQueueEntry, streamAiDonationDispatch } from '../lib/api';
import {
  Coordinates,
  DONATION_SUGGESTION_MIN_DAYS,
  getCharityDistanceKm,
  rankCharitiesForItem,
} from '../lib/charityMatcher';
import {
  Charity,
  Donation,
  DonationOutreachAttempt,
  DonationStatus,
  FOOD_CATEGORIES,
  FoodCategory,
  FoodItem,
  SupportedCurrency,
  SupportedLanguage,
} from '../types';
import { EmptyState } from './ui/MotionPrimitives';

interface DonationsViewProps {
  items: FoodItem[];
  charities: Charity[];
  donations: Donation[];
  t: TranslationPack;
  language: SupportedLanguage;
  currency: SupportedCurrency;
  preselectedItem: FoodItem | null;
  preselectedCharityId?: string | null;
  onClearPreselected: () => void;
  onRefresh: () => Promise<void>;
}

const LIFECYCLE_STEPS: DonationStatus[] = ['requested', 'accepted', 'collected', 'completed'];

export function DonationsView({
  items,
  charities,
  donations,
  t,
  language,
  currency,
  preselectedItem,
  preselectedCharityId,
  onClearPreselected,
  onRefresh,
}: DonationsViewProps) {
  const eligibleItems = useMemo(
    () => items.filter((i) => i.status === 'active' && getDaysRemainingClient(i.expiryDate) >= 0),
    [items]
  );
  const blockedExpiredItems = useMemo(
    () => items.filter((i) => i.status === 'active' && getDaysRemainingClient(i.expiryDate) < 0),
    [items]
  );

  const [selectedItemId, setSelectedItemId] = useState<string>(
    preselectedItem?.id || eligibleItems[0]?.id || ''
  );
  const [selectedCharityId, setSelectedCharityId] = useState<string>(
    preselectedCharityId || charities[0]?.id || ''
  );
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [pickupWindow, setPickupWindow] = useState('Today, 05:00 PM – 07:00 PM');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [dispatchQueue, setDispatchQueue] = useState<DispatchQueueEntry[]>([]);
  const [activeCall, setActiveCall] = useState<{
    step: number;
    total: number;
    charityName: string;
    contactPhone: string;
    contactEmail: string;
  } | null>(null);
  const [dispatchAttempts, setDispatchAttempts] = useState<DonationOutreachAttempt[]>([]);
  const [dispatchStatusText, setDispatchStatusText] = useState<string | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [applyOpen, setApplyOpen] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgNeighborhood, setOrgNeighborhood] = useState('');
  const [orgAddress, setOrgAddress] = useState('');
  const [orgHours, setOrgHours] = useState('Mon–Sat 09:00 AM – 06:00 PM');
  const [orgPhone, setOrgPhone] = useState('');
  const [orgEmail, setOrgEmail] = useState('');
  const [orgDesc, setOrgDesc] = useState('');
  const [orgCats, setOrgCats] = useState<FoodCategory[]>(['Vegetables', 'Fruits', 'Pantry Staples']);

  useEffect(() => {
    if (preselectedItem?.id) {
      setSelectedItemId(preselectedItem.id);
    }
  }, [preselectedItem?.id]);

  useEffect(() => {
    if (preselectedCharityId) {
      setSelectedCharityId(preselectedCharityId);
    }
  }, [preselectedCharityId]);

  const effectiveItemId = preselectedItem?.id || selectedItemId || eligibleItems[0]?.id || '';
  const selectedItem = useMemo(
    () => eligibleItems.find((i) => i.id === effectiveItemId) || null,
    [eligibleItems, effectiveItemId]
  );

  const recommendedCharitiesForSelected = useMemo(() => {
    if (!selectedItem) return [];
    return rankCharitiesForItem(selectedItem, charities, userCoords);
  }, [selectedItem, charities, userCoords]);

  const selectedItemDaysRemaining = selectedItem
    ? getDaysRemainingClient(selectedItem.expiryDate)
    : 0;
  const showSuggestedCharities =
    Boolean(selectedItem) &&
    selectedItemDaysRemaining > DONATION_SUGGESTION_MIN_DAYS &&
    recommendedCharitiesForSelected.length > 0;

  const effectiveCharityId =
    selectedCharityId ||
    recommendedCharitiesForSelected[0]?.charity.id ||
    charities[0]?.id ||
    '';

  const primaryCharity = useMemo(
    () => charities.find((c) => c.id === effectiveCharityId) || null,
    [charities, effectiveCharityId]
  );

  const orderedPreviewQueue = useMemo(() => {
    const approved = charities.filter((c) => c.status === 'approved');
    const ranked = selectedItem
      ? rankCharitiesForItem(selectedItem, approved, userCoords).map((m) => m.charity)
      : approved
          .slice()
          .sort((a, b) => getCharityDistanceKm(a, userCoords) - getCharityDistanceKm(b, userCoords));
    if (primaryCharity && primaryCharity.status === 'approved') {
      return [primaryCharity, ...ranked.filter((c) => c.id !== primaryCharity.id)];
    }
    return ranked;
  }, [charities, selectedItem, userCoords, primaryCharity]);

  const filteredCharities = useMemo(() => {
    const base =
      categoryFilter === 'ALL'
        ? charities
        : charities.filter((c) => c.acceptedCategories.includes(categoryFilter as FoodCategory));
    return base
      .map((c) => ({
        charity: c,
        distanceKm: getCharityDistanceKm(c, userCoords),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [charities, categoryFilter, userCoords]);

  function handleToggleLocation() {
    if (userCoords) {
      setUserCoords(null);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Browser geolocation is unavailable.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setError('Location permission declined; showing stored charity distances.');
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
    );
  }

  async function handleDonateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!effectiveItemId || !effectiveCharityId) {
      setError('Select an eligible food item and a verified charity.');
      return;
    }
    setSubmitting(true);
    setDispatchQueue([]);
    setDispatchAttempts([]);
    setActiveCall(null);
    setDispatchStatusText('Preparing AI sequential charity outreach queue...');

    let completedAccepted = false;
    let streamError: string | null = null;

    try {
      await streamAiDonationDispatch(
        {
          itemId: effectiveItemId,
          charityId: effectiveCharityId,
          pickupWindow,
          notes,
          lat: userCoords?.lat,
          lng: userCoords?.lng,
        },
        {
          onQueue: (payload) => {
            setDispatchQueue(payload.queue || []);
            setDispatchStatusText(
              `Queued ${payload.total} verified charities. AI will contact them sequentially one by one.`
            );
          },
          onCalling: (payload) => {
            setActiveCall({
              step: payload.step,
              total: payload.total,
              charityName: payload.charityName,
              contactPhone: payload.contactPhone,
              contactEmail: payload.contactEmail,
            });
            setDispatchStatusText(
              `Calling #${payload.step} of ${payload.total}: ${payload.charityName} (${payload.contactPhone})...`
            );
          },
          onAttempt: (payload) => {
            setDispatchAttempts((prev) => [...prev, payload.attempt]);
            setActiveCall(null);
          },
          onNext: (payload) => {
            setDispatchStatusText(
              `${payload.fromCharity} unavailable — advancing to #${payload.nextStep}: ${payload.nextCharity} (${payload.nextPhone})...`
            );
          },
          onCompleted: (payload) => {
            completedAccepted = true;
            setActiveCall(null);
            setDispatchStatusText(payload.aiSummary);
            setNotes('');
            onClearPreselected();
            setSuccessMsg(
              `AI confirmed donation pickup with ${payload.donation.charityName} (${payload.donation.pickupWindow}).`
            );
          },
          onExhausted: (payload) => {
            setActiveCall(null);
            setDispatchStatusText(payload.message);
            setError(payload.message);
          },
          onError: (msg) => {
            streamError = msg;
            setActiveCall(null);
            setError(msg);
          },
        }
      );

      if (streamError) {
        setDispatchStatusText(null);
      } else if (completedAccepted) {
        await onRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch AI charity contact.');
      setActiveCall(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdvanceStatus(donation: Donation) {
    const idx = LIFECYCLE_STEPS.indexOf(donation.status);
    if (idx === -1 || idx >= LIFECYCLE_STEPS.length - 1) return;
    const nextStatus = LIFECYCLE_STEPS[idx + 1];
    await apiRequest(`/api/donations/${donation.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await onRefresh();
  }

  async function handleCharityApply(e: React.FormEvent) {
    e.preventDefault();
    await apiRequest('/api/charities/apply', {
      method: 'POST',
      body: JSON.stringify({
        name: orgName,
        neighborhood: orgNeighborhood,
        address: orgAddress,
        operatingHours: orgHours,
        contactPhone: orgPhone,
        contactEmail: orgEmail,
        description: orgDesc,
        acceptedCategories: orgCats,
      }),
    });
    setApplyOpen(false);
    setOrgName('');
    setOrgNeighborhood('');
    setOrgAddress('');
    setOrgPhone('');
    setOrgEmail('');
    setOrgDesc('');
    setSuccessMsg('Charity partner application submitted for Administrator verification.');
    await onRefresh();
  }

  const inputClass =
    'w-full px-3 py-2 text-xs bg-[#FBF9F4] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C]';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#143325] dark:text-[#EDF3EE]">{t.donationsTitle}</h2>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Strict food safety guard ensures only fresh, unexpired surplus items reach local charities
          </p>
        </div>
        <button
          type="button"
          onClick={() => setApplyOpen(true)}
          className="px-4 py-2 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border border-[#C6D8C9] dark:border-[#345C46] text-xs font-semibold rounded-lg flex items-center gap-2 transition-colors cursor-pointer self-start whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Register Partner Charity</span>
        </button>
      </div>

      {/* Food Safety Guard Alert for Expired Items */}
      {blockedExpiredItems.length > 0 && (
        <div className="bg-[#FEF7F6] dark:bg-[#3B181A]/80 border border-[#FECACA] dark:border-[#991B1B]/60 rounded-xl p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#991B1B] dark:text-[#FCA5A5] shrink-0 mt-0.5" />
          <div className="text-xs text-[#7F1D1D] dark:text-[#FECACA] space-y-1">
            <p className="font-semibold">
              Food Safety Guard Active · {blockedExpiredItems.length} expired item(s) blocked from donation
            </p>
            <p>
              Past-expiry items ({blockedExpiredItems.map((i) => i.name).join(', ')}) cannot be listed for community donation and must be discarded safely.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-[#FEF2F2] dark:bg-[#3B181A] border border-[#FECACA] dark:border-[#991B1B] text-[#991B1B] dark:text-[#FCA5A5] text-xs px-4 py-3 rounded-xl">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="bg-[#E9F0EA] dark:bg-[#1E3B2C] border border-[#C6D8C9] dark:border-[#345C46] text-[#1B4332] dark:text-[#CBE3D2] text-xs px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Split: Schedule Surplus Donation Form + Donation Lifecycle Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-5">
          <div className="border-b border-white/60 dark:border-[#244031] pb-4">
            <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2D6A4F] dark:text-[#84A98C]" />
              <span>AI Charity Dispatch &amp; Donation Request</span>
            </h3>
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
              AI calls the primary charity&apos;s contact first and escalates through nearby charities one by one until pickup is confirmed
            </p>
          </div>

          <form onSubmit={handleDonateSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                Eligible Pantry Item
              </label>
              <select
                value={effectiveItemId}
                onChange={(e) => {
                  onClearPreselected();
                  setSelectedItemId(e.target.value);
                }}
                disabled={eligibleItems.length === 0 || submitting}
                className={`${inputClass} py-2.5`}
              >
                {eligibleItems.length === 0 ? (
                  <option value="">No unexpired items available</option>
                ) : (
                  eligibleItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.quantity} {item.unit} · exp {formatLocalizedDate(item.expiryDate, language)})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                First Charity to Contact (AI Calls Sequentially)
              </label>
              <select
                value={effectiveCharityId}
                onChange={(e) => setSelectedCharityId(e.target.value)}
                disabled={submitting}
                className={`${inputClass} py-2.5`}
              >
                {charities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {getCharityDistanceKm(c, userCoords)} km
                  </option>
                ))}
              </select>

              {primaryCharity && (
                <div className="mt-2 p-2.5 rounded-lg bg-[#FBF9F4]/80 dark:bg-[#13241B] border border-[#EFEAE0] dark:border-[#244031] text-[11px] space-y-1">
                  <p className="font-mono text-[#1B4332] dark:text-[#CBE3D2] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-[#52796F] dark:text-[#84A98C]" />
                      <span>{primaryCharity.contactPhone}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3 text-[#52796F] dark:text-[#84A98C]" />
                      <span>{primaryCharity.contactEmail}</span>
                    </span>
                  </p>
                  {orderedPreviewQueue.length > 1 && (
                    <p className="text-[#5E6D63] dark:text-[#9BB0A3] truncate">
                      Call order:{' '}
                      {orderedPreviewQueue
                        .map((c, idx) => `${idx + 1}. ${c.name}`)
                        .join(' → ')}
                    </p>
                  )}
                </div>
              )}
            </div>

            {showSuggestedCharities && selectedItem && (
              <div className="space-y-2 pt-1 border-t border-[#EFEAE0] dark:border-[#244031]">
                <p className="text-[11px] font-semibold text-[#1B4332] dark:text-[#9FD3B2] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>
                    Suggested Nearby Charities ({selectedItemDaysRemaining}d left · unconsumed)
                  </span>
                </p>
                <div className="space-y-1.5">
                  {recommendedCharitiesForSelected.slice(0, 3).map((match) => {
                    const isPicked = effectiveCharityId === match.charity.id;
                    return (
                      <button
                        key={match.charity.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => setSelectedCharityId(match.charity.id)}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isPicked
                            ? 'bg-[#E9F0EA] dark:bg-[#1E3B2C] border-[#84A98C] dark:border-[#52796F] text-[#143325] dark:text-[#EDF3EE]'
                            : 'bg-[#FBF9F4]/80 dark:bg-[#13241B] border-[#DED8C9] dark:border-[#2C4B3A] text-[#4A5A4F] dark:text-[#B6C7BC] hover:bg-[#EFEAE0]/70 dark:hover:bg-[#193024]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{match.charity.name}</p>
                          <p className="text-[11px] text-[#5E6D63] dark:text-[#9BB0A3] truncate">
                            {match.charity.contactPhone} ·{' '}
                            {match.acceptsCategory
                              ? `Accepts ${t.categories[selectedItem.category]}`
                              : 'Nearby partner'}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-bold tabular-nums shrink-0">
                          {match.distanceKm} km
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                Pickup / Drop-Off Window
              </label>
              <input
                type="text"
                required
                disabled={submitting}
                value={pickupWindow}
                onChange={(e) => setPickupWindow(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC] mb-1">
                Handling Notes (Optional)
              </label>
              <textarea
                rows={2}
                disabled={submitting}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Unopened sealed pack, kept refrigerated"
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={submitting || eligibleItems.length === 0}
              className="w-full py-2.5 px-4 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PhoneCall className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? activeCall
                    ? `AI Calling #${activeCall.step}: ${activeCall.charityName}...`
                    : 'AI Contacting Charities...'
                  : 'Dispatch AI to Contact Charities'}
              </span>
            </button>
          </form>

          {(submitting || dispatchAttempts.length > 0 || dispatchQueue.length > 0) && (
            <div className="pt-3 border-t border-[#EFEAE0] dark:border-[#244031] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#143325] dark:text-[#EDF3EE] flex items-center gap-1.5">
                  <PhoneCall className="w-3.5 h-3.5 text-[#2D6A4F] dark:text-[#84A98C]" />
                  <span>AI Sequential Outreach Progress</span>
                </p>
                {dispatchQueue.length > 0 && (
                  <span className="font-mono text-[11px] text-[#5E6D63] dark:text-[#9BB0A3] tabular-nums">
                    {dispatchAttempts.length}/{dispatchQueue.length} called
                  </span>
                )}
              </div>

              {dispatchStatusText && (
                <p className="text-[11px] text-[#4A5A4F] dark:text-[#B6C7BC]">
                  {dispatchStatusText}
                </p>
              )}

              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {dispatchAttempts.map((attempt) => {
                  const outcomeColor =
                    attempt.outcome === 'accepted'
                      ? 'text-[#1B4332] dark:text-[#9FD3B2]'
                      : attempt.outcome === 'no_answer'
                        ? 'text-[#B45309] dark:text-[#FCD34D]'
                        : 'text-[#991B1B] dark:text-[#FCA5A5]';
                  const outcomeLabel =
                    attempt.outcome === 'accepted'
                      ? 'Accepted'
                      : attempt.outcome === 'no_answer'
                        ? 'No Answer'
                        : 'Declined';

                  return (
                    <div
                      key={`${attempt.step}_${attempt.charityId}`}
                      className="p-2.5 rounded-lg bg-[#FBF9F4]/85 dark:bg-[#13241B] border border-[#EFEAE0] dark:border-[#244031] space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#143325] dark:text-[#EDF3EE] truncate">
                          #{attempt.step} {attempt.charityName}
                        </span>
                        <span className={`font-mono text-[11px] font-bold shrink-0 ${outcomeColor}`}>
                          {outcomeLabel}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-[#5E6D63] dark:text-[#9BB0A3]">
                        {attempt.contactPhone} · {attempt.contactEmail} · {attempt.distanceKm} km
                      </p>
                      <p className="text-[11px] text-[#4A5A4F] dark:text-[#B6C7BC]">
                        <strong className="text-[#1A241E] dark:text-[#EDF3EE]">AI:</strong> {attempt.aiPitch}
                      </p>
                      <p className="text-[11px] text-[#4A5A4F] dark:text-[#B6C7BC]">
                        <strong className="text-[#1A241E] dark:text-[#EDF3EE]">Reply:</strong>{' '}
                        {attempt.charityResponse}
                      </p>
                    </div>
                  );
                })}

                {activeCall && (
                  <div className="p-2.5 rounded-lg bg-[#E9F0EA]/70 dark:bg-[#1E3B2C]/70 border border-[#C6D8C9] dark:border-[#345C46] text-xs flex items-center gap-2.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B4332] dark:text-[#9FD3B2] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#143325] dark:text-[#EDF3EE] truncate">
                        Calling #{activeCall.step}: {activeCall.charityName}
                      </p>
                      <p className="font-mono text-[11px] text-[#52796F] dark:text-[#9BB0A3] truncate">
                        {activeCall.contactPhone} · {activeCall.contactEmail}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Donation Lifecycle Tracker */}
        <section className="lg:col-span-7 glass-panel rounded-2xl p-6 flex flex-col">
          <div className="border-b border-white/60 dark:border-[#244031] pb-4 mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">Donation Lifecycle Tracker</h3>
              <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">Requested → Accepted → Collected → Completed</p>
            </div>
            <span className="font-mono text-xs text-[#52796F] dark:text-[#84A98C] tabular-nums">
              {donations.length} record(s)
            </span>
          </div>

          <div className="divide-y divide-[#EFEAE0] dark:divide-[#213B2D] flex-1 overflow-y-auto max-h-[380px]">
            {donations.length === 0 ? (
              <EmptyState
                icon={Sprout}
                title="No surplus donations scheduled yet"
                description="Match unexpired pantry items on the left with a verified local charity to track pickups."
              />
            ) : (
              donations.map((don) => {
                const stepIdx = LIFECYCLE_STEPS.indexOf(don.status);
                const isDone = don.status === 'completed';
                const logOpen = expandedLogId === don.id;
                const callCount = don.outreachLog?.length || 0;
                return (
                  <div key={don.id} className="py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#1A241E] dark:text-[#EDF3EE]">
                          {don.itemName} → {don.charityName}
                        </p>
                        <p className="text-xs font-mono text-[#6B7A70] dark:text-[#9BB0A3] tabular-nums">
                          {don.quantityLabel} · {don.weightKg} kg · {formatCurrency(don.estimatedValue, currency)} · {don.pickupWindow}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-start shrink-0">
                        {callCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandedLogId(logOpen ? null : don.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#526056] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#1E3B2C] rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <PhoneCall className="w-3 h-3" />
                            <span>AI Calls ({callCount})</span>
                            {logOpen ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        {!isDone && (
                          <button
                            type="button"
                            onClick={() => void handleAdvanceStatus(don)}
                            className="px-3 py-1.5 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Advance to {LIFECYCLE_STEPS[stepIdx + 1]}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Lifecycle Progress Bar */}
                    <div className="grid grid-cols-4 gap-2">
                      {LIFECYCLE_STEPS.map((step, sIdx) => {
                        const reached = sIdx <= stepIdx;
                        return (
                          <div key={step} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                reached ? 'bg-[#1B4332] dark:bg-[#84A98C]' : 'bg-[#EFEAE0] dark:bg-[#213B2D]'
                              }`}
                            />
                            <p
                              className={`text-[11px] capitalize font-medium ${
                                reached ? 'text-[#1B4332] dark:text-[#9FD3B2]' : 'text-[#8C968F] dark:text-[#6B8275]'
                              }`}
                            >
                              {step}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {logOpen && don.outreachLog && don.outreachLog.length > 0 && (
                      <div className="pt-2 space-y-1.5 border-t border-[#EFEAE0]/70 dark:border-[#213B2D]">
                        {don.outreachLog.map((entry) => (
                          <div
                            key={`${don.id}_${entry.step}`}
                            className="p-2.5 rounded-lg bg-[#FBF9F4]/80 dark:bg-[#13241B] border border-[#EFEAE0] dark:border-[#244031] text-xs space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#143325] dark:text-[#EDF3EE]">
                                Call #{entry.step} · {entry.charityName} ({entry.contactPhone})
                              </span>
                              <span
                                className={`font-mono text-[11px] font-bold capitalize ${
                                  entry.outcome === 'accepted'
                                    ? 'text-[#1B4332] dark:text-[#9FD3B2]'
                                    : entry.outcome === 'no_answer'
                                      ? 'text-[#B45309] dark:text-[#FCD34D]'
                                      : 'text-[#991B1B] dark:text-[#FCA5A5]'
                                }`}
                              >
                                {entry.outcome.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#5E6D63] dark:text-[#9BB0A3]">
                              {entry.charityResponse}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Verified Local Charities Directory with Directions */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">Verified Local Charity Network</h3>
            <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
              Partner food banks & community kitchens with accepted categories and route directions
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={locating}
              onClick={handleToggleLocation}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                userCoords
                  ? 'bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] border-[#143325] dark:border-[#84A98C]/40'
                  : 'bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border-[#C6D8C9] dark:border-[#345C46]'
              } disabled:opacity-60`}
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>{locating ? 'Locating...' : userCoords ? 'Reset Location' : 'Use My Location'}</span>
            </button>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-[#FFFEFB] dark:bg-[#13241B] text-[#1A241E] dark:text-[#EDF3EE] border border-[#DED8C9] dark:border-[#2C4B3A] rounded-lg focus:outline-none focus:border-[#1B4332] dark:focus:border-[#84A98C] self-start"
            >
              <option value="ALL">All Accepted Categories</option>
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  Accepts {t.categories[c]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {filteredCharities.map(({ charity, distanceKm }) => {
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${charity.name}, ${charity.address}`
            )}`;
            const matchesSelectedItem =
              Boolean(selectedItem) && charity.acceptedCategories.includes(selectedItem!.category);
            return (
              <motion.div
                key={charity.id}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#143325] dark:text-[#EDF3EE]">{charity.name}</h4>
                      <p className="text-xs text-[#52796F] dark:text-[#84A98C] font-mono tabular-nums">
                        {charity.neighborhood} · {distanceKm} km away
                        {matchesSelectedItem && selectedItem ? ` · Matches ${t.categories[selectedItem.category]}` : ''}
                      </p>
                    </div>
                    <MapPin className="w-4 h-4 text-[#52796F] dark:text-[#84A98C] shrink-0" />
                  </div>

                  <p className="text-xs text-[#526056] dark:text-[#9BB0A3] leading-relaxed">{charity.description}</p>

                  <div className="text-xs text-[#4A5A4F] dark:text-[#B6C7BC] space-y-1 pt-1 border-t border-[#EFEAE0] dark:border-[#244031]">
                    <p>
                      <span className="font-semibold text-[#1A241E] dark:text-[#EDF3EE]">Accepts:</span>{' '}
                      {charity.acceptedCategories.join(' · ')}
                    </p>
                    <p>
                      <span className="font-semibold text-[#1A241E] dark:text-[#EDF3EE]">Hours:</span>{' '}
                      {charity.operatingHours}
                    </p>
                    <p className="font-mono text-[11px] text-[#52796F] dark:text-[#84A98C]">
                      {charity.contactPhone} · {charity.contactEmail}
                    </p>
                    <p className="text-[#6B7A70] dark:text-[#89A092]">{charity.address}</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EFEAE0] dark:border-[#244031]">
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Directions</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Register Partner Charity Modal */}
      <AnimatePresence>
        {applyOpen && (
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
              className="w-full max-w-lg glass-panel rounded-2xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[#EFEAE0] dark:border-[#244031] pb-3">
                <h3 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
                  Register Partner Charity
                </h3>
                <button
                  type="button"
                  onClick={() => setApplyOpen(false)}
                  className="p-1.5 text-[#5E6D63] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCharityApply} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    placeholder="Organization Name"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className={inputClass}
                  />
                  <input
                    required
                    placeholder="Neighborhood"
                    value={orgNeighborhood}
                    onChange={(e) => setOrgNeighborhood(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <input
                  required
                  placeholder="Full Street Address"
                  value={orgAddress}
                  onChange={(e) => setOrgAddress(e.target.value)}
                  className={inputClass}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    type="email"
                    placeholder="Contact Email"
                    value={orgEmail}
                    onChange={(e) => setOrgEmail(e.target.value)}
                    className={inputClass}
                  />
                  <input
                    required
                    placeholder="Phone Number"
                    value={orgPhone}
                    onChange={(e) => setOrgPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <input
                  required
                  placeholder="Operating Hours"
                  value={orgHours}
                  onChange={(e) => setOrgHours(e.target.value)}
                  className={inputClass}
                />
                <textarea
                  rows={2}
                  placeholder="Brief mission & food storage capacity"
                  value={orgDesc}
                  onChange={(e) => setOrgDesc(e.target.value)}
                  className={inputClass}
                />
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#3D4B41] dark:text-[#B6C7BC]">Accepted Categories</p>
                  <div className="flex flex-wrap gap-1.5">
                    {FOOD_CATEGORIES.slice(0, 8).map((cat) => {
                      const active = orgCats.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setOrgCats((prev) =>
                              prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                            )
                          }
                          className={`px-2.5 py-1 text-[11px] rounded-md border cursor-pointer ${
                            active
                              ? 'bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] border-[#143325] dark:border-[#84A98C]/40'
                              : 'bg-[#FBF9F4] dark:bg-[#13241B] text-[#4A5A4F] dark:text-[#9BB0A3] border-[#DED8C9] dark:border-[#2C4B3A]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setApplyOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-[#526056] dark:text-[#9BB0A3] hover:bg-[#EFEAE0] dark:hover:bg-[#21382B] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Submit Application
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
