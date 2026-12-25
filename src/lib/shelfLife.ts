import type { FoodCategory, StorageLocation } from '../types';

export interface ShelfLifeEstimate {
  expiryDate: string;
  daysAhead: number;
  reason: string;
  confidence: 'food-match' | 'modifier-match' | 'category-rule';
  suggestedCategory?: FoodCategory;
  suggestedLocation?: StorageLocation;
}

interface FoodShelfRule {
  keywords: string[];
  label: string;
  category: FoodCategory;
  defaultLocation: StorageLocation;
  daysByLocation: Record<StorageLocation, number>;
}

const FOOD_SHELF_RULES: FoodShelfRule[] = [
  // Dairy & Alternatives
  {
    keywords: ['paneer', 'cottage cheese', 'ricotta'],
    label: 'Fresh paneer / soft cheese',
    category: 'Dairy',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 5, Freezer: 60, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['greek yogurt', 'flavored yogurt', 'fruit yogurt', 'curd', 'yogurt', 'yoghurt', 'dahi', 'kefir', 'lassi'],
    label: 'Cultured dairy / yogurt',
    category: 'Dairy',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 7, Freezer: 45, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['buttermilk', 'chaas', 'fresh cream', 'malai', 'whipping cream'],
    label: 'Fresh cream / buttermilk',
    category: 'Dairy',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 5, Freezer: 30, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['milk', 'doodh'],
    label: 'Fresh milk',
    category: 'Dairy',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 5, Freezer: 30, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['cheese', 'cheddar', 'mozzarella', 'parmesan', 'feta'],
    label: 'Cheese',
    category: 'Dairy',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 21, Freezer: 120, Pantry: 2, Countertop: 1 },
  },
  {
    keywords: ['butter', 'margarine'],
    label: 'Butter',
    category: 'Dairy',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 45, Freezer: 180, Pantry: 7, Countertop: 5 },
  },
  {
    keywords: ['ghee', 'clarified butter'],
    label: 'Ghee',
    category: 'Pantry Staples',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 270, Countertop: 180, Refrigerator: 365, Freezer: 540 },
  },

  // Proteins
  {
    keywords: ['chicken', 'poultry', 'turkey'],
    label: 'Fresh poultry',
    category: 'Proteins',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 2, Freezer: 180, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['fish', 'salmon', 'tuna', 'prawn', 'shrimp', 'seafood', 'crab', 'rohu', 'pomfret'],
    label: 'Fresh seafood',
    category: 'Proteins',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 2, Freezer: 120, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['mutton', 'lamb', 'beef', 'pork', 'meat', 'keema'],
    label: 'Fresh meat',
    category: 'Proteins',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 3, Freezer: 180, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['egg', 'eggs'],
    label: 'Eggs',
    category: 'Proteins',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 21, Freezer: 180, Pantry: 10, Countertop: 7 },
  },
  {
    keywords: ['tofu', 'tempeh'],
    label: 'Tofu / tempeh',
    category: 'Proteins',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 7, Freezer: 90, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['hummus', 'dip'],
    label: 'Fresh hummus / dip',
    category: 'Proteins',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 7, Freezer: 60, Pantry: 1, Countertop: 1 },
  },

  // Leafy & Perishable Vegetables
  {
    keywords: ['spinach', 'palak', 'lettuce', 'kale', 'arugula', 'greens', 'coriander', 'cilantro', 'mint', 'pudina', 'methi', 'fenugreek', 'curry leaves'],
    label: 'Leafy greens & fresh herbs',
    category: 'Vegetables',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 4, Freezer: 90, Pantry: 2, Countertop: 1 },
  },
  {
    keywords: ['mushroom'],
    label: 'Fresh mushrooms',
    category: 'Vegetables',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 5, Freezer: 90, Pantry: 2, Countertop: 1 },
  },
  {
    keywords: ['tomato', 'tomatoes'],
    label: 'Tomatoes',
    category: 'Vegetables',
    defaultLocation: 'Countertop',
    daysByLocation: { Countertop: 5, Refrigerator: 10, Pantry: 5, Freezer: 90 },
  },
  {
    keywords: ['broccoli', 'cauliflower', 'gobhi', 'okra', 'bhindi', 'beans', 'brinjal', 'eggplant', 'cucumber', 'zucchini', 'capsicum', 'bell pepper'],
    label: 'Fresh vegetables',
    category: 'Vegetables',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 7, Freezer: 120, Pantry: 4, Countertop: 3 },
  },
  {
    keywords: ['carrot', 'beetroot', 'radish', 'cabbage', 'pumpkin', 'squash'],
    label: 'Root & hearty vegetables',
    category: 'Vegetables',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 14, Freezer: 150, Pantry: 10, Countertop: 7 },
  },
  {
    keywords: ['potato', 'potatoes', 'aloo', 'onion', 'onions', 'garlic', 'ginger', 'shallot'],
    label: 'Alliums & tubers',
    category: 'Vegetables',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 30, Countertop: 21, Refrigerator: 30, Freezer: 120 },
  },

  // Fruits
  {
    keywords: ['strawberry', 'strawberries', 'blueberry', 'blueberries', 'raspberry', 'raspberries', 'berry', 'berries'],
    label: 'Fresh berries',
    category: 'Fruits',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 4, Freezer: 180, Pantry: 2, Countertop: 2 },
  },
  {
    keywords: ['banana', 'bananas'],
    label: 'Bananas',
    category: 'Fruits',
    defaultLocation: 'Countertop',
    daysByLocation: { Countertop: 5, Pantry: 5, Refrigerator: 7, Freezer: 90 },
  },
  {
    keywords: ['avocado', 'avocados'],
    label: 'Avocados',
    category: 'Fruits',
    defaultLocation: 'Countertop',
    daysByLocation: { Countertop: 4, Pantry: 4, Refrigerator: 7, Freezer: 90 },
  },
  {
    keywords: ['mango', 'mangoes', 'papaya', 'peach', 'plum', 'pear'],
    label: 'Ripe stone & tropical fruit',
    category: 'Fruits',
    defaultLocation: 'Countertop',
    daysByLocation: { Countertop: 5, Pantry: 5, Refrigerator: 8, Freezer: 120 },
  },
  {
    keywords: ['grape', 'grapes', 'watermelon', 'melon', 'pineapple', 'kiwi'],
    label: 'Fresh fruit',
    category: 'Fruits',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 8, Freezer: 120, Pantry: 4, Countertop: 4 },
  },
  {
    keywords: ['apple', 'apples', 'orange', 'oranges', 'lemon', 'lemons', 'lime', 'pomegranate', 'citrus'],
    label: 'Apples & citrus',
    category: 'Fruits',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 28, Pantry: 14, Countertop: 10, Freezer: 150 },
  },

  // Bakery
  {
    keywords: ['sourdough', 'bread', 'loaf', 'baguette', 'bun', 'pav', 'croissant', 'muffin', 'cake', 'pastry', 'roti', 'chapati', 'tortilla', 'naan', 'paratha'],
    label: 'Fresh bakery & flatbreads',
    category: 'Bakery',
    defaultLocation: 'Countertop',
    daysByLocation: { Countertop: 4, Pantry: 5, Refrigerator: 10, Freezer: 90 },
  },

  // Beverages
  {
    keywords: ['oat milk', 'almond milk', 'soy milk', 'coconut milk'],
    label: 'Plant-based milk',
    category: 'Beverages',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 8, Freezer: 60, Pantry: 60, Countertop: 2 },
  },
  {
    keywords: ['juice', 'smoothie', 'coconut water'],
    label: 'Fresh juice / beverage',
    category: 'Beverages',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 7, Freezer: 90, Pantry: 30, Countertop: 2 },
  },
  {
    keywords: ['coffee', 'tea', 'chai', 'matcha'],
    label: 'Tea / coffee',
    category: 'Beverages',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 270, Countertop: 180, Refrigerator: 270, Freezer: 365 },
  },

  // Grains & Pantry Staples
  {
    keywords: ['rice', 'basmati', 'quinoa', 'oats', 'millet', 'ragi', 'poha', 'suji', 'semolina', 'vermicelli'],
    label: 'Dry grains',
    category: 'Grains',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 365, Countertop: 180, Refrigerator: 365, Freezer: 540 },
  },
  {
    keywords: ['flour', 'atta', 'maida', 'besan', 'pasta', 'noodle', 'spaghetti'],
    label: 'Flour & dry pasta',
    category: 'Grains',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 240, Countertop: 150, Refrigerator: 300, Freezer: 365 },
  },
  {
    keywords: ['dal', 'lentil', 'lentils', 'chickpea', 'chana', 'rajma', 'kidney bean', 'moong', 'toor', 'urad', 'pulses'],
    label: 'Dried lentils & legumes',
    category: 'Pantry Staples',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 365, Countertop: 240, Refrigerator: 365, Freezer: 540 },
  },
  {
    keywords: ['honey', 'sugar', 'jaggery', 'salt', 'vinegar'],
    label: 'Shelf-stable staple',
    category: 'Pantry Staples',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 730, Countertop: 540, Refrigerator: 730, Freezer: 730 },
  },
  {
    keywords: ['oil', 'olive oil', 'mustard oil', 'coconut oil', 'cooking oil'],
    label: 'Cooking oil',
    category: 'Pantry Staples',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 270, Countertop: 180, Refrigerator: 365, Freezer: 365 },
  },
  {
    keywords: ['masala', 'spice', 'turmeric', 'cumin', 'chili powder', 'cardamom', 'cinnamon'],
    label: 'Dry spices',
    category: 'Pantry Staples',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 365, Countertop: 240, Refrigerator: 365, Freezer: 540 },
  },

  // Condiments & Snacks & Frozen
  {
    keywords: ['chutney', 'pesto', 'salsa'],
    label: 'Fresh condiment / chutney',
    category: 'Condiments',
    defaultLocation: 'Refrigerator',
    daysByLocation: { Refrigerator: 7, Freezer: 60, Pantry: 3, Countertop: 1 },
  },
  {
    keywords: ['pickle', 'achar', 'jam', 'ketchup', 'sauce', 'mayo', 'mustard', 'soy sauce', 'spread', 'peanut butter', 'nutella'],
    label: 'Jarred condiment / spread',
    category: 'Condiments',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 180, Refrigerator: 180, Countertop: 90, Freezer: 270 },
  },
  {
    keywords: ['ice cream', 'gelato', 'frozen', 'edamame', 'nugget', 'fries'],
    label: 'Frozen food',
    category: 'Frozen',
    defaultLocation: 'Freezer',
    daysByLocation: { Freezer: 150, Refrigerator: 3, Pantry: 1, Countertop: 1 },
  },
  {
    keywords: ['almond', 'cashew', 'walnut', 'pistachio', 'peanut', 'nut', 'seed', 'chia', 'flax'],
    label: 'Nuts & seeds',
    category: 'Snacks',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 150, Countertop: 90, Refrigerator: 270, Freezer: 365 },
  },
  {
    keywords: ['biscuit', 'cookie', 'cracker', 'chip', 'chips', 'granola', 'chocolate', 'snack', 'namkeen'],
    label: 'Packaged snacks',
    category: 'Snacks',
    defaultLocation: 'Pantry',
    daysByLocation: { Pantry: 120, Countertop: 90, Refrigerator: 180, Freezer: 240 },
  },
];

const CATEGORY_DEFAULT_DAYS: Record<FoodCategory, Record<StorageLocation, number>> = {
  Dairy: { Refrigerator: 7, Freezer: 60, Pantry: 1, Countertop: 1 },
  Vegetables: { Refrigerator: 7, Freezer: 120, Pantry: 10, Countertop: 4 },
  Fruits: { Refrigerator: 10, Freezer: 120, Pantry: 7, Countertop: 5 },
  Bakery: { Refrigerator: 10, Freezer: 90, Pantry: 5, Countertop: 4 },
  Proteins: { Refrigerator: 4, Freezer: 90, Pantry: 14, Countertop: 1 },
  Beverages: { Refrigerator: 10, Freezer: 90, Pantry: 90, Countertop: 7 },
  Grains: { Pantry: 270, Refrigerator: 365, Freezer: 540, Countertop: 180 },
  'Pantry Staples': { Pantry: 365, Refrigerator: 365, Freezer: 540, Countertop: 180 },
  Condiments: { Pantry: 180, Refrigerator: 180, Freezer: 270, Countertop: 90 },
  Frozen: { Freezer: 150, Refrigerator: 3, Pantry: 1, Countertop: 1 },
  Snacks: { Pantry: 120, Refrigerator: 150, Freezer: 240, Countertop: 90 },
};

export function addDaysIsoDate(daysAhead: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + Math.max(0, Math.round(daysAhead)));
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function estimateShelfLife(input: {
  name?: string;
  category?: FoodCategory;
  storageLocation?: StorageLocation;
}): ShelfLifeEstimate {
  const cleanName = (input.name || '').trim().toLowerCase();
  const requestedCategory = input.category;
  const requestedLocation = input.storageLocation;

  // Check preparation / packaging modifiers first
  const isFrozen = /\bfrozen\b|\bice\b/.test(cleanName);
  const isCannedOrDried = /\bcanned\b|\btinned\b|\bdried\b|\bdehydrated\b|\bpowder\b/.test(cleanName);
  const isCookedOrCut = /\bcooked\b|\bleftover\b|\bsliced\b|\bchopped\b|\bcut\b|\bprepared\b/.test(cleanName);

  // Find longest/most specific keyword match
  let matchedRule: FoodShelfRule | undefined;
  let matchedKeywordLen = 0;

  if (cleanName.length >= 2) {
    for (const rule of FOOD_SHELF_RULES) {
      for (const kw of rule.keywords) {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'i');
        if (regex.test(cleanName) && kw.length > matchedKeywordLen) {
          matchedRule = rule;
          matchedKeywordLen = kw.length;
        }
      }
    }
  }

  const effectiveCategory: FoodCategory =
    matchedRule?.category || requestedCategory || (isFrozen ? 'Frozen' : 'Pantry Staples');

  const effectiveLocation: StorageLocation = isFrozen
    ? 'Freezer'
    : requestedLocation || matchedRule?.defaultLocation || 'Refrigerator';

  if (isCookedOrCut && effectiveLocation !== 'Freezer') {
    const loc = requestedLocation || 'Refrigerator';
    const daysAhead = loc === 'Refrigerator' ? 3 : 1;
    return {
      expiryDate: addDaysIsoDate(daysAhead),
      daysAhead,
      reason: `Prepared/cut food in ${loc}`,
      confidence: 'modifier-match',
      suggestedCategory: matchedRule?.category,
      suggestedLocation: 'Refrigerator',
    };
  }

  if (isCannedOrDried && effectiveLocation === 'Pantry') {
    const daysAhead = 365;
    return {
      expiryDate: addDaysIsoDate(daysAhead),
      daysAhead,
      reason: `Canned/dried shelf-stable item in Pantry`,
      confidence: 'modifier-match',
      suggestedCategory: matchedRule?.category || 'Pantry Staples',
      suggestedLocation: 'Pantry',
    };
  }

  if (matchedRule) {
    const locForCalc = requestedLocation || matchedRule.defaultLocation;
    const daysAhead = isFrozen
      ? matchedRule.daysByLocation.Freezer
      : matchedRule.daysByLocation[locForCalc];

    return {
      expiryDate: addDaysIsoDate(daysAhead),
      daysAhead,
      reason: `${matchedRule.label} in ${isFrozen ? 'Freezer' : locForCalc}`,
      confidence: 'food-match',
      suggestedCategory: isFrozen ? 'Frozen' : matchedRule.category,
      suggestedLocation: isFrozen ? 'Freezer' : matchedRule.defaultLocation,
    };
  }

  const daysAhead = isFrozen
    ? CATEGORY_DEFAULT_DAYS.Frozen.Freezer
    : CATEGORY_DEFAULT_DAYS[effectiveCategory]?.[effectiveLocation] ?? 7;

  return {
    expiryDate: addDaysIsoDate(daysAhead),
    daysAhead,
    reason: `${effectiveCategory} in ${effectiveLocation}`,
    confidence: 'category-rule',
    suggestedLocation: isFrozen ? 'Freezer' : undefined,
  };
}
