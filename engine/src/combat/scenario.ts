// Scenario = champion + build + target + fight (a JSON file in scenarios/). The fight is one of the modes of
// docs/UI_PLAN.md §4: a timeline (custom input), a burst preset or a sustained priority list. Runs it and collects the
// results: damage by source (direct) and, optionally, the marginal value of each item and rune
// (how much total damage drops without it — this also captures stats, e.g. AP from Rabadon raising every ability).

import { effectSources } from '../build.ts';
import type { GameData } from '../entities.ts';
import type { Card } from '../effects.ts';
import type { DamageType, TargetSpec } from './damage.ts';
import { installProcs } from './procs.ts';
import { GRIEVOUS, Sim, emptyKit, runTimeline, type Action, type ActionSpan, type BuffWindow, type DamageEvent, type FormWindow, type HealEvent, type Incoming, type Kit, type LogEntry, type ShieldEvent } from './sim.ts';
import { SUSTAINED_SECONDS, runBurst, runSustained, type BurstPreset } from './modes.ts';

export interface Scenario {
  name: string;
  champion: string;
  level: number;
  ranks?: Record<string, number>;
  items?: number[];
  /** Runes and shards (IDs). */
  runes?: number[];
  /**
   * Card control state at the start (stacks, toggles): game state (setup inputs) and combat state, i.e. a fight that
   * starts pre-stacked (controls with `combat`; docs/UI_LISTS.md §1.5). By source: { "rune:8010": { "stacks": 12 } }.
   */
  state?: Record<string, Record<string, number | boolean>>;
  target?: TargetSpec;
  /** Several targets (instead of `target`): the first is the primary one; area abilities hit the first n (param `targets`). */
  targets?: TargetSpec[];
  /** Game time in minutes (Gathering Storm, Conditioning, objectives; default 0). */
  minute?: number;
  /** Misc sources: buffs, objectives, elixirs (BuildInput.misc), e.g. ["misc:baron", "item:2140"]. */
  misc?: string[];
  /** Completed role quest (BuildInput.quest). */
  quest?: 'top' | 'jungle' | 'mid' | 'bot' | 'support';
  /** Summoner spells by id (BuildInput.summoners); used in the timeline as { "do": "active", "summoner": 14 }. */
  summoners?: number[];
  /** Initial distance in units. Defaults to this build's normal AA range. */
  distance?: number;
  movement?: import('./movement.ts').MovementMode;
  reactionMs?: number;
  /** Measure only the primary target, while still resolving splash and procs. */
  primaryOnly?: boolean;
  /** Set false for a genuinely isolated enemy with Runaan or cleave items. */
  assumeNearby?: boolean;
  crit?: 'expected' | 'never' | 'always';
  /** Use the build's item actives without listing them in the rotation: each when ready and in range. */
  autoActives?: boolean;
  /**
   * The fight, one of (docs/UI_PLAN.md §4):
   *  timeline  custom input: actions in order: { "do": "Q" } (kit abilities and their params, e.g. "charge",
   *            "center", "shots"), { "do": "AA" }, { "do": "active", "item": 3146 } (item active),
   *            { "do": "active", "summoner": 14 } (summoner spell), { "wait": 0.5 } (pause after the previous action);
   *  burst     name of a combo in presets/burst/<champion>.json (naive burst);
   *  priority  naive sustained: e.g. ["R", "Q", "AA"], for `seconds` (default 30) or until the target dies.
   */
  timeline?: Action[];
  /**
   * Custom input: index of the timeline action where the fight counts from (Combat Start marker, docs/UI_PLAN.md §4.1).
   * Actions before it are preparation; damage dealt before that action starts is left out of the totals and DPS.
   */
  combatStart?: number;
  burst?: string;
  priority?: string[];
  attackMode?: string;
  seconds?: number;
  /** Also compute the marginal value of each item and rune (one extra run per source). */
  marginal?: boolean;
  /** Damage the target deals to the champion (survivability; survival.ts sets it). */
  incoming?: Incoming;
  /** Grievous Wounds on the champion / on the ally it heals. */
  grievous?: boolean;
  allyGrievous?: boolean;
  /** Each ability cast heals or shields an ally (Staff of Flowing Water, Ardent Censer, Echoes of Helia react). */
  abilitiesHealAlly?: boolean;
}

export interface SourceTotal {
  key: string;
  label: string;
  damage: number;
  share: number;
}

/**
 * Value of one item or rune: the same fight again without it. Both fights are compared over the same time: up to the
 * earlier of the two kills (or to the end when the target survives both), so the moment of the killing blow and the
 * damage past 0 HP do not count. Shown as DPS for a sustained fight and as total damage for burst and custom input.
 */
export interface MarginalValue {
  key: string;
  label: string;
  metric: 'dps' | 'damage';
  /** The metric without this source. */
  without: number;
  /** The metric lost without it. */
  delta: number;
  /** delta / the metric with it (0.1237 = 12.37% lost). */
  share: number;
  /** The same for healing: HPS in a sustained fight, total healing otherwise. */
  heal: { metric: 'hps' | 'heal'; without: number; delta: number; share: number };
}

/** Healing done by one source (its own heals, its share of life steal and omnivamp, its heal and shield power). */
export interface HealTotal {
  key: string;
  label: string;
  heal: number;
  share: number;
  /** How: its own heal, life steal, omnivamp, heal and shield power. */
  via: string[];
  /** Of `heal`, what restored HP (the rest went over max HP). */
  effective: number;
}

/** Shields from one source on the champion: what they were worth and what they blocked. */
export interface ShieldTotal {
  key: string;
  label: string;
  given: number;
  absorbed: number;
}

/** The champion's own side of the fight: HP, damage taken, healing that counted, shields. */
export interface SelfSummary {
  startHp: number;
  minHp: number;
  endHp: number;
  diedAt: number | null;
  /** Damage taken after resistances (shields included) and what shields blocked of it. */
  damageTaken: number;
  absorbed: number;
  /** Survivability: the target's basic attacks that hit, and damage (before resistances) an ally took instead. */
  struck: number;
  redirected: number;
  /** Damage of the target's attacks items took off after resistances (Plated Steelcaps, Warden's Mail). */
  attackReduced: number;
  effectiveHeal: number;
  overheal: number;
  shieldsGiven: number;
  shieldBySource: ShieldTotal[];
  /** What one point of a heal or a shield is worth on the champion and on an ally (heal and shield power, healing received, Grievous Wounds). */
  multipliers: { selfHeal: number; selfShield: number; allyHeal: number; allyShield: number };
}

/** Heals and shields the champion gave an ally. */
export interface AllySummary {
  heal: number;
  shield: number;
  hps: number;
  bySource: { key: string; label: string; heal: number; shield: number }[];
  /** Effects given to the ally (action allyBuff: Ardent Censer, Shurelya's, Dream Maker's bubbles), how many times. */
  effects: { key: string; label: string; count: number }[];
}

export interface TargetDamage {
  target: number;
  damage: number;
  sources: { key: string; label: string; damage: number; hits: number }[];
}

/** Include every impact once, even if a splash and a bolt share a target. Raw target HP includes prep. */
function summarizeTargets(sim: Sim, from: number) {
  type Group = Omit<TargetDamage['sources'][number], 'hits'> & { instances: Set<string> };
  const groups = sim.targets.map(() => new Map<string, Group>());
  let all = 0, champions = 0;
  for (const hit of sim.damages) {
    if (hit.t < from - 1e-9) continue;
    all += hit.final;
    if (sim.targets[hit.target].champion) champions += hit.final;
    const bySource = groups[hit.target];
    const groupKey = hit.key.startsWith('item:') ? hit.key + '/' + hit.label : hit.key;
    const source = bySource.get(groupKey) ?? { key: hit.key, label: hit.label, damage: 0, instances: new Set<string>() };
    // A knife can have multiple damage components. Group by ability, counting one hit per impact.
    if (hit.slot && hit.label !== source.label) source.label = sim.spellName(hit.slot);
    source.damage += hit.final;
    source.instances.add(hit.instance + '/' + hit.t);
    bySource.set(groupKey, source);
  }
  const breakdown = groups.map((group, target) => {
    const sources = [...group.values()]
      .map(({ instances, ...source }) => ({ ...source, hits: instances.size }))
      .sort((a, b) => b.damage - a.damage);
    return { target, damage: sources.reduce((s, x) => s + x.damage, 0), sources };
  });
  return { all, champions, breakdown };
}

export interface ScenarioResult {
  evolvedSlots?: string[];
  targetDamage: { all: number; champions: number; breakdown: TargetDamage[] };
  dataVersion: string;
  name: string;
  totalDamage: number;
  measurementStart: number;
  pendingStart: boolean;
  countedDamages: DamageEvent[];
  movement: import('./movement.ts').MovementReport;
  /** From the first action (or Combat Start) to the last damage instance; sustained: the whole window (or up to the kill). */
  duration: number;
  /** Time of the Combat Start marker (null = none). */
  combatStartAt: number | null;
  dps: number;
  /** Damage dealt by type (the counted part of the fight): the build's damage profile. */
  byType: Record<DamageType, number>;
  /** HP of the primary target. */
  targetHp: { max: number; left: number };
  magicBlocked?: number;
  /** Every target: HP, damage taken. */
  targets: { name: string; max: number; left: number; damage: number; secondary: boolean }[];
  /** Time when the primary target's HP reached 0 (null = survived). */
  killedAt: number | null;
  mana: { start: number; spent: number; left: number };
  energy?: { start: number; spent: number; left: number };
  stats: Record<string, number>;
  bySource: SourceTotal[];
  /** What the champion did, action by action (cast, waits, busy time). */
  spans: ActionSpan[];
  /** Timed states of effects (First Strike, Aftershock's resists, Hail of Blades), for the timeline. */
  buffs: BuffWindow[];
  /** The champion's form over time (Jinx's weapon; the kit's ui.forms). */
  forms: FormWindow[];
  counters: Sim['counters'];
  /** The champion's stats from t = 0 and each time they changed (stacks, buffs). */
  statSamples: { t: number; stats: Record<string, number> }[];
  /**
   * After the last timeline action (burst, custom input): when the champion is free (`at`) and how long each ability,
   * active and the attack timer still need from then (s, 0 = ready). The rotation editor greys out what is not ready.
   */
  endState?: { at: number; wait: Record<string, number>; form?: string; stages?: Record<string, number> };
  marginal?: MarginalValue[];
  /** Healing the champion did to itself in the measured part of the fight, and per second. */
  totalHeal: number;
  hps: number;
  healBySource: HealTotal[];
  heals: HealEvent[];
  self: SelfSummary;
  ally: AllySummary;
  /** Shields given (champion and ally) and the champion's HP and shields over time. */
  shields: ShieldEvent[];
  hpSamples: { t: number; hp: number; max: number; shield: number }[];
  damages: DamageEvent[];
  /** Legacy report for the item-only dummy. Its damage is included in targetDamage.all. */
  secondTarget?: { name: string; damage: number; dps: number; hits: number; byLabel: { label: string; damage: number }[] };
  log: LogEntry[];
  warnings: string[];
  notModeled: string[];
}

export interface Deps {
  data: GameData;
  cards: Map<string, Card>;
  kits: Record<string, Kit>;
  loadChampion: (alias: string) => any;
  /** Burst combos of a champion (presets/burst/<alias>.json). */
  loadBurst?: (alias: string) => BurstPreset[];
}

const SHOWN_STATS = ['hp', 'mana', 'energy', 'energyRegen', 'ad', 'ap', 'attackSpeed', 'critChance', 'basicAbilityHaste', 'ultimateAbilityHaste', 'lethality', 'armorPenPercent', 'magicPenFlat', 'magicPenPercent', 'damageDelayed'];

function simulate(sc: Scenario, deps: Deps): Sim {
  // without a kit only basic attacks work (on-hit builds can still be simulated)
  if (sc.seconds !== undefined && (!Number.isFinite(sc.seconds) || sc.seconds <= 0 || sc.seconds > 3600)) throw new Error('Duration must be between 0 and 3600 s.');
  const kit = deps.kits[sc.champion] ?? emptyKit(sc.champion, ['abilities: no combat kit yet (engine/src/combat/kits/)']);
  const champion = deps.loadChampion(sc.champion);
  const preset = sc.burst === undefined ? undefined : deps.loadBurst?.(sc.champion).find(p => p.name === sc.burst);
  const steps = sc.priority ? [] : preset?.timeline ?? sc.timeline ?? [];
  if (!Array.isArray(steps) || steps.length > 2000) throw new Error('Invalid rotation length');
  let count = 1;
  for (const step of steps) {
    if (!step || typeof step !== 'object') throw new Error('Invalid rotation step');
    for (const key of ['wait', 'delay', 'charge', 'interval', 'knives', 'shots', 'targets', 'dash', 'wall', 'enemy', 'age', 'travel']) {
      const n = step[key];
      if (n !== undefined && (!Number.isFinite(n) || n < 0 || n > 3600)) throw new Error(`Invalid ${key}`);
      if (n !== undefined && ['knives', 'shots', 'targets'].includes(key) && !Number.isInteger(n)) throw new Error(`Expected whole ${key}`);
    }
    if (step.targets !== undefined && (step.targets < 1 || step.targets > 5)) throw new Error('Choose 1–5 targets');
    if (step.targetIndex !== undefined && (!Number.isInteger(step.targetIndex) || step.targetIndex < 1 || step.targetIndex > 5))
      throw new Error('Choose a target from 1 to 5');
    count = Math.max(count, step.targets ?? 1, step.targetIndex ?? 1);
  }
  const targets = sc.targets ?? Array.from({ length: count }, () => sc.target ?? {});
  const sim = new Sim(deps.data, deps.cards, { champion, level: sc.level, ranks: sc.ranks, items: sc.items, runes: sc.runes, state: sc.state, minute: sc.minute, misc: sc.misc, quest: sc.quest, summoners: sc.summoners }, kit, targets, { assumeNearby: sc.assumeNearby, distance: sc.distance, movement: sc.movement ?? 'approach', reactionMs: sc.reactionMs, crit: sc.crit, autoActives: sc.autoActives, incoming: sc.incoming, grievous: sc.grievous, allyGrievous: sc.allyGrievous, abilitiesHealAlly: sc.abilitiesHealAlly });
  installProcs(sim);
  if (sc.priority) runSustained(sim, sc.priority, sc.seconds, sc.attackMode);
  else if (sc.burst !== undefined) {
    if (!preset) throw new Error(`${sc.name}: no burst combo "${sc.burst}" for ${sc.champion} (presets/burst/)`);
    runBurst(sim, preset);
  } else runTimeline(sim, sc.timeline ?? []);
  sim.finish();
  return sim;
}

/** Estimate the incoming DPS a build can survive over its own rotation.
 * Score = outgoing DPS × raw damage endured / target pool. Since both use the same
 * clock, this is simply the incoming limit times the fraction of the target removed.
 */
export function runDuel(sc: Scenario, deps: Deps) {
  const target = sc.targets?.[0] ?? sc.target ?? {};
  const duel = { ...sc, targets: [target], assumeNearby: false, incoming: undefined };
  const base = simulate(duel, deps);
  const killed = base.target.damageTaken >= base.target.maxHp;
  const rotationEnd = Math.max(base.timelineEnd ?? 0, base.damages.at(-1)?.t ?? 0);
  const duration = Math.max(0.1, base.endedAt ?? (sc.priority ? sc.seconds ?? SUSTAINED_SECONDS : rotationEnd));
  // Unspent magic protection cannot prevent a physical kill.
  const shield = Math.max(0, target.shield ?? 0) + Math.max(0, (target.magicShield ?? 0) - base.target.magicShield);
  const pool = base.target.maxHp + shield;
  const damage = Math.min(base.target.maxHp, base.target.damageTaken) + (shield - base.target.shield);
  // Replay the same window, including preparation. Each trial has its own heal and shield history.
  const trial = (dps: number) => simulate({ ...duel,
    incoming: { type: 'physical', halfMagic: true, dps, until: duration, tick: 0.1 }
  }, deps);
  let lo = 0, hi = 2 * base.hpSamples[0].max / duration;
  let best = base;
  for (let i = 0; i < 32; i++) {
    const run = trial(hi);
    if (run.minHp < 1) break;
    if (i === 31) throw Error('Cannot find a lethal incoming DPS for this rotation.');
    lo = hi;
    best = run;
    hi *= 2;
  }
  while (hi - lo > Math.max(0.1, hi * 0.001)) {
    const mid = (lo + hi) / 2;
    const run = trial(mid);
    if (run.minHp >= 1) {
      lo = mid;
      best = run;
    } else hi = mid;
  }
  return {
    evolvedSlots: base.evolvedSlots,
    score: lo * (damage / pool), duration, killed, maxIncoming: lo, damage, dps: damage / duration,
    healing: best.heals.reduce((sum,h) => sum + (!h.ally && h.t <= duration ? h.effective : 0), 0),
    absorbed: best.absorbed,
    warning: base.warnings[0] ?? base.build.warnings[0],
  };
}

/** Damage that counts: with a Combat Start marker, only what lands after the marked action starts. */
function counted(sim: Sim, sc: Scenario, secondary = false): { damages: DamageEvent[]; start: number | null } {
  // Item-only dummies are excluded from the legacy combo damage metric.
  const all = sim.damages.filter((d) => sim.targets[d.target].secondary === secondary && (secondary || !sc.primaryOnly || d.target === 0));
  if (!sc.combatStart || !sc.timeline) return { damages: all, start: null };
  const start = sim.spans.find(s => s.activation >= sc.combatStart!)?.start ?? Infinity;
  return { damages: all.filter((d) => d.t >= start - 1e-9), start };
}

/** Damage to the item-only dummy by effect, over the same time as the fight. */
function secondTarget(sim: Sim, sc: Scenario, duration: number): ScenarioResult['secondTarget'] {
  const t = sim.secondary;
  if (!t) return undefined;
  const { damages } = counted(sim, sc, true);
  const by = new Map<string, number>();
  for (const d of damages) by.set(d.label, (by.get(d.label) ?? 0) + d.final);
  const damage = damages.reduce((s, d) => s + d.final, 0);
  return { name: t.name, damage, dps: duration > 0 ? damage / duration : 0, hits: damages.filter((d) => d.tags.includes('BasicAttack')).length, byLabel: [...by].map(([label, v]) => ({ label, damage: v })).sort((a, b) => b.damage - a.damage) };
}

/**
 * Total damage and fight length. Sustained: from the first action to the kill or the time limit. Burst and custom
 * input: from the first action (or Combat Start) to the last damage, so burns and other damage over time finish
 * unless the target dies first.
 */
function measure(sim: Sim, sc: Scenario) {
  const { damages, start } = counted(sim, sc);
  const total = damages.reduce((s, d) => s + d.final, 0);
  const pending = start === Infinity;
  const first = pending ? 0 : start ?? 0;
  const last = damages.at(-1)?.t ?? first;
  const killedAt = sim.damages.find((d) => d.target === 0 && d.hpAfter <= 0)?.t ?? null;
  const end = sc.priority ? killedAt ?? sc.seconds ?? SUSTAINED_SECONDS : Math.max(last, damages.length ? first : sim.timelineEnd ?? first);
  const duration = pending ? 0 : Math.max(0, end - first);
  const until = first + duration;
  const inWindow = (t: number) => !pending && t >= first - 1e-9 && t <= until + 1e-9;
  // Regeneration is posted in batches. Only include the portion accrued inside the window.
  const heals = sim.heals.flatMap((h) => {
    if (pending || h.ally) return [];
    if (h.from === undefined || h.t <= h.from) return inWindow(h.t) ? [h] : [];
    const t = Math.min(until, h.t);
    const from = Math.max(first, h.from);
    if (from >= t) return [];
    const ratio = (t - from) / (h.t - h.from);
    return [{ ...h, t, from, final: h.final * ratio, effective: h.effective * ratio,
      parts: h.parts.map(p => ({ ...p, value: p.value * ratio })) }];
  });
  const allyHeals = sim.heals.filter((h) => h.ally && inWindow(h.t));
  const heal = heals.reduce((s, h) => s + h.final, 0);
  return { damages, start: pending ? null : start, first, pending, total, killedAt, duration, dps: duration > 0 ? total / duration : 0, heals, heal, hps: duration > 0 ? heal / duration : 0, allyHeals, inWindow };
}

/** Readable name of an attribution key. */
export function keyLabel(key: string, sim: Sim): string {
  const [kind, id, slot] = key.split(':');
  if (kind === 'champion') return slot === 'AA' ? 'Basic attacks' : sim.spellName(slot);
  if (kind === 'vamp') return ({ lifeSteal: 'Life steal', omnivamp: 'Omnivamp', regen: 'Base health regen', healingReceived: 'Healing received', shieldReceived: 'Shields received' } as Record<string, string>)[id] ?? 'Heal and shield power';
  if (kind === 'grievous') return 'Grievous Wounds';
  if (kind === 'item') return sim.data.items[id]?.name ?? key;
  if (kind === 'rune') return sim.data.runes.perks[id]?.name ?? key;
  if (kind === 'summoner') return sim.data.summoners?.[id]?.name ?? key;
  if (kind === 'misc') return sim.cards.get(key)?.name ?? key;
  return key;
}

function endState(sim: Sim): ScenarioResult['endState'] {
  if (sim.timelineEnd === null) return undefined;
  const at = sim.timelineEnd;
  const wait: Record<string, number> = { AA: Math.max(0, sim.nextAttackAt - at) };
  for (const s of ['Q', 'W', 'E', 'R']) wait[s] = Math.max(0, ((sim.inputEnd?.cooldowns ?? sim.cooldownUntil)[s] ?? 0) - at);
  for (const id of sim.input.items ?? []) if (id) wait[`item:${id}`] = Math.max(0, (sim.hooks?.activeReadyAt(sim, `item:${id}`, at) ?? at) - at);
  for (const id of sim.input.summoners ?? []) if (id) wait[`summoner:${id}`] = Math.max(0, Math.max(sim.cooldownUntil[`summoner:${id}`] ?? 0, sim.hooks?.activeReadyAt(sim, `summoner:${id}`, at) ?? at) - at);
  return { at, wait, form: sim.forms.at(-1)?.form, stages: sim.inputEnd?.stages };
}

export function runScenario(sc: Scenario, deps: Deps): ScenarioResult {
  const sim = simulate(sc, deps);
  // buffs still running end with the fight (its last damage or action)
  const last = Math.max(sim.now, sim.damages.at(-1)?.t ?? 0);
  for (const b of sim.buffs) if (b.end === null) b.end = Math.max(b.start, sim.endedAt ?? last);
  for (const f of sim.forms) if (f.end === null) f.end = Math.max(f.start, sim.endedAt ?? last);
  const m = measure(sim, sc);
  const { damages, start, killedAt, duration } = m;
  const totalDamage = m.total;

  const sums = new Map<string, number>();
  for (const d of damages) for (const p of d.parts) sums.set(p.key, (sums.get(p.key) ?? 0) + p.value);
  const bySource = [...sums].map(([key, damage]) => ({ key, label: keyLabel(key, sim), damage, share: totalDamage ? damage / totalDamage : 0 }))
    .sort((a, b) => b.damage - a.damage);
  const healSums = new Map<string, { heal: number; effective: number; via: Set<string> }>();
  for (const h of m.heals) {
    const used = h.final > 0 ? h.effective / h.final : 0;
    for (const p of h.parts) {
      const e = healSums.get(p.key) ?? { heal: 0, effective: 0, via: new Set<string>() };
      e.heal += p.value;
      e.effective += p.value * used;
      if (p.via) e.via.add(p.via);
      healSums.set(p.key, e);
    }
  }
  const healBySource = [...healSums].map(([key, e]) => ({ key, label: keyLabel(key, sim), heal: e.heal, share: m.heal ? e.heal / m.heal : 0, via: [...e.via], effective: e.effective }))
    .sort((a, b) => b.heal - a.heal);

  let marginal: MarginalValue[] | undefined;
  if (sc.marginal) {
    marginal = [];
    const metric = sc.priority ? 'dps' : 'damage';
    const base = metric === 'dps' ? m.dps : m.total;
    const healMetric = sc.priority ? 'hps' : 'heal';
    const healBase = sc.priority ? m.hps : m.heal;
    const sum = (list: { t: number; final: number }[], until: number) => list.reduce((s, x) => s + (x.t <= until + 1e-9 ? x.final : 0), 0);
    const add = (key: string, label: string, s: Scenario) => {
      const r = measure(simulate(s, deps), sc);
      const until = Math.min((m.killedAt ?? Infinity) - m.first, (r.killedAt ?? Infinity) - r.first);
      // what is left without it, as a fraction of the same window with it
      const keep = (a: number, b: number) => (a > 0 ? b / a : 1);
      const k = keep(sum(m.damages, m.first + until), sum(r.damages, r.first + until));
      const kh = keep(sum(m.heals, m.first + until), sum(r.heals, r.first + until));
      marginal!.push({
        key, label, metric, without: base * k, delta: base * (1 - k), share: 1 - k,
        heal: { metric: healMetric, without: healBase * kh, delta: healBase * (1 - kh), share: healBase ? 1 - kh : 0 },
      });
    };
    const without = (list: number[] | undefined, i: number) => (list ?? []).filter((_, j) => j !== i);
    const seen = new Set<string>();
    (sc.items ?? []).forEach((id, i) => {
      if (!id || seen.has(`item:${id}`)) return;
      seen.add(`item:${id}`);
      add(`item:${id}`, deps.data.items[String(id)]?.name ?? String(id), { ...sc, items: without(sc.items, i) });
    });
    (sc.runes ?? []).forEach((id, i) => {
      if (seen.has(`rune:${id}`)) return;
      seen.add(`rune:${id}`);
      add(`rune:${id}`, deps.data.runes.perks[String(id)]?.name ?? String(id), { ...sc, runes: without(sc.runes, i) });
    });
    marginal.sort((a, b) => b.delta - a.delta);
  }
  return {
    name: sc.name,
    evolvedSlots: sim.evolvedSlots,
    dataVersion: deps.data.meta.version,
    targetDamage: summarizeTargets(sim, m.pending ? Infinity : m.first),
    totalDamage,
    duration,
    measurementStart: m.first,
    pendingStart: m.pending,
    countedDamages: damages,
    movement: sim.motion.through(Math.max(m.first + m.duration, sim.timelineEnd ?? 0)),
    combatStartAt: start,
    dps: duration > 0 ? totalDamage / duration : 0,
    byType: damages.reduce((s, d) => ((s[d.type] += d.final), s), { physical: 0, magic: 0, true: 0 } as Record<DamageType, number>),
    ...(sc.target?.magicShield ? { magicBlocked: sc.target.magicShield - sim.target.magicShield } : {}),
    targetHp: { max: sim.target.maxHp, left: Math.max(0, sim.target.maxHp - sim.target.damageTaken) },
    targets: sim.targets.map((t) => ({ name: t.name, secondary: t.secondary, max: t.maxHp, left: Math.max(0, t.maxHp - t.damageTaken), damage: t.damageTaken })),
    killedAt,
    secondTarget: secondTarget(sim, sc, duration),
    mana: { start: sim.startMana, spent: sim.manaSpent, left: sim.manaAtEnd ?? sim.mana },
    ...(sim.usesEnergy ? { energy: { start: sim.champion.stats.resource.base, spent: sim.energySpent, left: sim.energyAtEnd ?? sim.energy } } : {}),
    stats: Object.fromEntries(SHOWN_STATS.map((s) => [s, sim.buildAtEnd?.stats[s]?.total ?? sim.stat(s)]).filter(([, v]) => v)),
    bySource,
    spans: sim.spans,
    buffs: sim.buffs,
    forms: sim.forms,
    counters: Object.fromEntries(Object.entries(sim.counters).map(([key, points]) =>
      [key, points.filter(p => p.t <= Math.max(m.first + m.duration, sim.timelineEnd ?? 0) + 1e-6)])),
    statSamples: sim.statSamples,
    endState: endState(sim),
    marginal,
    totalHeal: m.heal,
    hps: m.hps,
    healBySource,
    heals: m.heals,
    self: selfSummary(sim, m),
    ally: allySummary(sim, m),
    shields: sim.shields,
    hpSamples: sim.hpSamples,
    damages: sim.damages,
    log: sim.log,
    warnings: [...(m.pending ? ['Add a playable action after Combat Start.'] : []), ...sim.warnings, ...sim.build.warnings],
    notModeled: [...new Set([
      ...(sim.kit.notModeled ?? []),
      ...effectSources(deps.data, deps.cards, sim.input).flatMap((s) => (s.card?.notModeled ?? []).map((n) => `${s.name}: ${n}`)),
    ])],
  };
}

type Measured = ReturnType<typeof measure>;

/** Shields by source (each part's share of what the shield blocked). */
function shieldTotals(sim: Sim, list: ShieldEvent[]): ShieldTotal[] {
  const by = new Map<string, ShieldTotal>();
  for (const s of list) {
    for (const p of s.parts) {
      const e = by.get(p.key) ?? { key: p.key, label: keyLabel(p.key, sim), given: 0, absorbed: 0 };
      e.given += p.value;
      e.absorbed += s.amount > 0 ? (s.absorbed * p.value) / s.amount : 0;
      by.set(p.key, e);
    }
  }
  return [...by.values()].sort((a, b) => b.given - a.given);
}

function selfSummary(sim: Sim, m: Measured): SelfSummary {
  const shields = sim.shields.filter((s) => !s.ally && m.inWindow(s.t));
  // The event queue can include several seconds of regeneration after the fight.
  const end = m.first + m.duration;
  const endHp = sim.now <= end + 1e-9 ? sim.hp : sim.hpSamples.findLast(s => s.t <= end + 1e-9)?.hp ?? sim.hp;
  const effectiveHeal = m.heals.reduce((s, h) => s + h.effective, 0);
  const hsp = sim.stat('healShieldPower');
  const gw = (on: boolean) => (on ? 1 - GRIEVOUS : 1);
  return {
    startHp: sim.hpSamples[0]?.max ?? sim.stat('hp'),
    minHp: sim.minHp,
    endHp,
    diedAt: sim.diedAt,
    damageTaken: sim.damageTaken,
    absorbed: sim.absorbed,
    struck: sim.struck,
    redirected: sim.redirected,
    attackReduced: sim.attackReduced,
    effectiveHeal,
    overheal: m.heal - effectiveHeal,
    shieldsGiven: shields.reduce((s, x) => s + x.amount, 0),
    shieldBySource: shieldTotals(sim, shields),
    multipliers: {
      selfHeal: (1 + hsp) * (1 + sim.stat('healingReceived')) * gw(sim.grievous),
      selfShield: (1 + hsp) * (1 + sim.stat('shieldReceived')),
      allyHeal: (1 + hsp) * gw(sim.allyGrievous),
      allyShield: 1 + hsp,
    },
  };
}

function allySummary(sim: Sim, m: Measured): AllySummary {
  const shields = sim.shields.filter((s) => s.ally && m.inWindow(s.t));
  const by = new Map<string, { key: string; label: string; heal: number; shield: number }>();
  const get = (key: string) => by.get(key) ?? by.set(key, { key, label: keyLabel(key, sim), heal: 0, shield: 0 }).get(key)!;
  for (const h of m.allyHeals) for (const p of h.parts) get(p.key).heal += p.value;
  for (const s of shields) for (const p of s.parts) get(p.key).shield += p.value;
  const heal = m.allyHeals.reduce((s, h) => s + h.final, 0);
  return {
    heal, shield: shields.reduce((s, x) => s + x.amount, 0), hps: m.duration > 0 ? heal / m.duration : 0,
    bySource: [...by.values()].sort((a, b) => b.heal + b.shield - a.heal - a.shield),
    effects: [...Map.groupBy(sim.log.filter((e) => e.kind === 'proc' && e.ally && m.inWindow(e.t)), (e) => e.text)].map(([label, l]) => ({ key: l[0].source ?? '', label: label.replace(/ \(ally\)$/, ''), count: l.length })),
  };
}
