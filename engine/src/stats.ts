// Champion stats: growth with level and the base / bonus / total split.
// Formulas verified in game: verification/cases/*.json (npm test).

/** Stat growth multiplier at a given level (official Riot curve). */
export function growth(level: number): number {
  const n = level - 1;
  return n * (0.7025 + 0.0175 * n);
}

export function statAtLevel(base: number, perLevel: number, level: number): number {
  return base + perLevel * growth(level);
}

/** Stat names used throughout the engine (same as in data/normalized/meta.json -> statEnum / itemStatFields). */
export type Stat =
  | 'hp' | 'mana' | 'ad' | 'ap' | 'armor' | 'mr' | 'attackSpeed' | 'critChance' | 'critDamage'
  | 'moveSpeed' | 'abilityHaste' | 'lethality' | 'attackRange' | 'currentHp' | 'missingHp'
  | 'hpRegen' | 'manaRegen' | string;

export interface StatSheet {
  level: number;
  ranged: boolean;
  /** Base stats (champion + level). For attackSpeed: base attacks per second. */
  base: Record<string, number>;
  /** Bonus stats (items, runes, buffs). For attackSpeed: bonus AS fraction (0.35 = 35%), including AS from level. */
  bonus: Record<string, number>;
  /** AS ratio (attackSpeedRatio) — multiplies bonus AS. */
  attackSpeedRatio: number;
  /** Multiplier of the whole AS ("total attack speed", e.g. Jinx passive 1 + 0.25 × stacks). Default 1. ✔ T1: Jinx 1.325 × 1.25 = 1.66. */
  attackSpeedMultiplier?: number;
  /** AS cap. Default 3.003 (since 25.S1.3); some effects raise it (Jinx passive, Hail of Blades: 90). */
  attackSpeedCap?: number;
  /** Adaptive type (Adaptive Force shards, adaptive runes). Missing = AD. */
  adaptive?: 'ad' | 'ap';
}

export interface ChampionData {
  alias: string;
  stats: {
    hp: { base: number; perLevel: number };
    hpRegen: { base: number; perLevel: number };
    ad: { base: number; perLevel: number };
    armor: { base: number; perLevel: number };
    mr: { base: number; perLevel: number };
    resource: { type: number | null; base: number; perLevel: number; regen: number; regenPerLevel: number };
    moveSpeed: number;
    attackRange: number;
    attackSpeed: { base: number; ratio: number; perLevelPercent: number };
    critDamageMultiplier: number;
  };
  [k: string]: unknown;
}

/** Melee champions that turn ranged with level (Kayle's Arisen). */
const RANGED_FROM_LEVEL: Record<string, number> = { Kayle: 6 };

/** Champion stat sheet at a given level, without items. */
export function championSheet(ch: ChampionData, level: number): StatSheet {
  const s = ch.stats;
  const g = (x: { base: number; perLevel: number }) => statAtLevel(x.base, x.perLevel, level);
  return {
    level,
    ranged: s.attackRange > 300 || level >= (RANGED_FROM_LEVEL[ch.alias] ?? Infinity),
    base: {
      hp: g(s.hp),
      hpRegen: g(s.hpRegen),
      ad: g(s.ad),
      armor: g(s.armor),
      mr: g(s.mr),
      mana: s.resource.type !== 0 ? 0 : statAtLevel(s.resource.base, s.resource.perLevel, level),
      manaRegen: s.resource.type !== 0 ? 0 : statAtLevel(s.resource.regen, s.resource.regenPerLevel, level),
      ...(s.resource.type === 1 ? { energy: statAtLevel(s.resource.base, s.resource.perLevel, level),
        energyRegen: statAtLevel(s.resource.regen, s.resource.regenPerLevel, level) } : {}),
      moveSpeed: s.moveSpeed,
      attackRange: s.attackRange,
      attackSpeed: s.attackSpeed.base,
      critDamage: s.critDamageMultiplier,
      ap: 0,
      critChance: 0,
      abilityHaste: 0,
      lethality: 0,
    },
    bonus: { attackSpeed: (s.attackSpeed.perLevelPercent / 100) * growth(level) },
    attackSpeedRatio: s.attackSpeed.ratio,
  };
}

/** "Zero" sheet (all stats 0) — for showing values that depend only on level and melee/ranged. */
export function neutralSheet(level: number, ranged: boolean): StatSheet {
  return { level, ranged, base: { attackSpeed: 0.625 }, bonus: {}, attackSpeedRatio: 0.625 };
}

/** Default attack speed cap (since patch 25.S1.3). */
export const AS_CAP = 3.003;

export function total(sheet: StatSheet, stat: Stat): number {
  if (stat === 'attackSpeed') {
    const raw = (sheet.base.attackSpeed + sheet.attackSpeedRatio * (sheet.bonus.attackSpeed ?? 0)) * (sheet.attackSpeedMultiplier ?? 1);
    return Math.min(raw, sheet.attackSpeedCap ?? AS_CAP);
  }
  return (sheet.base[stat] ?? 0) + (sheet.bonus[stat] ?? 0);
}

/** Stat value by mStatFormula: 0 = total, 1 = base, 2 = bonus. */
export function statValue(sheet: StatSheet, stat: Stat, formula: number): number {
  if (formula === 1) return sheet.base[stat] ?? 0;
  if (formula === 2) return sheet.bonus[stat] ?? 0;
  return total(sheet, stat);
}

/** Adds stats (e.g. of an item) to the sheet as bonus. Returns a new sheet. */
export function addBonus(sheet: StatSheet, stats: Record<string, number>): StatSheet {
  const bonus = { ...sheet.bonus };
  for (const [k, v] of Object.entries(stats)) bonus[k] = (bonus[k] ?? 0) + v;
  return { ...sheet, bonus };
}

// ------------------------------------------------------------------ attack timing (windup)

/**
 * Attack time and windup (time from the start of the animation until damage is dealt / the projectile is launched).
 * Champion data (attack.basic):
 *  - mAttackCastTime / mAttackTotalTime -> windup% = cast / total (Jinx),
 *  - or mAttackDelayCastOffsetPercent -> windup% = 0.3 + offset (Katarina: 0.3 − 0.15 = 15% ✔ G2, 2026-12-09).
 * mAttackDelayCastOffsetPercentAttackSpeedRatio (default 1): how strongly windup shortens with AS.
 *  ✔ for 1: windup = windup% / AS (G2b, Katarina 1.552 AS: 0.0967 s). ❓ formula for values ≠ 1 (assumed: linear).
 * `windupOverride`: windup% of another attack animation (Jinx's rockets).
 */
export function attackTiming(ch: ChampionData, attackSpeed: number, windupOverride?: number) {
  const a: any = (ch as any).attack?.basic ?? {};
  const windupPercent = windupOverride ?? (a.mAttackCastTime && a.mAttackTotalTime
    ? a.mAttackCastTime / a.mAttackTotalTime
    : 0.3 + (a.mAttackDelayCastOffsetPercent ?? 0));
  const modifier = a.mAttackDelayCastOffsetPercentAttackSpeedRatio ?? 1;
  const baseAS = ch.stats.attackSpeed.base;
  const baseWindup = windupPercent / baseAS;
  const attackTime = 1 / attackSpeed;
  const windupTime = baseWindup + (windupPercent * attackTime - baseWindup) * modifier;
  return { windupPercent, windupTime, attackTime, modifier };
}
