import type { FoodCategory, SupportedCurrency, SupportedLanguage } from './types';

export const CURRENCY_META: Record<SupportedCurrency, { symbol: string; rate: number; locale: string }> = {
  USD: { symbol: '$', rate: 1, locale: 'en-US' },
  INR: { symbol: '₹', rate: 84, locale: 'en-IN' },
  EUR: { symbol: '€', rate: 0.92, locale: 'en-IE' },
};

export function formatCurrency(amountUsd: number, currency: SupportedCurrency = 'INR'): string {
  const meta = CURRENCY_META[currency] || CURRENCY_META.INR;
  const converted = amountUsd * meta.rate;
  return new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'INR' ? 0 : 2,
  }).format(converted);
}

export function formatLocalizedDate(dateStr: string, lang: SupportedLanguage): string {
  const locale = lang === 'kn' ? 'kn-IN' : lang === 'hi' ? 'hi-IN' : 'en-US';
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getDaysRemainingClient(expiryDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parts = expiryDateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return 0;
  const expiry = new Date(parts[0], parts[1] - 1, parts[2]);
  expiry.setHours(0, 0, 0, 0);
  return Math.round((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export interface TranslationPack {
  brandTagline: string;
  navOverview: string;
  navInventory: string;
  navCalendar: string;
  navRecipes: string;
  navDonations: string;
  navAnalytics: string;
  navSettings: string;
  navAdmin: string;
  signOut: string;
  addFoodItem: string;
  scanBarcode: string;
  // 8 Required Dashboard Metrics
  metricTotalItems: string;
  metricExpiringToday: string;
  metricExpiringSoon: string;
  metricExpiredItems: string;
  metricFoodSaved: string;
  metricFoodWasted: string;
  metricMoneySaved: string;
  metricWasteReduction: string;
  // Status labels
  statusFresh: string;
  statusToday: string;
  statusSoon: string;
  statusExpired: string;
  // Common actions
  actionConsumed: string;
  actionDiscard: string;
  actionDonate: string;
  actionEdit: string;
  actionDelete: string;
  actionSave: string;
  actionCancel: string;
  // Section titles
  urgentQueueTitle: string;
  monthlyImpactTitle: string;
  pantrySubtitle: string;
  calendarTitle: string;
  recipesTitle: string;
  donationsTitle: string;
  analyticsTitle: string;
  settingsTitle: string;
  adminTitle: string;
  categories: Record<FoodCategory, string>;
}

const en: TranslationPack = {
  brandTagline: 'Kitchen Expiry & Zero-Waste Intelligence',
  navOverview: 'Overview',
  navInventory: 'Pantry',
  navCalendar: 'Calendar',
  navRecipes: 'AI Recipes',
  navDonations: 'Donations',
  navAnalytics: 'Analytics',
  navSettings: 'Settings',
  navAdmin: 'Admin Console',
  signOut: 'Sign Out',
  addFoodItem: 'Add Food Item',
  scanBarcode: 'Scan QR / Barcode',
  metricTotalItems: 'Total Food Items',
  metricExpiringToday: 'Expiring Today',
  metricExpiringSoon: 'Expiring Soon',
  metricExpiredItems: 'Expired Items',
  metricFoodSaved: 'Food Saved',
  metricFoodWasted: 'Food Wasted',
  metricMoneySaved: 'Money Saved',
  metricWasteReduction: 'Waste Reduction',
  statusFresh: 'Fresh',
  statusToday: 'Expires Today',
  statusSoon: 'Expiring Soon',
  statusExpired: 'Expired',
  actionConsumed: 'Mark Consumed',
  actionDiscard: 'Discard',
  actionDonate: 'Donate',
  actionEdit: 'Edit',
  actionDelete: 'Delete',
  actionSave: 'Save Changes',
  actionCancel: 'Cancel',
  urgentQueueTitle: 'Immediate Attention Queue',
  monthlyImpactTitle: 'Six-Month Rescue Trajectory',
  pantrySubtitle: 'Track shelf-life countdowns, scan barcodes, and act before spoilage.',
  calendarTitle: 'Expiry Timeline & Monthly Calendar',
  recipesTitle: 'Zero-Waste AI Kitchen Studio',
  donationsTitle: 'Surplus Food Donation & Charity Network',
  analyticsTitle: 'Waste Analytics & Household Audit',
  settingsTitle: 'Preferences, Localization & Privacy',
  adminTitle: 'Platform Governance & Moderation',
  categories: {
    Fruits: 'Fruits',
    Vegetables: 'Vegetables',
    Dairy: 'Dairy',
    Bakery: 'Bakery',
    Grains: 'Grains',
    Proteins: 'Proteins',
    Beverages: 'Beverages',
    Condiments: 'Condiments',
    Frozen: 'Frozen',
    Snacks: 'Snacks',
    'Pantry Staples': 'Pantry Staples',
  },
};

const kn: TranslationPack = {
  brandTagline: 'ಅಡುಗೆಮನೆ ಅವಧಿ ಮತ್ತು ಶೂನ್ಯ-ವ್ಯರ್ಥ ವ್ಯವಸ್ಥೆ',
  navOverview: 'ಅವಲೋಕನ',
  navInventory: 'ದಾಸ್ತಾನು',
  navCalendar: 'ಕ್ಯಾಲೆಂಡರ್',
  navRecipes: 'AI ಪಾಕವಿಧಾನ',
  navDonations: 'ದಾನಗಳು',
  navAnalytics: 'ವಿಶ್ಲೇಷಣೆ',
  navSettings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
  navAdmin: 'ನಿರ್ವಾಹಕ',
  signOut: 'ನಿರ್ಗಮಿಸಿ',
  addFoodItem: 'ಆಹಾರ ಸೇರಿಸಿ',
  scanBarcode: 'QR / ಬಾರ್‌ಕೋಡ್ ಸ್ಕ್ಯಾನ್',
  metricTotalItems: 'ಒಟ್ಟು ಆಹಾರ ವಸ್ತುಗಳು',
  metricExpiringToday: 'ಇಂದು ಅವಧಿ ಮುಗಿಯುವವು',
  metricExpiringSoon: 'ಶೀಘ್ರದಲ್ಲೇ ಮುಗಿಯುವವು',
  metricExpiredItems: 'ಅವಧಿ ಮೀರಿದವು',
  metricFoodSaved: 'ಉಳಿಸಿದ ಆಹಾರ',
  metricFoodWasted: 'ವ್ಯರ್ಥವಾದ ಆಹಾರ',
  metricMoneySaved: 'ಉಳಿಸಿದ ಹಣ',
  metricWasteReduction: 'ವ್ಯರ್ಥ ಕಡಿತ',
  statusFresh: 'ತಾಜಾ',
  statusToday: 'ಇಂದು ಕೊನೆ',
  statusSoon: 'ಶೀಘ್ರ ಕೊನೆ',
  statusExpired: 'ಅವಧಿ ಮೀರಿದೆ',
  actionConsumed: 'ಬಳಸಲಾಗಿದೆ',
  actionDiscard: 'ತ್ಯಜಿಸಿ',
  actionDonate: 'ದಾನ ಮಾಡಿ',
  actionEdit: 'ತಿದ್ದುಪಡಿ',
  actionDelete: 'ಅಳಿಸಿ',
  actionSave: 'ಉಳಿಸಿ',
  actionCancel: 'ರದ್ದುಮಾಡಿ',
  urgentQueueTitle: 'ತುರ್ತು ಗಮನ ಪಟ್ಟಿ',
  monthlyImpactTitle: 'ಆರು ತಿಂಗಳ ಆಹಾರ ಉಳಿತಾಯ',
  pantrySubtitle: 'ಅವಧಿ ದಿನಾಂಕಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ ಮತ್ತು ಹಾಳಾಗುವ ಮೊದಲು ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.',
  calendarTitle: 'ಅವಧಿ ಟೈಮ್‌ಲೈನ್ ಮತ್ತು ಕ್ಯಾಲೆಂಡರ್',
  recipesTitle: 'ಶೂನ್ಯ-ವ್ಯರ್ಥ AI ಪಾಕವಿಧಾನ ಸ್ಟುಡಿಯೋ',
  donationsTitle: 'ಹೆಚ್ಚುವರಿ ಆಹಾರ ದಾನ ಮತ್ತು ದತ್ತಿ ಕೇಂದ್ರಗಳು',
  analyticsTitle: 'ವ್ಯರ್ಥ ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ವರದಿ',
  settingsTitle: 'ಆದ್ಯತೆಗಳು, ಭಾಷೆ ಮತ್ತು ಗೌಪ್ಯತೆ',
  adminTitle: 'ನಿರ್ವಾಹಕ ನಿಯಂತ್ರಣ ಫಲಕ',
  categories: {
    Fruits: 'ಹಣ್ಣುಗಳು',
    Vegetables: 'ತರಕಾರಿಗಳು',
    Dairy: 'ಹಾಲಿನ ಉತ್ಪನ್ನಗಳು',
    Bakery: 'ಬೇಕರಿ',
    Grains: 'ಧಾನ್ಯಗಳು',
    Proteins: 'ಪ್ರೋಟೀನ್‌ಗಳು',
    Beverages: 'ಪಾನೀಯಗಳು',
    Condiments: 'ಮಸಾಲೆಗಳು',
    Frozen: 'ಶೀತಲೀಕರಿಸಿದ',
    Snacks: 'ತಿಂಡಿಗಳು',
    'Pantry Staples': 'ದೈನಂದಿನ ಸಾಮಗ್ರಿ',
  },
};

const hi: TranslationPack = {
  brandTagline: 'रसोई समाप्ति और शून्य-अपशिष्ट प्रणाली',
  navOverview: 'अवलोकन',
  navInventory: 'भंडार',
  navCalendar: 'कैलेंडर',
  navRecipes: 'AI रेसिपी',
  navDonations: 'दान',
  navAnalytics: 'विश्लेषण',
  navSettings: 'सेटिंग्स',
  navAdmin: 'एडमिन पैनल',
  signOut: 'लॉग आउट',
  addFoodItem: 'खाद्य जोड़ें',
  scanBarcode: 'QR / बारकोड स्कैन',
  metricTotalItems: 'कुल खाद्य वस्तुएं',
  metricExpiringToday: 'आज समाप्त होने वाले',
  metricExpiringSoon: 'शीघ्र समाप्त होने वाले',
  metricExpiredItems: 'समाप्त वस्तुएं',
  metricFoodSaved: 'बचाया गया भोजन',
  metricFoodWasted: 'बर्बाद भोजन',
  metricMoneySaved: 'बचाया गया धन',
  metricWasteReduction: 'अपशिष्ट में कमी',
  statusFresh: 'ताज़ा',
  statusToday: 'आज समाप्त',
  statusSoon: 'शीघ्र समाप्त',
  statusExpired: 'समाप्त',
  actionConsumed: 'उपयोग किया',
  actionDiscard: 'हटाएं',
  actionDonate: 'दान करें',
  actionEdit: 'संपादित करें',
  actionDelete: 'मिटाएं',
  actionSave: 'सहेजें',
  actionCancel: 'रद्द करें',
  urgentQueueTitle: 'तत्काल ध्यान देने योग्य वस्तुएं',
  monthlyImpactTitle: 'छह माह की बचत प्रगति',
  pantrySubtitle: 'शेल्फ-लाइफ ट्रैक करें, बारकोड स्कैन करें और समय पर उपयोग करें।',
  calendarTitle: 'समाप्ति टाइमलाइन और मासिक कैलेंडर',
  recipesTitle: 'शून्य-अपशिष्ट AI रसोई स्टूडियो',
  donationsTitle: 'अतिरिक्त भोजन दान और चैरिटी नेटवर्क',
  analyticsTitle: 'अपशिष्ट विश्लेषण और घरेलू ऑडिट',
  settingsTitle: 'प्राथमिकताएं, भाषा और गोपनीयता',
  adminTitle: 'प्लेटफ़ॉर्म प्रशासन और मॉडरेशन',
  categories: {
    Fruits: 'फल',
    Vegetables: 'सब्जियां',
    Dairy: 'डेयरी',
    Bakery: 'बेकरी',
    Grains: 'अनाज',
    Proteins: 'प्रोटीन',
    Beverages: 'पेय पदार्थ',
    Condiments: 'मसाले और सॉस',
    Frozen: 'जमे हुए खाद्य',
    Snacks: 'नाश्ता',
    'Pantry Staples': 'मुख्य राशन',
  },
};

export const TRANSLATIONS: Record<SupportedLanguage, TranslationPack> = { en, kn, hi };
