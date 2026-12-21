// Lane view: minion waves over time, the gold and experience of a champion who kills every minion alone,
// purchases, skill points, and a rotation cast on one minion of each type.
// Numbers: mechanics/economy_minions_gold_xp_turrets.md §1 and §3.1, mechanics/datamined_sr_constants.md.
//   from the game files   base minion HP, XP and gold, growth per upgrade, the XP curve
//   from the wiki         waves every 25 s from 14:00 and every 20 s from 30:00, siege gold 50 + 1 per upgrade,
//                         melee armor growth (unverified)
//   assumed               a wave reaches the middle of the mid lane TRAVEL_MID seconds after it spawns and the
//                         middle of a side lane TRAVEL_SIDE seconds after (the lanes' old meeting times, not measured)

import { computeBuild } from './build.ts';
import type { MinionType, TargetSpec } from './combat/damage.ts';
import { runScenario, type Deps, type Scenario } from './combat/scenario.ts';
import type { Action, Kit } from './combat/sim.ts';

export const TRAVEL_MID = 23;
export const TRAVEL_SIDE = 33;
export const START_GOLD = 500;
/** Passive gold per second, from PASSIVE_GOLD_START. */
export const PASSIVE_GOLD = 2.04;
export const PASSIVE_GOLD_START = 65;
export const LANE_END = 1800;
export const MINION_TYPES: MinionType[] = ['melee', 'caster', 'siege'];
export const MINION_NAMES: Record<MinionType, string> = { melee: 'Melee minion', caster: 'Caster minion', siege: 'Cannon minion' };

const MINIONS = {
  melee: { hp: 430, hpPer: 35, hpCap: 1550, xp: 62 },
  caster: { hp: 275, hpPer: 9, hpCap: 600, xp: 31 },
  siege: { hp: 750, hpPer: 85, hpCap: 5850, xp: 75 },
} satisfies Record<MinionType, { hp: number; hpPer: number; hpCap: number; xp: number }>;

/** Upgrade index of a wave that spawns at second t: the first upgrade at 0:30, then one every 90 s. */
export const upgradeIndex = (t: number) => 1 + Math.floor((t - 30) / 90);

/** A minion of a wave that spawns at second t. Casters and cannons have no resistances. */
export function minionAt(type: MinionType, t: number): { hp: number; armor: number; mr: number; gold: number; xp: number } {
  const n = upgradeIndex(t);
  const m = MINIONS[type];
  // 📖 wiki raw infobox, not verified in game: 0 for the first five upgrades, then a quadratic rise to 20
  const armor = type === 'melee' && n > 5 ? Math.min(20, (0.085 * (n - 6) * (n - 5)) / 2) : 0;
  const gold = type === 'melee' ? 20 : type === 'caster' ? 14 : 50 + Math.floor((t - 30) / 90);
  return { hp: Math.min(m.hpCap, m.hp + m.hpPer * n), armor, mr: 0, gold, xp: m.xp };
}

export interface Wave {
  /** 1 = the wave that spawns at 0:30. */
  index: number;
  spawn: number;
  /** When it reaches the middle of the lane. */
  arrive: number;
  count: Record<MinionType, number>;
  gold: number;
  xp: number;
}

/** Every wave that spawns up to `until` seconds (at most 30:00). */
export function waves(until = LANE_END, travel = TRAVEL_MID): Wave[] {
  const out: Wave[] = [];
  const end = Math.min(until, LANE_END);
  let late = 0;
  for (let t = 30, i = 1; t <= end; i++) {
    // a cannon in every third wave, in every second one from 14:00, in every wave from 25:00
    const siege = t < 840 ? i % 3 === 0 : t >= 1500 || late++ % 2 === 1;
    const count = { melee: siege && t >= 840 ? 2 : 3, caster: t >= 1800 ? 2 : 3, siege: siege ? 1 : 0 };
    const sum = (key: 'gold' | 'xp') => MINION_TYPES.reduce((s, type) => s + count[type] * minionAt(type, t)[key], 0);
    out.push({ index: i, spawn: t, arrive: t + travel, count, gold: sum('gold'), xp: sum('xp') });
    t += t < 840 ? 30 : t < 1800 ? 25 : 20;
  }
  return out;
}

/** Total XP for each level (index = level), from the game's XP curve. */
export const XP_TOTAL = [0, 0, 280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440, 13020, 14700, 16480, 18360];
export const levelFor = (xp: number) => Math.max(1, XP_TOTAL.findLastIndex((need, level) => level >= 1 && xp >= need));

// ------------------------------------------------------------------ skill points
const SLOTS = ['Q', 'W', 'E', 'R'];

/** The highest rank of a slot at a level: 5/5/5/3 by default, plus the ranks a kit starts with. */
export function maxRank(kit: Kit | undefined, slot: string, level: number): number {
  const free = kit?.freeRanks?.[slot] ?? 0;
  const cap = kit?.rankCap?.(slot, level);
  if (cap !== undefined) return cap + free;
  if (slot === 'R') return (level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0) + free;
  return Math.min(5, Math.floor((level + 1) / 2)) + free;
}

/**
 * Ranks at a level from a skill order (the slot that gets the point at each level, index 0 = level 1). A point the
 * rules do not allow at that level is not spent and is listed in `problems`.
 */
export function ranksAt(order: string[], level: number, kit?: Kit): { ranks: Record<string, number>; problems: string[] } {
  const ranks: Record<string, number> = { Q: 0, W: 0, E: 0, R: 0, ...kit?.freeRanks };
  const problems: string[] = [];
  for (let l = 1; l <= level; l++) {
    const slot = order[l - 1];
    if (!slot) continue;
    if (!SLOTS.includes(slot)) problems.push(`Level ${l}: no ability ${slot}.`);
    else if (ranks[slot] >= maxRank(kit, slot, l)) problems.push(`Level ${l}: ${slot} cannot go above rank ${maxRank(kit, slot, l)} yet.`);
    else ranks[slot]++;
  }
  return { ranks, problems };
}

/** A usual order: R when it can be ranked, one point each in Q, W and E, then Q, W and E to the max in that order. */
export function defaultSkillOrder(kit?: Kit): string[] {
  const order: string[] = [];
  for (let level = 1; level <= 18; level++) {
    const { ranks } = ranksAt(order, level - 1, kit);
    const free = (slot: string) => ranks[slot] < maxRank(kit, slot, level);
    const first = ['Q', 'W', 'E'].find((slot) => ranks[slot] === (kit?.freeRanks?.[slot] ?? 0) && free(slot));
    order.push(free('R') ? 'R' : first ?? ['Q', 'W', 'E'].find(free) ?? '');
  }
  return order;
}

// ------------------------------------------------------------------ purchases
type Items = Record<string, { name: string; price: { total: number; combine: number }; from?: number[] }>;

/**
 * Buys an item as the shop does: components already in the inventory are used up and lower the price, at any depth
 * of the recipe. Returns the gold paid and the new inventory.
 */
export function buyItem(items: Items, inventory: number[], id: number): { cost: number; inventory: number[] } {
  const left = inventory.slice();
  const price = (item: number): number => {
    const it = items[String(item)];
    if (!it) throw new Error(`Unknown item ${item}`);
    let cost = it.price.combine;
    for (const part of it.from ?? []) {
      const owned = left.indexOf(part);
      if (owned >= 0) left.splice(owned, 1);
      else cost += price(part);
    }
    return cost;
  };
  const cost = price(id);
  return { cost, inventory: [...left, id] };
}

// ------------------------------------------------------------------ the timeline
export interface LanePlan {
  champion: string;
  runes?: number[];
  /** The slot that gets the skill point at each level (index 0 = level 1). Default: defaultSkillOrder. */
  skillOrder?: string[];
  /** Purchases in order. `wave` 0 = before the first wave (starting items), k = when wave k arrives. */
  buys?: { wave: number; item: number }[];
  /** Cast on one minion of each type, from full health, when the wave arrives. */
  rotation?: Action[];
  /** Waves that spawn up to this second (default 15:00, at most 30:00). */
  until?: number;
  /** Seconds from a wave's spawn to the place it is fought (default TRAVEL_MID). */
  travel?: number;
}

export interface MinionResult {
  hp: number;
  armor: number;
  /** HP left after the rotation; 0 = dead. */
  left: number;
  damage: number;
  killedAt: number | null;
}

export interface LaneRow {
  /** 0 = the start of the game (starting items), then the wave's index. */
  wave: number;
  spawn: number;
  arrive: number;
  count: Record<MinionType, number>;
  /** Level when the wave arrives (XP of every earlier wave) and after it is killed. */
  level: number;
  levelAfter: number;
  /** Ranks gained since the previous row: the slots. */
  learned: string[];
  ranks: Record<string, number>;
  /** Gold earned by the time the wave arrives, spent so far (this row's purchases included), and the difference. */
  gold: { earned: number; spent: number; available: number; wave: number };
  /** `index`: the purchase's place in LanePlan.buys. `failed`: not bought, the inventory was full. */
  bought: { item: number; cost: number; index: number; failed?: boolean }[];
  items: number[];
  stats: Record<string, number>;
  /** The rotation on one minion of each type the wave has. */
  minions: Partial<Record<MinionType, MinionResult>>;
  mana?: { spent: number; pool: number };
  problems: string[];
}

const SHOWN = ['ad', 'ap', 'hp', 'mana', 'attackSpeed', 'basicAbilityHaste', 'lethality', 'magicPenFlat', 'magicPenPercent', 'armorPenPercent'];

/** Every game-state control at its starting value: items as they are when bought, a champion with no stacks. */
function freshState(deps: Deps, input: Parameters<typeof computeBuild>[2]) {
  const state: Record<string, Record<string, number | boolean>> = {};
  for (const cv of computeBuild(deps.data, deps.cards, input).controls) {
    if (cv.control.combat) continue;
    (state[cv.source] ??= {})[cv.control.id] = cv.control.type === 'toggle' ? !!cv.control.default : cv.control.default ?? 0;
  }
  return state;
}

export function minionTarget(type: MinionType, spawn: number): TargetSpec {
  const m = minionAt(type, spawn);
  return { name: MINION_NAMES[type], hp: m.hp, armor: m.armor, mr: m.mr, minion: type };
}

/**
 * The lane, wave by wave. The champion is alone in lane and last-hits every minion: all the gold and all the XP.
 * Level, items and ranks in a row are the ones the champion has when that wave arrives.
 */
export function laneTimeline(plan: LanePlan, deps: Deps): LaneRow[] {
  const kit = deps.kits[plan.champion];
  const champion = deps.loadChampion(plan.champion);
  const order = plan.skillOrder ?? defaultSkillOrder(kit);
  const rotation = plan.rotation ?? [];
  const list = waves(plan.until ?? 900, plan.travel ?? TRAVEL_MID);
  const rows: LaneRow[] = [];
  let inventory: number[] = [];
  let spent = 0, xp = 0, minionGold = 0;
  let previous: Record<string, number> = { Q: 0, W: 0, E: 0, R: 0, ...kit?.freeRanks };

  const points: Wave[] = [{ index: 0, spawn: 0, arrive: 0, count: { melee: 0, caster: 0, siege: 0 }, gold: 0, xp: 0 }, ...list];
  for (const w of points) {
    const problems: string[] = [];
    const bought: LaneRow['bought'] = [];
    for (const [index, b] of (plan.buys ?? []).entries()) {
      if (b.wave !== w.index) continue;
      try {
        const next = buyItem(deps.data.items as Items, inventory, b.item);
        if (next.inventory.length > 6) {
          problems.push(`No free slot for ${deps.data.items[String(b.item)].name}.`);
          bought.push({ item: b.item, cost: 0, index, failed: true });
          continue;
        }
        inventory = next.inventory;
        spent += next.cost;
        bought.push({ item: b.item, cost: next.cost, index });
      } catch (e) {
        problems.push((e as Error).message);
      }
    }
    const earned = START_GOLD + Math.max(0, PASSIVE_GOLD * (w.arrive - PASSIVE_GOLD_START)) + minionGold;
    if (earned - spent < -1e-9) problems.push(`${Math.ceil(spent - earned)} gold short.`);
    const level = levelFor(xp);
    const levelAfter = levelFor(xp + w.xp);
    const picked = ranksAt(order, level, kit);
    for (const p of picked.problems) if (!rows.some((r) => r.problems.includes(p))) problems.push(p);
    const learned = SLOTS.flatMap((slot) => Array<string>(Math.max(0, picked.ranks[slot] - (previous[slot] ?? 0))).fill(slot));
    previous = picked.ranks;

    const input = { champion, level, ranks: picked.ranks, items: inventory, runes: plan.runes ?? [], minute: w.arrive / 60, misc: [], summoners: [] };
    const state = freshState(deps, input);
    const build = computeBuild(deps.data, deps.cards, { ...input, state });
    const stats = Object.fromEntries(SHOWN.map((s) => [s, build.stats[s]?.total ?? 0]));
    const row: LaneRow = {
      wave: w.index, spawn: w.spawn, arrive: w.arrive, count: w.count, level, levelAfter, learned, ranks: picked.ranks,
      gold: { earned, spent, available: earned - spent, wave: w.gold }, bought, items: inventory.slice(), stats, minions: {}, problems,
    };
    if (w.index && rotation.length) {
      const sc: Scenario = {
        name: plan.champion, champion: plan.champion, level, ranks: picked.ranks, items: inventory, runes: plan.runes ?? [], state,
        minute: w.arrive / 60, crit: 'expected', movement: 'approach', primaryOnly: true, assumeNearby: false, timeline: rotation,
      };
      const missing = rotation.map((a) => a.do).find((slot) => typeof slot === 'string' && SLOTS.includes(slot) && !picked.ranks[slot]);
      if (missing) problems.push(`${missing} is not learned at level ${level}.`);
      else for (const type of MINION_TYPES) {
        if (!w.count[type]) continue;
        const target = minionTarget(type, w.spawn);
        try {
          const r = runScenario({ ...sc, targets: [target] }, deps);
          row.minions[type] = { hp: target.hp!, armor: target.armor!, left: r.targetHp.left, damage: r.targetHp.max - r.targetHp.left, killedAt: r.killedAt };
          row.mana = { spent: Math.max(row.mana?.spent ?? 0, r.mana.spent), pool: r.mana.start };
          for (const warning of r.warnings) if (!problems.includes(warning)) problems.push(warning);
        } catch (e) {
          if (!problems.includes((e as Error).message)) problems.push((e as Error).message);
        }
      }
    }
    rows.push(row);
    xp += w.xp;
    minionGold += w.gold;
  }
  return rows;
}
