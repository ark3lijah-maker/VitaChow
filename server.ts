import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ALL_CHARACTERS } from './src/data/charactersSpec.ts';
import { COSMETICS_CATALOG } from './src/data/cosmeticsCatalog.ts';
import {
  evaluateRewards,
  getDailyShopRotation,
  LEGENDARY_ODDS_DENOMINATOR,
  MYSTERY_ROLL_COST_COINS,
  MYTHIC_ODDS_DENOMINATOR,
  rollMysteryGear,
  STREAK_MILESTONES,
} from './server/rewardsService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5MB binary

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// USDA FoodData Central Nutrient ID mapping -> VitaChow standardized units
interface UsdaNutrient {
  nutrientId?: number;
  nutrientNumber?: string;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

interface StandardizedFood {
  id: string;
  name: string;
  brand?: string;
  servingSize: string;
  servingGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  micros: {
    vitaminA: number;   // mcg RAE
    vitaminC: number;   // mg
    vitaminD: number;   // mcg
    vitaminE: number;   // mg
    vitaminK: number;   // mcg
    vitaminB1: number;  // mg
    vitaminB2: number;  // mg
    vitaminB3: number;  // mg
    vitaminB5: number;  // mg
    vitaminB6: number;  // mg
    folate: number;     // mcg
    vitaminB12: number; // mcg
    calcium: number;    // mg
    magnesium: number;  // mg
    potassium: number;  // mg
    iron: number;       // mg
    zinc: number;       // mg
    sodium: number;     // mg
  };
  source: 'usda' | 'openfoodfacts' | 'ai';
  fdcId?: number;
  upc?: string;
}

function emptyMicros() {
  return {
    vitaminA: 0,
    vitaminC: 0,
    vitaminD: 0,
    vitaminE: 0,
    vitaminK: 0,
    vitaminB1: 0,
    vitaminB2: 0,
    vitaminB3: 0,
    vitaminB5: 0,
    vitaminB6: 0,
    folate: 0,
    vitaminB12: 0,
    calcium: 0,
    magnesium: 0,
    potassium: 0,
    iron: 0,
    zinc: 0,
    sodium: 0,
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function mapUsdaFood(food: Record<string, unknown>): StandardizedFood {
  const nutrients = Array.isArray(food.foodNutrients) ? (food.foodNutrients as UsdaNutrient[]) : [];
  const servingGrams = typeof food.servingSize === 'number' && food.servingSize > 0 ? food.servingSize : 100;
  const servingUnit = typeof food.servingSizeUnit === 'string' ? food.servingSizeUnit : 'g';
  const householdText = typeof food.householdServingFullText === 'string' && food.householdServingFullText.trim()
    ? `${food.householdServingFullText.trim()} (${Math.round(servingGrams)}${servingUnit})`
    : `${Math.round(servingGrams)}${servingUnit}`;

  // USDA search endpoint returns values per 100g for most datasets, or per serving for some branded items.
  // Specifically, foodNutrients in FDC search are per 100g/100ml; scale to servingGrams when branded servingSize is given.
  const isBranded = food.dataType === 'Branded';
  const scale = isBranded && servingGrams > 0 ? servingGrams / 100 : 1;

  const getVal = (ids: number[], numbers?: string[]): number => {
    for (const n of nutrients) {
      if (typeof n.nutrientId === 'number' && ids.includes(n.nutrientId)) {
        return (n.value ?? 0) * scale;
      }
      if (numbers && n.nutrientNumber && numbers.includes(n.nutrientNumber)) {
        return (n.value ?? 0) * scale;
      }
    }
    return 0;
  };

  // Vitamin A: ID 1106 (mcg RAE) or 1104 (IU -> convert roughly *0.3)
  let vitA = getVal([1106], ['320']);
  if (vitA === 0) {
    const vitAIu = getVal([1104], ['318']);
    if (vitAIu > 0) vitA = vitAIu * 0.3;
  }

  // Vitamin D: ID 1114 (mcg) or 1110 (IU -> *0.025)
  let vitD = getVal([1114], ['328']);
  if (vitD === 0) {
    const vitDIu = getVal([1110], ['324']);
    if (vitDIu > 0) vitD = vitDIu * 0.025;
  }

  const micros = {
    vitaminA: round1(vitA),
    vitaminC: round1(getVal([1162], ['401'])),
    vitaminD: round1(vitD),
    vitaminE: round1(getVal([1109, 1125], ['323'])),
    vitaminK: round1(getVal([1185, 1184], ['430'])),
    vitaminB1: round2(getVal([1165], ['404'])),
    vitaminB2: round2(getVal([1166], ['405'])),
    vitaminB3: round1(getVal([1167], ['406'])),
    vitaminB5: round1(getVal([1170], ['410'])),
    vitaminB6: round2(getVal([1175], ['415'])),
    folate: round1(getVal([1177, 1190], ['417', '435'])),
    vitaminB12: round2(getVal([1178], ['418'])),
    calcium: round1(getVal([1087], ['301'])),
    magnesium: round1(getVal([1090], ['304'])),
    potassium: round1(getVal([1092], ['306'])),
    iron: round1(getVal([1089], ['303'])),
    zinc: round1(getVal([1095], ['309'])),
    sodium: round1(getVal([1093], ['307'])),
  };

  const calories = Math.round(getVal([1008, 2047, 2048], ['208', '957', '958']));
  const protein = round1(getVal([1003], ['203']));
  const carbs = round1(getVal([1005], ['205']));
  const fat = round1(getVal([1004], ['204']));
  const fiber = round1(getVal([1079], ['291']));
  const sugar = round1(getVal([2000, 1063], ['269']));

  const fdcId = typeof food.fdcId === 'number' ? food.fdcId : undefined;
  const upc = typeof food.gtinUpc === 'string' ? food.gtinUpc : undefined;

  return {
    id: `usda_${fdcId ?? Math.random().toString(36).slice(2)}`,
    name: String(food.description || 'Unknown Food'),
    brand: typeof food.brandOwner === 'string' ? food.brandOwner : typeof food.brandName === 'string' ? food.brandName : undefined,
    servingSize: householdText,
    servingGrams: Math.round(servingGrams),
    calories,
    protein,
    carbs,
    fat,
    fiber,
    sugar,
    micros,
    source: 'usda',
    fdcId,
    upc,
  };
}

const microsSchema = {
  type: Type.OBJECT,
  properties: {
    vitaminA: { type: Type.NUMBER, description: 'Vitamin A in mcg RAE.' },
    vitaminC: { type: Type.NUMBER, description: 'Vitamin C in mg.' },
    vitaminD: { type: Type.NUMBER, description: 'Vitamin D in mcg.' },
    vitaminE: { type: Type.NUMBER, description: 'Vitamin E in mg.' },
    vitaminK: { type: Type.NUMBER, description: 'Vitamin K in mcg.' },
    vitaminB1: { type: Type.NUMBER, description: 'Thiamin B1 in mg.' },
    vitaminB2: { type: Type.NUMBER, description: 'Riboflavin B2 in mg.' },
    vitaminB3: { type: Type.NUMBER, description: 'Niacin B3 in mg.' },
    vitaminB5: { type: Type.NUMBER, description: 'Pantothenic Acid B5 in mg.' },
    vitaminB6: { type: Type.NUMBER, description: 'Vitamin B6 in mg.' },
    folate: { type: Type.NUMBER, description: 'Folate B9 in mcg DFE.' },
    vitaminB12: { type: Type.NUMBER, description: 'Vitamin B12 in mcg.' },
    calcium: { type: Type.NUMBER, description: 'Calcium in mg.' },
    magnesium: { type: Type.NUMBER, description: 'Magnesium in mg.' },
    potassium: { type: Type.NUMBER, description: 'Potassium in mg.' },
    iron: { type: Type.NUMBER, description: 'Iron in mg.' },
    zinc: { type: Type.NUMBER, description: 'Zinc in mg.' },
    sodium: { type: Type.NUMBER, description: 'Sodium in mg.' },
  },
  required: [
    'vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminK',
    'vitaminB1', 'vitaminB2', 'vitaminB3', 'vitaminB5', 'vitaminB6',
    'folate', 'vitaminB12', 'calcium', 'magnesium', 'potassium',
    'iron', 'zinc', 'sodium',
  ],
};

const mealAnalysisSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: 'Clear concise meal title.' },
    servingSize: { type: Type.STRING, description: 'Estimated total portion description with weight, e.g. 1 plated dinner (480g).' },
    confidence: { type: Type.STRING, description: 'Confidence level: high, medium, or low.' },
    notes: { type: Type.STRING, description: 'Concise 1-2 sentence clinical summary of portion cues, cooking fats, and breakdown.' },
    ingredients: {
      type: Type.ARRAY,
      description: 'Every distinct ingredient or component in the meal (including cooking oil/butter/sauce/dressing), with exact estimated edible grams and USDA-calibrated nutrition for that gram weight.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: 'Display name of ingredient + preparation (e.g. Grilled Skinless Chicken Breast).' },
          usdaQuery: { type: Type.STRING, description: 'Clean 2-4 word USDA SR Legacy / Foundation search query (e.g. chicken breast grilled cooked).' },
          grams: { type: Type.NUMBER, description: 'Estimated edible weight in grams (never zero).' },
          calories: { type: Type.NUMBER, description: 'Calories (kcal) for this exact gram weight.' },
          protein: { type: Type.NUMBER, description: 'Protein (g) for this exact gram weight.' },
          carbs: { type: Type.NUMBER, description: 'Total carbohydrates (g) for this exact gram weight.' },
          fat: { type: Type.NUMBER, description: 'Total fat (g) for this exact gram weight.' },
          fiber: { type: Type.NUMBER, description: 'Dietary fiber (g) for this exact gram weight.' },
          sugar: { type: Type.NUMBER, description: 'Total sugar (g) for this exact gram weight.' },
          micros: microsSchema,
        },
        required: [
          'name', 'usdaQuery', 'grams', 'calories', 'protein',
          'carbs', 'fat', 'fiber', 'sugar', 'micros',
        ],
      },
    },
  },
  required: ['name', 'servingSize', 'confidence', 'notes', 'ingredients'],
};

type MicrosObj = ReturnType<typeof emptyMicros>;

interface IngredientAnalysis {
  id: string;
  name: string;
  usdaQuery: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  micros: MicrosObj;
  source: 'usda_verified' | 'ai_calibrated';
  matchedUsdaName?: string;
}

const usdaIngredientCache = new Map<string, { food: Record<string, unknown> | null; ts: number }>();

function reconcileAtwaterCalories(
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number
): number {
  const safeCal = Math.max(0, calories);
  const netCarbs = Math.max(0, carbs - Math.min(carbs, fiber));
  const atwater = Math.round(protein * 4 + netCarbs * 4 + fiber * 2 + fat * 9);
  if (atwater <= 5) return Math.round(safeCal);
  if (safeCal === 0 || Math.abs(safeCal - atwater) / atwater > 0.16) {
    return atwater;
  }
  return Math.round(safeCal);
}

async function groundIngredientWithUsda(
  rawIng: Record<string, unknown>,
  idx: number
): Promise<IngredientAnalysis> {
  const grams = Math.max(1, Math.round((Number(rawIng.grams) || 50) * 10) / 10);
  const name = String(rawIng.name || `Ingredient ${idx + 1}`).trim();
  const usdaQuery = String(rawIng.usdaQuery || name).trim().slice(0, 80);

  const aiMicrosRaw = (rawIng.micros || {}) as Partial<MicrosObj>;
  const aiMicros: MicrosObj = {
    vitaminA: Math.max(0, round1(Number(aiMicrosRaw.vitaminA) || 0)),
    vitaminC: Math.max(0, round1(Number(aiMicrosRaw.vitaminC) || 0)),
    vitaminD: Math.max(0, round1(Number(aiMicrosRaw.vitaminD) || 0)),
    vitaminE: Math.max(0, round1(Number(aiMicrosRaw.vitaminE) || 0)),
    vitaminK: Math.max(0, round1(Number(aiMicrosRaw.vitaminK) || 0)),
    vitaminB1: Math.max(0, round2(Number(aiMicrosRaw.vitaminB1) || 0)),
    vitaminB2: Math.max(0, round2(Number(aiMicrosRaw.vitaminB2) || 0)),
    vitaminB3: Math.max(0, round1(Number(aiMicrosRaw.vitaminB3) || 0)),
    vitaminB5: Math.max(0, round1(Number(aiMicrosRaw.vitaminB5) || 0)),
    vitaminB6: Math.max(0, round2(Number(aiMicrosRaw.vitaminB6) || 0)),
    folate: Math.max(0, round1(Number(aiMicrosRaw.folate) || 0)),
    vitaminB12: Math.max(0, round2(Number(aiMicrosRaw.vitaminB12) || 0)),
    calcium: Math.max(0, round1(Number(aiMicrosRaw.calcium) || 0)),
    magnesium: Math.max(0, round1(Number(aiMicrosRaw.magnesium) || 0)),
    potassium: Math.max(0, round1(Number(aiMicrosRaw.potassium) || 0)),
    iron: Math.max(0, round1(Number(aiMicrosRaw.iron) || 0)),
    zinc: Math.max(0, round1(Number(aiMicrosRaw.zinc) || 0)),
    sodium: Math.max(0, round1(Number(aiMicrosRaw.sodium) || 0)),
  };

  const aiProtein = Math.max(0, round1(Number(rawIng.protein) || 0));
  const aiCarbs = Math.max(0, round1(Number(rawIng.carbs) || 0));
  const aiFat = Math.max(0, round1(Number(rawIng.fat) || 0));
  const aiFiber = Math.max(0, round1(Number(rawIng.fiber) || 0));
  const aiSugar = Math.max(0, round1(Number(rawIng.sugar) || 0));
  const aiCalories = reconcileAtwaterCalories(
    Number(rawIng.calories) || 0,
    aiProtein,
    aiCarbs,
    aiFat,
    aiFiber
  );

  const aiFallback: IngredientAnalysis = {
    id: `ing_${idx}`,
    name,
    usdaQuery,
    grams,
    calories: aiCalories,
    protein: aiProtein,
    carbs: aiCarbs,
    fat: aiFat,
    fiber: aiFiber,
    sugar: aiSugar,
    micros: aiMicros,
    source: 'ai_calibrated',
  };

  try {
    const cacheKey = usdaQuery.toLowerCase();
    const cached = usdaIngredientCache.get(cacheKey);
    let bestFood: Record<string, unknown> | null = null;

    if (cached && Date.now() - cached.ts < 1000 * 60 * 30) {
      bestFood = cached.food;
    } else {
      const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
      const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
      url.searchParams.set('api_key', apiKey);
      url.searchParams.set('query', usdaQuery);
      url.searchParams.set('dataType', 'Foundation,SR Legacy,Survey (FNDDS)');
      url.searchParams.set('pageSize', '6');

      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(4500) });
      if (resp.ok) {
        const data = (await resp.json()) as { foods?: Array<Record<string, unknown>> };
        const foods = data.foods || [];
        const queryTokens = usdaQuery
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 2);
        const aiKcalPer100 = (aiCalories / grams) * 100;

        let bestScore = -Infinity;
        for (const f of foods) {
          const desc = String(f.description || '').toLowerCase();
          if (desc.includes('babyfood') || desc.includes('infant formula')) continue;
          const mapped = mapUsdaFood(f);
          if (mapped.servingGrams !== 100 && f.dataType === 'Branded') continue;
          const kcalPer100 = mapped.calories;
          // Reject matches whose calorie density diverges wildly (>2.2x) from expected food state
          if (aiKcalPer100 > 15 && kcalPer100 > 0) {
            const ratio = kcalPer100 / aiKcalPer100;
            if (ratio < 0.42 || ratio > 2.25) continue;
          }
          let score = 0;
          for (const t of queryTokens) {
            if (desc.includes(t)) score += 3;
          }
          if (f.dataType === 'Foundation') score += 4;
          else if (f.dataType === 'SR Legacy') score += 3;
          else if (f.dataType === 'Survey (FNDDS)') score += 1.5;
          if (score > bestScore) {
            bestScore = score;
            bestFood = f;
          }
        }
        usdaIngredientCache.set(cacheKey, { food: bestFood, ts: Date.now() });
      }
    }

    if (!bestFood) return aiFallback;

    const nutrients = Array.isArray(bestFood.foodNutrients)
      ? (bestFood.foodNutrients as UsdaNutrient[])
      : [];

    const readNutrient = (ids: number[], numbers?: string[]): { present: boolean; val: number } => {
      for (const n of nutrients) {
        if (typeof n.nutrientId === 'number' && ids.includes(n.nutrientId)) {
          return { present: true, val: Number(n.value) || 0 };
        }
        if (numbers && n.nutrientNumber && numbers.includes(n.nutrientNumber)) {
          return { present: true, val: Number(n.value) || 0 };
        }
      }
      return { present: false, val: 0 };
    };

    const scale = grams / 100;
    const uCal = readNutrient([1008, 2047, 2048], ['208', '957', '958']);
    const uPro = readNutrient([1003], ['203']);
    const uCarb = readNutrient([1005], ['205']);
    const uFat = readNutrient([1004], ['204']);
    const uFib = readNutrient([1079], ['291']);
    const uSug = readNutrient([2000, 1063], ['269']);

    const protein = uPro.present ? round1(uPro.val * scale) : aiProtein;
    const carbs = uCarb.present ? round1(uCarb.val * scale) : aiCarbs;
    const fat = uFat.present ? round1(uFat.val * scale) : aiFat;
    const fiber = uFib.present ? round1(uFib.val * scale) : aiFiber;
    const sugar = uSug.present ? round1(uSug.val * scale) : aiSugar;
    const rawCalories = uCal.present ? uCal.val * scale : aiCalories;
    const calories = reconcileAtwaterCalories(rawCalories, protein, carbs, fat, fiber);

    const pickMicro = (
      ids: number[],
      numbers: string[] | undefined,
      aiVal: number,
      roundFn: (x: number) => number,
      mult = 1
    ) => {
      const r = readNutrient(ids, numbers);
      return r.present ? Math.max(0, roundFn(r.val * mult * scale)) : aiVal;
    };

    const uVitA = readNutrient([1106], ['320']);
    const uVitAIu = readNutrient([1104], ['318']);
    const vitaminA = uVitA.present
      ? round1(uVitA.val * scale)
      : uVitAIu.present
        ? round1(uVitAIu.val * 0.3 * scale)
        : aiMicros.vitaminA;

    const uVitD = readNutrient([1114], ['328']);
    const uVitDIu = readNutrient([1110], ['324']);
    const vitaminD = uVitD.present
      ? round1(uVitD.val * scale)
      : uVitDIu.present
        ? round1(uVitDIu.val * 0.025 * scale)
        : aiMicros.vitaminD;

    const micros: MicrosObj = {
      vitaminA,
      vitaminC: pickMicro([1162], ['401'], aiMicros.vitaminC, round1),
      vitaminD,
      vitaminE: pickMicro([1109, 1125], ['323'], aiMicros.vitaminE, round1),
      vitaminK: pickMicro([1185, 1184], ['430'], aiMicros.vitaminK, round1),
      vitaminB1: pickMicro([1165], ['404'], aiMicros.vitaminB1, round2),
      vitaminB2: pickMicro([1166], ['405'], aiMicros.vitaminB2, round2),
      vitaminB3: pickMicro([1167], ['406'], aiMicros.vitaminB3, round1),
      vitaminB5: pickMicro([1170], ['410'], aiMicros.vitaminB5, round1),
      vitaminB6: pickMicro([1175], ['415'], aiMicros.vitaminB6, round2),
      folate: pickMicro([1177, 1190], ['417', '435'], aiMicros.folate, round1),
      vitaminB12: pickMicro([1178], ['418'], aiMicros.vitaminB12, round2),
      calcium: pickMicro([1087], ['301'], aiMicros.calcium, round1),
      magnesium: pickMicro([1090], ['304'], aiMicros.magnesium, round1),
      potassium: pickMicro([1092], ['306'], aiMicros.potassium, round1),
      iron: pickMicro([1089], ['303'], aiMicros.iron, round1),
      zinc: pickMicro([1095], ['309'], aiMicros.zinc, round1),
      sodium: pickMicro([1093], ['307'], aiMicros.sodium, round1),
    };

    return {
      id: `ing_${idx}`,
      name,
      usdaQuery,
      grams,
      calories,
      protein,
      carbs,
      fat,
      fiber,
      sugar,
      micros,
      source: 'usda_verified',
      matchedUsdaName: String(bestFood.description || name),
    };
  } catch {
    return aiFallback;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'vitachow' });
  });

  // AI Meal Photo & Text Analysis via Gemini
  app.post('/api/ai/analyze-meal', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
      }

      const { text, imageBase64, mimeType, foodContext } = req.body as {
        text?: unknown;
        imageBase64?: unknown;
        mimeType?: unknown;
        foodContext?: {
          dishCategory?: unknown;
          prepStyles?: unknown;
          knownWeightValue?: unknown;
          knownWeightUnit?: unknown;
        };
      };

      const cleanText = typeof text === 'string' ? text.trim().slice(0, 1200) : '';
      const hasImage = typeof imageBase64 === 'string' && imageBase64.length > 0;

      const dishCategory =
        foodContext && typeof foodContext.dishCategory === 'string' && foodContext.dishCategory !== 'Auto'
          ? foodContext.dishCategory.trim().slice(0, 60)
          : '';
      const prepStyles =
        foodContext && Array.isArray(foodContext.prepStyles)
          ? foodContext.prepStyles
              .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
              .map((p) => p.trim().slice(0, 40))
              .slice(0, 6)
          : [];
      const rawKnownWeight =
        foodContext && typeof foodContext.knownWeightValue === 'number' && Number.isFinite(foodContext.knownWeightValue)
          ? Math.max(0, Math.min(10000, foodContext.knownWeightValue))
          : 0;
      const knownWeightUnit = foodContext?.knownWeightUnit === 'oz' ? 'oz' : 'g';
      const knownWeightGrams =
        rawKnownWeight > 0
          ? round1(knownWeightUnit === 'oz' ? rawKnownWeight * 28.3495 : rawKnownWeight)
          : 0;

      if (!cleanText && !hasImage) {
        return res.status(400).json({ error: 'Provide a meal description or meal photo to analyze.' });
      }

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

      if (hasImage) {
        if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
          return res.status(400).json({ error: 'Unsupported image format. Use JPEG, PNG, or WebP.' });
        }
        if ((imageBase64 as string).length > MAX_BASE64_LENGTH) {
          return res.status(413).json({ error: 'Image is too large. Please upload an image under 7MB.' });
        }
        parts.push({
          inlineData: {
            mimeType,
            data: imageBase64 as string,
          },
        });
      }

      const contextLines: string[] = [];
      if (dishCategory) contextLines.push(`Dish type: ${dishCategory}`);
      if (prepStyles.length > 0) contextLines.push(`Preparation / food style: ${prepStyles.join(', ')}`);
      if (knownWeightGrams > 0) {
        contextLines.push(
          `User measured total meal weight: ${knownWeightGrams}g (${round1(knownWeightGrams / 28.3495)} oz) — ensure ingredient gram weights sum closely to ${knownWeightGrams}g unless an individual item weight is explicitly specified otherwise.`
        );
      }
      if (cleanText) {
        contextLines.push(`User meal description / ingredient clarifications: "${cleanText}"`);
      }

      const contextBlock = contextLines.length > 0 ? `\n\nUSER-PROVIDED MEAL DETAILS (AUTHORITATIVE):\n- ${contextLines.join('\n- ')}` : '';

      const promptText = hasImage
        ? `Examine this meal photo carefully using visual portion cues (plate/bowl dimensions, thickness, overlap, oil sheen, sauces, garnishes). Combine the visual evidence with any user-provided details below—ALWAYS treat the user's stated food types, ingredient swaps (e.g. turkey vs beef, cauliflower rice, almond milk, low-fat cheese), cooking method/oils, and exact g/oz weights as authoritative over ambiguous visual guesses. Decompose the meal into EVERY visible and likely hidden cooking ingredient with realistic cooked/edible gram weights, clean USDA SR Legacy search queries, and full USDA-calibrated calorie, macro, and 18-micronutrient profiles per ingredient.${contextBlock}`
        : `Decompose this meal into EVERY individual ingredient (including cooking oil, butter, dressings, sauces, cheese, or garnishes) with realistic edible gram weights aligned to cooked/prepared weight. Provide both exact USDA FoodData Central search keywords (usdaQuery) and full USDA SR Legacy calibrated macro & all-18 micronutrient values for each ingredient's gram weight.${contextBlock}`;

      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          systemInstruction:
            'You are a registered clinical dietitian and USDA FoodData Central food composition analyst. Always break multi-item meals into individual base ingredients using edible weight in grams (never round carelessly, account for cooked vs raw density and hidden cooking fats/sauces). When both a photo and user clarifications are provided, follow the user clarifications for ingredient identity, swaps, cooking method, and weights while using the photo for remaining visual components. Ensure macros match Atwater energy (4 kcal/g protein, 4 kcal/g net carbs, 2 kcal/g fiber, 9 kcal/g fat) and never return negative values.',
          responseMimeType: 'application/json',
          responseSchema: mealAnalysisSchema,
        },
      });

      const raw = (response.text ?? '').trim();
      if (!raw) {
        return res.status(502).json({ error: 'AI returned an empty response. Please try again.' });
      }

      const parsed = JSON.parse(raw) as {
        name?: string;
        servingSize?: string;
        confidence?: string;
        notes?: string;
        ingredients?: Array<Record<string, unknown>>;
      };

      const rawIngredients = Array.isArray(parsed.ingredients) ? parsed.ingredients.slice(0, 20) : [];
      const groundedIngredients = await Promise.all(
        rawIngredients.map((ing, i) => groundIngredientWithUsda(ing, i))
      );

      const totals = groundedIngredients.reduce(
        (acc, ing) => {
          acc.grams += ing.grams;
          acc.calories += ing.calories;
          acc.protein += ing.protein;
          acc.carbs += ing.carbs;
          acc.fat += ing.fat;
          acc.fiber += ing.fiber;
          acc.sugar += ing.sugar;
          (Object.keys(acc.micros) as Array<keyof MicrosObj>).forEach((k) => {
            acc.micros[k] += ing.micros[k];
          });
          return acc;
        },
        {
          grams: 0,
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
          fiber: 0,
          sugar: 0,
          micros: emptyMicros(),
        }
      );

      (Object.keys(totals.micros) as Array<keyof MicrosObj>).forEach((k) => {
        const isSmallVitamin = k === 'vitaminB1' || k === 'vitaminB2' || k === 'vitaminB6' || k === 'vitaminB12';
        totals.micros[k] = isSmallVitamin ? round2(totals.micros[k]) : round1(totals.micros[k]);
      });

      const usdaVerifiedCount = groundedIngredients.filter((g) => g.source === 'usda_verified').length;

      return res.json({
        item: {
          id: `ai_${Date.now()}`,
          name: String(parsed.name || 'Analyzed Meal'),
          servingSize: String(parsed.servingSize || `1 serving (${Math.round(totals.grams)}g)`),
          servingGrams: Math.max(1, Math.round(totals.grams)),
          calories: Math.max(0, Math.round(totals.calories)),
          protein: Math.max(0, round1(totals.protein)),
          carbs: Math.max(0, round1(totals.carbs)),
          fat: Math.max(0, round1(totals.fat)),
          fiber: Math.max(0, round1(totals.fiber)),
          sugar: Math.max(0, round1(totals.sugar)),
          micros: totals.micros,
          source: 'ai',
          confidence: parsed.confidence || 'high',
          notes: parsed.notes || '',
          ingredients: groundedIngredients,
          usdaVerifiedCount,
          totalIngredients: groundedIngredients.length,
        },
      });
    } catch (error) {
      console.error('AI meal analysis error:', error);
      const message = error instanceof Error ? error.message : 'Failed to analyze meal';
      return res.status(500).json({ error: message });
    }
  });

  // AI Barcode reader fallback from photo
  app.post('/api/ai/read-barcode', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
      }
      const { imageBase64, mimeType } = req.body as { imageBase64?: unknown; mimeType?: unknown };
      if (typeof imageBase64 !== 'string' || !imageBase64 || typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return res.status(400).json({ error: 'Valid barcode image is required.' });
      }
      if (imageBase64.length > MAX_BASE64_LENGTH) {
        return res.status(413).json({ error: 'Image is too large.' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType, data: imageBase64 } },
            { text: 'Read the UPC or EAN numeric barcode digits visible in this image. Return JSON with barcode (digits only string, or empty if none found).' },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              barcode: { type: Type.STRING },
            },
            required: ['barcode'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const digits = String(parsed.barcode || '').replace(/\D/g, '');
      return res.json({ barcode: digits });
    } catch (error) {
      console.error('AI barcode read error:', error);
      return res.status(500).json({ error: 'Could not read barcode from image.' });
    }
  });

  // USDA FoodData Central search
  app.get('/api/usda/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
      if (!q) {
        return res.status(400).json({ error: 'Search query is required.' });
      }

      const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
      const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
      url.searchParams.set('api_key', apiKey);
      url.searchParams.set('query', q);
      url.searchParams.set('pageSize', '15');

      const resp = await fetch(url.toString());
      if (!resp.ok) {
        const bodyText = await resp.text();
        return res.status(resp.status).json({
          error: resp.status === 429
            ? 'USDA FoodData Central DEMO_KEY rate limit reached. Add a free USDA_API_KEY in Secrets or retry shortly.'
            : `USDA lookup failed (${resp.status}): ${bodyText.slice(0, 120)}`,
        });
      }

      const data = (await resp.json()) as { foods?: Array<Record<string, unknown>> };
      const items = (data.foods || []).map(mapUsdaFood);
      return res.json({ items });
    } catch (error) {
      console.error('USDA search error:', error);
      return res.status(500).json({ error: 'Failed to reach USDA FoodData Central.' });
    }
  });

  // USDA FoodData Central Barcode / UPC lookup (with OpenFoodFacts fallback)
  app.get('/api/usda/barcode', async (req: Request, res: Response) => {
    try {
      const rawUpc = typeof req.query.upc === 'string' ? req.query.upc.replace(/\D/g, '').slice(0, 20) : '';
      if (!rawUpc || rawUpc.length < 6) {
        return res.status(400).json({ error: 'Enter a valid 6–14 digit UPC/EAN barcode.' });
      }

      const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
      const usdaUrl = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
      usdaUrl.searchParams.set('api_key', apiKey);
      usdaUrl.searchParams.set('query', rawUpc);
      usdaUrl.searchParams.set('dataType', 'Branded');
      usdaUrl.searchParams.set('pageSize', '10');

      const usdaResp = await fetch(usdaUrl.toString());
      if (usdaResp.ok) {
        const usdaData = (await usdaResp.json()) as { foods?: Array<Record<string, unknown>> };
        const foods = usdaData.foods || [];
        const exact = foods.find((f) => {
          const gtin = String(f.gtinUpc || '').replace(/\D/g, '');
          return gtin === rawUpc || gtin.endsWith(rawUpc) || rawUpc.endsWith(gtin);
        });
        const chosen = exact || foods[0];
        if (chosen) {
          return res.json({ item: mapUsdaFood(chosen) });
        }
      }

      // Fallback to OpenFoodFacts when consumer barcode isn't in USDA Branded dataset
      const offResp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(rawUpc)}.json`);
      if (offResp.ok) {
        const offData = (await offResp.json()) as {
          status?: number;
          product?: {
            product_name?: string;
            brands?: string;
            serving_size?: string;
            nutriments?: Record<string, number>;
          };
        };
        if (offData.status === 1 && offData.product) {
          const p = offData.product;
          const n = p.nutriments || {};
          const item: StandardizedFood = {
            id: `off_${rawUpc}`,
            name: p.product_name || `Product ${rawUpc}`,
            brand: p.brands,
            servingSize: p.serving_size || '100g',
            servingGrams: 100,
            calories: Math.round(n['energy-kcal_serving'] ?? n['energy-kcal_100g'] ?? 0),
            protein: round1(n['proteins_serving'] ?? n['proteins_100g'] ?? 0),
            carbs: round1(n['carbohydrates_serving'] ?? n['carbohydrates_100g'] ?? 0),
            fat: round1(n['fat_serving'] ?? n['fat_100g'] ?? 0),
            fiber: round1(n['fiber_serving'] ?? n['fiber_100g'] ?? 0),
            sugar: round1(n['sugars_serving'] ?? n['sugars_100g'] ?? 0),
            micros: {
              ...emptyMicros(),
              vitaminA: round1((n['vitamin-a_100g'] ?? 0) * 1e6),
              vitaminC: round1((n['vitamin-c_100g'] ?? 0) * 1000),
              vitaminD: round1((n['vitamin-d_100g'] ?? 0) * 1e6),
              calcium: round1((n['calcium_100g'] ?? 0) * 1000),
              iron: round1((n['iron_100g'] ?? 0) * 1000),
              potassium: round1((n['potassium_100g'] ?? 0) * 1000),
              sodium: round1((n['sodium_100g'] ?? 0) * 1000),
            },
            source: 'openfoodfacts',
            upc: rawUpc,
          };
          return res.json({ item });
        }
      }

      return res.status(404).json({ error: `No nutrition record found for barcode ${rawUpc}.` });
    } catch (error) {
      console.error('Barcode lookup error:', error);
      return res.status(500).json({ error: 'Failed to look up barcode.' });
    }
  });

  // Backend Rewards Service: Daily rotating shop (switches after 365-day streak)
  app.get('/api/rewards/shop', (req: Request, res: Response) => {
    const rawDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);
    const streakDays = Math.max(0, Math.min(5000, Number(req.query.streak) || 0));
    return res.json(getDailyShopRotation(rawDate, streakDays));
  });

  // Backend Rewards Service: Evaluate 2-11 month + 1-year milestones, holidays, birthday, and daily coins (1-20)
  app.post('/api/rewards/evaluate', (req: Request, res: Response) => {
    const body = req.body as {
      dateStr?: unknown;
      streakDays?: unknown;
      completionRatio?: unknown;
      birthdayMonth?: unknown;
      birthdayDay?: unknown;
      unlockedIds?: unknown;
    };
    const dateStr = typeof body.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateStr)
      ? body.dateStr
      : new Date().toISOString().slice(0, 10);
    const streakDays = Math.max(0, Math.min(5000, Number(body.streakDays) || 0));
    const completionRatio = Math.max(0, Math.min(1, Number(body.completionRatio) || 0));
    const birthdayMonth = typeof body.birthdayMonth === 'number' ? body.birthdayMonth : undefined;
    const birthdayDay = typeof body.birthdayDay === 'number' ? body.birthdayDay : undefined;
    const unlockedIds = Array.isArray(body.unlockedIds)
      ? body.unlockedIds.filter((x): x is string => typeof x === 'string')
      : [];

    const result = evaluateRewards({
      dateStr,
      streakDays,
      completionRatio,
      birthdayMonth,
      birthdayDay,
      unlockedIds,
    });
    return res.json(result);
  });

  app.get('/api/rewards/catalog', (_req: Request, res: Response) => {
    return res.json({
      cosmetics: COSMETICS_CATALOG,
      milestones: STREAK_MILESTONES,
      rollCostCoins: MYSTERY_ROLL_COST_COINS,
      odds: {
        mythic: `1/${MYTHIC_ODDS_DENOMINATOR}`,
        legendary: `1/${LEGENDARY_ODDS_DENOMINATOR}`,
      },
    });
  });

  // Mystery Gear Chest Roll: 1/175 Mythic, 1/365 Legendary
  app.post('/api/rewards/roll-gear', (req: Request, res: Response) => {
    const body = req.body as { unlockedIds?: unknown };
    const unlockedIds = Array.isArray(body.unlockedIds)
      ? body.unlockedIds.filter((x): x is string => typeof x === 'string')
      : [];
    const result = rollMysteryGear(unlockedIds);
    return res.json({
      ...result,
      rollCostCoins: MYSTERY_ROLL_COST_COINS,
      odds: {
        mythic: `1/${MYTHIC_ODDS_DENOMINATOR}`,
        legendary: `1/${LEGENDARY_ODDS_DENOMINATOR}`,
      },
    });
  });

  app.get('/api/characters/spec', (_req: Request, res: Response) => {
    return res.json({
      total: ALL_CHARACTERS.length,
      maxLevel: 50,
      xpPerLevel: 1000,
      characters: ALL_CHARACTERS,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {
  close() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('vite-error-overlay')) {
  customElements.define('vite-error-overlay', ErrorOverlay);
}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VitaChow server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
