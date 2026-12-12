import type {
  ActivityLevel,
  Gender,
  MicronutrientKey,
  Micronutrients,
  NutritionTargets,
  UserProfile,
} from '../types/nutrition';

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, { label: string; desc: string; factor: number }> = {
  sedentary: { label: 'Sedentary', desc: 'Desk work, minimal exercise', factor: 1.2 },
  light: { label: 'Lightly Active', desc: '1–3 workouts / week', factor: 1.375 },
  moderate: { label: 'Moderately Active', desc: '3–5 workouts / week', factor: 1.55 },
  active: { label: 'Very Active', desc: '6–7 workouts / week', factor: 1.725 },
  very_active: { label: 'Athlete', desc: '2x daily training or physical job', factor: 1.9 },
};

export interface MicronutrientMeta {
  key: MicronutrientKey;
  label: string;
  shortLabel: string;
  unit: 'mcg' | 'mg';
  category: 'Vitamins' | 'Minerals';
  isLimit?: boolean;
}

export const MICRONUTRIENT_META: MicronutrientMeta[] = [
  { key: 'vitaminA', label: 'Vitamin A', shortLabel: 'Vit A', unit: 'mcg', category: 'Vitamins' },
  { key: 'vitaminC', label: 'Vitamin C', shortLabel: 'Vit C', unit: 'mg', category: 'Vitamins' },
  { key: 'vitaminD', label: 'Vitamin D', shortLabel: 'Vit D', unit: 'mcg', category: 'Vitamins' },
  { key: 'vitaminE', label: 'Vitamin E', shortLabel: 'Vit E', unit: 'mg', category: 'Vitamins' },
  { key: 'vitaminK', label: 'Vitamin K', shortLabel: 'Vit K', unit: 'mcg', category: 'Vitamins' },
  { key: 'vitaminB1', label: 'Vitamin B1 (Thiamin)', shortLabel: 'B1', unit: 'mg', category: 'Vitamins' },
  { key: 'vitaminB2', label: 'Vitamin B2 (Riboflavin)', shortLabel: 'B2', unit: 'mg', category: 'Vitamins' },
  { key: 'vitaminB3', label: 'Vitamin B3 (Niacin)', shortLabel: 'B3', unit: 'mg', category: 'Vitamins' },
  { key: 'vitaminB5', label: 'Vitamin B5 (Pantothenic)', shortLabel: 'B5', unit: 'mg', category: 'Vitamins' },
  { key: 'vitaminB6', label: 'Vitamin B6', shortLabel: 'B6', unit: 'mg', category: 'Vitamins' },
  { key: 'folate', label: 'Vitamin B9 (Folate)', shortLabel: 'Folate', unit: 'mcg', category: 'Vitamins' },
  { key: 'vitaminB12', label: 'Vitamin B12', shortLabel: 'B12', unit: 'mcg', category: 'Vitamins' },
  { key: 'calcium', label: 'Calcium', shortLabel: 'Calcium', unit: 'mg', category: 'Minerals' },
  { key: 'magnesium', label: 'Magnesium', shortLabel: 'Magnesium', unit: 'mg', category: 'Minerals' },
  { key: 'potassium', label: 'Potassium', shortLabel: 'Potassium', unit: 'mg', category: 'Minerals' },
  { key: 'iron', label: 'Iron', shortLabel: 'Iron', unit: 'mg', category: 'Minerals' },
  { key: 'zinc', label: 'Zinc', shortLabel: 'Zinc', unit: 'mg', category: 'Minerals' },
  { key: 'sodium', label: 'Sodium (Upper Limit)', shortLabel: 'Sodium', unit: 'mg', category: 'Minerals', isLimit: true },
];

export function emptyMicronutrients(): Micronutrients {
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

function getMicronutrientRDA(age: number, gender: Gender): Micronutrients {
  const isMale = gender === 'male';
  const isFemale = gender === 'female';
  const over50 = age >= 51;
  const over70 = age >= 71;

  return {
    vitaminA: isMale ? 900 : isFemale ? 700 : 800,
    vitaminC: isMale ? 90 : isFemale ? 75 : 83,
    vitaminD: over70 ? 20 : 15,
    vitaminE: 15,
    vitaminK: isMale ? 120 : isFemale ? 90 : 105,
    vitaminB1: isMale ? 1.2 : isFemale ? 1.1 : 1.15,
    vitaminB2: isMale ? 1.3 : isFemale ? 1.1 : 1.2,
    vitaminB3: isMale ? 16 : isFemale ? 14 : 15,
    vitaminB5: 5,
    vitaminB6: over50 ? (isMale ? 1.7 : 1.5) : 1.3,
    folate: 400,
    vitaminB12: 2.4,
    calcium: over70 || (isFemale && over50) ? 1200 : 1000,
    magnesium: isMale ? (age > 30 ? 420 : 400) : (age > 30 ? 320 : 310),
    potassium: isMale ? 3400 : isFemale ? 2600 : 3000,
    iron: isFemale && !over50 ? 18 : 8,
    zinc: isMale ? 11 : isFemale ? 8 : 9.5,
    sodium: 2300,
  };
}

/**
 * Robust Mifflin-St Jeor nutrition calculator computing BMR, TDEE,
 * target daily calories (with ±0.25 to ±1.5 lb/wk rate), custom macro grams,
 * hydration goal, and full 18-micronutrient daily targets.
 */
export function calculateDailyNutritionTargets(profile: UserProfile): NutritionTargets {
  const safeAge = Math.max(13, Math.min(100, Number(profile.age) || 25));
  const safeHeight = Math.max(100, Math.min(250, Number(profile.heightCm) || 172));
  const safeWeight = Math.max(30, Math.min(300, Number(profile.weightKg) || 70));

  // Mifflin-St Jeor Equation
  const genderOffset =
    profile.gender === 'male' ? 5 : profile.gender === 'female' ? -161 : -78;
  const bmr = Math.round(10 * safeWeight + 6.25 * safeHeight - 5 * safeAge + genderOffset);

  const multiplier = ACTIVITY_MULTIPLIERS[profile.activityLevel]?.factor ?? 1.55;
  const tdee = Math.round(bmr * multiplier);

  // 1 lb fat ≈ 3500 kcal => 500 kcal/day per lb/week
  const deltaPerDay = Math.round((profile.weightGoalLbsPerWeek || 0) * 500);
  const minSafeCalories = profile.gender === 'male' ? 1400 : 1200;
  const targetCalories = Math.max(minSafeCalories, tdee + deltaPerDay);

  // Normalize custom macro percentages safely to 100%
  const rawP = Math.max(5, Number(profile.macroRatios?.proteinPct) || 30);
  const rawC = Math.max(5, Number(profile.macroRatios?.carbsPct) || 40);
  const rawF = Math.max(5, Number(profile.macroRatios?.fatPct) || 30);
  const sum = rawP + rawC + rawF;
  const pPct = rawP / sum;
  const cPct = rawC / sum;
  const fPct = rawF / sum;

  const proteinGrams = Math.round((targetCalories * pPct) / 4);
  const carbsGrams = Math.round((targetCalories * cPct) / 4);
  const fatGrams = Math.round((targetCalories * fPct) / 9);

  // Dietary fiber: 14g per 1000 kcal; Added sugar upper limit: ~10% kcal / 4
  const fiberGrams = Math.max(20, Math.round((targetCalories / 1000) * 14));
  const sugarLimitGrams = Math.round((targetCalories * 0.1) / 4);

  // Daily hydration target: custom override or ~35 ml per kg body weight
  const waterGoalMl =
    typeof profile.waterGoalMl === 'number' && profile.waterGoalMl > 0
      ? profile.waterGoalMl
      : Math.round(safeWeight * 35);

  return {
    bmr,
    tdee,
    targetCalories,
    proteinGrams,
    carbsGrams,
    fatGrams,
    fiberGrams,
    sugarLimitGrams,
    waterGoalMl,
    micros: getMicronutrientRDA(safeAge, profile.gender),
  };
}

export function mlToOz(ml: number): number {
  return Math.round((ml / 29.5735) * 10) / 10;
}

export function ozToMl(oz: number): number {
  return Math.round(oz * 29.5735);
}

export function kgToLbs(kg: number): number {
  return Math.round(kg * 2.20462 * 10) / 10;
}

export function lbsToKg(lbs: number): number {
  return Math.round((lbs / 2.20462) * 10) / 10;
}
