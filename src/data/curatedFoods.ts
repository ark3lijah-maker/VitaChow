import type { Micronutrients } from '../types/nutrition.ts';
import { emptyMicronutrients } from '../utils/nutritionCalculator.ts';

export interface CuratedFoodItem {
  canonicalName: string;
  aliases: string[];
  servingDescription: string;
  defaultServingGrams: number;
  // Per 100g values
  per100g: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sugar: number;
    micros: Micronutrients;
  };
}

function makeMicros(partial: Partial<Micronutrients>): Micronutrients {
  return { ...emptyMicronutrients(), ...partial };
}

export const CURATED_FOODS: CuratedFoodItem[] = [
  // --- BREADS & GRAINS ---
  {
    canonicalName: 'Sourdough Bread',
    aliases: ['sourdough', 'sourdough bread', 'sourdough loaf', 'sour dough', 'french sourdough'],
    servingDescription: '1 medium slice (45g)',
    defaultServingGrams: 45,
    per100g: {
      calories: 260,
      protein: 9.3,
      carbs: 51.5,
      fat: 1.6,
      fiber: 2.6,
      sugar: 1.8,
      micros: makeMicros({
        vitaminB1: 0.38,
        vitaminB2: 0.24,
        vitaminB3: 3.6,
        vitaminB5: 0.45,
        vitaminB6: 0.08,
        folate: 112,
        calcium: 32,
        iron: 3.2,
        magnesium: 24,
        potassium: 115,
        sodium: 540,
        zinc: 0.9,
      }),
    },
  },
  {
    canonicalName: 'Whole Wheat Bread',
    aliases: ['whole wheat bread', 'wheat bread', '100% whole wheat', 'brown bread', 'multigrain bread'],
    servingDescription: '1 slice (38g)',
    defaultServingGrams: 38,
    per100g: {
      calories: 247,
      protein: 12.0,
      carbs: 41.3,
      fat: 3.4,
      fiber: 6.8,
      sugar: 4.3,
      micros: makeMicros({
        vitaminB1: 0.4,
        vitaminB2: 0.18,
        vitaminB3: 4.5,
        vitaminB6: 0.2,
        folate: 50,
        calcium: 107,
        iron: 2.5,
        magnesium: 75,
        potassium: 250,
        sodium: 430,
        zinc: 1.8,
      }),
    },
  },
  {
    canonicalName: 'White Bread',
    aliases: ['white bread', 'sandwich bread', 'toast'],
    servingDescription: '1 slice (30g)',
    defaultServingGrams: 30,
    per100g: {
      calories: 265,
      protein: 9.0,
      carbs: 49.0,
      fat: 3.2,
      fiber: 2.7,
      sugar: 5.0,
      micros: makeMicros({
        vitaminB1: 0.45,
        vitaminB2: 0.3,
        vitaminB3: 4.2,
        folate: 140,
        calcium: 140,
        iron: 3.6,
        sodium: 490,
      }),
    },
  },
  {
    canonicalName: 'White Rice (Cooked)',
    aliases: ['white rice', 'cooked rice', 'jasmine rice', 'basmati rice', 'steamed rice'],
    servingDescription: '1 cup cooked (158g)',
    defaultServingGrams: 158,
    per100g: {
      calories: 130,
      protein: 2.7,
      carbs: 28.2,
      fat: 0.3,
      fiber: 0.4,
      sugar: 0.1,
      micros: makeMicros({
        vitaminB1: 0.16,
        vitaminB3: 1.5,
        folate: 58,
        iron: 1.2,
        magnesium: 12,
        potassium: 35,
        sodium: 1,
        zinc: 0.5,
      }),
    },
  },
  {
    canonicalName: 'Brown Rice (Cooked)',
    aliases: ['brown rice', 'cooked brown rice', 'whole grain rice'],
    servingDescription: '1 cup cooked (195g)',
    defaultServingGrams: 195,
    per100g: {
      calories: 112,
      protein: 2.6,
      carbs: 23.5,
      fat: 0.9,
      fiber: 1.8,
      sugar: 0.2,
      micros: makeMicros({
        vitaminB1: 0.1,
        vitaminB3: 1.5,
        vitaminB6: 0.15,
        magnesium: 43,
        potassium: 83,
        iron: 0.5,
        zinc: 0.7,
      }),
    },
  },
  {
    canonicalName: 'Rolled Oats (Dry)',
    aliases: ['oats', 'oatmeal', 'rolled oats', 'porridge', 'quick oats'],
    servingDescription: '1/2 cup dry (40g)',
    defaultServingGrams: 40,
    per100g: {
      calories: 389,
      protein: 16.9,
      carbs: 66.3,
      fat: 6.9,
      fiber: 10.6,
      sugar: 1.0,
      micros: makeMicros({
        vitaminB1: 0.76,
        vitaminB5: 1.3,
        iron: 4.7,
        magnesium: 177,
        potassium: 429,
        zinc: 4.0,
        calcium: 54,
      }),
    },
  },
  {
    canonicalName: 'Pasta (Cooked)',
    aliases: ['pasta', 'spaghetti', 'penne', 'macaroni', 'noodles', 'cooked pasta'],
    servingDescription: '1 cup cooked (140g)',
    defaultServingGrams: 140,
    per100g: {
      calories: 158,
      protein: 5.8,
      carbs: 30.9,
      fat: 0.9,
      fiber: 1.8,
      sugar: 0.6,
      micros: makeMicros({
        vitaminB1: 0.2,
        folate: 90,
        iron: 1.3,
        magnesium: 18,
        potassium: 44,
      }),
    },
  },
  {
    canonicalName: 'Flour Tortilla',
    aliases: ['tortilla', 'flour tortilla', 'wrap'],
    servingDescription: '1 medium tortilla (45g)',
    defaultServingGrams: 45,
    per100g: {
      calories: 304,
      protein: 8.0,
      carbs: 50.0,
      fat: 8.0,
      fiber: 2.5,
      sugar: 2.0,
      micros: makeMicros({
        calcium: 150,
        iron: 3.5,
        sodium: 680,
      }),
    },
  },
  {
    canonicalName: 'Bagel (Plain)',
    aliases: ['bagel', 'plain bagel', 'sesame bagel', 'everything bagel'],
    servingDescription: '1 medium bagel (105g)',
    defaultServingGrams: 105,
    per100g: {
      calories: 250,
      protein: 10.2,
      carbs: 48.9,
      fat: 1.5,
      fiber: 2.3,
      sugar: 6.1,
      micros: makeMicros({
        iron: 3.1,
        sodium: 440,
        folate: 130,
      }),
    },
  },

  // --- CHEESES & DAIRY ---
  {
    canonicalName: 'Laughing Cow Light Cheese Wedge',
    aliases: [
      'laughing cow light cheese',
      'laughing cow light',
      'laughing cow',
      'light cheese wedge',
      'laughing cow cheese',
      'the laughing cow',
      'light spreadable cheese',
    ],
    servingDescription: '1 wedge (21g)',
    defaultServingGrams: 21,
    per100g: {
      calories: 119, // ~25 kcal per 21g wedge
      protein: 9.5,  // ~2.0g per wedge
      carbs: 4.8,    // ~1.0g per wedge
      fat: 7.1,      // ~1.5g per wedge
      fiber: 0.0,
      sugar: 4.8,
      micros: makeMicros({
        vitaminA: 110,
        calcium: 380, // ~80mg per wedge
        sodium: 905,  // ~190mg per wedge
        potassium: 120,
        vitaminB12: 0.8,
      }),
    },
  },
  {
    canonicalName: 'Cheddar Cheese',
    aliases: ['cheddar', 'cheddar cheese', 'sharp cheddar', 'mild cheddar', 'shredded cheddar'],
    servingDescription: '1 oz / 1 slice (28g)',
    defaultServingGrams: 28,
    per100g: {
      calories: 403,
      protein: 24.9,
      carbs: 1.3,
      fat: 33.1,
      fiber: 0.0,
      sugar: 0.5,
      micros: makeMicros({
        vitaminA: 330,
        vitaminB12: 1.1,
        calcium: 721,
        magnesium: 28,
        potassium: 98,
        sodium: 621,
        zinc: 3.1,
      }),
    },
  },
  {
    canonicalName: 'Mozzarella Cheese',
    aliases: ['mozzarella', 'mozzarella cheese', 'fresh mozzarella', 'part skim mozzarella', 'string cheese'],
    servingDescription: '1 stick / 1 oz (28g)',
    defaultServingGrams: 28,
    per100g: {
      calories: 300,
      protein: 22.2,
      carbs: 2.2,
      fat: 22.4,
      fiber: 0.0,
      sugar: 1.0,
      micros: makeMicros({
        vitaminA: 200,
        vitaminB12: 1.5,
        calcium: 505,
        sodium: 627,
        potassium: 95,
      }),
    },
  },
  {
    canonicalName: 'Parmesan Cheese',
    aliases: ['parmesan', 'parmesan cheese', 'grated parmesan', 'parmigiano reggiano'],
    servingDescription: '1 tbsp grated (10g)',
    defaultServingGrams: 10,
    per100g: {
      calories: 431,
      protein: 38.4,
      carbs: 4.1,
      fat: 28.6,
      fiber: 0.0,
      sugar: 0.8,
      micros: makeMicros({
        calcium: 1184,
        sodium: 1529,
        potassium: 125,
        zinc: 4.0,
      }),
    },
  },
  {
    canonicalName: 'Feta Cheese',
    aliases: ['feta', 'feta cheese', 'crumbled feta'],
    servingDescription: '1 oz crumbled (28g)',
    defaultServingGrams: 28,
    per100g: {
      calories: 264,
      protein: 14.2,
      carbs: 4.1,
      fat: 21.3,
      fiber: 0.0,
      sugar: 4.1,
      micros: makeMicros({
        vitaminA: 125,
        calcium: 493,
        sodium: 1116,
        vitaminB12: 1.7,
      }),
    },
  },
  {
    canonicalName: 'Cream Cheese',
    aliases: ['cream cheese', 'philadelphia cream cheese'],
    servingDescription: '2 tbsp (30g)',
    defaultServingGrams: 30,
    per100g: {
      calories: 342,
      protein: 5.9,
      carbs: 4.1,
      fat: 34.2,
      fiber: 0.0,
      sugar: 3.2,
      micros: makeMicros({
        vitaminA: 366,
        calcium: 98,
        sodium: 321,
      }),
    },
  },
  {
    canonicalName: 'Cottage Cheese (2% Lowfat)',
    aliases: ['cottage cheese', 'lowfat cottage cheese', 'curds'],
    servingDescription: '1/2 cup (113g)',
    defaultServingGrams: 113,
    per100g: {
      calories: 84,
      protein: 11.0,
      carbs: 4.3,
      fat: 2.3,
      fiber: 0.0,
      sugar: 4.0,
      micros: makeMicros({
        calcium: 91,
        sodium: 330,
        potassium: 125,
        vitaminB12: 0.5,
      }),
    },
  },
  {
    canonicalName: 'Greek Yogurt (Nonfat Plain)',
    aliases: ['greek yogurt', 'plain greek yogurt', 'nonfat greek yogurt', 'chobani plain', 'fage 0%'],
    servingDescription: '3/4 cup (170g)',
    defaultServingGrams: 170,
    per100g: {
      calories: 59,
      protein: 10.2,
      carbs: 3.6,
      fat: 0.4,
      fiber: 0.0,
      sugar: 3.2,
      micros: makeMicros({
        calcium: 110,
        potassium: 141,
        sodium: 36,
        vitaminB12: 0.75,
        zinc: 0.5,
      }),
    },
  },
  {
    canonicalName: 'Whole Milk',
    aliases: ['milk', 'whole milk', 'cow milk'],
    servingDescription: '1 cup (244g)',
    defaultServingGrams: 244,
    per100g: {
      calories: 61,
      protein: 3.2,
      carbs: 4.8,
      fat: 3.3,
      fiber: 0.0,
      sugar: 5.1,
      micros: makeMicros({
        vitaminA: 46,
        vitaminD: 1.3,
        calcium: 113,
        potassium: 132,
        sodium: 43,
        vitaminB12: 0.45,
      }),
    },
  },
  {
    canonicalName: 'Almond Milk (Unsweetened)',
    aliases: ['almond milk', 'unsweetened almond milk'],
    servingDescription: '1 cup (240g)',
    defaultServingGrams: 240,
    per100g: {
      calories: 15,
      protein: 0.6,
      carbs: 0.3,
      fat: 1.2,
      fiber: 0.2,
      sugar: 0.0,
      micros: makeMicros({
        vitaminE: 3.0,
        calcium: 180,
        sodium: 70,
      }),
    },
  },
  {
    canonicalName: 'Butter',
    aliases: ['butter', 'unsalted butter', 'salted butter'],
    servingDescription: '1 tbsp (14g)',
    defaultServingGrams: 14,
    per100g: {
      calories: 717,
      protein: 0.9,
      carbs: 0.1,
      fat: 81.1,
      fiber: 0.0,
      sugar: 0.1,
      micros: makeMicros({
        vitaminA: 684,
        vitaminE: 2.3,
        sodium: 580,
      }),
    },
  },

  // --- MEATS, POULTRY, FISH & SEAFOOD ---
  {
    canonicalName: 'Chicken Breast (Cooked / Grilled)',
    aliases: ['chicken breast', 'grilled chicken', 'cooked chicken', 'roasted chicken breast', 'baked chicken breast'],
    servingDescription: '1 breast / 4 oz (112g)',
    defaultServingGrams: 112,
    per100g: {
      calories: 165,
      protein: 31.0,
      carbs: 0.0,
      fat: 3.6,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminB3: 13.7,
        vitaminB6: 0.6,
        vitaminB12: 0.34,
        magnesium: 29,
        potassium: 256,
        sodium: 74,
        iron: 1.0,
        zinc: 1.0,
      }),
    },
  },
  {
    canonicalName: 'Chicken Thigh (Cooked, Skinless)',
    aliases: ['chicken thigh', 'chicken thighs', 'grilled chicken thigh', 'boneless chicken thigh'],
    servingDescription: '1 thigh (90g)',
    defaultServingGrams: 90,
    per100g: {
      calories: 177,
      protein: 24.0,
      carbs: 0.0,
      fat: 8.4,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminB3: 6.5,
        vitaminB12: 0.5,
        iron: 1.3,
        zinc: 2.4,
        potassium: 238,
        sodium: 84,
      }),
    },
  },
  {
    canonicalName: 'Ground Beef (90/10 Lean)',
    aliases: ['ground beef', 'lean ground beef', '90/10 beef', '93/7 beef', 'minced beef'],
    servingDescription: '4 oz cooked (113g)',
    defaultServingGrams: 113,
    per100g: {
      calories: 217,
      protein: 26.1,
      carbs: 0.0,
      fat: 11.8,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminB12: 2.6,
        vitaminB3: 5.4,
        iron: 2.7,
        zinc: 5.7,
        potassium: 350,
        sodium: 66,
      }),
    },
  },
  {
    canonicalName: 'Steak / Beef Sirloin (Cooked)',
    aliases: ['steak', 'sirloin', 'sirloin steak', 'beef steak', 'ribeye', 'ny strip'],
    servingDescription: '6 oz (170g)',
    defaultServingGrams: 170,
    per100g: {
      calories: 206,
      protein: 27.3,
      carbs: 0.0,
      fat: 10.1,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminB12: 2.1,
        iron: 2.4,
        zinc: 5.2,
        potassium: 355,
        sodium: 54,
      }),
    },
  },
  {
    canonicalName: 'Salmon (Cooked / Baked)',
    aliases: ['salmon', 'cooked salmon', 'baked salmon', 'grilled salmon', 'atlantic salmon', 'wild salmon'],
    servingDescription: '1 fillet / 4 oz (113g)',
    defaultServingGrams: 113,
    per100g: {
      calories: 206,
      protein: 22.1,
      carbs: 0.0,
      fat: 12.3,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminD: 11.0,
        vitaminB12: 3.2,
        vitaminB3: 8.5,
        vitaminB6: 0.65,
        potassium: 384,
        sodium: 59,
        magnesium: 30,
      }),
    },
  },
  {
    canonicalName: 'Canned Tuna (in Water)',
    aliases: ['canned tuna', 'tuna', 'chunk light tuna', 'albacore tuna', 'tuna fish'],
    servingDescription: '1 can drained (112g)',
    defaultServingGrams: 112,
    per100g: {
      calories: 116,
      protein: 25.5,
      carbs: 0.0,
      fat: 0.8,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminB12: 3.0,
        vitaminB3: 13.3,
        iron: 1.0,
        potassium: 237,
        sodium: 338,
      }),
    },
  },
  {
    canonicalName: 'Shrimp (Cooked)',
    aliases: ['shrimp', 'cooked shrimp', 'grilled shrimp', 'prawns'],
    servingDescription: '3 oz (85g)',
    defaultServingGrams: 85,
    per100g: {
      calories: 99,
      protein: 24.0,
      carbs: 0.2,
      fat: 0.3,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminB12: 1.2,
        iron: 0.5,
        zinc: 1.6,
        calcium: 70,
        sodium: 111,
      }),
    },
  },
  {
    canonicalName: 'Whole Large Egg',
    aliases: ['egg', 'large egg', 'eggs', 'hard boiled egg', 'scrambled egg', 'fried egg'],
    servingDescription: '1 large egg (50g)',
    defaultServingGrams: 50,
    per100g: {
      calories: 143, // ~72 kcal per 50g egg
      protein: 12.6, // ~6.3g per egg
      carbs: 0.7,
      fat: 9.5,      // ~4.8g per egg
      fiber: 0.0,
      sugar: 0.4,
      micros: makeMicros({
        vitaminA: 160,
        vitaminD: 2.0,
        vitaminE: 1.0,
        vitaminB2: 0.46,
        vitaminB12: 0.89,
        folate: 47,
        iron: 1.8,
        calcium: 56,
        zinc: 1.3,
        sodium: 142,
        potassium: 138,
      }),
    },
  },
  {
    canonicalName: 'Egg Whites',
    aliases: ['egg white', 'egg whites', 'liquid egg whites'],
    servingDescription: '3 tbsp / 1 egg white (33g)',
    defaultServingGrams: 33,
    per100g: {
      calories: 52,
      protein: 10.9,
      carbs: 0.7,
      fat: 0.2,
      fiber: 0.0,
      sugar: 0.7,
      micros: makeMicros({
        vitaminB2: 0.44,
        potassium: 163,
        sodium: 166,
      }),
    },
  },
  {
    canonicalName: 'Tofu (Firm)',
    aliases: ['tofu', 'firm tofu', 'extra firm tofu', 'bean curd'],
    servingDescription: '1/2 block (126g)',
    defaultServingGrams: 126,
    per100g: {
      calories: 83,
      protein: 10.0,
      carbs: 2.1,
      fat: 5.3,
      fiber: 1.0,
      sugar: 0.5,
      micros: makeMicros({
        calcium: 200,
        iron: 2.0,
        magnesium: 30,
        potassium: 121,
      }),
    },
  },

  // --- OILS, NUTS & CONDIMENTS ---
  {
    canonicalName: 'Olive Oil (Extra Virgin)',
    aliases: ['olive oil', 'extra virgin olive oil', 'evoo', 'cooking oil'],
    servingDescription: '1 tbsp (14g)',
    defaultServingGrams: 14,
    per100g: {
      calories: 884,
      protein: 0.0,
      carbs: 0.0,
      fat: 100.0,
      fiber: 0.0,
      sugar: 0.0,
      micros: makeMicros({
        vitaminE: 14.3,
        vitaminK: 60.2,
      }),
    },
  },
  {
    canonicalName: 'Peanut Butter',
    aliases: ['peanut butter', 'creamy peanut butter', 'natural peanut butter'],
    servingDescription: '2 tbsp (32g)',
    defaultServingGrams: 32,
    per100g: {
      calories: 588,
      protein: 25.1,
      carbs: 20.0,
      fat: 50.4,
      fiber: 6.0,
      sugar: 9.2,
      micros: makeMicros({
        vitaminE: 9.0,
        vitaminB3: 13.4,
        magnesium: 154,
        potassium: 649,
        iron: 1.9,
        zinc: 2.9,
      }),
    },
  },
  {
    canonicalName: 'Avocado',
    aliases: ['avocado', 'fresh avocado', 'hass avocado', 'guacamole'],
    servingDescription: '1/2 avocado (75g)',
    defaultServingGrams: 75,
    per100g: {
      calories: 160,
      protein: 2.0,
      carbs: 8.5,
      fat: 14.7,
      fiber: 6.7,
      sugar: 0.7,
      micros: makeMicros({
        vitaminE: 2.1,
        vitaminK: 21.0,
        folate: 81,
        vitaminB6: 0.26,
        potassium: 485,
        magnesium: 29,
      }),
    },
  },

  // --- FRUITS & VEGETABLES ---
  {
    canonicalName: 'Banana',
    aliases: ['banana', 'fresh banana', 'ripe banana'],
    servingDescription: '1 medium banana (118g)',
    defaultServingGrams: 118,
    per100g: {
      calories: 89,
      protein: 1.1,
      carbs: 22.8,
      fat: 0.3,
      fiber: 2.6,
      sugar: 12.2,
      micros: makeMicros({
        vitaminC: 8.7,
        vitaminB6: 0.37,
        potassium: 358,
        magnesium: 27,
      }),
    },
  },
  {
    canonicalName: 'Apple (with skin)',
    aliases: ['apple', 'fuji apple', 'gala apple', 'honeycrisp apple', 'green apple'],
    servingDescription: '1 medium apple (182g)',
    defaultServingGrams: 182,
    per100g: {
      calories: 52,
      protein: 0.3,
      carbs: 13.8,
      fat: 0.2,
      fiber: 2.4,
      sugar: 10.4,
      micros: makeMicros({
        vitaminC: 4.6,
        potassium: 107,
      }),
    },
  },
  {
    canonicalName: 'Strawberries',
    aliases: ['strawberries', 'fresh strawberries', 'strawberry'],
    servingDescription: '1 cup halves (152g)',
    defaultServingGrams: 152,
    per100g: {
      calories: 32,
      protein: 0.7,
      carbs: 7.7,
      fat: 0.3,
      fiber: 2.0,
      sugar: 4.9,
      micros: makeMicros({
        vitaminC: 58.8,
        folate: 24,
        potassium: 153,
      }),
    },
  },
  {
    canonicalName: 'Blueberries',
    aliases: ['blueberries', 'fresh blueberries', 'wild blueberries'],
    servingDescription: '1 cup (148g)',
    defaultServingGrams: 148,
    per100g: {
      calories: 57,
      protein: 0.7,
      carbs: 14.5,
      fat: 0.3,
      fiber: 2.4,
      sugar: 9.9,
      micros: makeMicros({
        vitaminC: 9.7,
        vitaminK: 19.3,
        potassium: 77,
      }),
    },
  },
  {
    canonicalName: 'Broccoli (Cooked / Steamed)',
    aliases: ['broccoli', 'steamed broccoli', 'cooked broccoli', 'roasted broccoli'],
    servingDescription: '1 cup chopped (150g)',
    defaultServingGrams: 150,
    per100g: {
      calories: 35,
      protein: 2.4,
      carbs: 7.2,
      fat: 0.4,
      fiber: 3.3,
      sugar: 1.4,
      micros: makeMicros({
        vitaminA: 77,
        vitaminC: 64.9,
        vitaminK: 141.1,
        folate: 108,
        calcium: 40,
        potassium: 293,
      }),
    },
  },
  {
    canonicalName: 'Spinach (Raw)',
    aliases: ['spinach', 'baby spinach', 'fresh spinach'],
    servingDescription: '2 cups raw (60g)',
    defaultServingGrams: 60,
    per100g: {
      calories: 23,
      protein: 2.9,
      carbs: 3.6,
      fat: 0.4,
      fiber: 2.2,
      sugar: 0.4,
      micros: makeMicros({
        vitaminA: 469,
        vitaminC: 28.1,
        vitaminK: 483.5,
        folate: 194,
        iron: 2.7,
        calcium: 99,
        potassium: 558,
        magnesium: 79,
      }),
    },
  },
  {
    canonicalName: 'Sweet Potato (Baked)',
    aliases: ['sweet potato', 'baked sweet potato', 'yam'],
    servingDescription: '1 medium sweet potato (114g)',
    defaultServingGrams: 114,
    per100g: {
      calories: 90,
      protein: 2.0,
      carbs: 20.7,
      fat: 0.1,
      fiber: 3.3,
      sugar: 6.5,
      micros: makeMicros({
        vitaminA: 961,
        vitaminC: 19.6,
        vitaminB6: 0.29,
        potassium: 475,
        magnesium: 27,
      }),
    },
  },
  {
    canonicalName: 'Potato / Russet Potato (Baked)',
    aliases: ['potato', 'baked potato', 'russet potato'],
    servingDescription: '1 medium potato (173g)',
    defaultServingGrams: 173,
    per100g: {
      calories: 93,
      protein: 2.5,
      carbs: 21.1,
      fat: 0.1,
      fiber: 2.2,
      sugar: 1.2,
      micros: makeMicros({
        vitaminC: 9.6,
        vitaminB6: 0.3,
        potassium: 535,
        magnesium: 28,
        iron: 1.1,
      }),
    },
  },
];

/**
 * Searches the curated food collection by query string.
 * Returns the best match if confidence is strong, or null.
 */
export function findCuratedFood(query: string): CuratedFoodItem | null {
  const q = query.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!q || q.length < 2) return null;

  // Exact alias match first
  for (const item of CURATED_FOODS) {
    if (item.aliases.some((a) => a === q)) return item;
  }

  // Prefix or contains match
  let bestItem: CuratedFoodItem | null = null;
  let bestScore = 0;
  const qTokens = q.split(' ').filter((t) => t.length >= 2);

  for (const item of CURATED_FOODS) {
    let score = 0;
    for (const alias of item.aliases) {
      if (q.includes(alias) || alias.includes(q)) {
        score = Math.max(score, 10 + alias.length);
      }
      for (const tok of qTokens) {
        if (alias.includes(tok)) score += 3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestScore >= 6 ? bestItem : null;
}
