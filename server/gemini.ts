import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  Charity,
  CharityOutreachOutcome,
  DonationOutreachAttempt,
  FoodItem,
  RecipeSuggestion,
  SupportedLanguage,
} from '../src/types';

function buildDeterministicFallback(
  expiringItems: FoodItem[],
  pantryItems: FoodItem[],
  language: SupportedLanguage
): RecipeSuggestion[] {
  const primary = expiringItems.length > 0 ? expiringItems : pantryItems;
  const names = primary.slice(0, 4).map((i) => i.name);
  const first = names[0] || 'Seasonal Greens';
  const second = names[1] || 'Artisan Bread';
  const third = names[2] || 'Fresh Tomatoes';

  const langNote =
    language === 'kn'
      ? ' (ಸ್ಥಳೀಯ ಶೂನ್ಯ-ವ್ಯರ್ಥ ಪಾಕವಿಧಾನ)'
      : language === 'hi'
        ? ' (शून्य-अपशिष्ट घरेलू रेसिपी)'
        : '';

  return [
    {
      id: 'fb_recipe_1',
      title: `Skillet Herb & ${first} Rescue Bowl${langNote}`,
      summary: `A fast 15-minute warm skillet meal designed to rescue ${first} and ${second} before peak freshness fades.`,
      prepTimeMinutes: 8,
      cookTimeMinutes: 12,
      servings: 2,
      expiringIngredientsUsed: names.slice(0, 2),
      additionalIngredients: ['Olive oil (1 tbsp)', 'Garlic (2 cloves)', 'Sea salt & cracked pepper', 'Lemon juice (1 tsp)'],
      steps: [
        `Wash, chop, and prep ${first} into bite-sized pieces; slice ${second} if applicable.`,
        'Warm olive oil in a wide skillet over medium heat and sauté minced garlic for 45 seconds until fragrant.',
        `Toss in ${first} and cook gently for 4–5 minutes until tender and bright.`,
        `Fold in ${second} with a splash of water or lemon juice, season generously, and serve warm.`,
      ],
      wasteReductionTip: 'Keep herb stems and vegetable trimmings in a freezer bag to simmer into homemade vegetable stock later in the week.',
      source: 'fallback',
    },
    {
      id: 'fb_recipe_2',
      title: `Roasted ${third} & Pantry Grain Tartine`,
      summary: `Crisp, comforting open-faced meal turning softening produce and bakery staples into a zero-waste bistro lunch.`,
      prepTimeMinutes: 10,
      cookTimeMinutes: 15,
      servings: 2,
      expiringIngredientsUsed: names.slice(0, 3),
      additionalIngredients: ['Extra-virgin olive oil', 'Dried oregano or thyme', 'Pinch of chili flakes'],
      steps: [
        `Preheat oven or air fryer to 200°C (400°F). Dice ${third} and toss with olive oil, salt, and dried herbs.`,
        'Roast for 12 minutes until caramelized and concentrated in flavor.',
        `Toast slices of ${second} until golden, then layer generously with the warm roasted mix and ${first}.`,
        'Finish with a drizzle of olive oil and cracked black pepper.',
      ],
      wasteReductionTip: 'Stale bread slices revive completely when lightly misted with water and toasted for 4 minutes.',
      source: 'fallback',
    },
    {
      id: 'fb_recipe_3',
      title: `Creamy Zero-Waste Whipped Dip & Veggie Prep`,
      summary: `Transform dairy and crisp vegetables near expiry into a high-protein dip and grab-and-go snack jars for the next 3 days.`,
      prepTimeMinutes: 10,
      cookTimeMinutes: 0,
      servings: 4,
      expiringIngredientsUsed: names.slice(0, 2),
      additionalIngredients: ['Cumin or paprika (1/2 tsp)', 'Lemon zest', 'Warm water (1 tbsp)'],
      steps: [
        `Blend dairy or creamy base ingredients with garlic, lemon zest, and spices until velvety smooth.`,
        `Finely chop any delicate greens like ${first} and fold directly into the dip or blend into a vibrant green drizzle.`,
        'Slice remaining vegetables into sticks and store upright in sealed glass jars with a damp paper towel.',
      ],
      wasteReductionTip: 'Blanching or blending delicate greens right before expiry extends usable kitchen life by 3–4 days.',
      source: 'fallback',
    },
  ];
}

export async function generateZeroWasteRecipes(
  expiringItems: FoodItem[],
  pantryItems: FoodItem[],
  dietaryPreference: string,
  language: SupportedLanguage
): Promise<{ recipes: RecipeSuggestion[]; modelUsed: string; fallbackReason?: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      recipes: buildDeterministicFallback(expiringItems, pantryItems, language),
      modelUsed: 'culinary-fallback',
      fallbackReason: 'Using built-in culinary rescue engine.',
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const expiringList = expiringItems
      .map((i) => `${i.name} (${i.quantity} ${i.unit}, expires ${i.expiryDate})`)
      .join('; ');
    const pantryList = pantryItems
      .slice(0, 12)
      .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
      .join('; ');

    const languageName =
      language === 'kn' ? 'Kannada' : language === 'hi' ? 'Hindi' : 'English';

    const prompt = `Create 3 practical, delicious zero-waste recipes in ${languageName} that prioritize using these expiring ingredients first: [${expiringList || 'none specifically urgent'}].
Available supporting pantry items: [${pantryList || 'standard pantry staples'}].
Dietary focus: ${dietaryPreference || 'Balanced / Any'}.
Keep prep and cook times realistic for a busy household and provide one actionable food waste reduction tip per recipe.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a sustainable zero-waste culinary chef helping households rescue food before it spoils. Always prioritize expiring ingredients and return concise, realistic instructions.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              prepTimeMinutes: { type: Type.INTEGER },
              cookTimeMinutes: { type: Type.INTEGER },
              servings: { type: Type.INTEGER },
              expiringIngredientsUsed: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              additionalIngredients: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              steps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              wasteReductionTip: { type: Type.STRING },
            },
            required: [
              'title',
              'summary',
              'prepTimeMinutes',
              'cookTimeMinutes',
              'servings',
              'expiringIngredientsUsed',
              'additionalIngredients',
              'steps',
              'wasteReductionTip',
            ],
          },
        },
      },
    });

    const raw = (response.text ?? '[]').trim();
    const parsed = JSON.parse(raw) as Array<Omit<RecipeSuggestion, 'id' | 'source'>>;

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('Empty AI recipe response');
    }

    const recipes: RecipeSuggestion[] = parsed.slice(0, 3).map((r, idx) => ({
      id: `gem_recipe_${Date.now()}_${idx}`,
      title: r.title,
      summary: r.summary,
      prepTimeMinutes: Math.max(1, Number(r.prepTimeMinutes) || 10),
      cookTimeMinutes: Math.max(0, Number(r.cookTimeMinutes) || 15),
      servings: Math.max(1, Number(r.servings) || 2),
      expiringIngredientsUsed: Array.isArray(r.expiringIngredientsUsed) ? r.expiringIngredientsUsed : [],
      additionalIngredients: Array.isArray(r.additionalIngredients) ? r.additionalIngredients : [],
      steps: Array.isArray(r.steps) ? r.steps : [],
      wasteReductionTip: r.wasteReductionTip || 'Store leftovers in airtight glass containers.',
      source: 'gemini',
    }));

    return { recipes, modelUsed: 'gemini-4-hydrogen' };
  } catch (err) {
    console.warn('Gemini recipe fallback activated:', err instanceof Error ? err.message : String(err));
    return {
      recipes: buildDeterministicFallback(expiringItems, pantryItems, language),
      modelUsed: 'culinary-fallback',
      fallbackReason: 'Using built-in culinary rescue engine.',
    };
  }
}

export interface CharityContactEvaluation {
  outcome: CharityOutreachOutcome;
  aiPitch: string;
  charityResponse: string;
  aiDecisionReason: string;
  confirmedPickupWindow?: string;
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET') ||
        msg.includes('fetch failed');
      if (!isTransient || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900 * attempt));
    }
  }
  throw lastErr;
}

export async function evaluateCharityContactCall(params: {
  item: FoodItem;
  charity: Charity;
  distanceKm: number;
  pickupWindow: string;
  notes?: string;
  donorName: string;
  stepNumber: number;
  totalQueue: number;
  previousAttempts: DonationOutreachAttempt[];
}): Promise<CharityContactEvaluation> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to enable AI charity outreach.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const {
    item,
    charity,
    distanceKm,
    pickupWindow,
    notes,
    donorName,
    stepNumber,
    totalQueue,
    previousAttempts,
  } = params;

  const acceptsCategory = charity.acceptedCategories.includes(item.category);
  const priorSummary =
    previousAttempts.length > 0
      ? previousAttempts
          .map(
            (a) =>
              `Step ${a.step} (${a.charityName}): ${a.outcome} — ${a.charityResponse}`
          )
          .join(' | ')
      : 'None (this is the first charity contacted).';

  const prompt = `Handle sequential charity outreach call ${stepNumber} of ${totalQueue} for a household surplus food donation.

DONATION ITEM DETAILS:
- Food Item: ${item.name}
- Category: ${item.category}
- Quantity / Weight: ${item.quantity} ${item.unit} (${item.weightKg} kg)
- Expiry Date: ${item.expiryDate}
- Requested Pickup / Drop-off Window: ${pickupWindow}
- Handling Notes from Donor (${donorName}): ${notes?.trim() || 'None provided'}

TARGET CHARITY CONTACT RECORD:
- Charity Name: ${charity.name}
- Neighborhood: ${charity.neighborhood}
- Distance: ${distanceKm} km
- Contact Phone: ${charity.contactPhone}
- Contact Email: ${charity.contactEmail}
- Operating Hours: ${charity.operatingHours}
- Accepted Categories: ${charity.acceptedCategories.join(', ')}
- Accepts This Item's Category (${item.category}): ${acceptsCategory ? 'YES' : 'NO'}
- Charity Profile: ${charity.description}

PRIOR CALL ATTEMPTS IN THIS SEQUENCE:
${priorSummary}

INSTRUCTIONS:
1. Write "aiPitch": A polite, concise 1-2 sentence AI dispatcher call/message reaching out to ${charity.name} at ${charity.contactPhone} (${charity.contactEmail}) offering ${item.quantity} ${item.unit} of ${item.name} (expiring ${item.expiryDate}) for "${pickupWindow}".
2. Decide "outcome" ("accepted", "declined", or "no_answer"):
   - If the charity does NOT accept "${item.category}", outcome MUST be "declined" explaining why their intake cannot take that category so the dispatcher moves on to the next charity.
   - If the requested pickup window clearly falls completely outside "${charity.operatingHours}" or conflicts sharply with storage notes, outcome should be "declined" or "no_answer".
   - If this charity accepts "${item.category}" and can accommodate the food safely within hours, evaluate realistic intake capacity: accept ("accepted") unless this is an earlier incompatible/busy stop; if all earlier compatible options were busy or this is the primary compatible partner, accept cleanly so the food is rescued promptly.
3. Write "charityResponse": Realistic 1-2 sentence intake coordinator reply from ${charity.name}'s contact desk.
4. Write "aiDecisionReason": Short 1-sentence dispatcher note explaining the outcome and next action.
5. Write "confirmedPickupWindow": Confirmed handoff slot string if accepted (or empty string if declined/no_answer).`;

  try {
    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are the FoodWise AI Charity Dispatch Coordinator. You contact verified food banks and community kitchens sequentially one by one through their phone and email intake channels, respect their accepted food categories and operating hours, and coordinate timely surplus food rescues.',
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              outcome: {
                type: Type.STRING,
                description: 'Must be one of: accepted, declined, no_answer',
              },
              aiPitch: {
                type: Type.STRING,
                description: 'Short outreach message sent to the charity contact phone/email.',
              },
              charityResponse: {
                type: Type.STRING,
                description: 'Realistic reply from the charity intake desk.',
              },
              aiDecisionReason: {
                type: Type.STRING,
                description: 'Concise AI assessment of the call outcome.',
              },
              confirmedPickupWindow: {
                type: Type.STRING,
                description: 'Confirmed pickup window when accepted, otherwise empty string.',
              },
            },
            required: ['outcome', 'aiPitch', 'charityResponse', 'aiDecisionReason'],
          },
        },
      })
    );

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw) as Partial<CharityContactEvaluation>;
    const normalizedOutcome: CharityOutreachOutcome =
      parsed.outcome === 'accepted' || parsed.outcome === 'no_answer'
        ? parsed.outcome
        : 'declined';

    // Enforce category compatibility guard if model unexpectedly accepted an unsupported category
    const safeOutcome: CharityOutreachOutcome =
      !acceptsCategory && normalizedOutcome === 'accepted' ? 'declined' : normalizedOutcome;

    return {
      outcome: safeOutcome,
      aiPitch:
        parsed.aiPitch?.trim() ||
        `Calling ${charity.name} (${charity.contactPhone}) regarding ${item.quantity} ${item.unit} of ${item.name} for ${pickupWindow}.`,
      charityResponse:
        !acceptsCategory && normalizedOutcome === 'accepted'
          ? `Our intake at ${charity.name} is currently unable to receive ${item.category} items.`
          : parsed.charityResponse?.trim() ||
            (safeOutcome === 'accepted'
              ? `Confirmed — ${charity.name} can receive this surplus donation during ${pickupWindow}.`
              : `Unable to accommodate pickup for ${item.name} in this window.`),
      aiDecisionReason:
        !acceptsCategory && normalizedOutcome === 'accepted'
          ? `${charity.name} does not accept ${item.category}; advancing to the next charity.`
          : parsed.aiDecisionReason?.trim() ||
            (safeOutcome === 'accepted'
              ? `Matched ${item.category} intake and ${charity.operatingHours} availability.`
              : `Advancing sequential queue to the next verified charity.`),
      confirmedPickupWindow: parsed.confirmedPickupWindow?.trim() || undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403')) {
      throw new Error(
        'Gemini AI dispatch failed: invalid or unauthorized GEMINI_API_KEY. Please verify your key in Settings > Secrets.'
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      throw new Error(
        'Gemini AI quota reached (429). Please retry shortly or check your API key quota in Settings > Secrets.'
      );
    }
    throw new Error(`Gemini AI charity contact error: ${message}`);
  }
}
