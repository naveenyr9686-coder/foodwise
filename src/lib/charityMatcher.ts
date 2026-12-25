import type { Charity, FoodItem } from '../types';

export const DONATION_SUGGESTION_MIN_DAYS = 5;

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface CharityMatch {
  charity: Charity;
  distanceKm: number;
  acceptsCategory: boolean;
  matchScore: number;
  matchReason: string;
}

export interface SurplusDonationSuggestion {
  item: FoodItem;
  daysRemaining: number;
  topCharity: CharityMatch | null;
  recommendedCharities: CharityMatch[];
}

export function getLocalDaysRemaining(expiryDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parts = expiryDateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 0;
  const expiry = new Date(parts[0], parts[1] - 1, parts[2]);
  expiry.setHours(0, 0, 0, 0);
  return Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number((earthRadiusKm * c).toFixed(1));
}

export function getCharityDistanceKm(charity: Charity, userCoords?: Coordinates | null): number {
  if (
    userCoords &&
    Number.isFinite(userCoords.lat) &&
    Number.isFinite(userCoords.lng) &&
    Number.isFinite(charity.latitude) &&
    Number.isFinite(charity.longitude)
  ) {
    return haversineDistanceKm(userCoords, {
      lat: charity.latitude,
      lng: charity.longitude,
    });
  }
  return Number((charity.distanceKm ?? 2.5).toFixed(1));
}

export function rankCharitiesForItem(
  item: FoodItem,
  charities: Charity[],
  userCoords?: Coordinates | null
): CharityMatch[] {
  const approved = charities.filter((c) => c.status === 'approved');

  return approved
    .map((charity) => {
      const distanceKm = getCharityDistanceKm(charity, userCoords);
      const acceptsCategory = charity.acceptedCategories.includes(item.category);
      const matchScore = (acceptsCategory ? 100 : 0) - distanceKm;
      const matchReason = acceptsCategory
        ? `Accepts ${item.category} · ${distanceKm} km away`
        : `Nearby verified partner · ${distanceKm} km away`;

      return {
        charity,
        distanceKm,
        acceptsCategory,
        matchScore,
        matchReason,
      };
    })
    .sort((a, b) => {
      if (a.acceptsCategory !== b.acceptsCategory) {
        return a.acceptsCategory ? -1 : 1;
      }
      if (a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
      return a.charity.name.localeCompare(b.charity.name);
    });
}

export function isItemEligibleForDonationSuggestion(
  item: FoodItem,
  minDays = DONATION_SUGGESTION_MIN_DAYS
): boolean {
  if (item.status !== 'active') return false;
  return getLocalDaysRemaining(item.expiryDate) > minDays;
}

export function getSurplusDonationSuggestions(
  items: FoodItem[],
  charities: Charity[],
  minDays = DONATION_SUGGESTION_MIN_DAYS,
  userCoords?: Coordinates | null
): SurplusDonationSuggestion[] {
  return items
    .filter((item) => isItemEligibleForDonationSuggestion(item, minDays))
    .map((item) => {
      const daysRemaining = getLocalDaysRemaining(item.expiryDate);
      const recommendedCharities = rankCharitiesForItem(item, charities, userCoords);
      return {
        item,
        daysRemaining,
        topCharity: recommendedCharities[0] || null,
        recommendedCharities,
      };
    })
    .sort((a, b) => {
      if (a.daysRemaining !== b.daysRemaining) {
        return a.daysRemaining - b.daysRemaining;
      }
      return (b.item.estimatedValue || 0) - (a.item.estimatedValue || 0);
    });
}
