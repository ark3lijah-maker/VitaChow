import { useMemo, useState } from 'react';
import {
  ActivityLevel,
  DayLog,
  Gender,
  Micronutrients,
  NutritionTargets,
  UserProfile,
  WeightGoalRate,
} from '../types/nutrition';
import {
  ACTIVITY_MULTIPLIERS,
  kgToLbs,
  lbsToKg,
  MICRONUTRIENT_META,
} from '../utils/nutritionCalculator';
import { NumericDraftInput } from './NumericDraftInput';

interface StatsViewProps {
  profile: UserProfile;
  targets: NutritionTargets;
  dayTotals: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sugar: number;
    micros: Micronutrients;
  };
  logsByDate: Record<string, DayLog>;
  selectedDate: string;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
}

function getLast7Days(anchorDate: string): string[] {
  const [y, m, d] = anchorDate.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const res: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    res.push(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`
    );
  }
  return res;
}

export function StatsView({
  profile,
  targets,
  dayTotals,
  logsByDate,
  selectedDate,
  onUpdateProfile,
}: StatsViewProps) {
  const [subTab, setSubTab] = useState<'overview' | 'micronutrients'>('overview');

  const weekDates = useMemo(() => getLast7Days(selectedDate), [selectedDate]);
  const weekStats = useMemo(() => {
    return weekDates.map((date) => {
      const log = logsByDate[date];
      const calories = log
        ? Math.round(log.entries.reduce((s, e) => s + e.calories * (e.servings || 1), 0))
        : 0;
      return {
        date,
        shortLabel: date.slice(5),
        calories,
        steps: log?.steps || 0,
        waterMl: log?.waterMl || 0,
      };
    });
  }, [weekDates, logsByDate]);

  const maxWeekCal = Math.max(
    targets.targetCalories,
    ...weekStats.map((d) => d.calories),
    100
  );

  // Macro ratio helper ensuring protein + carbs + fat = 100%
  const setMacroRatio = (key: 'proteinPct' | 'carbsPct' | 'fatPct', nextVal: number) => {
    const clamped = Math.max(5, Math.min(80, Math.round(nextVal)));
    const prev = profile.macroRatios;
    const remaining = 100 - clamped;
    const otherKeys = (['proteinPct', 'carbsPct', 'fatPct'] as const).filter((k) => k !== key);
    const otherSum = prev[otherKeys[0]] + prev[otherKeys[1]];

    let nextA = Math.round(remaining / 2);
    if (otherSum > 0) {
      nextA = Math.round((prev[otherKeys[0]] / otherSum) * remaining);
    }
    nextA = Math.min(remaining - 5, Math.max(5, nextA));
    const nextB = remaining - nextA;

    onUpdateProfile({
      macroRatios: {
        ...prev,
        [key]: clamped,
        [otherKeys[0]]: nextA,
        [otherKeys[1]]: nextB,
      },
    });
  };

  const vitaminsMeta = MICRONUTRIENT_META.filter((m) => m.category === 'Vitamins');
  const mineralsMeta = MICRONUTRIENT_META.filter((m) => m.category === 'Minerals');

  const weightDisplay = profile.useImperialUnits
    ? kgToLbs(profile.weightKg)
    : Math.round(profile.weightKg * 10) / 10;

  return (
    <div className="space-y-4">
      {/* Sub-Tabs: Overview & Calculator | Micronutrients */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
          {[
            { id: 'overview', label: 'Overview & Calculator' },
            { id: 'micronutrients', label: 'Micronutrients (18)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-zinc-800 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="text-xs font-mono-num text-zinc-400">
          BMR {targets.bmr} kcal · TDEE {targets.tdee} kcal · Target {targets.targetCalories} kcal
        </div>
      </div>

      {/* TAB 1: Overview & Nutrition Target Calculator */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Weekly Calorie Trend */}
          <section className="lg:col-span-5 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-100">7-Day Calorie Intake</h3>
              <span className="text-xs font-mono-num text-zinc-400">
                Goal {targets.targetCalories} kcal
              </span>
            </div>

            <div className="h-44 flex items-end justify-between gap-2 pt-4 border-b border-zinc-800/70 pb-2">
              {weekStats.map((day) => {
                const hPct = Math.round((day.calories / maxWeekCal) * 100);
                const isSelected = day.date === selectedDate;
                return (
                  <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono-num text-zinc-400">
                      {day.calories > 0 ? day.calories : ''}
                    </span>
                    <div className="w-full max-w-[28px] bg-zinc-900 rounded-t-md h-full flex items-end overflow-hidden">
                      <div
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          isSelected ? 'bg-emerald-400' : 'bg-emerald-600/70'
                        }`}
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono-num text-zinc-500">
                      {day.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="bg-zinc-900/60 border border-zinc-800/70 rounded-xl p-3">
                <div className="text-xs text-zinc-400">7-Day Avg Steps</div>
                <div className="text-lg font-semibold font-mono-num text-zinc-100 mt-0.5">
                  {Math.round(
                    weekStats.reduce((s, d) => s + d.steps, 0) / 7
                  ).toLocaleString()}
                </div>
              </div>
              <div className="bg-zinc-900/60 border border-zinc-800/70 rounded-xl p-3">
                <div className="text-xs text-zinc-400">7-Day Avg Water</div>
                <div className="text-lg font-semibold font-mono-num text-zinc-100 mt-0.5">
                  {(() => {
                    const avgMl = Math.round(weekStats.reduce((s, d) => s + d.waterMl, 0) / 7);
                    return profile.waterUnit === 'oz'
                      ? `${Math.round((avgMl / 29.5735) * 10) / 10} oz`
                      : `${avgMl} ml`;
                  })()}
                </div>
              </div>
            </div>
          </section>

          {/* Metabolic Profile, Weight Rate (-1.5 to +1.5 in 0.25 steps), & Macro Ratio Calculator */}
          <section className="lg:col-span-7 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Mifflin-St Jeor Nutrition &amp; Macro Calculator
                </h3>
                <p className="text-xs text-zinc-400">
                  Update body stats, weight rate, and custom macro split.
                </p>
              </div>
              <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg">
                {[
                  { imperial: false, label: 'Metric (kg/cm)' },
                  { imperial: true, label: 'Imperial (lbs)' },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onUpdateProfile({ useImperialUnits: opt.imperial })}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                      profile.useImperialUnits === opt.imperial
                        ? 'bg-zinc-800 text-zinc-100 font-medium'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Age (yrs)</label>
                <NumericDraftInput
                  value={profile.age}
                  onCommit={(age) => onUpdateProfile({ age })}
                  min={13}
                  max={100}
                  allowDecimals={false}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Gender</label>
                <select
                  value={profile.gender}
                  onChange={(e) => onUpdateProfile({ gender: e.target.value as Gender })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Height (cm)</label>
                <NumericDraftInput
                  value={profile.heightCm}
                  onCommit={(heightCm) => onUpdateProfile({ heightCm })}
                  min={100}
                  max={250}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Weight ({profile.useImperialUnits ? 'lbs' : 'kg'})
                </label>
                <NumericDraftInput
                  value={weightDisplay}
                  onCommit={(val) =>
                    onUpdateProfile({
                      weightKg: profile.useImperialUnits ? lbsToKg(val) : val,
                    })
                  }
                  min={profile.useImperialUnits ? 66 : 30}
                  max={profile.useImperialUnits ? 660 : 300}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Weekly Activity Level</label>
                <select
                  value={profile.activityLevel}
                  onChange={(e) =>
                    onUpdateProfile({ activityLevel: e.target.value as ActivityLevel })
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                >
                  {(Object.keys(ACTIVITY_MULTIPLIERS) as ActivityLevel[]).map((k) => (
                    <option key={k} value={k}>
                      {ACTIVITY_MULTIPLIERS[k].label} ({ACTIVITY_MULTIPLIERS[k].desc})
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs gap-2">
                  <label htmlFor="weight-goal-slider" className="text-zinc-300 font-medium">
                    Weekly Weight Goal
                  </label>
                  <span
                    className={`font-mono-num font-semibold ${
                      profile.weightGoalLbsPerWeek < 0
                        ? 'text-sky-400'
                        : profile.weightGoalLbsPerWeek > 0
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {profile.weightGoalLbsPerWeek === 0
                      ? '0.00 lbs/wk · Maintain'
                      : profile.weightGoalLbsPerWeek < 0
                      ? `${profile.weightGoalLbsPerWeek.toFixed(2)} lbs/wk · Lose (${
                          Math.round(profile.weightGoalLbsPerWeek * 500)
                        } kcal/d)`
                      : `+${profile.weightGoalLbsPerWeek.toFixed(2)} lbs/wk · Gain (+${
                          Math.round(profile.weightGoalLbsPerWeek * 500)
                        } kcal/d)`}
                  </span>
                </div>
                <input
                  id="weight-goal-slider"
                  type="range"
                  min={-1.5}
                  max={1.5}
                  step={0.25}
                  value={profile.weightGoalLbsPerWeek}
                  onChange={(e) =>
                    onUpdateProfile({
                      weightGoalLbsPerWeek: Number(e.target.value) as WeightGoalRate,
                    })
                  }
                  className="w-full accent-emerald-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-500">
                  {[-1.5, -0.75, 0, 0.75, 1.5].map((mark) => (
                    <button
                      key={mark}
                      type="button"
                      onClick={() =>
                        onUpdateProfile({ weightGoalLbsPerWeek: mark as WeightGoalRate })
                      }
                      className={`hover:text-zinc-200 transition-colors ${
                        profile.weightGoalLbsPerWeek === mark ? 'text-zinc-100 font-semibold' : ''
                      }`}
                    >
                      {mark === 0 ? '0 (Maintain)' : mark > 0 ? `+${mark}` : mark}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Custom Macro Ratio Controls */}
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">Macro Ratio Split</span>
                <span className="font-mono-num text-zinc-400">
                  {profile.macroRatios.proteinPct}% P · {profile.macroRatios.carbsPct}% C ·{' '}
                  {profile.macroRatios.fatPct}% F (100%)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { key: 'proteinPct' as const, label: 'Protein %', grams: targets.proteinGrams, accent: 'accent-sky-400' },
                  { key: 'carbsPct' as const, label: 'Carbs %', grams: targets.carbsGrams, accent: 'accent-emerald-400' },
                  { key: 'fatPct' as const, label: 'Fat %', grams: targets.fatGrams, accent: 'accent-amber-400' },
                ].map((m) => (
                  <div key={m.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">{m.label}</span>
                      <span className="font-mono-num text-zinc-200">
                        {profile.macroRatios[m.key]}% ({m.grams}g)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={70}
                      value={profile.macroRatios[m.key]}
                      onChange={(e) => setMacroRatio(m.key, Number(e.target.value))}
                      className={`w-full ${m.accent}`}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Step Goal, Water Goal + Birthday for Birthday Holiday Cosmetic */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Daily Step Goal</label>
                <NumericDraftInput
                  value={profile.stepGoal}
                  onCommit={(stepGoal) => onUpdateProfile({ stepGoal })}
                  min={1000}
                  max={50000}
                  allowDecimals={false}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-xs text-zinc-400">
                    Water Goal ({profile.waterUnit})
                  </label>
                  <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-md">
                    {(['ml', 'oz'] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => onUpdateProfile({ waterUnit: unit })}
                        className={`px-1.5 py-0.5 text-[10px] font-medium rounded transition-colors ${
                          profile.waterUnit === unit
                            ? 'bg-zinc-800 text-sky-300'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>
                <NumericDraftInput
                  value={
                    profile.waterUnit === 'oz'
                      ? Math.round((targets.waterGoalMl / 29.5735) * 10) / 10
                      : targets.waterGoalMl
                  }
                  onCommit={(val) => {
                    const ml =
                      profile.waterUnit === 'oz'
                        ? Math.round(val * 29.5735)
                        : Math.round(val);
                    onUpdateProfile({ waterGoalMl: ml });
                  }}
                  min={profile.waterUnit === 'oz' ? 8 : 250}
                  max={profile.waterUnit === 'oz' ? 350 : 10000}
                  allowDecimals={profile.waterUnit === 'oz'}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100"
                />
                <div className="text-[10px] font-mono-num text-zinc-500 mt-1">
                  {profile.waterUnit === 'oz'
                    ? `${targets.waterGoalMl} ml`
                    : `${Math.round((targets.waterGoalMl / 29.5735) * 10) / 10} oz`}
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Birthday Month</label>
                <NumericDraftInput
                  value={profile.birthdayMonth}
                  onCommit={(birthdayMonth) => onUpdateProfile({ birthdayMonth })}
                  min={1}
                  max={12}
                  allowDecimals={false}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Birthday Day</label>
                <NumericDraftInput
                  value={profile.birthdayDay}
                  onCommit={(birthdayDay) => onUpdateProfile({ birthdayDay })}
                  min={1}
                  max={31}
                  allowDecimals={false}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-mono-num text-zinc-100"
                />
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Dedicated Micronutrients Visualization (All 18 Vitamins & Minerals) */}
      {subTab === 'micronutrients' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[
            { title: 'Vitamins (A, C, D, E, K & B-Complex)', items: vitaminsMeta },
            { title: 'Minerals & Electrolytes', items: mineralsMeta },
          ].map((group) => (
            <section
              key={group.title}
              className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-zinc-800/70 pb-2.5">
                <h3 className="text-sm font-semibold text-zinc-100">{group.title}</h3>
                <span className="text-xs text-zinc-400">Intake vs Daily Target</span>
              </div>

              <div className="space-y-3">
                {group.items.map((meta) => {
                  const consumed = Math.round((dayTotals.micros[meta.key] || 0) * 10) / 10;
                  const target = targets.micros[meta.key];
                  const pct = Math.min(100, Math.round((consumed / Math.max(0.1, target)) * 100));
                  const statusLabel = meta.isLimit
                    ? pct > 100
                      ? 'Over Limit'
                      : pct > 80
                      ? 'Near Limit'
                      : 'Nominal'
                    : pct >= 100
                    ? 'Target Met'
                    : pct >= 40
                    ? 'On Track'
                    : 'Low';

                  const barColor = meta.isLimit
                    ? pct > 100
                      ? 'bg-rose-500'
                      : pct > 80
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                    : pct >= 100
                    ? 'bg-emerald-400'
                    : pct >= 40
                    ? 'bg-sky-400'
                    : 'bg-zinc-600';

                  return (
                    <div key={meta.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-zinc-200">{meta.label}</span>
                        <div className="flex items-center gap-2 font-mono-num">
                          <span className="text-zinc-100">
                            {consumed} / {target} {meta.unit}
                          </span>
                          <span className="text-zinc-400">({pct}%)</span>
                          <span
                            className={`text-[11px] ${
                              statusLabel === 'Target Met' || statusLabel === 'Nominal'
                                ? 'text-emerald-400'
                                : statusLabel === 'Over Limit'
                                ? 'text-rose-400'
                                : statusLabel === 'Near Limit'
                                ? 'text-amber-300'
                                : 'text-zinc-400'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                        <div
                          className={`h-full ${barColor} transition-all duration-300`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
