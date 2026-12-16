// Survivability (docs/UI_PLAN.md §4.3): how much damage the champion takes before it dies, for each damage type.
//
// eHP: HP divided by the damage multiplier of its resistances, at the start and averaged over the fight (resistances
// that change, e.g. Aftershock, do not change damage linearly, so the multiplier 100 / (100 + armor) is averaged
// over time, not the armor).
// Max DPS: the highest constant DPS (before resistances) the target can deal for the whole window while the champion
// keeps at least 1 HP. "HP + resists": from the stats over time alone. "With healing and shields": the same fight
// run again with that damage coming in (sim.ts `incoming`), searched by bisection; heals stop at max HP, shields
// block first, and effects that react to damage taken or low HP (Lifeline, Overlord's) work.
// Enemy attacks (optional): physical damage comes as the target's basic attacks at its attack speed and crit chance, so
// items that react to attacks work (Thornmail, Frozen Heart, Randuin's Omen). Knight's Vow on you: an ally takes 14%.

import type { DamageType } from './damage.ts';
import { runScenario, type Deps, type Scenario, type ScenarioResult } from './scenario.ts';
import { resistMultiplier } from './sim.ts';

export const SURVIVAL_TYPES: DamageType[] = ['physical', 'magic', 'true'];
/** Bisection stops when the bounds are this close (relative). */
const PRECISION = 0.003;
/** The champion out-heals more than this many times its HP-only limit: reported as "at least". */
const MAX_FACTOR = 50;

export interface SurvivalRow {
  type: DamageType;
  /** HP over the damage multiplier: at the start, and with the multiplier averaged over the window. */
  ehpStart: number;
  ehpFight: number;
  /** Highest DPS (before resistances) survived with HP and resistances only. */
  bare: number;
  /** No physical threshold can be measured if no attacks land in this window. */
  noHits: boolean;
  /** The same with healing, shields and everything else of the build. */
  max: number | null;
  /** The search stopped at its limit (MAX_FACTOR): the champion survives at least `max`. */
  capped: boolean;
  /** Damage survived over the window (before resistances): max × window. */
  survived: number | null;
  /** The fight at `max`: HP, heals that counted, overheal, shields that blocked. */
  run: ScenarioResult;
  /**
   * Damage taken that is still to come at the end (Death's Dance's Ignore Pain, stat `damageDelayed`): the fight takes
   * all damage at once, so this is extra HP the champion effectively has at the limit (0 for true damage).
   */
  delayed: number;
  /** At the limit: the target's attacks that hit, damage reflected to it (Thornmail), damage an ally took instead. */
  struck: number;
  reflected: number;
  redirected: number;
  /** At the limit: damage of its attacks items took off (Plated Steelcaps, Warden's Mail). */
  attackReduced: number;
}

/** The target's attacks and an ally's Knight's Vow (UI_PLAN §4.3). */
export interface SurvivalOptions {
  /** The target's attacks per second (0: a steady stream of damage) and crit chance. */
  attackSpeed?: number;
  critChance?: number;
  /** An ally's Knight's Vow on you: the share of physical and magic damage they take (before resistances). */
  redirect?: number;
}

/** Knight's Vow (📖 wiki): the ally takes 14% of your physical and magic damage before resistances, and heals 12% of your damage to champions after them. */
export const KNIGHTS_VOW = { redirect: 0.14, heal: 0.12 };

export interface Survival {
  /** Seconds the champion has to survive (from 0). */
  window: number;
  startHp: number;
  rows: SurvivalRow[];
}

/**
 * Window to survive: the column's own fight, from 0 to its end. Sustained: to the kill or the time limit; burst and
 * custom input: to the last damage or the end of the last action, whichever is later.
 */
export function survivalWindow(base: ScenarioResult): number {
  const end = Math.max(base.measurementStart + base.duration, base.endState?.at ?? 0);
  return Math.max(0.1, end);
}

/**
 * Ignore Pain: each instance comes a third per second over 3 s (📖 wiki Death's Dance). Damage taken evenly for `t` s
 * at 1 per second leaves this much still to come: ∫ of what is left of an instance after a s, over a in [0, min(t, 3)].
 */
export function delayedLeft(t: number): number {
  let left = 0;
  for (const [from, share] of [[0, 1], [1, 2 / 3], [2, 1 / 3]]) left += share * Math.max(0, Math.min(t, from + 1) - from);
  return left;
}

const multiplier = (type: DamageType, s: Record<string, number>) => (type === 'true' ? 1 : resistMultiplier(type === 'physical' ? s.armor : s.mr));

/** HP + resists only: the limit DPS and the mean damage multiplier over the window, from the stats over time. */
function bareLimit(base: ScenarioResult, type: DamageType, window: number, attackSpeed = 0) {
  // For discrete attacks, a 1.4 s fight at 1 attack/s receives one hit, not 1.4.
  // Leave attack slows to the full build so the gain includes their contribution.
  const hitsBefore = (t: number) => Math.max(0, Math.ceil((t - 1e-9) * attackSpeed - 0.5));
  let exposure = 0;
  const samples = base.statSamples;
  let integral = 0;
  let best = Infinity;
  for (const [k, s] of samples.entries()) {
    const a = s.t;
    const b = Math.min(window, samples[k + 1]?.t ?? window);
    if (b <= a) continue;
    const factor = multiplier(type, s.stats);
    integral += factor * (b - a);
    exposure += factor * (attackSpeed ? (hitsBefore(b) - hitsBefore(a)) / attackSpeed : b - a);
    // max HP gained in the fight comes with as much current HP, so HP at the segment's end is its max HP
    if (exposure > 0) best = Math.min(best, (s.stats.hp - 1) / exposure);
  }
  return { bare: Number.isFinite(best) ? best : 0, mean: window > 0 ? integral / window : multiplier(type, samples[0].stats) };
}

export function survival(sc: Scenario, deps: Deps, base: ScenarioResult, opts: SurvivalOptions = {}): Survival {
  if (opts.attackSpeed !== undefined && (!Number.isFinite(opts.attackSpeed) || opts.attackSpeed < 0 || opts.attackSpeed > 100)) throw new Error('Invalid enemy attack speed');
  const window = Math.round(survivalWindow(base) * 1e6) / 1e6;
  if (base.pendingStart) throw new Error('Add an action after Combat Start.');
  if (!Number.isFinite(window) || window <= 0) throw new Error('Invalid survival window');
  const first = base.statSamples[0].stats;
  const rows = SURVIVAL_TYPES.map((type): SurvivalRow => {
    const attacks = type === 'physical' && (opts.attackSpeed ?? 0) > 0 ? { attackSpeed: opts.attackSpeed!, critChance: opts.critChance ?? 0 } : undefined;
    const { bare, mean } = bareLimit(base, type, window, attacks?.attackSpeed);
    if (!Number.isFinite(bare) || first.hp <= 1) throw new Error('Cannot estimate survival with this HP or duration');
    const incoming = (dps: number) => ({ type, dps, until: window, ...(attacks ? { attacks } : {}), ...(opts.redirect ? { redirect: opts.redirect } : {}) });
    let attempts = 0;
    const run = (dps: number) => {
      if (++attempts > 64 || !Number.isFinite(dps)) throw new Error('Survival search did not converge');
      return runScenario({ ...sc, marginal: false, incoming: dps > 0 ? incoming(dps) : undefined }, deps);
    };
    const alive = (r: ScenarioResult) => r.self.diedAt === null && r.self.minHp >= 1 - 1e-6;
    // healing and shields only help, so start from the HP-only limit and go up until the champion dies, then bisect
    let lo = 0;
    let loRun = base;
    let hi = bare * 0.999;
    let capped = false;
    const r0 = run(hi || 1);
    if (attacks && !r0.self.struck) {
      return { type, ehpStart: first.hp / multiplier(type, first), ehpFight: first.hp / mean,
        bare, max: null, survived: null, noHits: true, capped: false, run: r0,
        delayed: 0, struck: 0, redirected: 0, attackReduced: 0, reflected: 0 };
    }
    if (hi <= 0) throw new Error('Cannot estimate survival with this HP or duration');
    if (alive(r0)) {
      [lo, loRun] = [hi, r0];
      for (hi = lo * 1.25; ; hi *= 1.6) {
        if (hi > bare * MAX_FACTOR) { capped = true; break; }
        const r = run(hi);
        if (!alive(r)) break;
        [lo, loRun] = [hi, r];
      }
    }
    while (!capped && hi - lo > PRECISION * hi) {
      const mid = (lo + hi) / 2;
      const r = run(mid);
      if (alive(r)) [lo, loRun] = [mid, r];
      else hi = mid;
    }
    const delayedShare = type === 'true' ? 0 : base.stats.damageDelayed ?? 0;
    return {
      type, ehpStart: first.hp / multiplier(type, first), ehpFight: first.hp / mean,
      bare, max: lo, noHits: false, capped, survived: lo * window, run: loRun,
      delayed: delayedShare * lo * mean * delayedLeft(window),
      struck: loRun.self.struck, redirected: loRun.self.redirected, attackReduced: loRun.self.attackReduced,
      reflected: loRun.damages.filter((d) => d.tags.includes('Reactive')).reduce((s, d) => s + d.final, 0),
    };
  });
  return { window, startHp: first.hp, rows };
}
