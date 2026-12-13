import { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Coins,
  Droplets,
  Flame,
  Footprints,
  Lock,
  Plus,
  ScanLine,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  CharacterAvatarSpec,
  CosmeticItem,
  DayLog,
  FoodEntry,
  MealType,
  Micronutrients,
  NutritionTargets,
  UserProfile,
} from '../types/nutrition';
import type { UndoActionKind, UndoActionSummary } from '../hooks/useVitaChowState';
import {
  getCharacterLevelProgress,
  XP_PER_LEVEL,
} from '../data/charactersSpec';
import { mlToOz, ozToMl } from '../utils/nutritionCalculator';
import type { StepSensitivity, StepSensorState } from '../hooks/useStepCounter';
import { CharacterAvatarCanvas } from './CharacterAvatarCanvas';
import { NumericDraftInput } from './NumericDraftInput';
import { emptyMicronutrients } from '../utils/nutritionCalculator';

interface DailyLogViewProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  dayLog: DayLog;
  dayTotals: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sugar: number;
    micros: Micronutrients;
  };
  targets: NutritionTargets;
  profile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  activeCharacter: CharacterAvatarSpec;
  activeCharacterXp: number;
  equippedCosmetics: CosmeticItem[];
  showCosmetics: boolean;
  coins: number;
  streakDays: number;
  onAddFoodEntry: (entry: Omit<FoodEntry, 'id' | 'loggedAt'>) => void;
  onRemoveFoodEntry: (entryId: string) => void;
  onUpdateFoodServings: (entryId: string, servings: number) => void;
  onAddWaterMl: (deltaMl: number) => void;
  onSetWaterMl: (exactMl: number) => void;
  undoByKind: Record<UndoActionKind, UndoActionSummary | null>;
  onUndoAction: (kind: UndoActionKind) => void;
  onOpenScannerForMeal: (meal: MealType) => void;
  onOpenCharacterTab: () => void;
  isLoggedIn: boolean;
  onOpenAccount: () => void;
  stepSensor: StepSensorState;
  onStartStepTracking: () => Promise<boolean>;
  onStopStepTracking: () => void;
  onSetStepSensitivity: (mode: StepSensitivity) => void;
  onToggleStepWakeLock: () => Promise<void>;
}

const MEALS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

function shiftDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

const GRAMS_PER_OZ = 28.3495;

function parseBaseGrams(servingSize: string): number | null {
  const gMatch = servingSize.match(/(\d+(?:\.\d+)?)\s*g\b/i);
  if (gMatch) {
    const val = parseFloat(gMatch[1]);
    return val > 0 ? val : null;
  }
  const ozMatch = servingSize.match(/(\d+(?:\.\d+)?)\s*oz\b/i);
  if (ozMatch) {
    const val = parseFloat(ozMatch[1]) * GRAMS_PER_OZ;
    return val > 0 ? Math.round(val * 10) / 10 : null;
  }
  return null;
}

export function DailyLogView({
  selectedDate,
  onChangeDate,
  dayLog,
  dayTotals,
  targets,
  profile,
  onUpdateProfile,
  activeCharacter,
  activeCharacterXp,
  equippedCosmetics,
  showCosmetics,
  coins,
  streakDays,
  onAddFoodEntry,
  onRemoveFoodEntry,
  onUpdateFoodServings,
  onAddWaterMl,
  onSetWaterMl,
  undoByKind,
  onUndoAction,
  onOpenScannerForMeal,
  onOpenCharacterTab,
  isLoggedIn,
  onOpenAccount,
  stepSensor,
  onStartStepTracking,
  onStopStepTracking,
  onSetStepSensitivity,
  onToggleStepWakeLock,
}: DailyLogViewProps) {
  const handleRemove = onRemoveFoodEntry;
  const [quickMeal, setQuickMeal] = useState<MealType | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickCals, setQuickCals] = useState(250);
  const [quickProtein, setQuickProtein] = useState(15);
  const [quickCarbs, setQuickCarbs] = useState(25);
  const [quickFat, setQuickFat] = useState(8);
  const [entryUnits, setEntryUnits] = useState<Record<string, 'servings' | 'g' | 'oz'>>({});

  const levelInfo = getCharacterLevelProgress(activeCharacterXp);
  const remainingCalories = targets.targetCalories - dayTotals.calories;
  const caloriePct = Math.min(100, Math.round((dayTotals.calories / Math.max(1, targets.targetCalories)) * 100));

  const isOz = profile.waterUnit === 'oz';
  const [intakeAmount, setIntakeAmount] = useState<number>(isOz ? 8 : 250);
  const [intakeInputUnit, setIntakeInputUnit] = useState<'ml' | 'oz'>(profile.waterUnit);

  const waterDisplayVal = isOz ? mlToOz(dayLog.waterMl) : dayLog.waterMl;
  const waterTargetDisplay = isOz ? mlToOz(targets.waterGoalMl) : targets.waterGoalMl;
  const waterPct = Math.min(100, Math.round((dayLog.waterMl / Math.max(1, targets.waterGoalMl)) * 100));

  const switchTrackerUnit = (nextUnit: 'ml' | 'oz') => {
    if (nextUnit !== profile.waterUnit) {
      onUpdateProfile({ waterUnit: nextUnit });
    }
    if (nextUnit !== intakeInputUnit) {
      setIntakeAmount((prev) =>
        nextUnit === 'oz' ? mlToOz(prev) : ozToMl(prev)
      );
      setIntakeInputUnit(nextUnit);
    }
  };

  const switchIntakeInputUnit = (nextUnit: 'ml' | 'oz') => {
    if (nextUnit === intakeInputUnit) return;
    setIntakeAmount((prev) =>
      nextUnit === 'oz' ? mlToOz(prev) : ozToMl(prev)
    );
    setIntakeInputUnit(nextUnit);
  };

  const stepGoal = profile.stepGoal || 8000;
  const stepPct = Math.min(100, Math.round((dayLog.steps / Math.max(1, stepGoal)) * 100));
  const stepsRemaining = Math.max(0, stepGoal - dayLog.steps);
  const strideMeters = (profile.heightCm || 172) * 0.00415;
  const stepDistanceKm = (dayLog.steps * strideMeters) / 1000;
  const stepDistanceLabel = profile.useImperialUnits
    ? `${(stepDistanceKm * 0.621371).toFixed(2)} mi`
    : `${stepDistanceKm.toFixed(2)} km`;
  const stepBurnKcal = Math.round(dayLog.steps * 0.04 * ((profile.weightKg || 72) / 70));
  const stepActiveMins = Math.round(dayLog.steps / 100);
  const stepTimeLabel =
    stepActiveMins >= 60
      ? `${Math.floor(stepActiveMins / 60)}h ${stepActiveMins % 60}m`
      : `${stepActiveMins}m`;

  const submitQuickAdd = (meal: MealType) => {
    const cleanName = quickName.trim() || 'Quick Entry';
    onAddFoodEntry({
      name: cleanName,
      meal,
      servingSize: '1 serving',
      servings: 1,
      calories: Math.max(0, quickCals),
      protein: Math.max(0, quickProtein),
      carbs: Math.max(0, quickCarbs),
      fat: Math.max(0, quickFat),
      fiber: 0,
      sugar: 0,
      micros: emptyMicronutrients(),
      source: 'manual',
    });
    setQuickName('');
    setQuickMeal(null);
  };

  return (
    <div className="space-y-4">
      {/* Top Summary Row: Date + Calories/Macros + Active Companion */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Nutrition Summary */}
        <section className="lg:col-span-8 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeDate(shiftDate(selectedDate, -1))}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors"
                aria-label="Previous day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && onChangeDate(e.target.value)}
                className="bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => onChangeDate(shiftDate(selectedDate, 1))}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors"
                aria-label="Next day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono-num">
              <span>Goal {targets.targetCalories} kcal</span>
              <span aria-hidden="true">·</span>
              <span>XP Today {dayLog.xpEarnedToday} / 200</span>
            </div>
          </div>

          {/* Calorie Bar + Macro Progress */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-5">
              <div className="flex items-baseline justify-between mb-1.5">
                <div>
                  <span className="text-2xl sm:text-3xl font-semibold font-mono-num text-zinc-50">
                    {Math.abs(remainingCalories)}
                  </span>
                  <span className="ml-1.5 text-xs text-zinc-400">
                    {remainingCalories >= 0 ? 'kcal left' : 'kcal over'}
                  </span>
                </div>
                <span className="text-xs font-mono-num text-zinc-400">
                  {dayTotals.calories} / {targets.targetCalories}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    remainingCalories < 0 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${caloriePct}%` }}
                />
              </div>
            </div>

            <div className="sm:col-span-7 grid grid-cols-3 gap-3">
              {[
                {
                  label: 'Protein',
                  val: dayTotals.protein,
                  target: targets.proteinGrams,
                  color: 'from-sky-400 to-blue-500',
                  glow: 'shadow-[0_0_10px_rgba(56,189,248,0.25)]',
                },
                {
                  label: 'Carbs',
                  val: dayTotals.carbs,
                  target: targets.carbsGrams,
                  color: 'from-emerald-400 to-teal-500',
                  glow: 'shadow-[0_0_10px_rgba(52,211,153,0.25)]',
                },
                {
                  label: 'Fat',
                  val: dayTotals.fat,
                  target: targets.fatGrams,
                  color: 'from-amber-400 to-rose-500',
                  glow: 'shadow-[0_0_10px_rgba(251,191,36,0.25)]',
                },
              ].map((m) => {
                const pct = Math.min(100, Math.round((m.val / Math.max(1, m.target)) * 100));
                return (
                  <div key={m.label} className="bg-zinc-900/60 border border-zinc-800/70 rounded-xl p-2.5 relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-zinc-400">{m.label}</span>
                      <span className="font-mono-num text-zinc-200">{pct}%</span>
                    </div>
                    <div className="text-sm font-semibold font-mono-num text-zinc-100 mb-1.5">
                      {m.val}g <span className="text-[11px] font-normal text-zinc-500">/ {m.target}g</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-950 overflow-hidden">
                      <div
                        className={`h-full bg-gradient-to-r ${m.color} ${m.glow} transition-all duration-300`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact Daily Micronutrient & Fiber Summary Bar */}
            <div className="sm:col-span-12 mt-3 pt-3 border-t border-zinc-800/70 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-zinc-300">Fiber:</span>
                <span className="font-mono-num text-zinc-200">{dayTotals.fiber}g / {targets.fiberGrams}g</span>
              </div>
              <div className="flex items-center gap-3 font-mono-num text-[11px] overflow-x-auto text-zinc-400">
                <span className="text-emerald-300" title="Vitamin C">Vit C: {Math.round((dayTotals.micros.vitaminC || 0) * 10) / 10}mg</span>
                <span className="text-sky-300" title="Calcium">Calcium: {Math.round(dayTotals.micros.calcium || 0)}mg</span>
                <span className="text-amber-300" title="Iron">Iron: {Math.round((dayTotals.micros.iron || 0) * 10) / 10}mg</span>
                <span className="text-purple-300" title="Potassium">K: {Math.round(dayTotals.micros.potassium || 0)}mg</span>
                <span className="text-rose-300" title="Magnesium">Mg: {Math.round(dayTotals.micros.magnesium || 0)}mg</span>
              </div>
            </div>
          </div>
        </section>

        {/* Active Companion Summary Card */}
        <section
          onClick={onOpenCharacterTab}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onOpenCharacterTab();
          }}
          className="lg:col-span-4 bg-[#121318] border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 flex items-center gap-4 cursor-pointer transition-colors"
        >
          <div className="w-20 h-22 rounded-xl bg-zinc-950/90 border border-zinc-800/80 flex items-center justify-center shrink-0">
            <CharacterAvatarCanvas
              character={activeCharacter}
              xp={activeCharacterXp}
              equippedCosmetics={equippedCosmetics}
              showCosmetics={showCosmetics}
              size={66}
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-zinc-100 truncate">
                  {activeCharacter.name}
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  Lv {levelInfo.level} · {activeCharacter.role}
                </p>
              </div>
            </div>

            {/* 1000 XP Bar */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-400 mb-1">
                <span>XP Bar</span>
                <span>
                  {levelInfo.isMaxLevel
                    ? 'MAX LV 50'
                    : `${levelInfo.currentLevelXp} / ${XP_PER_LEVEL}`}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono-num">
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Coins className="w-3.5 h-3.5" />
                {coins}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-orange-300">
                <Flame className="w-3.5 h-3.5" />
                {streakDays}d streak
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Main Two-Column Body: Meals (Left) + Hydration & Step Counter (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* 4 Dedicated Meal Sections */}
        <div className="lg:col-span-8 space-y-3">
          {undoByKind.food && (
            <div className="bg-[#121318] border border-zinc-800/80 rounded-xl px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-xs text-zinc-400 truncate">
                {undoByKind.food.label}
              </span>
              <button
                type="button"
                onClick={() => onUndoAction('food')}
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5 text-emerald-400" />
                Take Back
              </button>
            </div>
          )}
          {MEALS.map((meal) => {
            const entries = dayLog.entries.filter((e) => e.meal === meal.id);
            const mealCals = Math.round(
              entries.reduce((sum, e) => sum + e.calories * (e.servings || 1), 0)
            );
            const mealP = Math.round(
              entries.reduce((sum, e) => sum + e.protein * (e.servings || 1), 0)
            );
            const mealC = Math.round(
              entries.reduce((sum, e) => sum + e.carbs * (e.servings || 1), 0)
            );
            const mealF = Math.round(
              entries.reduce((sum, e) => sum + e.fat * (e.servings || 1), 0)
            );
            const isQuickOpen = quickMeal === meal.id;

            return (
              <section
                key={meal.id}
                className="bg-[#121318] border border-zinc-800/80 rounded-2xl overflow-hidden"
              >
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/60">
                  <div className="flex items-baseline gap-2.5">
                    <h3 className="text-sm font-semibold text-zinc-100">{meal.label}</h3>
                    <span className="text-xs font-mono-num text-zinc-400">
                      {mealCals} kcal · P {mealP}g · C {mealC}g · F {mealF}g
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQuickMeal(isQuickOpen ? null : meal.id)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Quick
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenScannerForMeal(meal.id)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      Scan / Search
                    </button>
                  </div>
                </div>

                {/* Inline Quick-Add Form */}
                {isQuickOpen && (
                  <div className="p-3 bg-zinc-950/60 border-b border-zinc-800/60 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                    <div className="col-span-2">
                      <label className="block text-[11px] text-zinc-400 mb-1">Food Name</label>
                      <input
                        type="text"
                        value={quickName}
                        onChange={(e) => setQuickName(e.target.value)}
                        placeholder="e.g. Greek Yogurt"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">kcal</label>
                      <NumericDraftInput
                        value={quickCals}
                        onCommit={setQuickCals}
                        min={0}
                        max={5000}
                        allowDecimals={false}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Protein (g)</label>
                      <NumericDraftInput
                        value={quickProtein}
                        onCommit={setQuickProtein}
                        min={0}
                        max={400}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Carbs / Fat (g)</label>
                      <div className="flex gap-1">
                        <NumericDraftInput
                          value={quickCarbs}
                          onCommit={setQuickCarbs}
                          min={0}
                          max={500}
                          aria-label="Carbs grams"
                          className="w-1/2 bg-zinc-900 border border-zinc-800 rounded-lg px-1.5 py-1.5 text-xs font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                        />
                        <NumericDraftInput
                          value={quickFat}
                          onCommit={setQuickFat}
                          min={0}
                          max={300}
                          aria-label="Fat grams"
                          className="w-1/2 bg-zinc-900 border border-zinc-800 rounded-lg px-1.5 py-1.5 text-xs font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => submitQuickAdd(meal.id)}
                      className="col-span-2 sm:col-span-1 py-1.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                    >
                      Add
                    </button>
                  </div>
                )}

                {/* Meal Entries */}
                {entries.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-zinc-500">
                    No entries logged for {meal.label.toLowerCase()}.
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-800/50">
                    {entries.map((entry) => {
                      const mult = entry.servings || 1;
                      const baseGrams = parseBaseGrams(entry.servingSize);
                      const activeUnit =
                        baseGrams !== null ? (entryUnits[entry.id] ?? 'g') : 'servings';
                      const currentGrams = baseGrams !== null ? Math.round(baseGrams * mult) : 0;
                      const displayQty =
                        activeUnit === 'g' && baseGrams !== null
                          ? currentGrams
                          : activeUnit === 'oz' && baseGrams !== null
                            ? Math.round((currentGrams / GRAMS_PER_OZ) * 10) / 10
                            : Math.round(mult * 100) / 100;

                      const commitUnitVal = (val: number) => {
                        if (activeUnit === 'servings' || baseGrams === null) {
                          onUpdateFoodServings(entry.id, val);
                          return;
                        }
                        const targetGrams = activeUnit === 'oz' ? val * GRAMS_PER_OZ : val;
                        const nextServings = Math.max(
                          0.1,
                          Math.min(20, Math.round((targetGrams / baseGrams) * 1000) / 1000)
                        );
                        onUpdateFoodServings(entry.id, nextServings);
                      };

                      return (
                        <div
                          key={entry.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-900/40 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-zinc-100 truncate">
                              {entry.name}
                            </div>
                            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="text-zinc-500">
                                {baseGrams !== null ? `${currentGrams}g` : entry.servingSize}
                              </span>
                              <span className="text-emerald-400 font-mono-num font-semibold">
                                {Math.round(entry.calories * mult)} kcal
                              </span>
                              <span className="text-sky-400 font-mono-num">P:{Math.round(entry.protein * mult)}g</span>
                              <span className="text-emerald-400 font-mono-num">C:{Math.round(entry.carbs * mult)}g</span>
                              <span className="text-amber-400 font-mono-num">F:{Math.round(entry.fat * mult)}g</span>
                              {entry.fiber > 0 && (
                                <span className="text-purple-400 font-mono-num">Fib:{Math.round(entry.fiber * mult * 10) / 10}g</span>
                              )}
                              {(entry.micros?.vitaminC || entry.micros?.iron || entry.micros?.calcium) ? (
                                <span className="text-zinc-500 text-[11px]" title="Contains key vitamins/minerals">
                                  · {Math.round((entry.micros.vitaminC || 0) * mult * 10) / 10}mg VitC, {Math.round((entry.micros.iron || 0) * mult * 10) / 10}mg Fe
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex items-center gap-1">
                              {activeUnit === 'servings' && (
                                <span className="text-[11px] text-zinc-500">×</span>
                              )}
                              <NumericDraftInput
                                value={displayQty}
                                onCommit={commitUnitVal}
                                min={activeUnit === 'servings' ? 0.1 : activeUnit === 'oz' ? 0.1 : 1}
                                max={activeUnit === 'servings' ? 20 : activeUnit === 'oz' ? 180 : 5000}
                                aria-label="Portion amount"
                                className="w-14 bg-zinc-900 border border-zinc-800 rounded-md px-1.5 py-1 text-xs font-mono-num text-right text-zinc-100 focus:outline-none focus:border-emerald-500"
                              />
                              {baseGrams !== null && (
                                <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-md">
                                  {(['g', 'oz', 'servings'] as const).map((u) => (
                                    <button
                                      key={u}
                                      type="button"
                                      onClick={() =>
                                        setEntryUnits((prev) => ({ ...prev, [entry.id]: u }))
                                      }
                                      className={`px-1.5 py-0.5 text-[10px] font-medium rounded transition-colors ${
                                        activeUnit === u
                                          ? 'bg-zinc-800 text-emerald-300'
                                          : 'text-zinc-500 hover:text-zinc-200'
                                      }`}
                                    >
                                      {u === 'servings' ? '×' : u}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            <span className="w-16 text-right text-xs font-mono-num font-medium text-zinc-200">
                              {Math.round(entry.calories * mult)} kcal
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemove(entry.id)}
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 transition-colors"
                              aria-label={`Remove ${entry.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* Right Column: Water Tracker (ml/oz) + Real Step Counter */}
        <div className="lg:col-span-4 space-y-4">
          {/* Water Tracker */}
          <section className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-semibold text-zinc-100">Water Tracker</h3>
              </div>
              <div className="flex items-center gap-1.5">
                {undoByKind.water && (
                  <button
                    type="button"
                    onClick={() => onUndoAction('water')}
                    title={`Take back: ${undoByKind.water.label}`}
                    className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-medium text-zinc-300 hover:text-zinc-100 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Undo2 className="w-3 h-3 text-sky-400" />
                    Undo
                  </button>
                )}
                <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg">
                  {(['ml', 'oz'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => switchTrackerUnit(unit)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        profile.waterUnit === unit
                          ? 'bg-zinc-800 text-sky-300'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-2xl font-semibold font-mono-num text-zinc-100">
                  {waterDisplayVal}
                </span>
                <span className="ml-1 text-xs text-zinc-400">
                  / {waterTargetDisplay} {profile.waterUnit}
                </span>
                <div className="text-[11px] font-mono-num text-zinc-500">
                  {isOz
                    ? `${dayLog.waterMl} / ${targets.waterGoalMl} ml`
                    : `${mlToOz(dayLog.waterMl)} / ${mlToOz(targets.waterGoalMl)} oz`}
                </div>
              </div>
              <span className="text-xs font-mono-num text-sky-300">{waterPct}%</span>
            </div>

            <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-300"
                style={{ width: `${waterPct}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(isOz
                ? [
                    { label: '+8 oz', deltaMl: ozToMl(8), isSubtract: false },
                    { label: '+16 oz', deltaMl: ozToMl(16), isSubtract: false },
                    { label: '-8 oz', deltaMl: -ozToMl(8), isSubtract: true },
                    { label: '-16 oz', deltaMl: -ozToMl(16), isSubtract: true },
                  ]
                : [
                    { label: '+250 ml', deltaMl: 250, isSubtract: false },
                    { label: '+500 ml', deltaMl: 500, isSubtract: false },
                    { label: '-250 ml', deltaMl: -250, isSubtract: true },
                    { label: '-500 ml', deltaMl: -500, isSubtract: true },
                  ]
              ).map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  disabled={btn.isSubtract && dayLog.waterMl <= 0}
                  onClick={() => onAddWaterMl(btn.deltaMl)}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-mono-num transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    btn.isSubtract
                      ? 'bg-zinc-950/80 hover:bg-zinc-900 border-zinc-800/80 text-zinc-300'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {/* Custom Water Intake Change (interchangeable ml / oz) */}
            <div className="pt-1 space-y-2 border-t border-zinc-800/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-400">Change water intake</span>
                <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-md">
                  {(['ml', 'oz'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => switchIntakeInputUnit(unit)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                        intakeInputUnit === unit
                          ? 'bg-zinc-800 text-sky-300'
                          : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <NumericDraftInput
                  value={intakeAmount}
                  onCommit={(val) => setIntakeAmount(val)}
                  onDraftChange={setIntakeAmount}
                  min={0}
                  max={intakeInputUnit === 'oz' ? 350 : 10000}
                  allowDecimals={intakeInputUnit === 'oz'}
                  className="flex-1 min-w-0 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono-num text-zinc-100 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() =>
                    onAddWaterMl(
                      intakeInputUnit === 'oz' ? ozToMl(intakeAmount) : Math.round(intakeAmount)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-xs font-medium text-sky-300 transition-colors whitespace-nowrap"
                >
                  + Add
                </button>
                <button
                  type="button"
                  disabled={dayLog.waterMl <= 0 || intakeAmount <= 0}
                  onClick={() =>
                    onAddWaterMl(
                      -(intakeInputUnit === 'oz' ? ozToMl(intakeAmount) : Math.round(intakeAmount))
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed border border-zinc-800 text-xs font-medium text-zinc-300 transition-colors whitespace-nowrap"
                >
                  - Take
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSetWaterMl(
                      intakeInputUnit === 'oz' ? ozToMl(intakeAmount) : Math.round(intakeAmount)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
                >
                  Set
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-500">
                <span>
                  {intakeInputUnit === 'oz'
                    ? `= ${ozToMl(intakeAmount)} ml`
                    : `= ${mlToOz(intakeAmount)} oz`}
                </span>
                <span>
                  Total: {dayLog.waterMl} ml · {mlToOz(dayLog.waterMl)} oz
                </span>
              </div>
            </div>
          </section>

          {/* Real Step Counter & Activity Tracker (Sign-In Required, Live Sensor Only) */}
          <section className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Footprints className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-zinc-100">Step Tracker</h3>
              </div>
              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={() =>
                    stepSensor.tracking ? onStopStepTracking() : onStartStepTracking()
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    stepSensor.tracking
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  {stepSensor.tracking ? 'Tracking Live' : 'Track Steps'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Lock className="w-3 h-3" />
                  Sign In
                </button>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div>
                <span className="text-2xl font-semibold font-mono-num text-zinc-100">
                  {dayLog.steps.toLocaleString()}
                </span>
                <span className="ml-1 text-xs text-zinc-400">
                  / {stepGoal.toLocaleString()}
                </span>
              </div>
              <div className="text-right font-mono-num">
                <span className="text-xs font-semibold text-emerald-300">{stepPct}%</span>
                <span className="ml-1.5 text-[11px] text-zinc-500">
                  {stepsRemaining === 0 ? 'Goal hit' : `${stepsRemaining.toLocaleString()} left`}
                </span>
              </div>
            </div>

            <div className="relative h-2 rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${stepPct}%` }}
              />
              <div className="absolute inset-y-0 left-1/4 w-px bg-zinc-950/60 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-950/60 pointer-events-none" />
              <div className="absolute inset-y-0 left-3/4 w-px bg-zinc-950/60 pointer-events-none" />
            </div>

            {/* Distance, Active Burn, Walk Time derived from user height & weight */}
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-zinc-950/70 border border-zinc-800/70 rounded-xl px-2.5 py-2">
                <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Distance</div>
                <div className="text-xs font-semibold font-mono-num text-zinc-100 mt-0.5">
                  {stepDistanceLabel}
                </div>
              </div>
              <div className="bg-zinc-950/70 border border-zinc-800/70 rounded-xl px-2.5 py-2">
                <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Active Burn</div>
                <div className="text-xs font-semibold font-mono-num text-amber-300 mt-0.5">
                  {stepBurnKcal} kcal
                </div>
              </div>
              <div className="bg-zinc-950/70 border border-zinc-800/70 rounded-xl px-2.5 py-2">
                <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Walk Time</div>
                <div className="text-xs font-semibold font-mono-num text-sky-300 mt-0.5">
                  {stepTimeLabel}
                </div>
              </div>
            </div>

            {!isLoggedIn ? (
              <div className="bg-zinc-950/60 border border-zinc-800/70 rounded-xl p-3 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-zinc-400">
                  <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Sign in to your VitaChow account to turn on live step tracking and sync your steps across devices.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                >
                  Sign In to Track Steps
                </button>
              </div>
            ) : (
              <>
                {/* Live Pedometer Status, Sensitivity & Keep Awake Controls */}
                <div className="bg-zinc-950/60 border border-zinc-800/70 rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-zinc-300 min-w-0">
                      {stepSensor.tracking && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                      )}
                      <span className="truncate">
                        {stepSensor.tracking
                          ? stepSensor.cadenceSpm > 0
                            ? `${stepSensor.paceLabel} · ${stepSensor.cadenceSpm} spm`
                            : 'Motion sensor active — start walking'
                          : stepSensor.permissionState === 'denied'
                          ? 'Motion access blocked in browser settings'
                          : stepSensor.awaitingTap
                          ? 'Tap Allow Motion to start live pedometer'
                          : stepSensor.supported
                          ? 'Adaptive gait filter ready'
                          : 'Motion sensor unavailable on this device'}
                      </span>
                    </span>
                    {stepSensor.tracking && stepSensor.sessionSteps > 0 && (
                      <span className="font-mono-num text-emerald-300 shrink-0">
                        +{stepSensor.sessionSteps} live
                      </span>
                    )}
                  </div>

                  {stepSensor.awaitingTap && !stepSensor.tracking && (
                    <button
                      type="button"
                      onClick={() => onStartStepTracking()}
                      className="w-full py-1.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                    >
                      Allow Motion Access
                    </button>
                  )}

                  {stepSensor.supported && (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div
                        className="flex items-center gap-0.5 p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg"
                        role="group"
                        aria-label="Step sensitivity"
                      >
                        {(
                          [
                            { id: 'gentle', label: 'Pocket' },
                            { id: 'balanced', label: 'Balanced' },
                            { id: 'active', label: 'Active' },
                          ] as const
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => onSetStepSensitivity(mode.id)}
                            className={`px-2 py-1 rounded-md text-[10px] font-medium transition-colors ${
                              stepSensor.sensitivity === mode.id
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>

                      {stepSensor.wakeLockSupported && (
                        <button
                          type="button"
                          onClick={() => onToggleStepWakeLock()}
                          title="Keep screen awake while tracking steps"
                          className={`px-2 py-1 rounded-lg border text-[10px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                            stepSensor.wakeLockActive
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                          }`}
                        >
                          <Sun className="w-3 h-3" />
                          {stepSensor.wakeLockActive ? 'Awake On' : 'Keep Awake'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 bg-zinc-950/60 border border-zinc-800/70 rounded-lg px-2.5 py-1.5">
                  <label className="text-[11px] text-zinc-400 whitespace-nowrap">
                    Daily Step Goal
                  </label>
                  <NumericDraftInput
                    value={stepGoal}
                    onCommit={(nextGoal) => onUpdateProfile({ stepGoal: nextGoal })}
                    min={500}
                    max={100000}
                    allowDecimals={false}
                    className="w-20 bg-transparent text-xs font-mono-num text-right text-emerald-300 focus:outline-none"
                  />
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
