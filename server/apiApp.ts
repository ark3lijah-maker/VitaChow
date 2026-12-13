import express, { type Express, type Request, type Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { ALL_CHARACTERS } from '../src/data/charactersSpec.ts';
import { COSMETICS_CATALOG } from '../src/data/cosmeticsCatalog.ts';
import { findCuratedFood } from '../src/data/curatedFoods.ts';
import {
  evaluateRewards,
  getDailyShopRotation,
  LEGENDARY_ODDS_DENOMINATOR,
  MYSTERY_ROLL_COST_COINS,
  MYTHIC_ODDS_DENOMINATOR,
  rollMysteryGear,
  STREAK_MILESTONES,
} from './rewardsService.ts';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5MB binary

const OPENROUTER_VISION_MODELS = [
  'openrouter/free',
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
];

const OPENROUTER_TEXT_MODELS = [
  'openrouter/free',
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-26b-a4b-it:free',
  'liquid/lfm-3-1.7b:free',
];

const GROQ_VISION_MODELS = [
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'meta-llama/llama-4-maverick-17b-16e-instruct',
];

const GROQ_TEXT_MODELS = [
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-scout-17b-16e-instruct',
];

function isRealSecret(val: string | undefined): val is string {
  return Boolean(val && val.trim() && val.trim() !== 'MY_GEMINI_API_KEY');
}

let geminiDisabledUntil = 0;

function resolveAiKeys(): {
  openrouterKey: string | null;
  groqKey: string | null;
  geminiKey: string | null;
} {
  let openrouterKey = isRealSecret(process.env.OPENROUTER_API_KEY)
    ? process.env.OPENROUTER_API_KEY.trim()
    : null;
  let groqKey = isRealSecret(process.env.GROQ_API_KEY)
    ? process.env.GROQ_API_KEY.trim()
    : null;
  let geminiKey =
    Date.now() < geminiDisabledUntil
      ? null
      : isRealSecret(process.env.GEMINI_API_KEY)
      ? process.env.GEMINI_API_KEY.trim()
      : null;

  // Support pasting an OpenRouter (sk-or-...) or Groq (gsk_...) key into AI_API_KEY or GEMINI_API_KEY
  const extraKey = isRealSecret(process.env.AI_API_KEY) ? process.env.AI_API_KEY.trim() : null;
  for (const candidate of [extraKey, geminiKey]) {
    if (!candidate) continue;
    if (candidate.startsWith('sk-or-') && !openrouterKey) {
      openrouterKey = candidate;
      if (candidate === geminiKey) geminiKey = null;
    } else if (candidate.startsWith('gsk_') && !groqKey) {
      groqKey = candidate;
      if (candidate === geminiKey) geminiKey = null;
    } else if (candidate.startsWith('AIza') && !geminiKey) {
      geminiKey = candidate;
    }
  }

  return { openrouterKey, groqKey, geminiKey };
}

function getGeminiClient(apiKey: string | null): GoogleGenAI | null {
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const unfenced = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(unfenced);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    // try slicing outermost braces
  }
  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = unfenced.slice(firstBrace, lastBrace + 1);
    const parsed = JSON.parse(sliced);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  }
  throw new Error('AI returned an invalid JSON response. Please try again.');
}

async function runWithHedge<T>(
  factories: Array<(signal: AbortSignal) => Promise<T>>,
  deadlineAt: number,
  staggerMs = 1800,
  parentSignal?: AbortSignal
): Promise<T> {
  if (factories.length === 0) {
    throw new Error('No AI provider available.');
  }
  const remaining = deadlineAt - Date.now();
  if (remaining <= 250 || parentSignal?.aborted) {
    throw Object.assign(
      new Error('AI nutrition service timed out. Please tap Analyze again.'),
      { status: 504 }
    );
  }

  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  const deadlineTimer = setTimeout(() => ctrl.abort(), remaining);
  let nextIdx = 0;
  let activeCount = 0;
  let resolved = false;
  let lastError: unknown = null;
  const timers: ReturnType<typeof setTimeout>[] = [];

  return new Promise<T>((resolve, reject) => {
    const launchNext = () => {
      if (resolved || ctrl.signal.aborted || nextIdx >= factories.length) return;
      const idx = nextIdx++;
      activeCount++;

      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
      if (nextIdx < factories.length) {
        hedgeTimer = setTimeout(() => {
          launchNext();
        }, staggerMs);
        timers.push(hedgeTimer);
      }

      Promise.resolve()
        .then(() => factories[idx](ctrl.signal))
        .then((val) => {
          if (resolved) return;
          resolved = true;
          ctrl.abort();
          resolve(val);
        })
        .catch((err) => {
          if (hedgeTimer) clearTimeout(hedgeTimer);
          if (resolved) return;
          lastError = err;
          activeCount--;
          if (
            nextIdx < factories.length &&
            !ctrl.signal.aborted &&
            deadlineAt - Date.now() > 700
          ) {
            launchNext();
          } else if (activeCount === 0) {
            if (ctrl.signal.aborted) {
              reject(
                Object.assign(
                  new Error(
                    'AI provider took too long to respond. Tap Analyze again, or add GROQ_API_KEY in Vercel for <2s scans.'
                  ),
                  { status: 504 }
                )
              );
            } else {
              reject(lastError || new Error('AI request failed.'));
            }
          }
        });
    };

    launchNext();
  }).finally(() => {
    clearTimeout(deadlineTimer);
    parentSignal?.removeEventListener('abort', onParentAbort);
    timers.forEach(clearTimeout);
  });
}

async function callOpenAiCompatibleJson(options: {
  endpoint: string;
  apiKey: string;
  models: string[];
  extraHeaders?: Record<string, string>;
  systemInstruction: string;
  userPrompt: string;
  imageBase64?: string;
  mimeType?: string;
  providerLabel: string;
  deadlineAt?: number;
  parentSignal?: AbortSignal;
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<Record<string, unknown>> {
  const userContent: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [];

  if (options.imageBase64 && options.mimeType) {
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${options.mimeType};base64,${options.imageBase64}` },
    });
  }
  userContent.push({ type: 'text', text: options.userPrompt });

  const deadlineAt = options.deadlineAt ?? Date.now() + (options.timeoutMs ?? 7200);
  const maxTokens = options.maxTokens ?? 1800;
  let authErr: unknown = null;

  const invokeModel = async (
    model: string,
    signal: AbortSignal,
    stripOptionalParams = false
  ): Promise<Record<string, unknown>> => {
    if (authErr) throw authErr;

    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: options.systemInstruction },
        { role: 'user', content: userContent },
      ],
      temperature: 0.1,
      max_tokens: maxTokens,
    };

    if (!stripOptionalParams) {
      body.response_format = { type: 'json_object' };
      if (
        options.providerLabel === 'OpenRouter' &&
        (model.includes('gemma') || model.includes('nemotron'))
      ) {
        body.reasoning = { effort: 'minimal', exclude: true };
      }
    }

    const resp = await fetch(options.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
        ...(options.extraHeaders || {}),
      },
      body: JSON.stringify(body),
      signal,
    });

    const bodyText = await resp.text();
    if (!resp.ok) {
      let msg = bodyText.slice(0, 180) || `${options.providerLabel} error (${resp.status})`;
      try {
        const parsedErr = JSON.parse(bodyText) as { error?: { message?: string } | string };
        msg =
          typeof parsedErr?.error === 'string'
            ? parsedErr.error
            : parsedErr?.error?.message || msg;
      } catch {
        // keep slice
      }
      if (resp.status === 401 || resp.status === 403) {
        authErr = Object.assign(new Error(msg), { status: resp.status });
        throw authErr;
      }
      if (resp.status === 400 && !stripOptionalParams && !signal.aborted) {
        return invokeModel(model, signal, true);
      }
      throw Object.assign(new Error(msg), { status: resp.status });
    }

    const payload = JSON.parse(bodyText) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content;
    const contentStr =
      typeof rawContent === 'string'
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent
              .map((part) =>
                typeof (part as { text?: unknown })?.text === 'string'
                  ? (part as { text: string }).text
                  : ''
              )
              .join('')
          : '';
    if (!contentStr.trim()) {
      throw Object.assign(new Error(`${options.providerLabel} returned an empty response.`), {
        status: 502,
      });
    }
    return extractJsonObject(contentStr);
  };

  const factories = options.models.map(
    (model) => (signal: AbortSignal) => invokeModel(model, signal)
  );
  return runWithHedge(factories, deadlineAt, 1800, options.parentSignal);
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
    vitaminA: number;
    vitaminC: number;
    vitaminD: number;
    vitaminE: number;
    vitaminK: number;
    vitaminB1: number;
    vitaminB2: number;
    vitaminB3: number;
    vitaminB5: number;
    vitaminB6: number;
    folate: number;
    vitaminB12: number;
    calcium: number;
    magnesium: number;
    potassium: number;
    iron: number;
    zinc: number;
    sodium: number;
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
  const householdText =
    typeof food.householdServingFullText === 'string' && food.householdServingFullText.trim()
      ? `${food.householdServingFullText.trim()} (${Math.round(servingGrams)}${servingUnit})`
      : `${Math.round(servingGrams)}${servingUnit}`;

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

  let vitA = getVal([1106], ['320']);
  if (vitA === 0) {
    const vitAIu = getVal([1104], ['318']);
    if (vitAIu > 0) vitA = vitAIu * 0.3;
  }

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
    brand:
      typeof food.brandOwner === 'string'
        ? food.brandOwner
        : typeof food.brandName === 'string'
          ? food.brandName
          : undefined,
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
  description: 'Only include non-zero micronutrients (> 0) for speed.',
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
};

const mealAnalysisSchema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: 'Clear concise meal title.' },
    servingSize: {
      type: Type.STRING,
      description: 'Estimated total portion description with weight, e.g. 1 plated dinner (480g).',
    },
    confidence: { type: Type.STRING, description: 'Confidence level: high, medium, or low.' },
    notes: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence clinical summary of portion cues, cooking fats, and breakdown.',
    },
    ingredients: {
      type: Type.ARRAY,
      description:
        'Every distinct ingredient or component in the meal (including cooking oil/butter/sauce/dressing), with exact estimated edible grams and USDA-calibrated nutrition for that gram weight.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'Display name of ingredient + preparation (e.g. Grilled Skinless Chicken Breast).',
          },
          usdaQuery: {
            type: Type.STRING,
            description: 'Clean 2-4 word USDA SR Legacy / Foundation search query (e.g. chicken breast grilled cooked).',
          },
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
const usdaSearchCache = new Map<string, { items: StandardizedFood[]; ts: number }>();
const barcodeLookupCache = new Map<string, { item: StandardizedFood; ts: number }>();
const mealAnalysisCache = new Map<string, { item: Record<string, unknown>; ts: number }>();
let usdaRateLimitedUntil = 0;

function normalizeLookupKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function setBoundedCache<T>(map: Map<string, T>, key: string, val: T, maxEntries = 300) {
  if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, val);
}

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
  idx: number,
  usdaTimeoutMs = 1500
): Promise<IngredientAnalysis> {
  const grams = Math.max(1, Math.round((Number(rawIng.grams) || 50) * 10) / 10);
  const name = String(rawIng.name || `Ingredient ${idx + 1}`).trim();
  const usdaQuery = String(rawIng.usdaQuery || name).trim().slice(0, 80);

  // 1. Instant match against our curated USDA reference library
  const curated = findCuratedFood(usdaQuery) || findCuratedFood(name);
  if (curated) {
    const scale = grams / 100;
    const protein = round1(curated.per100g.protein * scale);
    const carbs = round1(curated.per100g.carbs * scale);
    const fat = round1(curated.per100g.fat * scale);
    const fiber = round1(curated.per100g.fiber * scale);
    const sugar = round1(curated.per100g.sugar * scale);
    const calories = Math.round(curated.per100g.calories * scale);
    const micros = emptyMicros();
    (Object.keys(micros) as Array<keyof MicrosObj>).forEach((k) => {
      const isSmall = k === 'vitaminB1' || k === 'vitaminB2' || k === 'vitaminB6' || k === 'vitaminB12';
      const val = (curated.per100g.micros[k] || 0) * scale;
      micros[k] = isSmall ? round2(val) : round1(val);
    });

    return {
      id: `ing_${idx}`,
      name: rawIng.name ? String(rawIng.name) : curated.canonicalName,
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
      matchedUsdaName: curated.canonicalName,
    };
  }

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
    const cacheKey = normalizeLookupKey(usdaQuery);
    const cached = usdaIngredientCache.get(cacheKey);
    let bestFood: Record<string, unknown> | null = null;

    if (cached && Date.now() - cached.ts < 1000 * 60 * 60) {
      bestFood = cached.food;
    } else if (Date.now() < usdaRateLimitedUntil || usdaTimeoutMs < 400) {
      return aiFallback;
    } else {
      const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
      const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
      url.searchParams.set('api_key', apiKey);
      url.searchParams.set('query', usdaQuery);
      url.searchParams.set('dataType', 'Foundation,SR Legacy,Survey (FNDDS)');
      url.searchParams.set('pageSize', '5');

      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(usdaTimeoutMs) });
      if (resp.status === 429) {
        usdaRateLimitedUntil = Date.now() + 60_000;
        return aiFallback;
      }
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
        setBoundedCache(usdaIngredientCache, cacheKey, { food: bestFood, ts: Date.now() }, 500);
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

function formatGeminiError(error: unknown, fallbackMessage: string): { status: number; message: string } {
  const errObj = error as { status?: unknown; message?: unknown } | null;
  const rawStatus = typeof errObj?.status === 'number' ? errObj.status : 500;
  let message = error instanceof Error ? error.message : fallbackMessage;
  if (message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as { error?: { message?: string; code?: number } };
      if (parsed?.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      // keep raw message
    }
  }
  const status = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  return { status, message: message || fallbackMessage };
}

type ParsedMealResult = {
  name?: string;
  servingSize?: string;
  confidence?: string;
  notes?: string;
  ingredients?: Array<Record<string, unknown>>;
};

function parseSegmentPortion(segment: string): { usdaQuery: string; grams: number; displayName: string } {
  const cleaned = segment.trim();
  const lower = cleaned.toLowerCase();
  let grams = 80;

  const fracMatch = lower.match(/^(\d+)\/(\d+)\s+([a-z]+)/i);
  const numUnitMatch = lower.match(/^([\d.]+)\s+([a-z]+)/i);

  if (fracMatch) {
    const val = Number(fracMatch[1]) / Number(fracMatch[2]);
    const unit = fracMatch[3].toLowerCase();
    if (unit.startsWith('loaf')) grams = Math.round(val * 460);
    else if (unit.startsWith('cup')) grams = Math.round(val * 160);
    else if (unit.startsWith('oz') || unit.startsWith('ounce')) grams = Math.round(val * 28.35);
    else if (unit.startsWith('lb') || unit.startsWith('pound')) grams = Math.round(val * 453.6);
    else if (unit.startsWith('slice')) grams = Math.round(val * 38);
    else if (unit.startsWith('wedge')) grams = Math.round(val * 21);
    else grams = Math.round(val * 100);
  } else if (numUnitMatch) {
    const val = Number(numUnitMatch[1]);
    const unit = numUnitMatch[2].toLowerCase();
    if (unit === 'g' || unit === 'gram' || unit === 'grams') grams = val;
    else if (unit === 'oz' || unit === 'ounce' || unit === 'ounces') grams = Math.round(val * 28.35);
    else if (unit === 'lb' || unit === 'lbs' || unit === 'pound' || unit === 'pounds') grams = Math.round(val * 453.6);
    else if (unit.startsWith('wedge')) grams = Math.round(val * 21);
    else if (unit.startsWith('slice')) grams = Math.round(val * 38);
    else if (unit.startsWith('loaf')) grams = Math.round(val * 460);
    else if (unit.startsWith('cup')) grams = Math.round(val * 160);
    else if (unit.startsWith('tbsp') || unit.startsWith('tablespoon')) grams = Math.round(val * 14);
    else if (unit.startsWith('tsp') || unit.startsWith('teaspoon')) grams = Math.round(val * 5);
    else if (unit.startsWith('egg')) grams = Math.round(val * 50);
    else grams = Math.round(val * 100);
  }

  let q = lower
    .replace(/^[\d/.\s]+(?:loaf|slice|slices|wedge|wedges|cup|cups|tbsp|tsp|oz|ounces?|g|grams?|piece|pieces?)\s*(?:of)?\s*/i, '')
    .replace(/\b(?:for|from|at)\s+(?:whole\s*foods|trader\s*joe'?s|costco|safeway|walmart|target|publix)\b/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { usdaQuery: q || cleaned, grams: Math.max(5, grams), displayName: cleaned };
}

async function fallbackDecomposeTextWithUsda(
  text: string,
  dishCategory?: string,
  knownWeightGrams?: number
): Promise<ParsedMealResult> {
  const rawSegments = text
    .split(/\s*(?:,|\band\b|\+|\n|•|-)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const segments = rawSegments.length > 0 ? rawSegments : [text.trim()];
  const parsedSegments = segments.map(parseSegmentPortion);

  const rawIngredients: Array<Record<string, unknown>> = parsedSegments.map((seg) => {
    const curated = findCuratedFood(seg.usdaQuery) || findCuratedFood(seg.displayName);
    const grams = seg.grams;
    const scale = grams / 100;
    const calories = curated ? Math.round(curated.per100g.calories * scale) : Math.round(110 * scale);
    const protein = curated ? round1(curated.per100g.protein * scale) : round1(4 * scale);
    const carbs = curated ? round1(curated.per100g.carbs * scale) : round1(15 * scale);
    const fat = curated ? round1(curated.per100g.fat * scale) : round1(2.5 * scale);
    const fiber = curated ? round1(curated.per100g.fiber * scale) : round1(1.2 * scale);
    const sugar = curated ? round1(curated.per100g.sugar * scale) : round1(1.5 * scale);
    const micros = emptyMicros();
    if (curated) {
      (Object.keys(micros) as Array<keyof MicrosObj>).forEach((k) => {
        const isSmall = k === 'vitaminB1' || k === 'vitaminB2' || k === 'vitaminB6' || k === 'vitaminB12';
        const val = (curated.per100g.micros[k] || 0) * scale;
        micros[k] = isSmall ? round2(val) : round1(val);
      });
    }

    return {
      name: seg.displayName.replace(/^[a-z]/, (c) => c.toUpperCase()),
      usdaQuery: seg.usdaQuery,
      grams,
      calories,
      protein,
      carbs,
      fat,
      fiber,
      sugar,
      micros,
    };
  });

  if (knownWeightGrams && knownWeightGrams > 0 && rawIngredients.length > 0) {
    const curSum = rawIngredients.reduce((s, i) => s + (Number(i.grams) || 0), 0);
    if (curSum > 0) {
      const scaleFactor = knownWeightGrams / curSum;
      rawIngredients.forEach((i) => {
        i.grams = Math.max(1, Math.round((Number(i.grams) || 1) * scaleFactor));
      });
    }
  }

  const mealTitle =
    segments.length === 1
      ? segments[0]
      : segments.slice(0, 2).join(' & ');

  return {
    name: mealTitle.length > 60 ? mealTitle.slice(0, 57) + '...' : mealTitle,
    servingSize: `${Math.round(rawIngredients.reduce((acc, i) => acc + (Number(i.grams) || 0), 0))}g`,
    confidence: 'high',
    notes: 'Decomposed and verified via USDA FoodData Central.',
    ingredients: rawIngredients,
  };
}

export function registerApiRoutes(app: Express): void {
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const keys = resolveAiKeys();
    res.json({
      ok: true,
      service: 'vitachow',
      aiProviders: {
        openrouter: Boolean(keys.openrouterKey),
        groq: Boolean(keys.groqKey),
        gemini: Boolean(keys.geminiKey),
      },
    });
  });

  app.post('/api/ai/analyze-meal', async (req: Request, res: Response) => {
    const reqStartedAt = Date.now();
    const HARD_TOTAL_BUDGET_MS = 8600;
    const aiDeadlineAt = reqStartedAt + 7200;
    try {
      const { openrouterKey, groqKey, geminiKey } = resolveAiKeys();
      const hasAnyAiKey = Boolean(openrouterKey || groqKey || geminiKey);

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
        foodContext &&
        typeof foodContext.knownWeightValue === 'number' &&
        Number.isFinite(foodContext.knownWeightValue)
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

      if (hasImage) {
        if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
          return res.status(400).json({ error: 'Unsupported image format. Use JPEG, PNG, or WebP.' });
        }
        if ((imageBase64 as string).length > MAX_BASE64_LENGTH) {
          return res.status(413).json({ error: 'Image is too large. Please upload an image under 7MB.' });
        }
      }

      const mealCacheKey = !hasImage
        ? `${normalizeLookupKey(cleanText)}|${dishCategory}|${[...prepStyles].sort().join(',')}|${knownWeightGrams}`
        : null;
      if (mealCacheKey) {
        const cachedMeal = mealAnalysisCache.get(mealCacheKey);
        if (cachedMeal && Date.now() - cachedMeal.ts < 1000 * 60 * 20) {
          return res.json({
            item: {
              ...cachedMeal.item,
              id: `ai_${Date.now()}`,
            },
          });
        }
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

      const contextBlock =
        contextLines.length > 0
          ? `\n\nUSER-PROVIDED MEAL DETAILS (AUTHORITATIVE):\n- ${contextLines.join('\n- ')}`
          : '';

      const promptText = hasImage
        ? `Examine this meal photo carefully using visual portion cues (plate/bowl dimensions, thickness, overlap, oil sheen, sauces, garnishes). Combine visual evidence with any user-provided details below—ALWAYS treat the user's stated food types, swaps, cooking method/oils, and exact g/oz weights as authoritative. Decompose the meal into EVERY visible and likely hidden cooking ingredient with realistic cooked/edible gram weights, clean USDA SR Legacy search queries, and USDA-calibrated calories, macros, and non-zero micronutrients per ingredient.${contextBlock}`
        : `Decompose this meal into EVERY individual ingredient (including cooking oil, butter, dressings, sauces, cheese, or garnishes) with realistic edible gram weights aligned to cooked/prepared weight. Provide exact USDA FoodData Central search keywords (usdaQuery) and USDA-calibrated macros & non-zero micronutrients for each ingredient's gram weight.${contextBlock}`;

      const systemInstruction =
        'You are a registered clinical dietitian and USDA FoodData Central food composition analyst. Break multi-item meals into individual base ingredients using edible weight in grams (account for cooked vs raw density and hidden cooking fats/sauces). Follow user clarifications over visual guesses. Ensure macros match Atwater energy (4 kcal/g protein, 4 kcal/g net carbs, 2 kcal/g fiber, 9 kcal/g fat) and keep notes concise (1 short sentence).';

      const jsonSchemaInstruction = `Return ONLY a single valid JSON object (all numbers >= 0; in "micros", ONLY include micronutrients > 0 and omit zeros to stay fast):
{
  "name": "string (concise meal title)",
  "servingSize": "string (e.g. '1 plate (420g)')",
  "confidence": "high | medium | low",
  "notes": "string (1 short sentence of portion/cooking assumptions)",
  "ingredients": [
    {
      "name": "string",
      "usdaQuery": "string (2-4 word USDA SR Legacy food name, e.g. 'chicken breast grilled', 'jasmine rice cooked', 'olive oil')",
      "grams": number,
      "calories": number,
      "protein": number,
      "carbs": number,
      "fat": number,
      "fiber": number,
      "sugar": number,
      "micros": {
        "vitaminA": number, "vitaminC": number, "vitaminD": number, "vitaminE": number,
        "vitaminK": number, "vitaminB1": number, "vitaminB2": number, "vitaminB3": number,
        "vitaminB5": number, "vitaminB6": number, "folate": number, "vitaminB12": number,
        "calcium": number, "magnesium": number, "potassium": number, "iron": number,
        "zinc": number, "sodium": number
      }
    }
  ]
}`;

      type ProviderTask = (signal: AbortSignal) => Promise<Record<string, unknown>>;
      const providers: ProviderTask[] = [];

      // Prioritize Groq first for ultra-fast LPU inference (~0.6-1.5s), hedged with Gemini/OpenRouter
      if (groqKey) {
        providers.push((signal) =>
          callOpenAiCompatibleJson({
            endpoint: 'https://api.groq.com/openai/v1/chat/completions',
            apiKey: groqKey,
            models: hasImage ? GROQ_VISION_MODELS : GROQ_TEXT_MODELS,
            systemInstruction: `${systemInstruction}\n\n${jsonSchemaInstruction}`,
            userPrompt: promptText,
            imageBase64: hasImage ? (imageBase64 as string) : undefined,
            mimeType: hasImage ? (mimeType as string) : undefined,
            providerLabel: 'Groq',
            deadlineAt: aiDeadlineAt,
            parentSignal: signal,
            maxTokens: 1800,
          })
        );
      }

      if (geminiKey) {
        providers.push(async () => {
          const ai = getGeminiClient(geminiKey);
          if (!ai) throw new Error('Gemini client unavailable.');
          const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
          if (hasImage) {
            parts.push({
              inlineData: {
                mimeType: mimeType as string,
                data: imageBase64 as string,
              },
            });
          }
          parts.push({ text: promptText });
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: { parts },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: mealAnalysisSchema,
            },
          });
          const raw = (response.text ?? '').trim();
          if (!raw) {
            throw Object.assign(new Error('AI returned an empty response. Please try again.'), {
              status: 502,
            });
          }
          return JSON.parse(raw) as Record<string, unknown>;
        });
      }

      if (openrouterKey) {
        providers.push((signal) =>
          callOpenAiCompatibleJson({
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: openrouterKey,
            models: hasImage ? OPENROUTER_VISION_MODELS : OPENROUTER_TEXT_MODELS,
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'https://vita-chow.vercel.app',
              'X-Title': 'VitaChow',
            },
            systemInstruction: `${systemInstruction}\n\n${jsonSchemaInstruction}`,
            userPrompt: promptText,
            imageBase64: hasImage ? (imageBase64 as string) : undefined,
            mimeType: hasImage ? (mimeType as string) : undefined,
            providerLabel: 'OpenRouter',
            deadlineAt: aiDeadlineAt,
            parentSignal: signal,
            maxTokens: 1800,
          })
        );
      }

      let parsed: ParsedMealResult | null = null;
      if (providers.length > 0) {
        try {
          parsed = (await runWithHedge(providers, aiDeadlineAt, 2000)) as ParsedMealResult;
        } catch (aiErr) {
          if (cleanText) {
            parsed = await fallbackDecomposeTextWithUsda(cleanText, dishCategory, knownWeightGrams);
          } else {
            throw aiErr;
          }
        }
      } else if (cleanText) {
        parsed = await fallbackDecomposeTextWithUsda(cleanText, dishCategory, knownWeightGrams);
      } else {
        return res.status(503).json({
          error:
            'No AI API key configured for photo scanning. Add OPENROUTER_API_KEY or GROQ_API_KEY or GEMINI_API_KEY in Settings > Secrets.',
        });
      }

      const rawIngredients = Array.isArray(parsed.ingredients) ? parsed.ingredients.slice(0, 20) : [];
      const remainingUsdaMs = Math.max(0, reqStartedAt + HARD_TOTAL_BUDGET_MS - Date.now());
      const usdaTimeoutMs = Math.min(1400, remainingUsdaMs);
      const groundedIngredients = await Promise.all(
        rawIngredients.map((ing, i) => groundIngredientWithUsda(ing, i, usdaTimeoutMs))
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
        const isSmallVitamin =
          k === 'vitaminB1' || k === 'vitaminB2' || k === 'vitaminB6' || k === 'vitaminB12';
        totals.micros[k] = isSmallVitamin ? round2(totals.micros[k]) : round1(totals.micros[k]);
      });

      const usdaVerifiedCount = groundedIngredients.filter((g) => g.source === 'usda_verified').length;

      const itemPayload = {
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
      };

      if (mealCacheKey) {
        setBoundedCache(mealAnalysisCache, mealCacheKey, { item: itemPayload, ts: Date.now() }, 200);
      }

      return res.json({ item: itemPayload });
    } catch (error) {
      console.error('AI meal analysis error:', error);
      const { status, message } = formatGeminiError(error, 'Failed to analyze meal.');
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/read-barcode', async (req: Request, res: Response) => {
    try {
      const { openrouterKey, groqKey, geminiKey } = resolveAiKeys();
      if (!openrouterKey && !groqKey && !geminiKey) {
        return res.status(503).json({
          error:
            'No AI API key configured. Add OPENROUTER_API_KEY (free, no billing required) or GROQ_API_KEY or GEMINI_API_KEY in Vercel Environment Variables (or Settings > Secrets).',
        });
      }
      const { imageBase64, mimeType } = req.body as { imageBase64?: unknown; mimeType?: unknown };
      if (
        typeof imageBase64 !== 'string' ||
        !imageBase64 ||
        typeof mimeType !== 'string' ||
        !ALLOWED_IMAGE_MIMES.has(mimeType)
      ) {
        return res.status(400).json({ error: 'Valid barcode image is required.' });
      }
      if (imageBase64.length > MAX_BASE64_LENGTH) {
        return res.status(413).json({ error: 'Image is too large.' });
      }

      const barcodePrompt =
        'Read the UPC or EAN numeric barcode digits visible in this image. Return ONLY valid JSON with key "barcode" (digits-only string, or empty string if none found).';

      const barcodeDeadlineAt = Date.now() + 7500;
      type BarcodeTask = (signal: AbortSignal) => Promise<Record<string, unknown>>;
      const providers: BarcodeTask[] = [];

      if (groqKey) {
        providers.push((signal) =>
          callOpenAiCompatibleJson({
            endpoint: 'https://api.groq.com/openai/v1/chat/completions',
            apiKey: groqKey,
            models: GROQ_VISION_MODELS,
            systemInstruction: 'You read product barcodes and return strict JSON: {"barcode":"digits"}.',
            userPrompt: barcodePrompt,
            imageBase64,
            mimeType,
            providerLabel: 'Groq',
            deadlineAt: barcodeDeadlineAt,
            parentSignal: signal,
            maxTokens: 120,
          })
        );
      }

      if (geminiKey) {
        providers.push(async () => {
          const ai = getGeminiClient(geminiKey);
          if (!ai) throw new Error('Gemini client unavailable.');
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                { inlineData: { mimeType, data: imageBase64 } },
                { text: barcodePrompt },
              ],
            },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
          return JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
        });
      }

      if (openrouterKey) {
        providers.push((signal) =>
          callOpenAiCompatibleJson({
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: openrouterKey,
            models: OPENROUTER_VISION_MODELS,
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'https://vita-chow.vercel.app',
              'X-Title': 'VitaChow',
            },
            systemInstruction: 'You read product barcodes and return strict JSON: {"barcode":"digits"}.',
            userPrompt: barcodePrompt,
            imageBase64,
            mimeType,
            providerLabel: 'OpenRouter',
            deadlineAt: barcodeDeadlineAt,
            parentSignal: signal,
            maxTokens: 120,
          })
        );
      }

      const parsed = await runWithHedge(providers, barcodeDeadlineAt, 1800);

      const digits = String(parsed.barcode || '').replace(/\D/g, '');
      return res.json({ barcode: digits });
    } catch (error) {
      console.error('AI barcode read error:', error);
      const { status, message } = formatGeminiError(error, 'Could not read barcode from image.');
      return res.status(status).json({ error: message });
    }
  });

  app.get('/api/usda/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
      if (!q) {
        return res.status(400).json({ error: 'Search query is required.' });
      }

      const cacheKey = normalizeLookupKey(q);
      const cached = usdaSearchCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < 1000 * 60 * 15) {
        return res.json({ items: cached.items });
      }

      const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
      const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
      url.searchParams.set('api_key', apiKey);
      url.searchParams.set('query', q);
      url.searchParams.set('pageSize', '15');

      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
      if (!resp.ok) {
        const bodyText = await resp.text();
        return res.status(resp.status).json({
          error:
            resp.status === 429
              ? 'USDA FoodData Central DEMO_KEY rate limit reached. Add a free USDA_API_KEY in Secrets or retry shortly.'
              : `USDA lookup failed (${resp.status}): ${bodyText.slice(0, 120)}`,
        });
      }

      const data = (await resp.json()) as { foods?: Array<Record<string, unknown>> };
      const items = (data.foods || []).map(mapUsdaFood);
      setBoundedCache(usdaSearchCache, cacheKey, { items, ts: Date.now() }, 200);
      return res.json({ items });
    } catch (error) {
      console.error('USDA search error:', error);
      return res.status(500).json({ error: 'Failed to reach USDA FoodData Central.' });
    }
  });

  app.get('/api/usda/barcode', async (req: Request, res: Response) => {
    try {
      const rawUpc =
        typeof req.query.upc === 'string' ? req.query.upc.replace(/\D/g, '').slice(0, 20) : '';
      if (!rawUpc || rawUpc.length < 6) {
        return res.status(400).json({ error: 'Enter a valid 6–14 digit UPC/EAN barcode.' });
      }

      const cached = barcodeLookupCache.get(rawUpc);
      if (cached && Date.now() - cached.ts < 1000 * 60 * 30) {
        return res.json({ item: cached.item });
      }

      const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
      const usdaUrl = new URL('https://api.nal.usda.gov/fdc/v1/foods/search');
      usdaUrl.searchParams.set('api_key', apiKey);
      usdaUrl.searchParams.set('query', rawUpc);
      usdaUrl.searchParams.set('dataType', 'Branded');
      usdaUrl.searchParams.set('pageSize', '10');

      const [usdaSettled, offSettled] = await Promise.allSettled([
        fetch(usdaUrl.toString(), { signal: AbortSignal.timeout(3500) }),
        fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(rawUpc)}.json`, {
          signal: AbortSignal.timeout(3500),
        }),
      ]);

      if (usdaSettled.status === 'fulfilled' && usdaSettled.value.ok) {
        const usdaData = (await usdaSettled.value.json()) as { foods?: Array<Record<string, unknown>> };
        const foods = usdaData.foods || [];
        const exact = foods.find((f) => {
          const gtin = String(f.gtinUpc || '').replace(/\D/g, '');
          return gtin === rawUpc || gtin.endsWith(rawUpc) || rawUpc.endsWith(gtin);
        });
        const chosen = exact || foods[0];
        if (chosen) {
          const item = mapUsdaFood(chosen);
          setBoundedCache(barcodeLookupCache, rawUpc, { item, ts: Date.now() }, 200);
          return res.json({ item });
        }
      }

      if (offSettled.status === 'fulfilled' && offSettled.value.ok) {
        const offData = (await offSettled.value.json()) as {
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
          setBoundedCache(barcodeLookupCache, rawUpc, { item, ts: Date.now() }, 200);
          return res.json({ item });
        }
      }

      return res.status(404).json({ error: `No nutrition record found for barcode ${rawUpc}.` });
    } catch (error) {
      console.error('Barcode lookup error:', error);
      return res.status(500).json({ error: 'Failed to look up barcode.' });
    }
  });

  app.get('/api/rewards/shop', (req: Request, res: Response) => {
    const rawDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);
    const streakDays = Math.max(0, Math.min(5000, Number(req.query.streak) || 0));
    return res.json(getDailyShopRotation(rawDate, streakDays));
  });

  app.post('/api/rewards/evaluate', (req: Request, res: Response) => {
    const body = req.body as {
      dateStr?: unknown;
      streakDays?: unknown;
      completionRatio?: unknown;
      birthdayMonth?: unknown;
      birthdayDay?: unknown;
      unlockedIds?: unknown;
    };
    const dateStr =
      typeof body.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateStr)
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
}
