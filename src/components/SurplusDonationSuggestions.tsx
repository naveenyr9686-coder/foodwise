import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  HeartHandshake,
  LocateFixed,
  MapPin,
  Sprout,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { formatCurrency, formatLocalizedDate, TranslationPack } from '../i18n';
import {
  Coordinates,
  DONATION_SUGGESTION_MIN_DAYS,
  getSurplusDonationSuggestions,
} from '../lib/charityMatcher';
import type { Charity, FoodItem, SupportedCurrency, SupportedLanguage } from '../types';

interface SurplusDonationSuggestionsProps {
  items: FoodItem[];
  charities: Charity[];
  t: TranslationPack;
  language: SupportedLanguage;
  currency: SupportedCurrency;
  onDonateSuggestion: (item: FoodItem, charityId?: string) => void;
  onNavigate: (tab: string) => void;
}

export function SurplusDonationSuggestions({
  items,
  charities,
  t,
  language,
  currency,
  onDonateSuggestion,
  onNavigate,
}: SurplusDonationSuggestionsProps) {
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  const suggestions = useMemo(
    () =>
      getSurplusDonationSuggestions(
        items,
        charities,
        DONATION_SUGGESTION_MIN_DAYS,
        userCoords
      ),
    [items, charities, userCoords]
  );

  function handleUseMyLocation() {
    if (userCoords) {
      setUserCoords(null);
      setLocationNotice(null);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNotice('Browser location unavailable; showing stored charity distances.');
      return;
    }
    setLocating(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocating(false);
        setLocationNotice('Distances updated from your current location.');
      },
      () => {
        setLocating(false);
        setLocationNotice('Location permission declined; showing stored charity distances.');
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
    );
  }

  const totalEligibleKg = useMemo(
    () => Number(suggestions.reduce((sum, s) => sum + (s.item.weightKg || 0), 0).toFixed(2)),
    [suggestions]
  );

  return (
    <section
      aria-label="Nearby Charity Donation Suggestions"
      className="glass-panel rounded-2xl p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/60 dark:border-[#244031] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <HeartHandshake className="w-4 h-4 text-[#1B4332] dark:text-[#9FD3B2]" />
            <h2 className="text-base font-bold text-[#143325] dark:text-[#EDF3EE]">
              Nearby Charity Donation Suggestions
            </h2>
          </div>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] mt-0.5">
            Unconsumed items with more than 5 days until expiry · Matched with verified charities while fresh for pickup
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {suggestions.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-[#52796F] dark:text-[#84A98C]">
              {suggestions.length} eligible · {totalEligibleKg} kg
            </span>
          )}
          <button
            type="button"
            disabled={locating}
            onClick={handleUseMyLocation}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              userCoords
                ? 'bg-[#1B4332] dark:bg-[#2D6A4F] text-[#FBF9F4] border-[#143325] dark:border-[#84A98C]/40'
                : 'bg-[#E9F0EA]/85 hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] border-[#C6D8C9] dark:border-[#345C46]'
            } disabled:opacity-60`}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>
              {locating
                ? 'Locating...'
                : userCoords
                  ? 'Reset Location'
                  : 'Use My Location'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('donations')}
            className="text-xs font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline cursor-pointer whitespace-nowrap"
          >
            Charity Network →
          </button>
        </div>
      </div>

      {locationNotice && (
        <p className="text-xs text-[#52796F] dark:text-[#84A98C] -mt-2">{locationNotice}</p>
      )}

      {suggestions.length === 0 ? (
        <div className="py-6 text-center space-y-2">
          <Sprout className="w-6 h-6 mx-auto text-[#52796F] dark:text-[#84A98C]" />
          <p className="text-sm font-semibold text-[#143325] dark:text-[#EDF3EE]">
            No surplus items above the 5-day window
          </p>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3] max-w-md mx-auto">
            Unconsumed items with more than 5 days remaining will automatically appear here with nearby food bank matches.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="mt-1 px-3.5 py-2 text-xs font-semibold bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] rounded-lg cursor-pointer transition-colors"
          >
            Browse Pantry
          </button>
        </div>
      ) : charities.filter((c) => c.status === 'approved').length === 0 ? (
        <div className="py-6 text-center space-y-2">
          <MapPin className="w-6 h-6 mx-auto text-[#52796F] dark:text-[#84A98C]" />
          <p className="text-sm font-semibold text-[#143325] dark:text-[#EDF3EE]">
            No verified charities available yet
          </p>
          <p className="text-xs text-[#5E6D63] dark:text-[#9BB0A3]">
            Register or approve a partner charity in Donations to enable automated matching.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EFEAE0]/80 dark:divide-[#213B2D]">
          {suggestions.slice(0, 6).map(({ item, daysRemaining, topCharity, recommendedCharities }) => {
            if (!topCharity) return null;
            const isExpanded = expandedItemId === item.id;
            const alternateMatches = recommendedCharities.slice(1, 4);
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${topCharity.charity.name}, ${topCharity.charity.address}`
            )}`;

            return (
              <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-bold text-[#1A241E] dark:text-[#EDF3EE]">
                        {item.name}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#2D6A4F] dark:text-[#9FD3B2] font-semibold">
                        {daysRemaining}d left
                      </span>
                    </div>
                    <p className="text-xs font-mono tabular-nums text-[#6B7A70] dark:text-[#9BB0A3]">
                      {t.categories[item.category]} · {item.quantity} {item.unit} ({item.weightKg} kg) ·{' '}
                      {formatCurrency(item.estimatedValue, currency)} · exp{' '}
                      {formatLocalizedDate(item.expiryDate, language)}
                    </p>
                    <p className="text-xs text-[#1B4332] dark:text-[#CBE3D2] flex flex-wrap items-center gap-1.5 pt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#52796F] dark:text-[#84A98C] shrink-0" />
                      <span className="font-semibold">{topCharity.charity.name}</span>
                      <span className="text-[#6B7A70] dark:text-[#9BB0A3]">
                        · {topCharity.charity.neighborhood} ·{' '}
                        <span className="font-mono tabular-nums">{topCharity.distanceKm} km</span> ·{' '}
                        {topCharity.acceptsCategory
                          ? `Accepts ${t.categories[item.category]}`
                          : 'Verified partner'}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {alternateMatches.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#526056] dark:text-[#9BB0A3] hover:bg-[#EFEAE0]/80 dark:hover:bg-[#1E3B2C] rounded-lg flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>
                          {isExpanded ? 'Hide options' : `+${alternateMatches.length} nearby`}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 text-xs font-semibold text-[#1B4332] dark:text-[#9FD3B2] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Directions</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    <button
                      type="button"
                      onClick={() => onDonateSuggestion(item, topCharity.charity.id)}
                      className="px-3.5 py-2 bg-[#1B4332] hover:bg-[#143325] dark:bg-[#2D6A4F] dark:hover:bg-[#3A8162] text-[#FBF9F4] text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <HeartHandshake className="w-3.5 h-3.5" />
                      <span>Donate Here</span>
                    </button>
                  </div>
                </div>

                {isExpanded && alternateMatches.length > 0 && (
                  <div className="pt-2.5 border-t border-[#EFEAE0]/60 dark:border-[#213B2D] space-y-2 pl-5">
                    {alternateMatches.map((alt) => (
                      <div
                        key={alt.charity.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#1A241E] dark:text-[#EDF3EE]">
                            {alt.charity.name}
                          </span>{' '}
                          <span className="text-[#6B7A70] dark:text-[#9BB0A3] font-mono tabular-nums">
                            · {alt.charity.neighborhood} · {alt.distanceKm} km · {alt.charity.operatingHours}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDonateSuggestion(item, alt.charity.id)}
                          className="px-2.5 py-1 bg-[#E9F0EA] hover:bg-[#D2E0D5] dark:bg-[#1E3B2C] dark:hover:bg-[#274B38] text-[#1B4332] dark:text-[#CBE3D2] text-[11px] font-semibold rounded-md cursor-pointer self-start sm:self-auto whitespace-nowrap"
                        >
                          Select Partner
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
