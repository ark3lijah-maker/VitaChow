export type Gender = 'male' | 'female' | 'other';

export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snacks';

export type WaterUnit = 'ml' | 'oz';

export const WEIGHT_GOAL_RATES = [
  -1.5, -1.25, -1.0, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5,
] as const;

export type WeightGoalRate = (typeof WEIGHT_GOAL_RATES)[number];

export interface MacroRatios {
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

export interface Micronutrients {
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
}

export type MicronutrientKey = keyof Micronutrients;

export interface UserProfile {
  name: string;
  age: number;
  gender: Gender;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  weightGoalLbsPerWeek: WeightGoalRate;
  macroRatios: MacroRatios;
  waterUnit: WaterUnit;
  stepGoal: number;
  birthdayMonth: number; // 1-12
  birthdayDay: number;   // 1-31
  waterGoalMl?: number;
  useImperialUnits: boolean;
}

export interface NutritionTargets {
  bmr: number;
  tdee: number;
  targetCalories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  sugarLimitGrams: number;
  waterGoalMl: number;
  micros: Micronutrients;
}

export interface FoodEntry {
  id: string;
  name: string;
  brand?: string;
  meal: MealType;
  servingSize: string;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  micros: Micronutrients;
  source: 'usda' | 'openfoodfacts' | 'ai' | 'manual';
  loggedAt: string;
}

export interface DayLog {
  date: string; // YYYY-MM-DD
  entries: FoodEntry[];
  waterMl: number;
  steps: number;
  xpEarnedToday: number;
  mealsRewarded: MealType[];
  bonusGoalsRewarded: string[]; // 'calories' | 'water' | 'steps'
  coinsAwarded: number;
}

export type CosmeticSlot = 'head' | 'shoulders' | 'eyewear' | 'aura';

export type HolidayEvent =
  | 'christmas'
  | 'halloween'
  | 'thanksgiving'
  | 'easter'
  | 'birthday';

export interface CosmeticItem {
  id: string;
  name: string;
  slot: CosmeticSlot;
  rarity: 'common' | 'rare' | 'epic' | 'mythic' | 'legendary' | 'holiday';
  priceCoins: number;
  description: string;
  unlockSource: 'shop' | 'year2_shop' | 'milestone' | 'holiday' | 'vault';
  dropRateLabel?: string; // e.g. '1/175' (Mythic) or '1/365' (Legendary)
  milestoneMonths?: number;
  holiday?: HolidayEvent;
  layer: 'front' | 'back';
  offsetY: number; // relative pixel row offset on 24x28 canvas
  palette: Record<string, string>;
  pixelGrid: string[]; // 16-to-20 wide pixel rows using palette keys or '.' for transparent
}

export interface ProgressionStageSpec {
  level: 5 | 10 | 15 | 20 | 25 | 30 | 35 | 40 | 45 | 50;
  title: string;
  visualUpgrade: string;
  trimColor: string;
  auraIntensity: number; // 0..5
  crestType: 'none' | 'spark' | 'ring' | 'wings' | 'crown';
}

export interface CharacterAvatarSpec {
  id: string;
  index: number;
  name: string;
  role: string;
  origin: 'sheet' | 'original';
  sheetCol?: number;
  sheetRow?: number;
  primaryColor: string;
  accentColor: string;
  baseDesignNotes: string;
  progressionStages: ProgressionStageSpec[];
  pixelGrid?: string[]; // 20..26 wide pixel matrix for handcrafted pixel art
  pixelPalette?: Record<string, string>;
  cousinPalette?: Record<string, string>; // Alternate cousin design color palette
  cousinName?: string; // Descriptive name for the cousin/variant design
  isMysticalAnimal?: boolean; // True for the 7 mystical animal companions
  lv40PixelGrid?: string[]; // Transformed sprite unlocked at Level 40 (e.g. Big Mystical Owl, True Yeti)
  lv40PixelPalette?: Record<string, string>;
  lv40CousinPalette?: Record<string, string>;
  lv50Name?: string; // Grown-up armored title unlocked at Level 50
  lv50PixelGrid?: string[]; // Grown-up mystical-armored beast sprite unlocked at Level 50
  lv50PixelPalette?: Record<string, string>;
  lv50CousinPalette?: Record<string, string>;
}
