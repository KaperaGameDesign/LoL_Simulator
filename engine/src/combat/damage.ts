// Damage of a single instance: resistances, penetration, reductions, amplifiers.
// Rules: mechanics/combat_formulas.md §3.1–3.5.

import type { CcType, DamageType } from '../effects.ts';
import { StackStore } from './status.ts';
export type { DamageType };

/** Crowd control on the target: from `t` until `until`, applied by attack/cast `instance`. */
export interface CcEntry {
  type: CcType;
  t: number;
  until: number;
  instance: number;
}

/** A target and its own state (each target of a fight has its own). */
export interface Target {
  /** Index in the fight's target list (0 = the primary target). */
  id: number;
  name: string;
  maxHp: number;
  /** Bonus HP (above base HP) for effects that scale with it (Lord Dominik's). */
  bonusHp: number;
  /** Damage taken so far (current HP = maxHp − damageTaken, not below 0). */
  damageTaken: number;
  armor: { base: number; bonus: number };
  mr: { base: number; bonus: number };
  /** Champion (true) or not (minion, monster). The Practice Tool dummy counts as a champion. */
  champion: boolean;
  epic?: boolean;
  /** A lane minion of this type (never a champion): minion rules of abilities, items and runes apply. */
  minion?: MinionType;
  /** See TargetSpec.secondary. */
  secondary: boolean;
  /** What is left of its shield (TargetSpec.shield). */
  shield: number;
  magicShield: number;
  /** Debuffs that lower resistances (e.g. Black Cleaver): flat and percent, per resistance. */
  reduction: { armorFlat: number; armorPercent: number; mrFlat: number; mrPercent: number };
  /** Multiplier of damage received (damage reduction on the target), 1 = none. */
  receivedMult: number;
  /** Crowd control applied to it (expired entries are kept: they no longer match). */
  cc: CcEntry[];
  /** Stacks that live on the target (debuffs, marks): cards' `onTarget` stacks. */
  stacks: StackStore;
}

export type MinionType = 'melee' | 'caster' | 'siege';

export interface TargetSpec {
  name?: string;
  hp?: number;
  /** Part of hp that is bonus HP (default 0). */
  bonusHp?: number;
  armor?: number;
  mr?: number;
  bonusArmor?: number;
  bonusMr?: number;
  champion?: boolean;
  /** Epic monsters are eligible for marks and take full damage from Ezreal R. */
  epic?: boolean;
  /** A lane minion (it is not a champion): the lane view's targets. */
  minion?: MinionType;
  /** An item-only dummy excluded from ability targeting and included in targetDamage.all. */
  secondary?: boolean;
  /** A shield the target has from the start, against all damage, to the end of the fight (it takes damage after resistances). */
  shield?: number;
  /** Absorbs magic damage before general shields. */
  magicShield?: number;
}

/** Practice Tool dummy by default: 1000 HP, 0 armor, 0 MR. */
export function makeTarget(s: TargetSpec = {}, id = 0): Target {
  return {
    id,
    name: s.name ?? (id ? `target ${id + 1}` : 'target'),
    maxHp: s.hp ?? 1000,
    bonusHp: s.bonusHp ?? 0,
    damageTaken: 0,
    armor: { base: s.armor ?? 0, bonus: s.bonusArmor ?? 0 },
    mr: { base: s.mr ?? 0, bonus: s.bonusMr ?? 0 },
    champion: s.minion ? false : s.champion ?? !s.epic,
    epic: !!s.epic,
    minion: s.minion,
    secondary: !!s.secondary,
    magicShield: Math.max(0, s.magicShield ?? 0),
    shield: Math.max(0, s.shield ?? 0),
    reduction: { armorFlat: 0, armorPercent: 0, mrFlat: 0, mrPercent: 0 },
    receivedMult: 1,
    cc: [],
    stacks: new StackStore(),
  };
}

export function currentHp(t: Target): number {
  return Math.max(0, t.maxHp - t.damageTaken);
}

/** Attacker penetration (stats from the sheet). Percentages are fractions (0.4 = 40%). */
export interface Penetration {
  flat: number;
  percent: number;
  /** Percent penetration of bonus resistance only. */
  bonusPercent: number;
}

/**
 * Effective resistance after reduction and penetration (§3.2), computed on base and bonus separately:
 * 1. flat reduction (may go below 0; split proportionally between base and bonus — the wiki conflict, §3.2),
 * 2. percent reduction, 3. percent penetration (only while resistance > 0), 4. flat penetration (not below 0).
 */
export function effectiveResist(r: { base: number; bonus: number }, flatRed: number, pctRed: number, pen: Penetration): number {
  let { base, bonus } = r;
  const sum = base + bonus;
  if (flatRed) {
    if (sum > 0) {
      base -= (flatRed * base) / sum;
      bonus -= (flatRed * bonus) / sum;
    } else base -= flatRed;
  }
  if (base + bonus <= 0) return base + bonus;
  if (base > 0) base *= (1 - pctRed) * (1 - pen.percent);
  if (bonus > 0) bonus *= (1 - pctRed) * (1 - pen.percent) * (1 - pen.bonusPercent);
  return Math.max(0, base + bonus - pen.flat);
}

/** Damage multiplier from resistance (§3.1). */
export function resistMultiplier(R: number): number {
  return R >= 0 ? 100 / (100 + R) : 2 - 100 / (100 - R);
}

/** Resistance multiplier for a damage type against a target. */
export function mitigation(type: DamageType, target: Target, pen: { armor: Penetration; magic: Penetration }): number {
  if (type === 'true') return 1;
  const red = target.reduction;
  const R = type === 'physical'
    ? effectiveResist(target.armor, red.armorFlat, red.armorPercent, pen.armor)
    : effectiveResist(target.mr, red.mrFlat, red.mrPercent, pen.magic);
  return resistMultiplier(R);
}

/** Expected crit multiplier (§3.6): crits are pseudo-random, so calculators use the average. */
export function critMultiplier(critChance: number, critDamage: number, mode: 'expected' | 'never' | 'always' = 'expected'): number {
  const chance = mode === 'never' ? 0 : mode === 'always' ? 1 : Math.min(1, critChance);
  return 1 + chance * (critDamage - 1);
}
