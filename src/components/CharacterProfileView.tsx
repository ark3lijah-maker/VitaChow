import { useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Crown,
  Dices,
  Eye,
  EyeOff,
  Flame,
  Gem,
  Loader2,
  Lock,
  Sparkles,
  Store,
  Trophy,
} from 'lucide-react';
import type {
  CharacterAvatarSpec,
  CosmeticItem,
  CosmeticSlot,
  HolidayEvent,
} from '../types/nutrition';
import {
  ALL_CHARACTERS,
  getCharacterLevelProgress,
  PROGRESSION_MILESTONE_LEVELS,
  XP_PER_LEVEL,
} from '../data/charactersSpec';
import { COSMETICS_CATALOG } from '../data/cosmeticsCatalog';
import type { DailyShopState, MysteryRollOutcome } from '../hooks/useVitaChowState';
import { CharacterAvatarCanvas } from './CharacterAvatarCanvas';
import { CosmeticThumb } from './CosmeticThumb';

interface CharacterProfileViewProps {
  activeCharacter: CharacterAvatarSpec;
  characterXpMap: Record<string, number>;
  coins: number;
  streakDays: number;
  unlockedCosmetics: string[];
  equippedCosmetics: Partial<Record<CosmeticSlot, string>>;
  showCosmetics: boolean;
  dailyShop: DailyShopState | null;
  activeHolidays: HolidayEvent[];
  onSelectCharacter: (characterId: string) => void;
  onToggleShowCosmetics: () => void;
  onPurchaseCosmetic: (item: CosmeticItem) => boolean;
  onToggleEquipCosmetic: (item: CosmeticItem) => void;
  onRollMysteryGear: () => Promise<MysteryRollOutcome | null>;
}

const MILESTONE_ITEMS = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'milestone');
const HOLIDAY_ITEMS = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'holiday');
const VAULT_ITEMS = COSMETICS_CATALOG.filter((c) => c.unlockSource === 'vault');

export function CharacterProfileView({
  activeCharacter,
  characterXpMap,
  coins,
  streakDays,
  unlockedCosmetics,
  equippedCosmetics,
  showCosmetics,
  dailyShop,
  activeHolidays,
  onSelectCharacter,
  onToggleShowCosmetics,
  onPurchaseCosmetic,
  onToggleEquipCosmetic,
  onRollMysteryGear,
}: CharacterProfileViewProps) {
  const [subTab, setSubTab] = useState<'roster' | 'shop' | 'milestones' | 'wardrobe'>('roster');
  const [previewStageLevel, setPreviewStageLevel] = useState<number | null>(null);
  const [rosterFilter, setRosterFilter] = useState<'all' | 'heroes' | 'companions' | 'beasts'>('all');
  const [trialCosmeticId, setTrialCosmeticId] = useState<string | null>(null);
  const [vaultFilter, setVaultFilter] = useState<'all' | 'mythic' | 'legendary'>('all');
  const [rollingChest, setRollingChest] = useState(false);
  const [lastRollResult, setLastRollResult] = useState<MysteryRollOutcome | null>(null);

  const activeXp = characterXpMap[activeCharacter.id] || 0;
  const activeProgress = getCharacterLevelProgress(activeXp);

  // Preview XP when user clicks a level tier (Lv 5, 10, ..., 50)
  const displayXp =
    previewStageLevel !== null ? (previewStageLevel - 1) * XP_PER_LEVEL : activeXp;
  const displayLevel = getCharacterLevelProgress(displayXp).level;

  const trialItem = useMemo(() => {
    if (!trialCosmeticId) return null;
    return COSMETICS_CATALOG.find((c) => c.id === trialCosmeticId) || null;
  }, [trialCosmeticId]);

  const equippedList = useMemo(() => {
    const list = Object.values(equippedCosmetics)
      .filter((x): x is string => Boolean(x))
      .map((id) => COSMETICS_CATALOG.find((c) => c.id === id))
      .filter((c): c is CosmeticItem => Boolean(c));

    if (trialItem) {
      // If a trial item is active, replace or append it for its slot
      const filtered = list.filter((c) => c.slot !== trialItem.slot);
      return [...filtered, trialItem];
    }
    return list;
  }, [equippedCosmetics, trialItem]);

  const filteredCharacters = useMemo(() => {
    if (rosterFilter === 'all') return ALL_CHARACTERS;
    if (rosterFilter === 'heroes') return ALL_CHARACTERS.filter((c) => c.index <= 21);
    if (rosterFilter === 'companions') return ALL_CHARACTERS.filter((c) => c.index > 21 && c.index <= 35);
    return ALL_CHARACTERS.filter((c) => Boolean(c.isMysticalAnimal) || c.index > 35);
  }, [rosterFilter]);

  const shopItems = useMemo(() => {
    if (dailyShop?.items?.length) return dailyShop.items;
    return COSMETICS_CATALOG.filter((c) => c.unlockSource === 'shop').slice(0, 6);
  }, [dailyShop]);

  const unlockedSet = useMemo(() => new Set(unlockedCosmetics), [unlockedCosmetics]);

  const filteredVaultItems = useMemo(() => {
    if (vaultFilter === 'mythic') return VAULT_ITEMS.filter((i) => i.rarity === 'mythic');
    if (vaultFilter === 'legendary') return VAULT_ITEMS.filter((i) => i.rarity === 'legendary');
    return VAULT_ITEMS;
  }, [vaultFilter]);

  const handleRollChest = async () => {
    if (rollingChest || coins < 20) return;
    setRollingChest(true);
    try {
      const outcome = await onRollMysteryGear();
      if (outcome) {
        setLastRollResult(outcome);
      }
    } finally {
      setRollingChest(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Character Showcase + 10-Stage Level 5..50 Evolution Timeline */}
      <section className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Avatar Canvas & Visibility Toggle */}
          <div className="lg:col-span-4 flex flex-col items-center bg-zinc-950/70 border border-zinc-800/80 rounded-2xl p-4">
            <CharacterAvatarCanvas
              character={activeCharacter}
              xp={displayXp}
              equippedCosmetics={equippedList}
              showCosmetics={showCosmetics}
              size={136}
            />

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onToggleShowCosmetics}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5 ${
                  showCosmetics
                    ? 'bg-zinc-900 text-zinc-100 border-zinc-700'
                    : 'bg-zinc-900/50 text-zinc-400 border-zinc-800'
                }`}
              >
                {showCosmetics ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                {showCosmetics ? 'Cosmetics Visible' : 'Cosmetics Hidden'}
              </button>
              {activeCharacter.isMysticalAnimal && activeCharacter.lv50PixelGrid && (
                <button
                  type="button"
                  onClick={() => setPreviewStageLevel(previewStageLevel === 50 ? null : 50)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    previewStageLevel === 50
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                      : 'bg-zinc-900 text-amber-300 border-zinc-700 hover:border-amber-500/50'
                  }`}
                >
                  {previewStageLevel === 50 ? 'Showing Lv 50 Adult' : 'Preview Lv 50 Adult'}
                </button>
              )}
              {previewStageLevel !== null && (
                <button
                  type="button"
                  onClick={() => setPreviewStageLevel(null)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                >
                  Reset Preview
                </button>
              )}
            </div>

            {trialItem && (
              <div className="mt-3 w-full bg-amber-500/10 border border-amber-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs text-amber-200">
                <div className="truncate flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Trying on: <strong>{trialItem.name}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setTrialCosmeticId(null)}
                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] font-medium hover:text-white shrink-0"
                >
                  End Trial
                </button>
              </div>
            )}
          </div>

          {/* Character Metadata, Separate 1000 XP Bar, and Evolution Stages */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs text-zinc-400">
                  Companion #{activeCharacter.index} · {activeCharacter.role}
                  {activeCharacter.isMysticalAnimal ? ' · Mystical Animal' : ''}
                </div>
                <h2 className="text-xl font-semibold text-zinc-50 mt-0.5">
                  {displayLevel >= 50 && activeCharacter.lv50Name
                    ? activeCharacter.lv50Name
                    : activeCharacter.name}
                </h2>
                <p className="text-xs text-zinc-400 mt-1">{activeCharacter.baseDesignNotes}</p>
              </div>
              <div className="flex items-center gap-4 text-sm font-mono-num">
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <Coins className="w-4 h-4" />
                  {coins} coins
                </span>
                <span className="inline-flex items-center gap-1.5 text-orange-300">
                  <Flame className="w-4 h-4" />
                  {streakDays}d streak
                </span>
              </div>
            </div>

            {/* Separate 1000 XP Bar */}
            <div className="bg-zinc-900/60 border border-zinc-800/70 rounded-xl p-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-zinc-200">
                  {previewStageLevel !== null
                    ? `Previewing Level ${displayLevel}`
                    : `Level ${activeProgress.level} / 50`}
                </span>
                <span className="font-mono-num text-zinc-400">
                  {activeProgress.isMaxLevel
                    ? 'Max Level Reached (49,000 XP)'
                    : `${activeProgress.currentLevelXp} / ${XP_PER_LEVEL} XP · ~8 mo journey`}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-950 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${activeProgress.progressPct}%` }}
                />
              </div>
            </div>

            {/* 10 Progression Stages (Levels 5, 10, 15, 20, 25, 30, 35, 40, 45, 50) */}
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
                <span>Visual Evolution Tiers (click any tier to preview)</span>
                <span className="font-mono-num">Every 5 levels</span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {PROGRESSION_MILESTONE_LEVELS.map((lv) => {
                  const unlocked = activeProgress.level >= lv;
                  const isPreview = previewStageLevel === lv;
                  const stageSpec = activeCharacter.progressionStages.find((s) => s.level === lv);
                  return (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setPreviewStageLevel(isPreview ? null : lv)}
                      title={stageSpec ? `Lv ${lv}: ${stageSpec.title} — ${stageSpec.visualUpgrade}` : `Lv ${lv}`}
                      className={`py-2 px-1 rounded-lg border text-center transition-colors ${
                        isPreview
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : unlocked
                          ? 'bg-zinc-900 border-zinc-700 text-zinc-100'
                          : 'bg-zinc-950/60 border-zinc-800/70 text-zinc-500 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-mono-num font-semibold">Lv {lv}</div>
                      <div className="text-[10px] truncate px-0.5 mt-0.5">
                        {unlocked ? 'Unlocked' : 'Preview'}
                      </div>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const shownLv =
                  previewStageLevel ??
                  (activeProgress.unlockedStageLevel > 0 ? activeProgress.unlockedStageLevel : 5);
                const spec = activeCharacter.progressionStages.find((s) => s.level === shownLv);
                if (!spec) return null;
                return (
                  <div className="mt-3 p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono-num font-semibold text-amber-400">
                          Tier Lv {spec.level}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">·</span>
                        <span className="text-xs font-semibold text-zinc-100 truncate">
                          {spec.title}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5 truncate">
                        {spec.visualUpgrade}
                      </p>
                    </div>
                    {previewStageLevel !== null && (
                      <button
                        type="button"
                        onClick={() => setPreviewStageLevel(null)}
                        className="text-[11px] font-medium text-zinc-400 hover:text-zinc-200 px-2 py-1 rounded bg-zinc-900 border border-zinc-800 shrink-0 transition-colors"
                      >
                        Reset Preview
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      {/* Sub-Navigation: 35 Roster | Daily Shop | Milestones & Holidays | Wardrobe */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-900/90 border border-zinc-800 rounded-xl">
          {[
            { id: 'roster', label: '42 Companions' },
            { id: 'shop', label: 'Gear Shop & Vault' },
            { id: 'milestones', label: 'Milestones & Holidays' },
            { id: 'wardrobe', label: `Wardrobe (${unlockedCosmetics.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-zinc-800 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'roster' && (
          <div className="flex items-center gap-1 p-1 bg-zinc-900/80 border border-zinc-800 rounded-xl overflow-x-auto">
            {[
              { id: 'all', label: 'All (42)' },
              { id: 'heroes', label: 'Heroes (21)' },
              { id: 'companions', label: 'Companions (14)' },
              { id: 'beasts', label: 'Mystical Animals (7)' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRosterFilter(f.id as typeof rosterFilter)}
                className={`px-2.5 py-1 rounded-lg text-xs transition-colors whitespace-nowrap ${
                  rosterFilter === f.id
                    ? 'bg-zinc-800 text-zinc-100 font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 35 Character Roster Grid */}
      {subTab === 'roster' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-3">
          {filteredCharacters.map((char) => {
            const xp = characterXpMap[char.id] || 0;
            const prog = getCharacterLevelProgress(xp);
            const isActive = char.id === activeCharacter.id;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => {
                  onSelectCharacter(char.id);
                  setPreviewStageLevel(null);
                }}
                className={`text-left rounded-xl p-3 border transition-colors flex flex-col items-center gap-2 ${
                  isActive
                    ? 'bg-emerald-500/10 border-emerald-500/60'
                    : 'bg-[#121318] border-zinc-800/80 hover:border-zinc-700'
                }`}
              >
                <CharacterAvatarCanvas
                  character={char}
                  xp={xp}
                  equippedCosmetics={isActive ? equippedList : []}
                  showCosmetics={isActive && showCosmetics}
                  size={68}
                />
                <div className="w-full text-center">
                  <div className="text-xs font-semibold text-zinc-100 truncate">
                    {prog.level >= 50 && char.lv50Name
                      ? char.lv50Name
                      : char.name}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {char.role}
                    {char.isMysticalAnimal ? ' · Adult Lv50' : ''}
                  </div>
                </div>
                {/* Individual XP Bar per character */}
                <div className="w-full space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-zinc-400">
                    <span>Lv {prog.level}</span>
                    <span>{prog.currentLevelXp}/{XP_PER_LEVEL}</span>
                  </div>
                  <div className="h-1 rounded-full bg-zinc-900 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${prog.progressPct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Daily Rotating Cosmetic Shop + Mystery Gear Forge + Mythic/Legendary Vault */}
      {subTab === 'shop' && (
        <section className="space-y-5">
          {/* Mystery Gear Forge (1/175 Mythic · 1/365 Legendary) */}
          <div className="bg-gradient-to-br from-[#161320] via-[#121318] to-[#1a1610] border border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-50">
                    <Dices className="w-4 h-4 text-amber-400" />
                    Mystery Gear Forge
                  </span>
                  <span className="px-2 py-0.5 rounded bg-fuchsia-500/15 border border-fuchsia-500/40 text-[11px] font-mono-num text-fuchsia-300">
                    Mythic 1/175
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/50 text-[11px] font-mono-num text-amber-300">
                    Legendary 1/365
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Roll for a chance to pull ultra-rare Mythic (1/175) or Legendary (1/365) gear for 20 coins, or save up to unlock pieces directly in the Vault below.
                </p>
              </div>
              <button
                type="button"
                disabled={rollingChest || coins < 20}
                onClick={handleRollChest}
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold font-mono-num transition-colors inline-flex items-center gap-2 shrink-0"
              >
                {rollingChest ? <Loader2 className="w-4 h-4 animate-spin" /> : <Dices className="w-4 h-4" />}
                {rollingChest ? 'Forging...' : 'Roll Mystery Gear (20 coins)'}
              </button>
            </div>

            {lastRollResult && (
              <div
                className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
                  lastRollResult.rolledRarity === 'legendary'
                    ? 'bg-amber-500/10 border-amber-400/60'
                    : lastRollResult.rolledRarity === 'mythic'
                      ? 'bg-fuchsia-500/10 border-fuchsia-400/60'
                      : 'bg-zinc-900/80 border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CosmeticThumb item={lastRollResult.item} size={50} />
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-semibold uppercase tracking-wide ${
                        lastRollResult.rolledRarity === 'legendary'
                          ? 'text-amber-300'
                          : lastRollResult.rolledRarity === 'mythic'
                            ? 'text-fuchsia-300'
                            : 'text-emerald-400'
                      }`}
                    >
                      {lastRollResult.oddsText}
                      {lastRollResult.isDuplicate ? ` · Owned (+${lastRollResult.refundCoins} coins back)` : ' · Equipped!'}
                    </div>
                    <div className="text-sm font-semibold text-zinc-100 truncate">
                      {lastRollResult.item.name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {lastRollResult.item.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleEquipCosmetic(lastRollResult.item)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 border border-zinc-700 text-zinc-100 hover:border-zinc-500 shrink-0"
                >
                  {equippedCosmetics[lastRollResult.item.slot] === lastRollResult.item.id ? 'Equipped' : 'Equip'}
                </button>
              </div>
            )}
          </div>

          {/* Daily Rotating Shop Header */}
          <div className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Store className="w-4 h-4 text-emerald-400" />
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  {dailyShop?.yearTwoActive
                    ? 'Year 2+ Prestige Cosmetic Shop'
                    : 'Daily Rotating Cosmetic Shop'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {dailyShop?.yearTwoActive
                    ? '365-day streak achieved — rotating from Year 2+ Prestige inventory.'
                    : `Rotates daily at midnight · Mythic spawns at 1/175 & Legendary at 1/365 (${Math.max(0, 365 - streakDays)}d to Year 2 Prestige).`}
                </p>
              </div>
            </div>
            <div className="text-xs font-mono-num text-amber-300">
              Balance: {coins} coins
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {shopItems.map((item) => {
              const owned = unlockedSet.has(item.id);
              const equipped = equippedCosmetics[item.slot] === item.id;
              const canAfford = coins >= item.priceCoins;
              const isMythic = item.rarity === 'mythic';
              const isLegendary = item.rarity === 'legendary';
              return (
                <div
                  key={item.id}
                  className={`bg-[#121318] rounded-2xl p-4 flex items-center gap-3.5 border ${
                    isLegendary
                      ? 'border-amber-400/50'
                      : isMythic
                        ? 'border-fuchsia-500/50'
                        : 'border-zinc-800/80'
                  }`}
                >
                  <CosmeticThumb item={item} size={56} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-zinc-100 truncate">
                      {item.name}
                    </div>
                    <div
                      className={`text-[11px] capitalize ${
                        isLegendary
                          ? 'text-amber-300 font-medium'
                          : isMythic
                            ? 'text-fuchsia-300 font-medium'
                            : 'text-zinc-400'
                      }`}
                    >
                      {item.slot} · {item.rarity}
                      {item.dropRateLabel ? ` (${item.dropRateLabel})` : ''}
                    </div>
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{item.description}</p>
                  </div>
                  <div className="shrink-0 flex items-center gap-2">
                    {!owned && (
                      <button
                        type="button"
                        onClick={() => {
                          if (trialCosmeticId === item.id) {
                            setTrialCosmeticId(null);
                          } else {
                            setTrialCosmeticId(item.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          trialCosmeticId === item.id
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {trialCosmeticId === item.id ? 'Trying On' : 'Try On'}
                      </button>
                    )}
                    {owned ? (
                      <button
                        type="button"
                        onClick={() => onToggleEquipCosmetic(item)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          equipped
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-zinc-600'
                        }`}
                      >
                        {equipped ? 'Equipped' : 'Equip'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onPurchaseCosmetic(item)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono-num font-semibold transition-colors inline-flex items-center gap-1 ${
                          canAfford
                            ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-500 border border-zinc-800 cursor-not-allowed'
                        }`}
                      >
                        <Coins className="w-3.5 h-3.5" />
                        {item.priceCoins}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mythic (1/175) & Legendary (1/365) Gear Vault */}
          <div className="pt-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-amber-400" />
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Mythic (1/175) &amp; Legendary (1/365) Gear Vault
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Ultra-rare prestige relics with dramatic pixel silhouettes — try any piece on or save coins to buy directly.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
                {[
                  { id: 'all', label: `All (${VAULT_ITEMS.length})` },
                  { id: 'mythic', label: 'Mythic · 1/175' },
                  { id: 'legendary', label: 'Legendary · 1/365' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setVaultFilter(f.id as typeof vaultFilter)}
                    className={`px-2.5 py-1 rounded-lg text-xs transition-colors whitespace-nowrap ${
                      vaultFilter === f.id
                        ? 'bg-zinc-800 text-zinc-100 font-medium'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredVaultItems.map((item) => {
                const owned = unlockedSet.has(item.id);
                const equipped = equippedCosmetics[item.slot] === item.id;
                const canAfford = coins >= item.priceCoins;
                const isLegendary = item.rarity === 'legendary';
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl p-4 flex items-center gap-3.5 border transition-colors ${
                      isLegendary
                        ? 'bg-gradient-to-br from-[#19150d] to-[#121318] border-amber-400/50'
                        : 'bg-gradient-to-br from-[#191220] to-[#121318] border-fuchsia-500/45'
                    }`}
                  >
                    <CosmeticThumb item={item} size={58} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isLegendary ? (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        ) : (
                          <Gem className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" />
                        )}
                        <span
                          className={`text-[11px] font-mono-num font-semibold uppercase tracking-wide ${
                            isLegendary ? 'text-amber-300' : 'text-fuchsia-300'
                          }`}
                        >
                          {item.rarity} · {item.dropRateLabel}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-zinc-100 truncate mt-0.5">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-zinc-400 capitalize">{item.slot}</div>
                      <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{item.description}</p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1.5">
                      {!owned && (
                        <button
                          type="button"
                          onClick={() => {
                            if (trialCosmeticId === item.id) {
                              setTrialCosmeticId(null);
                            } else {
                              setTrialCosmeticId(item.id);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            trialCosmeticId === item.id
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {trialCosmeticId === item.id ? 'Trying On' : 'Try On'}
                        </button>
                      )}
                      {owned ? (
                        <button
                          type="button"
                          onClick={() => onToggleEquipCosmetic(item)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            equipped
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-zinc-600'
                          }`}
                        >
                          {equipped ? 'Equipped' : 'Equip'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onPurchaseCosmetic(item)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-mono-num font-semibold transition-colors inline-flex items-center gap-1 ${
                            canAfford
                              ? isLegendary
                                ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                                : 'bg-fuchsia-400 hover:bg-fuchsia-300 text-zinc-950'
                              : 'bg-zinc-900 text-zinc-500 border border-zinc-800 cursor-not-allowed'
                          }`}
                        >
                          <Coins className="w-3.5 h-3.5" />
                          {item.priceCoins}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Streak Milestones (Months 2-11 & 1 Year) + Holiday Exclusives */}
      {subTab === 'milestones' && (
        <div className="space-y-4">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-zinc-100">
                  Streak Milestones (Months 2–11 &amp; 1 Year)
                </h3>
              </div>
              <span className="text-xs font-mono-num text-zinc-400">
                Current Streak: {streakDays} days
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {MILESTONE_ITEMS.map((item) => {
                const requiredDays = (item.milestoneMonths || 1) === 12 ? 365 : (item.milestoneMonths || 1) * 30;
                const unlocked = unlockedSet.has(item.id) || streakDays >= requiredDays;
                const equipped = equippedCosmetics[item.slot] === item.id;
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl p-3.5 border flex items-center gap-3 ${
                      unlocked
                        ? 'bg-[#121318] border-zinc-700'
                        : 'bg-[#101115] border-zinc-800/60 opacity-80'
                    }`}
                  >
                    <CosmeticThumb item={item} size={52} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-mono-num text-emerald-400">
                        {item.milestoneMonths === 12 ? '1 Year (365d)' : `Month ${item.milestoneMonths} (${requiredDays}d)`}
                      </div>
                      <div className="text-sm font-semibold text-zinc-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">{item.description}</div>
                    </div>
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => onToggleEquipCosmetic(item)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border shrink-0 ${
                          equipped
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-200'
                        }`}
                      >
                        {equipped ? 'Equipped' : 'Equip'}
                      </button>
                    ) : (
                      <Lock className="w-4 h-4 text-zinc-600 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Holiday &amp; Birthday Exclusives
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {HOLIDAY_ITEMS.map((item) => {
                const isHolidayActive = item.holiday ? activeHolidays.includes(item.holiday) : false;
                const unlocked = unlockedSet.has(item.id) || isHolidayActive;
                const equipped = equippedCosmetics[item.slot] === item.id;
                return (
                  <div
                    key={item.id}
                    className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-3.5 flex items-center gap-3"
                  >
                    <CosmeticThumb item={item} size={52} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs capitalize text-sky-300">
                        {item.holiday} {isHolidayActive ? '· Active Today' : ''}
                      </div>
                      <div className="text-sm font-semibold text-zinc-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-zinc-400 line-clamp-2">{item.description}</div>
                    </div>
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => onToggleEquipCosmetic(item)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border shrink-0 ${
                          equipped
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-200'
                        }`}
                      >
                        {equipped ? 'Equipped' : 'Equip'}
                      </button>
                    ) : (
                      <Lock className="w-4 h-4 text-zinc-600 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Owned Wardrobe */}
      {subTab === 'wardrobe' && (
        <section className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-100">Unlocked Accessories</h3>
            <span className="text-xs text-zinc-400">
              Click any owned item to equip or unequip
            </span>
          </div>
          {unlockedCosmetics.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              No accessories unlocked yet. Log meals daily to earn 1–20 coins and visit the Daily Shop.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {unlockedCosmetics.map((id) => {
                const item = COSMETICS_CATALOG.find((c) => c.id === id);
                if (!item) return null;
                const equipped = equippedCosmetics[item.slot] === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onToggleEquipCosmetic(item)}
                    className={`text-left rounded-xl p-3 border flex items-center gap-3 transition-colors ${
                      equipped
                        ? 'bg-emerald-500/10 border-emerald-500/50'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <CosmeticThumb item={item} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-zinc-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-zinc-400 capitalize">
                        {item.slot} · {item.rarity}
                      </div>
                    </div>
                    {equipped && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
