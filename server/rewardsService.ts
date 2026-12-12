import { COSMETICS_CATALOG } from '../src/data/cosmeticsCatalog.ts';
import type { CosmeticItem, HolidayEvent } from '../src/types/nutrition.ts';

export interface StreakMilestoneInfo {
  months: number;
  requiredDays: number;
  label: string;
  cosmeticId: string;
}

export const STREAK_MILESTONES: StreakMilestoneInfo[] = [
  { months: 2, requiredDays: 60, label: '2 Months', cosmeticId: 'mile_m2_bronze_cloak' },
  { months: 3, requiredDays: 90, label: '3 Months', cosmeticId: 'mile_m3_cobalt_visor' },
  { months: 4, requiredDays: 120, label: '4 Months', cosmeticId: 'mile_m4_verdant_mantle' },
  { months: 5, requiredDays: 150, label: '5 Months', cosmeticId: 'mile_m5_obsidian_plates' },
  { months: 6, requiredDays: 180, label: '6 Months', cosmeticId: 'mile_m6_sapphire_halo' },
  { months: 7, requiredDays: 210, label: '7 Months', cosmeticId: 'mile_m7_crimson_scarf' },
  { months: 8, requiredDays: 240, label: '8 Months', cosmeticId: 'mile_m8_astral_wings' },
  { months: 9, requiredDays: 270, label: '9 Months', cosmeticId: 'mile_m9_platinum_circlet' },
  { months: 10, requiredDays: 300, label: '10 Months', cosmeticId: 'mile_m10_sunfire_aura' },
  { months: 11, requiredDays: 330, label: '11 Months', cosmeticId: 'mile_m11_eclipse_mantle' },
  { months: 12, requiredDays: 365, label: '1 Year', cosmeticId: 'mile_y1_eternal_laurel' },
];

function hashDateSeed(dateStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let s = seed || 1;
  for (let i = copy.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Daily rotating shop function:
 * - Rotates deterministically every day based on YYYY-MM-DD
 * - Before 1 year (streakDays < 365): pulls 6 items from standard Year 1 sleek inventory
 * - After 1 year (streakDays >= 365): switches rotation to Year 2+ Prestige Cosmetic Pool + top-tier items
 */
export function getDailyShopRotation(dateStr: string, streakDays: number): {
  date: string;
  yearTwoActive: boolean;
  items: CosmeticItem[];
  dailyDropRarity: 'none' | 'mythic' | 'legendary' | 'both';
} {
  const yearTwoActive = streakDays >= 365;
  const year1Pool = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'shop');
  const year2Pool = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'year2_shop');
  const mythicVaultPool = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'vault' && c.rarity === 'mythic');
  const legendaryVaultPool = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'vault' && c.rarity === 'legendary');

  const seed = hashDateSeed(`${dateStr}:${yearTwoActive ? 'y2' : 'y1'}`);

  // Exact daily shop spawn rolls: 1/175 Mythic & 1/365 Legendary
  const spawnedMythic = (hashDateSeed(`${dateStr}:mythic`) % 175) === 0;
  const spawnedLegendary = (hashDateSeed(`${dateStr}:legendary`) % 365) === 0;

  const bonusDrops: CosmeticItem[] = [];
  if (spawnedLegendary && legendaryVaultPool.length > 0) {
    bonusDrops.push(seededShuffle(legendaryVaultPool, seed ^ 0x365)[0]);
  }
  if (spawnedMythic && mythicVaultPool.length > 0) {
    bonusDrops.push(seededShuffle(mythicVaultPool, seed ^ 0x175)[0]);
  }

  const dailyDropRarity: 'none' | 'mythic' | 'legendary' | 'both' =
    spawnedMythic && spawnedLegendary
      ? 'both'
      : spawnedLegendary
        ? 'legendary'
        : spawnedMythic
          ? 'mythic'
          : 'none';

  if (yearTwoActive) {
    const prestigePicked = seededShuffle(year2Pool, seed).slice(0, 4);
    const classicPicked = seededShuffle(
      year1Pool.filter((i) => i.rarity === 'epic' || i.rarity === 'rare'),
      seed ^ 0x9e3779b9
    ).slice(0, 2);
    return {
      date: dateStr,
      yearTwoActive: true,
      items: [...bonusDrops, ...prestigePicked, ...classicPicked],
      dailyDropRarity,
    };
  }

  return {
    date: dateStr,
    yearTwoActive: false,
    items: [...bonusDrops, ...seededShuffle(year1Pool, seed).slice(0, 6)],
    dailyDropRarity,
  };
}

export const MYSTERY_ROLL_COST_COINS = 20;
export const MYTHIC_ODDS_DENOMINATOR = 175;    // 1 / 175
export const LEGENDARY_ODDS_DENOMINATOR = 365; // 1 / 365

export function rollMysteryGear(unlockedIds: string[]): {
  rolledRarity: 'legendary' | 'mythic' | 'epic' | 'rare' | 'common';
  item: CosmeticItem;
  isDuplicate: boolean;
  refundCoins: number;
  oddsText: string;
} {
  const unlockedSet = new Set(unlockedIds);
  const r = Math.random();
  const legendaryThreshold = 1 / LEGENDARY_ODDS_DENOMINATOR; // 1/365 (~0.0027397)
  const mythicThreshold = legendaryThreshold + 1 / MYTHIC_ODDS_DENOMINATOR; // + 1/175 (~0.0057143)

  let rolledRarity: 'legendary' | 'mythic' | 'epic' | 'rare' | 'common';
  if (r < legendaryThreshold) {
    rolledRarity = 'legendary';
  } else if (r < mythicThreshold) {
    rolledRarity = 'mythic';
  } else if (r < mythicThreshold + 0.1) {
    rolledRarity = 'epic';
  } else if (r < mythicThreshold + 0.4) {
    rolledRarity = 'rare';
  } else {
    rolledRarity = 'common';
  }

  const pickPool = (rarity: 'legendary' | 'mythic' | 'epic' | 'rare' | 'common'): CosmeticItem[] => {
    if (rarity === 'legendary' || rarity === 'mythic') {
      return COSMETICS_CATALOG.filter((c) => c.unlockSource === 'vault' && c.rarity === rarity);
    }
    return COSMETICS_CATALOG.filter((c) => c.unlockSource === 'shop' && c.rarity === rarity);
  };

  let pool = pickPool(rolledRarity);
  if (pool.length === 0) {
    pool = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'shop');
  }

  const unownedPool = pool.filter((c) => !unlockedSet.has(c.id));
  const candidates = unownedPool.length > 0 ? unownedPool : pool;
  const item = candidates[Math.floor(Math.random() * candidates.length)];
  const isDuplicate = unlockedSet.has(item.id);
  const refundCoins = isDuplicate ? Math.max(10, Math.round(item.priceCoins * 0.5)) : 0;
  const oddsText =
    rolledRarity === 'legendary'
      ? '1/365 Legendary Pull!'
      : rolledRarity === 'mythic'
        ? '1/175 Mythic Pull!'
        : `${rolledRarity.charAt(0).toUpperCase() + rolledRarity.slice(1)} Drop`;

  return {
    rolledRarity,
    item,
    isDuplicate,
    refundCoins,
    oddsText,
  };
}

function parseDateParts(dateStr: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

function getEasterDate(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function getThanksgivingDate(year: number): { month: number; day: number } {
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const dow = nov1.getUTCDay(); // 0 Sun .. 4 Thu
  const firstThu = 1 + ((4 - dow + 7) % 7);
  return { month: 11, day: firstThu + 21 };
}

function isWithinDays(
  year: number,
  month: number,
  day: number,
  targetMonth: number,
  targetDay: number,
  windowDays: number
): boolean {
  const currentUtc = Date.UTC(year, month - 1, day);
  for (const yr of [year - 1, year, year + 1]) {
    const targetUtc = Date.UTC(yr, targetMonth - 1, targetDay);
    const diffDays = Math.abs((currentUtc - targetUtc) / 86400000);
    if (diffDays <= windowDays) return true;
  }
  return false;
}

export function getActiveHolidayEvents(
  dateStr: string,
  birthdayMonth?: number,
  birthdayDay?: number
): HolidayEvent[] {
  const { year, month, day } = parseDateParts(dateStr);
  const active: HolidayEvent[] = [];

  // Christmas: Dec 20 - Dec 26
  if (month === 12 && day >= 20 && day <= 26) {
    active.push('christmas');
  }

  // Halloween: Oct 25 - Nov 1
  if ((month === 10 && day >= 25) || (month === 11 && day === 1)) {
    active.push('halloween');
  }

  // Thanksgiving: 4th Thursday of Nov +/- 3 days
  const tday = getThanksgivingDate(year);
  if (isWithinDays(year, month, day, tday.month, tday.day, 3)) {
    active.push('thanksgiving');
  }

  // Easter: Easter Sunday +/- 3 days
  const easter = getEasterDate(year);
  if (isWithinDays(year, month, day, easter.month, easter.day, 3)) {
    active.push('easter');
  }

  // Birthday: User birthday +/- 3 days
  if (
    typeof birthdayMonth === 'number' &&
    typeof birthdayDay === 'number' &&
    birthdayMonth >= 1 &&
    birthdayMonth <= 12 &&
    birthdayDay >= 1 &&
    birthdayDay <= 31
  ) {
    if (isWithinDays(year, month, day, birthdayMonth, birthdayDay, 3)) {
      active.push('birthday');
    }
  }

  return active;
}

/**
 * Daily coin award strictly bounded to 1–20 coins/day based on streak & daily goal completion.
 */
export function calculateDailyCoins(streakDays: number, completionRatio: number): number {
  const safeRatio = Math.max(0, Math.min(1, completionRatio));
  const streakBonus = Math.min(10, Math.floor(Math.max(0, streakDays) / 7)); // up to +10 from streak
  const effortCoins = Math.round(safeRatio * 9); // up to +9 from meals/water/steps/calories
  return Math.max(1, Math.min(20, 1 + streakBonus + effortCoins));
}

export interface RewardEvaluationInput {
  dateStr: string;
  streakDays: number;
  completionRatio?: number;
  birthdayMonth?: number;
  birthdayDay?: number;
  unlockedIds?: string[];
}

export function evaluateRewards(input: RewardEvaluationInput) {
  const {
    dateStr,
    streakDays,
    completionRatio = 0.5,
    birthdayMonth,
    birthdayDay,
    unlockedIds = [],
  } = input;

  const unlockedSet = new Set(unlockedIds);
  const dailyCoins = calculateDailyCoins(streakDays, completionRatio);
  const earnedMilestones = STREAK_MILESTONES.filter((m) => streakDays >= m.requiredDays);
  const activeHolidays = getActiveHolidayEvents(dateStr, birthdayMonth, birthdayDay);

  const holidayCosmetics = COSMETICS_CATALOG.filter(
    (c) => c.unlockSource === 'holiday' && c.holiday && activeHolidays.includes(c.holiday)
  );

  const newlyUnlocked: CosmeticItem[] = [];

  for (const m of earnedMilestones) {
    if (!unlockedSet.has(m.cosmeticId)) {
      const item = COSMETICS_CATALOG.find((c) => c.id === m.cosmeticId);
      if (item) newlyUnlocked.push(item);
    }
  }

  for (const h of holidayCosmetics) {
    if (!unlockedSet.has(h.id)) {
      newlyUnlocked.push(h);
    }
  }

  const nextMilestone = STREAK_MILESTONES.find((m) => streakDays < m.requiredDays) ?? null;

  return {
    date: dateStr,
    dailyCoins,
    activeHolidays,
    yearTwoActive: streakDays >= 365,
    earnedMilestones,
    nextMilestone,
    holidayCosmetics,
    newlyUnlocked,
  };
}
