// Combat engine: event-driven simulation of one champion against one or more targets (each with its own state:
// HP, debuff stacks, CC; the first one is the primary target of attacks and single-target abilities).
// Time is continuous (seconds, kept in whole microseconds in the queue). The timeline (mode 3) is a list of actions;
// champion kits (kits/*.ts) turn each action into scheduled events; item and rune procs (procs.ts) react to the
// trigger points the engine announces. Every damage instance keeps its sources and the timeline action that caused it.
//
// The champion's own HP: heals (capped at max HP: the rest is overheal), shields, health regen and, when the scenario
// asks for it, a constant stream of damage from the target (SimOptions.incoming: survivability, docs/UI_PLAN.md §4.3).
//
// Plan and decisions: TOOL_PLAN.md §7.2. Formulas: mechanics/combat_formulas.md. Unverified rules: verification/ASSUMPTIONS.md.

import { computeBuild, effectSources, type BuildInput, type BuildResult } from '../build.ts';
import { spellContext, type GameData } from '../entities.ts';
import { Evaluator } from '../formula.ts';
import { ccMatches, type Card, type CcType, type DamageKind, type DamageTag, type TriggerPoint } from '../effects.ts';
import { attackTiming, total, type StatSheet } from '../stats.ts';
import { critMultiplier, currentHp, effectiveResist, makeTarget, mitigation, type DamageType, type Target, type TargetSpec } from './damage.ts';
import { Movement, type MovementMode } from './movement.ts';
import { abilityHaste } from './abilities.ts';
import { distanceToCharge, newCharge, sampleCharge, travelCharge } from './scripts/energize.ts';
import { EventQueue, toUs, type Phase } from './queue.ts';
import { Cooldowns, StackStore, type StackPolicy } from './status.ts';

const EPS = 1e-9;
/**
 * Longest allowed cause chain (effect → effect → …). A source never joins a chain it is already in, so chains end by
 * themselves; one this long means a card or script bug, and the simulation stops with an error.
 */
export const MAX_CHAIN = 8;

/** One timeline entry: { "do": "Q", ...params } or { "wait": 0.5 }; "concurrent": true starts it during the previous action. */
export interface Action {
  do?: string;
  wait?: number;
  [param: string]: any;
}

export interface DamagePart {
  /** Attribution key: champion:Xerath:Q, item:3089, rune:8112 ... */
  key: string;
  label: string;
  value: number;
  /** Heals and shields: how the source adds to it (own heal, heal and shield power, life steal, healing received…). */
  via?: string;
}

export interface DamageEvent {
  t: number;
  key: string;
  label: string;
  type: DamageType;
  /** Damage before amplifiers and resistances. */
  raw: number;
  dealtMult: number;
  receivedMult: number;
  resistMult: number;
  final: number;
  /** final split by source: the instance's own source + each amplifier (dealt as separate damage since 26.09, §3.4). */
  parts: DamagePart[];
  /** Damage tags (effects.ts DAMAGE_TAGS). */
  tags: string[];
  /** Ability slot of champion ability damage (Q, W, E, R). */
  slot?: string;
  hpAfter: number;
  distance?: number;
  launchDistance?: number;
  amplifiers?: { key: string; label: string; value: number }[];
  /** Target armor and MR after reductions (debuffs), before the champion's penetration: for the timeline. */
  targetArmor?: number;
  targetMr?: number;
  /** An empowered tick or hit (Deathfire Touch after 3 s): drawn bolder on the timeline. */
  strong?: boolean;
  /** Of `final`, what the target's shield took (more damage to shields included: Serpent's Fang), and that extra. */
  shielded?: number;
  shieldExtra?: number;
  /** Index of the timeline action that caused it (-1 = none). */
  activation: number;
  /** Target id (Sim.targets index). */
  target: number;
  /** Attack or cast instance (one per attack, cast or recast), for "separate hits" counters. */
  instance: number;
  /** Sources whose effects led to this damage, first to last; a card's damage ends with its own source (empty: the champion's own action). */
  cause: string[];
}

export interface LogEntry {
  t: number;
  /** stack: an effect gained a stack or counted a hit; heal: the champion healed (amount). */
  kind: 'action' | 'cast' | 'damage' | 'proc' | 'note' | 'stack' | 'heal' | 'shield';
  text: string;
  activation: number;
  damage?: DamageEvent;
  /** The effect that fired (proc, stack and heal entries): 'item:3153', 'rune:8229'... */
  source?: string;
  /** Proc entries: what it did shows on its own (damage, stacks, a buff), so the timeline draws no dot for it. */
  quiet?: boolean;
  /** Stack entries: this one reached the maximum (Conqueror fully stacked, Grasp ready). */
  full?: boolean;
  /** Heal entries: HP restored (the engine does not track the champion's HP; shown and summed only). */
  amount?: number;
  /** A heal, shield or effect (action allyBuff) on the ally. */
  ally?: boolean;
}

/**
 * A heal on the champion (or an ally): an effect's heal (amplified by heal and shield power: each source of it gets
 * its own part), life steal and omnivamp from damage dealt and health regen (not amplified, 📖 wiki; split between the
 * sources of the stat); then healing received (Spirit Visage) and Grievous Wounds (a negative part).
 */
export interface HealEvent {
  from?: number;
  t: number;
  /** The effect (rune:8437), or vamp:lifeSteal / vamp:omnivamp / vamp:regen. */
  key: string;
  label: string;
  kind: 'heal' | 'drain' | 'lifeSteal' | 'omnivamp' | 'regen';
  final: number;
  /** What it restored: the rest went over max HP (overheal). Ally heals count in full. */
  effective: number;
  parts: DamagePart[];
  activation: number;
  ally?: boolean;
}

/** A shield on the champion (or an ally): what it was worth, until when, what it took from damage. */
export interface ShieldEvent {
  t: number;
  key: string;
  label: string;
  amount: number;
  parts: DamagePart[];
  end: number;
  /** Decays to 0 over its duration (Sterak's, Locket). */
  decay: boolean;
  /** Only blocks this damage type (Maw: magic). */
  against?: DamageType;
  absorbed: number;
  activation: number;
  ally?: boolean;
  /** A damage block, not a shield (Bone Plating): `per` off each of the next `count` instances; `amount` is per × count. */
  block?: { per: number; count: number };
}

/** Constant damage the target deals to the champion: `dps` before resistances, from 0 to `until` s (survivability). */
export interface Incoming {
  type: DamageType;
  /** Optimizer duel: half of each physical tick is magic, before mitigation. */
  halfMagic?: boolean;
  dps: number;
  until: number;
  /** Damage comes in this often (s); default 0.25. */
  tick?: number;
  /**
   * Physical damage as the target's basic attacks instead of a stream: attacks per second and crit chance (crits deal
   * 175%); `dps` is the target's average DPS with them, before your items lower it (Frozen Heart, Randuin's Omen).
   */
  attacks?: { attackSpeed: number; critChance: number };
  /** The share of physical and magic damage (before resistances) an ally takes instead (Knight's Vow on you). */
  redirect?: number;
}

/** Damage of a critical strike (the target's attacks in survivability). */
const ENEMY_CRIT = 1.75;
/** Warden's Mail's Rock Solid takes off at most this share of an attack (📖 wiki: less below 75 damage). */
const ATTACK_BLOCK_CAP = 0.2;

/** Grievous Wounds: −40% healing, regeneration included; shields are not affected (📖 wiki). */
export const GRIEVOUS = 0.4;
const INCOMING_TICK = 0.25;
/** A stack or buff duration this long (s) lasts to the end of the fight. */
const WHOLE_FIGHT = 3600;
/** Events at one moment (µs) before a run counts as stuck (Sim.runUntil). */
const STUCK_EVENTS = 100_000;

/** The champion's form over time (Jinx's weapon), for the timeline: an id from the kit's `ui.forms`. */
export interface FormWindow {
  form: string;
  start: number;
  /** null while it lasts. */
  end: number | null;
}

/** A timed state of an effect, for the timeline: First Strike, Aftershock's resists, Hail of Blades. */
export interface BuffWindow {
  source: string;
  label: string;
  start: number;
  /** null while it lasts. */
  end: number | null;
}

/**
 * What the champion did for one action, for timelines: when it could have started (free), when it started (after
 * waiting for a cooldown or the attack timer) and until when it could not act (cast, charge, channel, windup).
 */
export interface ActionSpan {
  stage?: number;
  stageIcon?: string;
  activation: number;
  /** Timeline row: 'Q' 'W' 'E' 'R', 'AA', an active's source ('item:3152', 'summoner:14') or a kit action ('pickup'). */
  row: string;
  name: string;
  free: number;
  start: number;
  /** Why it started after `free`: 'cooldown', 'attack timer', 'its moment' (a dagger to land...). */
  waited?: string;
  distance?: number;
  /** The champion is busy from start to busyEnd (equal for instant actions). */
  busyEnd: number;
  /** Cast points inside the action ("Q charge started", "Rite of the Arcane cast"). */
  casts: { t: number; text: string }[];
}

export interface DamageRequest {
  armorIgnore?: number;
  launchDistance?: number;
  key: string;
  label: string;
  type: DamageKind;
  raw: number;
  /** Damage tags (effects.ts DAMAGE_TAGS): procs and amplifiers decide by them. */
  tags?: string[];
  /** Ability slot of champion ability damage. */
  slot?: string;
  /** Who takes it; default: the primary target. */
  target?: Target;
  /** Scales the damage of effects that react to it (HitClass.procScale). */
  procScale?: number;
  /** Attack or cast instance; default: the current one. */
  instance?: number;
  /** An empowered tick (DamageEvent.strong). */
  strong?: boolean;
  /** true: life steal applies although it is not basic damage (Ravenous Hydra's cleave). false: it never does (Azir's soldiers). */
  lifeSteal?: boolean;
}

/** What a trigger point announces to procs. */
export interface Trigger {
  rangedHit?: boolean;
  /** Resolve the Spellblade hit on a keg without dealing item damage to the champion. */
  storeSpellblade?: (raw: number) => void;
  skipSpellblade?: boolean;
  /** Basic attack modifiers inherited by secondary bolts, captured at launch. */
  bolt?: AttackOptions['bolt'];
  point: TriggerPoint;
  /** Damage tags of what triggered it: the damage's for "damage", ActiveSpell for a cast, BasicAttack for an attack. */
  tags: string[];
  slot?: string;
  damage?: DamageEvent;
  /** On-hit effectiveness (1 = full; e.g. 0.25 for Katarina R). */
  effectiveness: number;
  instance: number;
  /** For an extra on-hit (Rageblade): the instance of the attack it belongs to. */
  attack?: number;
  /** Sources whose effects led to this trigger (DamageEvent.cause); a source never reacts to a chain it is in. */
  cause?: string[];
  /** Target HP the procs should see (on-hit: HP before the attack's damage, items_runes.md BotRK). Default: current. */
  targetHp?: number;
  /** Only this source reacts (item actives). */
  source?: string;
  /** The CC a "cc" trigger announces, and its duration (s). */
  cc?: CcType;
  ccDuration?: number;
  /** "summoner": the summoner spell's cooldown with summoner haste (s; Teleport: Infinity, always the top bracket). */
  summonerCooldown?: number;
  /** The target it concerns (hit, damage, cc); default: the primary target. Procs act on it. */
  target?: Target;
  /** Multiplier for the damage (not on-hit damage: that uses `effectiveness`) of procs that react to it. Default 1. */
  procScale?: number;
  /** "beforeHurt": projected HP after existing protection. "hurt": damage the champion took (after resistances, before shields) and its HP before and after. */
  hurt?: { type: DamageType; amount: number; raw: number; hpBefore: number; hpAfter: number };
  /** "overheal": healing that went over max HP (its kind is in `tags`: lifeSteal, omnivamp, drain, heal, regen). */
  overheal?: number;
  /** "manaSpent": the mana an ability cost (a cast or Jinx's rocket attack). */
  manaSpent?: number;
  /** "allyHealed": a heal or shield on an ally (amount 0: an ability's, SimOptions.abilitiesHealAlly). */
  allyHeal?: { kind: 'heal' | 'shield'; amount: number; duration?: number };
  /** "shielded": a new shield on the champion, its amount and duration (s, Infinity = to the end of the fight). */
  shield?: { amount: number; duration: number };
}

/** Amplifier contribution to one damage request. */
export interface AmpPart {
  key: string;
  label: string;
  value: number;
  bucket: 'additive' | 'multiplicative';
}

/** Stats the timeline follows over time (only those that change are shown). */
export const TIMELINE_STATS = ['ad', 'ap', 'armor', 'mr', 'hp', 'attackSpeed', 'abilityHaste', 'moveSpeed', 'critChance', 'lethality', 'magicPenFlat', 'magicPenPercent', 'armorPenPercent', 'attackRange'];

/** Hooks a proc system plugs into the engine. */
export interface CombatHooks {
  trigger(sim: Sim, t: Trigger): void;
  amplifiers(sim: Sim, req: DamageRequest, type: DamageType): AmpPart[];
  /** Amplifiers of a heal or shield from this source (Axiom Arcanist: the ultimate's). */
  healAmplifiers?(sim: Sim, source: string, kind: 'heal' | 'shield'): AmpPart[];
  /** Resistance reduction on a target from debuffs. */
  targetReduction(sim: Sim, target: Target): Target['reduction'];
  /** When the active of a source (item:3074) is ready. */
  activeReadyAt(sim: Sim, source: string, from?: number): number;
  /** Some effect reacts to this trigger point (the engine skips announcing "beforeDamage" otherwise). */
  listens?(point: TriggerPoint): boolean;
}

/**
 * How one damaging hit of a champion ability is classified, from the wiki's "Damage classification" and Notes
 * (CORE_AUDIT step 5). The engine takes the damage type, tags, CC and on-hit/on-attack behaviour from here, so kit
 * code only says when a hit lands, on whom, and how much.
 */
export interface HitClass {
  rangedHit?: boolean;
  damageType: DamageKind;
  /** Damage tags besides ActiveSpell: AOE ("Area damage"), Periodic, BasicAttack ("deals basic damage")… */
  tags?: DamageTag[];
  /** false: not tagged as spell damage (no ActiveSpell), e.g. an ability that only empowers a basic attack. */
  spell?: boolean;
  /** Applies on-hit effects at this effectiveness (1 = full): announces a "hit" (Volibear W, Katarina). */
  onHit?: number;
  /** Triggers on-attack effects too: announces an "attack" before the damage (Volibear W). */
  onAttack?: boolean;
  /** CC the hit applies (the kit gives its duration). */
  cc?: CcType;
  /**
   * Katarina R's on-hit modifier also applies to some effects the hit triggers (📖 wiki: a bug; ✔ K7: Luden's, Liandry
   * 25%): their damage, DoTs included, is scaled by this. Only cards with `takesProcScale` (the wiki's list); runes such
   * as Electrocute and Arcane Comet take full damage (✔ K10).
   */
  procScale?: number;
  /** Where the classification comes from: 📖 wiki (classification, Notes), ✔ test. */
  basis: string;
  note?: string;
}

export interface Kit {
  alias: string;
  onEvent?: (sim: Sim, event: Trigger) => void;
  freeRecast?: (sim: Sim, slot: string) => boolean;
  /** Delay an optional recast in priority mode without blocking other actions. */
  sustainedReady?: (sim: Sim, slot: string, priority?: readonly string[]) => number;
  /** A base cooldown changed by another ability, before haste (Irelia R lowers Bladesurge's). */
  cooldownBase?: (sim: Sim, slot: string, base: number) => number;
  /** The attack windup as a share of the attack time, when it is not the champion data's (Senna: falls with level). */
  attackWindup?: (level: number) => number;
  /** Ranks a slot has beyond the usual 5/5/5/3, granted at level 1 (Karma's Mantra: one). */
  freeRanks?: Record<string, number>;
  /** A cost the ability data does not hold (Udyr: falls with his level). */
  manaCost?: (sim: Sim, slot: string) => number | undefined;
  /** What counts as the ultimate for items and runes ("slot R" conditions), when it is not the R slot (Udyr: Awakened casts). */
  ultimate?: (sim: Sim, trigger: Trigger) => boolean;
  /** The highest rank of a slot at a level, when it is not the usual 5/5/5/3 (Udyr: four abilities of six ranks). */
  rankCap?: (slot: string, level: number) => number | undefined;
  /** Fraction of Spellblade converted by this specific basic attack. */
  spellbladeConversion?: (sim: Sim, instance: number) => number;
  /** Initial sustained rotation in the editor. */
  priority?: string[];
  /** Exceptions shared by the action, the sustained scheduler and the ability sheet. */
  /** Slots with no action at all (Aphelios' E only shows the weapon queue). */
  noAction?: string[];
  rules?: Record<string, { costOnAttack?: boolean; fixedCooldown?: boolean; requiresSoldier?: boolean; /** Actions the ability cannot be cast without (Xayah's Bladecaller needs feathers: Q). */ needs?: string[]; /** The cooldown starts when the effect ends, at most this long after the cast (Yone's Soul Unbound). */ cooldownDelay?: number; /** An R that is a basic ability: basic ability haste (Udyr). */ basic?: boolean }>;
  /** Damaging hits by id: the slot (Q, W, E, R, P), or slot:name for a second hit of the same ability ("Q:empowered"). */
  hits: Record<string, HitClass>;
  /** Handlers of timeline actions: "AA", "Q", "W", "E", "R" (+ kit-specific). */
  actions: Record<string, (sim: Sim, a: Action) => void>;
  /** What the kit does not model yet (shown in the report). */
  notModeled?: string[];
  /** At the fight start, after the "start" trigger: kit state from the card state (pre-stacked fight, UI_LISTS §1.5). */
  start?: (sim: Sim) => void;
  /** For the page: action options (by action name) and kit-specific actions besides Q, W, E, R, AA. */
  /**
   * Rotation editor metadata: options per action, extra actions, and `instant`: abilities with no cast time that may
   * start during another action (Shift+click; item actives and summoners always may).
   */
  preview?: (slot: string, bonusAS: number, dv: (key: string) => number) =>
    { range?: number | [number, number]; cast?: number } | undefined;
  ui?: {
    stages?: Record<string, string[]>;
    stageLabels?: Record<string, string[]>;
    firstStageTargets?: string[];
    /**
     * Abilities that are a group of spells on one slot (Hwei's subjects): the palette shows one button per option and
     * the step keeps the choice in the action's `param`. The first option is the default.
     */
    variants?: Record<string, { param: string; options: { value: string; label: string; icon?: string }[] }>;
    area?: string[]; params?: Record<string, KitParam[]>; hints?: Record<string, string>; extra?: { id: string; label: string }[]; instant?: string[];
    /** Forms the kit switches between (Sim.setForm): name and icon (file name in images/cdragon/pbe/abilities, no extension). */
    forms?: Record<string, { label: string; icon: string }>;
  };
}

/** An option of a timeline action, shown in the rotation editor (the engine's default applies when it is not set). */
export interface KitParam {
  stage?: number;
  visible?: (action: Action, items: number[]) => boolean;
  id: string;
  label: string;
  type: 'number' | 'toggle' | 'select';
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  /** Toggles: the engine's value when it is not set. */
  default?: boolean;
  /** Ctrl+click in the rotation editor (a cast cut short) sets this value. */
  cut?: number;
  /** What happens when it is not set. */
  hint?: string;
}

/** A basic attack that differs from the champion's default one (Jinx's rockets, Rev'd up). */
export interface AttackOptions {
  dynamicRange?: () => number;
  effectiveness?: number;
  objectAttack?: boolean;
  /** An ability that already opened its own span and reset the attack timer. */
  withinCast?: boolean;
  replaceDamage?: (ad: number, launchDistance: number) => void;
  /** Recheck a required buff after walking and waiting for the attack timer. */
  beforeAttack?: () => void;
  bolt?: { damageMult: number; splashTargets: (center: Target) => Target[] };
  manaSlot?: string;
  label?: string;
  /** Multiplier of the attack's AD damage (Fishbones: 1.1). */
  damageMult?: number;
  /** Windup% of the attack's animation (cast / total time); default: the champion's basic attack. */
  windupPercent?: number;
  /** Missile speed; default: the champion's basic attack missile. */
  missileSpeed?: number;
  /** Attack range for the range check; default: the attackRange stat. */
  range?: number;
  /** At launch (windup end), before on-attack effects: costs, stacks granted on launch. */
  onLaunch?: () => void;
  /** After the primary target's hit and on-hit: the attack's raw damage (pre-mitigation, crit included). */
  onImpact?: (raw: number) => void;
}

export interface SimOptions {
  /** If the combo has just one enemy, assume a second one for items that need it. */
  assumeNearby?: boolean;
  movement?: MovementMode;
  reactionMs?: number;
  /** Crit handling: average (default), never, always. */
  crit?: 'expected' | 'never' | 'always';
  /** Distance to the target (units). Used for missile travel time and range checks. */
  distance?: number;
  /**
   * The fight ends when the primary target's HP reaches 0 (default; UI_PLAN D3): nothing after that runs, and dead
   * targets take no more damage. false: the old behaviour, the timeline goes on and targets keep taking damage.
   */
  endOnKill?: boolean;
  /** Damage the target deals to the champion (survivability). The champion dying ends the fight. */
  incoming?: Incoming;
  /** Grievous Wounds on the champion / on the ally it heals. */
  grievous?: boolean;
  allyGrievous?: boolean;
  /** Each ability cast heals or shields an ally (the kit does not say; an enchanter's): "allyHealed" with no amount. */
  abilitiesHealAlly?: boolean;
  /** Item actives are used without being in the rotation: each one as soon as it is ready and in range (useReadyActives). */
  autoActives?: boolean;
}

/** Thrown by the action helpers once the fight is over (primary target dead); runTimeline stops there. */
export class ActionSkipped extends Error {}
export class FightOver extends Error {
  constructor() {
    super('fight over: the primary target is dead');
  }
}

export class Sim {
  readonly data: GameData;
  readonly cards: Map<string, Card>;
  readonly input: BuildInput;
  readonly kit: Kit;
  readonly motion: Movement;
  readonly charge = newCharge();
  get distance() { return this.motion.distance; }
  deadline = Infinity;
  nextEvent() { return this.queue.peekTime(); }
  readonly crit: 'expected' | 'never' | 'always';
  readonly autoActives: boolean;
  readonly endOnKill: boolean;
  /** Ability slots evolved at fight start, including those absent from the rotation. */
  evolvedSlots?: string[];
  /** Time the fight ended (primary target dead), null while it goes on. */
  endedAt: number | null = null;

  now = 0;
  /** The champion cannot start a new action before this time (cast times, channels, attack windup). */
  busyUntil = 0;
  /** The current timeline action runs during the previous one (see begin). */
  concurrent = false;
  /** The timeline action being run (its "do"), the row of actions that have no slot. */
  currentAction = '';
  /** One per started action, in order (see ActionSpan). */
  spans: ActionSpan[] = [];
  /** When the champion is free after the timeline's last action (null before the timeline ends). */
  timelineEnd: number | null = null;
  private busyAtOpen = 0;
  /** Earliest start of the next basic attack (attack timer). */
  nextAttackAt = 0;
  mana: number;
  energy = 0;
  energySpent = 0;
  energyAtEnd?: number;
  get usesEnergy() { return this.champion.stats.resource.type === 1; }
  get resourceLeft() { return this.usesEnergy ? this.energy : this.mana; }
  readonly startMana: number;
  manaSpent = 0;
  manaAtEnd?: number;
  buildAtEnd?: Sim['build'];

  snapshotEnd() {
    this.manaAtEnd = this.mana;
    this.energyAtEnd = this.energy;
    this.buildAtEnd = this.build;
  }
  cooldownUntil: Record<string, number> = {};
  nextStage: Record<string, number> = {};
  /** Full cooldown running behind a static recast lock, e.g. Spirit Rush with Axiom Arcanist. */
  underlyingCooldown: Record<string, number> = {};
  /** Charge stocks by slot: a cooldown refund shortens the running recharge instead of the cast timer. */
  stocks: Record<string, { refund(fraction: number): void }> = {};
  inputEnd?: { cooldowns: Record<string, number>; stages?: Record<string, number> };
  /** First damage dealt to the target (champion combat starts), null before. */
  combatStart: number | null = null;

  readonly stacks = new StackStore();
  readonly icd = new Cooldowns();
  log: LogEntry[] = [];
  damages: DamageEvent[] = [];
  buffs: BuffWindow[] = [];
  forms: FormWindow[] = [];
  counters: Record<string, { t: number; v: number }[]> = {};
  counter(key: string, value: number) {
    const points = this.counters[key] ??= [];
    if (points.at(-1)?.t === this.now) points.at(-1)!.v = value;
    else if (points.at(-1)?.v !== value) points.push({ t: this.now, v: value });
  }
  heals: HealEvent[] = [];
  shields: ShieldEvent[] = [];
  /** The champion's current HP (max HP at the start). */
  hp = 0;
  /** Lowest HP in the fight, when the champion died (null: alive), damage it took (after resistances) and shields took of it. */
  minHp = 0;
  diedAt: number | null = null;
  damageTaken = 0;
  absorbed = 0;
  /** Values kept with armed empowerments (action `arm` with `value`), by arm key. */
  armValues = new Map<string, number>();
  /** Damage the champion took, for "damage taken within" conditions. */
  hurts: { t: number; type: DamageType; amount: number }[] = [];
  /** The champion's HP and shields over time (each change). */
  hpSamples: { t: number; hp: number; max: number; shield: number }[] = [];
  readonly incoming: Incoming | null;
  readonly grievous: boolean;
  readonly allyGrievous: boolean;
  readonly abilitiesHealAlly: boolean;
  private maxHpNow: number | null = null;
  /** Missing HP (fraction, rounded to 1%) the sheet was computed with: cards that depend on it (Overlord's). */
  private hpMissing = 0;
  private hpAware = false;
  private regenAcc = 0;
  /** HP healed instead of mana the champion cannot gain (stat manaHealInstead: Doran's Ring), not yet recorded. */
  private manaHealAcc = 0;
  private regenFrom = 0;
  private timedRegen = new Map<string, { until: number; rate: () => number }>();
  private lastTick = 0;
  /** The target's next basic attack (survivability, Incoming.attacks) and how many hit. */
  private nextStrike = Infinity;
  struck = 0;
  /** Damage (before resistances) an ally took instead of the champion (Incoming.redirect). */
  redirected = 0;
  /** Damage of the target's attacks items took off after resistances (Plated Steelcaps, Warden's Mail). */
  attackReduced = 0;
  /** Damage dealt now reacts to the target's attack (tag Reactive: Thornmail). */
  private reacting = false;
  /** The champion's stats each time they changed during the fight (stacks, buffs), from t = 0. */
  statSamples: { t: number; stats: Record<string, number> }[] = [];
  warnings: string[] = [];
  readonly targets: Target[];
  build!: BuildResult;
  /** Card control state (stacks, toggles); procs change it during the fight and the sheet is recomputed. */
  state: Record<string, Record<string, number | boolean>>;
  hooks: CombatHooks | null = null;

  private queue = new EventQueue();
  /** Timeline action being resolved (propagated to everything it schedules). */
  activation = -1;
  /** Current attack/cast instance. */
  instance = 0;
  /** Cause chain of the effect being resolved (set by the proc system; propagated to everything it schedules). */
  cause: string[] = [];
  private instanceCounter = 0;

  constructor(data: GameData, cards: Map<string, Card>, input: BuildInput, kit: Kit, targets: TargetSpec | TargetSpec[] = {}, opts: SimOptions = {}) {
    this.data = data;
    this.cards = cards;
    this.input = input;
    this.kit = kit;
    this.state = structuredClone(input.state ?? {});
    this.hpAware = effectSources(data, cards, input).some((s) => s.card && JSON.stringify(s.card).includes('"hpMissing"'));
    this.recompute();
    this.sampleStats();
    this.hp = this.minHp = this.stat('hp');
    this.sampleHp();
    this.mana = this.startMana = this.stat('mana');
    if (this.usesEnergy) this.energy = this.stat('energy');
    const specs = Array.isArray(targets) ? (targets.length ? targets : [{}]) : [targets];
    // Only synthesize a nearby dummy when the combo has no other enemy.
    const second = opts.assumeNearby !== false && specs.length === 1 && (input.items ?? []).some((id) => cards.get(`item:${id}`)?.secondTarget);
    this.targets = [...specs, ...(second ? [{ ...specs[0], name: 'Nearby dummy', secondary: true }] : [])].map((s, i) => makeTarget(s, i));
    if (this.targets.some(t => !Number.isFinite(t.maxHp) || t.maxHp <= 0)) throw new Error('Target HP must be greater than zero.');
    this.motion = new Movement(opts.movement ?? 'legacy', opts.distance ?? this.stat('attackRange'), opts.reactionMs ?? 0);
    this.crit = opts.crit ?? 'expected';
    this.autoActives = !!opts.autoActives;
    this.endOnKill = opts.endOnKill ?? true;
    // the end on the queue's 1 µs grid: a tick aimed between two microseconds would land on the same one again and again
    this.incoming = opts.incoming && opts.incoming.dps > 0 && opts.incoming.until > 0 ? { ...opts.incoming, until: toUs(opts.incoming.until) / 1e6 } : null;
    this.grievous = !!opts.grievous;
    this.allyGrievous = !!opts.allyGrievous;
    this.abilitiesHealAlly = !!opts.abilitiesHealAlly;
    if (this.incoming?.attacks && this.incoming.type === 'physical') {
      // attacks spread evenly: the first after half an interval
      this.nextStrike = this.strikeInterval() / 2;
      if (this.nextStrike < this.incoming.until - EPS) this.at(this.nextStrike, this.strikeTick);
    } else if (this.incoming) this.at(Math.min(this.incoming.until, this.incoming.tick ?? INCOMING_TICK), this.incomingTick);
  }

  get over(): boolean {
    return this.endedAt !== null;
  }

  /** Stops the current action if the fight is over (see FightOver). */
  private checkOver() {
    if (this.over) throw new FightOver();
  }

  /** The primary target: basic attacks and single-target abilities hit it. */
  get target(): Target {
    return this.targets[0];
  }
  /** The first n targets (an area ability that hits n of them; at least the primary one). */
  targetsHit(n = 1): Target[] {
    return this.targets.filter((t) => !t.secondary).slice(0, Math.max(1, n));
  }

  /** Other enemies clustered around the primary, including an explicit item-only dummy if requested. */
  nearbyEnemies(): Target[] {
    return this.targets.filter(t => t !== this.target && (!this.endOnKill || currentHp(t) > 0));
  }

  /** Dedicated item-only dummy, when there is no shared second target. */
  get secondary(): Target | undefined {
    return this.targets.find((t) => t.secondary);
  }

  get champion(): any {
    return this.input.champion;
  }
  get sheet(): StatSheet {
    return this.build.sheet;
  }
  stat(name: string): number {
    return this.build.stats[name]?.total ?? total(this.sheet, name);
  }

  // ---------------------------------------------------------------- state and sheet

  recompute() {
    this.build = computeBuild(this.data, this.cards, { ...this.input, state: this.state, hpMissing: this.hpMissing, inCombat: true });
    // more max HP gives as much current HP; less max HP cuts current HP to it
    const max = this.stat('hp');
    if (this.maxHpNow !== null) this.hp = Math.min(max, this.hp + Math.max(0, max - this.maxHpNow));
    this.maxHpNow = max;
  }

  setState(source: string, id: string, value: number | boolean) {
    if (this.state[source]?.[id] === value) return;
    (this.state[source] ??= {})[id] = value;
    this.recompute();
    this.sampleStats();
  }

  /** Records the stats the timeline shows over time (only when one of them changed). */
  sampleStats() {
    const stats = Object.fromEntries(TIMELINE_STATS.map((k) => [k, Math.round(this.stat(k) * 1000) / 1000]));
    const last = this.statSamples.at(-1);
    if (last && TIMELINE_STATS.every((k) => last.stats[k] === stats[k])) return;
    if (last && last.t === this.now) last.stats = stats;
    else this.statSamples.push({ t: this.now, stats });
  }

  /** Adds stacks under a key (on the champion, or `on` a target) and schedules their expiry; `onChange(count)` runs on every change. */
  addStacks(key: string, n: number, max: number, duration: number, policy: StackPolicy, onChange?: (count: number) => void, on?: Target) {
    const store = on?.stacks ?? this.stacks;
    const until = store.add(key, n, max, duration, policy, this.now);
    onChange?.(store.count(key));
    // an hour or more: to the end of the fight (cards write 3600), so no expiry event far after it
    if (Number.isFinite(until) && duration < WHOLE_FIGHT) {
      this.at(until, () => {
        if (store.expire(key, this.now)) onChange?.(store.count(key));
      }, 'expiry');
    }
  }

  // ---------------------------------------------------------------- time

  /** Preserve attribution for deferred effects, even when another action triggers them. */
  bindCast<T extends unknown[]>(fn: (...args: T) => void) {
    const { activation, instance, cause } = this;
    return (...args: T) => {
      const saved = [this.activation, this.instance, this.cause] as const;
      [this.activation, this.instance, this.cause] = [activation, instance, cause];
      try { fn(...args); }
      finally { [this.activation, this.instance, this.cause] = saved; }
    };
  }

  /** Schedules a function at time t with the current cast context. */
  at(t: number, fn: () => void, phase: Phase = 'normal') {
    if (this.over) return;
    if (!Number.isFinite(t)) throw new Error('Invalid event time');
    this.queue.push(Math.max(t, this.now), this.bindCast(fn), this.activation, phase);
  }

  private stuckAt = -1;
  private stuckCount = 0;

  /**
   * Runs all events up to time t and moves the clock there. Safety net: this many events at one moment means
   * something keeps scheduling itself without time moving on; the run stops with an error instead of hanging the page.
   */
  runUntil(t: number) {
    for (let ev = this.queue.popUntil(t); ev && !this.over; ev = this.queue.popUntil(t)) {
      if (ev.t === this.stuckAt) {
        if (++this.stuckCount > STUCK_EVENTS) throw new Error(`simulation stuck at ${(ev.t / 1e6).toFixed(6)} s: more than ${STUCK_EVENTS} events at one moment`);
      } else [this.stuckAt, this.stuckCount] = [ev.t, 0];
      this.advance(ev.t / 1e6);
      const before = this.damages.length;
      ev.fn();
      if (this.timelineEnd !== null && this.damages.length > before) this.snapshotEnd();
    }
    if (Number.isFinite(t) && !this.over) this.advance(t);
  }

  private advance(t: number) {
    if (t <= this.now) return;
    const segment = this.motion.advance(this.now, t, this.busyUntil, this.nextAttackAt, this.stat('moveSpeed'));
    if (segment) travelCharge(this, segment.units, segment.start, segment.end);
    const max = this.stat('mana');
    // manaRegen and hpRegen are per second, as in the game files (Jinx 1.34 = 6.7 per 5 s); health regen heals once a second
    // missingManaRestore: a fraction of missing mana per second (Manaflow Band's 1% per 5 s, spread evenly)
    // at full mana, or with none (Katarina), Doran's Ring heals instead
    if (max <= 0 || this.mana >= max - EPS) this.manaHealAcc += this.stat('manaHealInstead') * (t - this.now);
    const missing = Math.max(0, max - this.mana) * Math.min(1, this.stat('missingManaRestore') * (t - this.now));
    this.mana = Math.min(max, this.mana + missing + this.stat('manaRegen') * (t - this.now));
    if (this.usesEnergy) this.restoreEnergy(this.stat('energyRegen') * (t - this.now));
    this.regenAcc += this.stat('hpRegen') * (t - this.now);
    this.now = t;
    if (segment) sampleCharge(this);
    if (this.now - this.regenFrom >= 1 - EPS) this.flushRegen();
  }

  /** Seconds since champion combat started (0 before). */
  combatTime(): number {
    return this.combatStart === null ? 0 : this.now - this.combatStart;
  }

  /** A new attack/cast instance (each attack, cast and recast is a separate hit for "separate hits" counters). */
  newInstance(): number {
    this.instance = this.freshInstance();
    return this.instance;
  }

  /** An instance id for a hit outside the current cast (Rageblade's extra on-hit), leaving the current one as it is. */
  freshInstance(): number {
    return ++this.instanceCounter;
  }

  /**
   * Start of an action: waits until the champion is free and, for an ability, until its cooldown is ready.
   * A concurrent action (timeline { ..., "concurrent": true }) does not wait for the previous one: Jinx's Q during a
   * cast, an item active during an attack windup.
   */
  begin(name: string, slot?: string, range = Infinity, blockedBy?: () => string | undefined): number {
    const free = this.concurrent ? this.now : Math.max(this.now, this.busyUntil);
    const ready = () => slot ? this.cooldownUntil[slot] ?? 0 : 0;
    const t = this.awaitReady(name, free, ready, () => range, blockedBy);
    if (t > free + 1e-6) this.note(`${name} waits ${(t - free).toFixed(3)} s for ${t > ready() + 1e-6 ? 'range' : 'cooldown'}`, free);
    if (slot && this.motion.mode !== 'legacy' && this.castManaCost(slot) > this.resourceLeft + EPS) {
      this.skip(`${name}: not enough ${this.usesEnergy ? 'energy' : 'mana'}`);
    }
    this.newInstance();
    this.entry('action', name);
    this.openSpan(slot ?? this.currentAction, name, free, t, t > free + 1e-6 ? (t > ready() + 1e-6 ? 'range' : 'cooldown') : undefined);
    return t;
  }

  /** Records the start of an action (ActionSpan); the previous one ends where its busy time ends. */
  private openSpan(row: string, name: string, free: number, start: number, waited?: ActionSpan['waited']) {
    this.closeSpans();
    this.busyAtOpen = this.busyUntil;
    this.spans.push({ activation: this.activation, row, name, free, start, waited, distance: this.distance, busyEnd: NaN, casts: [] });
  }

  /** Ends the last action span: busy until busyUntil if the action moved it, else instant. */
  closeSpans() {
    const last = this.spans.at(-1);
    if (last && Number.isNaN(last.busyEnd)) last.busyEnd = this.busyUntil !== this.busyAtOpen ? Math.max(last.start, this.busyUntil) : last.start;
  }

  /** Timeline "wait": pause after the current action ends. */
  wait(seconds: number) {
    this.runUntil(Math.max(this.now, this.busyUntil) + seconds);
    this.checkOver();
  }

  // ---------------------------------------------------------------- abilities

  rank(slot: string): number {
    return slot === 'P' ? 1 : this.input.ranks?.[slot] ?? 0;
  }

  /** Ability data: the root spell of a slot, or a named sub-spell. */
  spell(slot: string, name?: string): any {
    const ab = this.champion.spells?.[slot];
    return ab?.spells?.[name ?? ab.root];
  }

  spellName(slot: string): string {
    return `${slot} ${this.spell(slot)?.name ?? ''}`.trim();
  }

  /** Value of a formula (calculation) of an ability at its current rank, with the current sheet. */
  calc(slot: string, calcName: string, spellName?: string): number {
    const sp = this.spell(slot, spellName);
    const r = sp ? new Evaluator(spellContext(this.data, sp, this.rank(slot), this.sheet)).calc(calcName) : undefined;
    if (!r || r.missing.length || r.unsupported.length || !Number.isFinite(r.value)) {
      const problem = r ? [...r.missing, ...r.unsupported].join(', ') || 'invalid result' : 'missing formula';
      throw new Error(`${this.champion.alias} ${spellName ?? slot} rank ${this.rank(slot)} · ${calcName} · ${problem}`);
    }
    return r.value;
  }

  /** DataValue of an ability at its current rank. */
  dv(slot: string, name: string, spellName?: string): number {
    const v = this.spell(slot, spellName)?.dataValues?.[name];
    const value = Array.isArray(v) ? v[this.rank(slot)] : v;
    if (!Number.isFinite(value)) throw new Error(`${this.champion.alias} ${spellName ?? slot} rank ${this.rank(slot)} · missing ${name}`);
    return value;
  }

  /** Checks that the ability is learned. Returns false (and warns) if not. */
  learned(slot: string): boolean {
    if (this.rank(slot) > 0) return true;
    this.warn(`${slot} is not learned (rank 0)`);
    return false;
  }

  /** Raw cost table (also used for energy). */
  manaCost(slot: string): number {
    const own = this.kit.manaCost?.(this, slot);
    if (own !== undefined) return own;
    const costs = this.spell(slot)?.cost;
    if (!costs?.length) return 0; // resource-free spells have an empty table
    const cost = costs[this.rank(slot)];
    if (!Number.isFinite(cost) || cost < 0) throw new Error(`${this.kit.alias} ${slot} rank ${this.rank(slot)}: invalid mana cost`);
    return cost;
  }

  castManaCost(slot: string): number {
    return this.kit.rules?.[slot]?.costOnAttack || this.kit.freeRecast?.(this, slot) ? 0 : this.manaCost(slot);
  }

  restoreEnergy(amount: number) {
    this.energy = Math.min(this.stat('energy'), this.energy + amount);
  }

  spendEnergy(slot: string) {
    const cost = this.castManaCost(slot);
    if (cost > this.energy + EPS) this.warn(`${slot}: not enough energy`);
    this.energy = Math.max(0, this.energy - cost);
    this.energySpent += cost;
  }

  spendMana(slot: string, cost = this.manaCost(slot)) {
    if (!cost) return;
    if (cost > this.mana + EPS) this.warn(`${this.spellName(slot)} at ${this.now.toFixed(3)} s: not enough mana (${this.mana.toFixed(0)} / ${cost})`);
    this.mana = Math.max(0, this.mana - cost);
    this.manaSpent += cost;
    if (this.hooks?.listens?.('manaSpent')) this.fire({ point: 'manaSpent', tags: [], slot, effectiveness: 1, instance: this.instance, manaSpent: cost });
  }

  restoreMana(amount: number) {
    this.mana = Math.min(this.stat('mana'), this.mana + amount);
  }

  /** Ability haste for a slot: AH + basic or ultimate ability haste. */
  haste(slot: string): number {
    return abilityHaste(this.kit, slot, name => this.stat(name));
  }

  /** Lowers the remaining cooldown of a slot by a fraction of it (takedown refunds). */
  reduceCooldown(slot: string, fraction: number) {
    if (this.stocks[slot]) return this.stocks[slot].refund(fraction);
    const timers = this.underlyingCooldown[slot] === undefined ? this.cooldownUntil : this.underlyingCooldown;
    const left = (timers[slot] ?? 0) - this.now;
    if (left > 0) timers[slot] = this.now + left * (1 - fraction);
  }

  /** Full cooldown of a slot at its rank, with ability haste. */
  cooldownOf(slot: string): number {
    const raw = this.spell(slot)?.cooldown?.[this.rank(slot)] ?? 0;
    const base = this.kit.cooldownBase?.(this, slot, raw) ?? raw;
    return (base * 100) / (100 + this.haste(slot));
  }

  /** Starts the cooldown of a slot at time t (combat_formulas §4.1: after the cast time). `fraction` scales it. */
  startCooldown(slot: string, t: number, fraction = 1) {
    // A root spell with no cooldown table takes it from the kit (Locke's Ashen Pursuit keeps it on a subspell).
    const raw = this.spell(slot)?.cooldown?.[this.rank(slot)];
    const base = this.kit.cooldownBase?.(this, slot, raw) ?? raw;
    if (!Number.isFinite(base) || base < 0) throw new Error(`${this.kit.alias} ${slot} rank ${this.rank(slot)}: invalid cooldown`);
    this.cooldownUntil[slot] = t + this.cooldownOf(slot) * fraction;
  }

  /** Ability cast completed: announces it to procs (Spellblade, Luden's, Hexplate...). */
  castDone(slot: string, label = `${this.spellName(slot)} cast`, options: { skipSpellblade?: boolean } = {}) {
    this.entry('cast', label);
    const span = this.spans.findLast((s) => s.activation === this.activation);
    span?.casts.push({ t: this.now, text: label });
    this.fire({ point: 'cast', tags: ['ActiveSpell'], slot, effectiveness: 1, instance: this.instance, ...options });
    if (this.abilitiesHealAlly && ['Q', 'W', 'E', 'R'].includes(slot)) this.allyHealed('heal', 0);
  }

  /** A heal or shield landed on an ally. Includes item effects (PBE A80, Locket and Redemption with Staff). */
  allyHealed(kind: 'heal' | 'shield', amount: number, duration?: number) {
    if (this.hooks?.listens?.('allyHealed')) this.fire({ point: 'allyHealed', tags: [], effectiveness: 1, instance: this.instance, cause: this.cause, allyHeal: { kind, amount, duration } });
  }

  /**
   * A hit of a champion ability, classified by the kit's `hits[id]`: CC first (so the hit counts as applying it),
   * then on-attack, the damage, and on-hit. Default target: the primary one; `cc`: the CC's duration; `onHit` and
   * `procScale`: rank-dependent values (Katarina R's OnHitRatio) replacing the classification's.
   */
  hit(id: string, label: string, raw: number, opts: { target?: Target; cc?: number; onHit?: number; procScale?: number; launchDistance?: number; lifeSteal?: boolean } = {}): DamageEvent {
    const declared = this.kit.hits[id];
    if (!declared) throw new Error(`${this.kit.alias}: hit "${id}" is not declared in the kit's hits`);
    const c = { ...declared, onHit: opts.onHit ?? declared.onHit, procScale: opts.procScale ?? declared.procScale };
    const slot = id.split(':')[0];
    const target = opts.target ?? this.target;
    if (this.endOnKill && currentHp(target) <= 0) return this.noDamage({
      key: `champion:${this.champion.alias}:${slot}`, label, type: c.damageType, raw, slot,
    }, target);
    if (c.cc) this.applyCC(c.cc, opts.cc ?? 0, target);
    const tags = [...(c.spell === false ? [] : ['ActiveSpell']), ...(c.tags ?? [])];
    const procScale = c.procScale;
    // counters (Rageblade, Kraken, Energized) take a full count whatever the effectiveness (✔ K6)
    if (c.onAttack) this.fire({ point: 'attack', tags, slot, effectiveness: c.onHit ?? 1, instance: this.instance, target, procScale, rangedHit: c.rangedHit });
    const targetHp = currentHp(target);
    const ev = this.damage({ key: `champion:${this.champion.alias}:${slot}`, label, type: c.damageType, raw, tags, slot, target, procScale, launchDistance: opts.launchDistance, lifeSteal: opts.lifeSteal });
    if (c.onHit !== undefined) this.fire({ point: 'hit', tags, slot, effectiveness: c.onHit, instance: this.instance, targetHp, target, procScale, rangedHit: c.rangedHit });
    return ev;
  }

  /**
   * Applies crowd control to the target and announces it ("cc"). Kits apply a hit's CC before its damage, so that
   * the damage counts as applying it (condition `appliesCC`, Imperial Mandate).
   */
  applyCC(type: CcType, duration: number, target = this.target) {
    if (duration <= 0) return;
    target.cc.push({ type, t: this.now, until: this.now + duration, instance: this.instance });
    this.fire({ point: 'cc', tags: [], cc: type, ccDuration: duration, effectiveness: 1, instance: this.instance, cause: this.cause, target });
  }

  /** Active CC on a target matching a type or group; `except`: leave out CC that instance applied in this tick. */
  hasCC(target: Target, name: string, except?: number): boolean {
    return target.cc.some((c) => ccMatches(c.type, name) && this.now <= c.until + EPS && !(c.instance === except && Math.abs(c.t - this.now) < EPS));
  }

  /** CC on a target matching a type or group that this instance applied in this tick. */
  appliedCC(target: Target, name: string, instance: number): boolean {
    return target.cc.some((c) => ccMatches(c.type, name) && c.instance === instance && Math.abs(c.t - this.now) < EPS);
  }

  /** Abort just this action without spending resources or firing triggers. */
  skip(reason: string): never {
    this.warn(reason + ' · action skipped');
    throw new ActionSkipped(reason);
  }

  /** Re-evaluate the timer, range and movement speed after each intervening event. */
  private awaitReady(name: string, free: number, ready: () => number, range: () => number, blockedBy?: () => string | undefined): number {
    this.runUntil(Math.min(free, this.deadline));
    try {
      for (let steps = 0; steps < 100000; steps++) {
        this.checkOver();
        if (this.now >= this.deadline - EPS) throw new FightOver();
        // A prerequisite may expire while waiting. Stop before opening a span or spending resources.
        const reason = blockedBy?.();
        if (reason) this.skip(reason);
        const reach = range();
        if (!(reach >= 0)) throw new Error(`Invalid reach for ${name}`);
        const gap = this.distance - reach;
        const timer = ready();
        let next = timer > this.now + EPS ? timer : Infinity;
        this.motion.goal = undefined;
        if (gap > 1e-6) {
          const message = `${name}: target at ${Math.round(this.distance)} is out of range ${Math.round(reach)}`;
          if (this.motion.mode === 'stand') this.skip(message);
          if (this.motion.mode === 'legacy') {
            if (next === Infinity) this.warn(message);
          } else {
            const speed = this.stat('moveSpeed');
            if (!(speed > 0)) this.skip(message);
            this.motion.goal = reach;
            const walkAt = Math.max(this.now, this.motion.resume, this.busyUntil);
            const arrival = walkAt + Math.min(gap, distanceToCharge(this)) / speed;
            next = Math.min(next, arrival);
          }
        }
        if (next === Infinity) return this.now;
        this.runUntil(Math.min(next, this.nextEvent(), this.deadline));
      }
      throw new Error(`No progress waiting for ${name}`);
    } finally {
      this.motion.goal = undefined;
    }
  }

  // ---------------------------------------------------------------- basic attack

  /** Missile speed of basic attacks (0 = melee, damage on windup end): the champion's <alias>BasicAttack spell first. */
  attackMissileSpeed(): number {
    if (!this.sheet.ranged) return 0;
    const all = this.champion.attackSpells ?? {};
    const speed = (s: any) => s?.missile?.speed ?? s?.missileSpeed;
    return speed(all[`${this.champion.alias}BasicAttack`]) ?? Object.values<any>(all).map(speed).find((v) => v) ?? 0;
  }

  /**
   * A basic attack: windup (§2.3), on-attack at windup end, on-hit on impact (§3.8).
   * After the windup the champion may act again (animation cancel); the next attack waits for the attack timer.
   */
  basicAttack(opts: AttackOptions = {}) {
    const label = opts.label ?? 'AA';
    const free = Math.max(this.now, this.busyUntil);
    const range = () => (opts.dynamicRange?.() ?? opts.range ?? this.stat('attackRange')) + (this.stacks.count('arm:energized') > 0 ? this.stat('energizedRange') : 0);
    const t = this.awaitReady(label, free, () => this.nextAttackAt, range);
    opts.beforeAttack?.();
    if (opts.manaSlot && this.motion.mode !== 'legacy' && this.manaCost(opts.manaSlot) > this.mana + EPS) {
      this.skip(`${label}: not enough mana`);
    }
    const instance = opts.withinCast ? this.instance : this.newInstance();
    if (!opts.withinCast) {
      this.entry('action', label);
      this.openSpan('AA', label, free, t, t > free + 1e-6 ? (t > this.nextAttackAt + 1e-6 ? 'range' : 'attack timer') : undefined);
    }
    // the attack timer uses the AS at the attack's start (❓ J5: a change during the attack may shorten it)
    const tm = attackTiming(this.champion, total(this.sheet, 'attackSpeed'), opts.windupPercent ?? this.kit.attackWindup?.(this.sheet.level));
    this.busyUntil = t + tm.windupTime;
    this.nextAttackAt = t + tm.attackTime;
    const speed = opts.missileSpeed ?? this.attackMissileSpeed();
    this.motion.resume = this.busyUntil + (this.motion.mode === 'kite' ? this.motion.report.reactionMs / 1000 : 0);
    this.at(t + tm.windupTime, () => {
      const launchDistance = this.distance;
      const travel = speed ? launchDistance / speed : 0;
      opts.onLaunch?.();
      if (!opts.objectAttack) this.fire({ point: 'attack', tags: ['BasicAttack'], effectiveness: opts.effectiveness ?? 1, instance, bolt: opts.bolt });
      this.at(this.now + travel, () => {
        const raw = this.stat('ad') * (opts.damageMult ?? 1) * critMultiplier(this.stat('critChance'), this.stat('critDamage'), this.crit);
        const targetHp = currentHp(this.target);
        if (opts.replaceDamage) opts.replaceDamage(this.stat('ad'), launchDistance);
        else if (!opts.objectAttack) this.damage({ key: `champion:${this.champion.alias}:AA`, label, type: 'physical', raw, launchDistance, tags: ['BasicAttack'] });
        if (!opts.objectAttack) this.fire({ point: 'hit', tags: ['BasicAttack'], effectiveness: opts.effectiveness ?? 1, instance, targetHp, target: this.target });
        opts.onImpact?.(raw);
      });
    });
  }

  /** How far the active of an item or summoner spell reaches (Infinity: no range, undefined: the data lacks it). */
  private activeReach(source: string): number | undefined {
    const [kind, id] = source.split(':');
    const spec = this.cards.get(source)?.activeRange;
    return spec === 'summoner' ? this.data.summoners?.[id]?.castRange?.[0]
      : typeof spec === 'object' ? this.data.items[id]?.dataValues?.[spec.data] : spec ?? Infinity;
  }

  /**
   * With `autoActives`: once the champion is free, uses every item active of the build that is ready and reaches the
   * target, in slot order, and returns how many it used. Nothing waits or walks for an active. An active that only
   * empowers the next attack and resets its timer (Titanic Hydra) is held until an attack has just gone out.
   * `skip`: items whose active the rotation uses itself. `activation` numbers each use like a timeline action.
   */
  useReadyActives(skip: ReadonlySet<string>, activation: () => number): number {
    if (!this.autoActives || this.over) return 0;
    let used = 0;
    for (const id of new Set(this.input.items ?? [])) {
      const source = `item:${id}`;
      const procs = (this.cards.get(source)?.procs ?? []).filter(p => p.on === 'active');
      if (!id || !procs.length || skip.has(source)) continue;
      this.runUntil(Math.min(Math.max(this.now, this.busyUntil), this.deadline));
      if (this.over || this.now >= this.deadline - EPS) break;
      const ready = Math.max(this.hooks?.activeReadyAt(this, source, 0) ?? 0, this.cooldownUntil[source] ?? 0);
      const reach = this.activeReach(source);
      if (!(ready <= this.now + EPS) || !(reach !== undefined && this.distance <= reach + 1e-6)) continue;
      const steps = procs.flatMap(p => p.do as any[]);
      const arms = steps.filter(d => d.arm !== undefined).map(d => String(d.arm));
      if (arms.some(a => this.stacks.count(`arm:${a}`) > 0)) continue;
      if (arms.length && !steps.some(d => d.damage !== undefined) && !(this.nextAttackAt > this.now + EPS)) continue;
      const before = this.activation, action = this.currentAction;
      this.activation = activation();
      this.currentAction = 'active';
      try {
        this.useActive(source);
        used++;
      } catch (e) {
        if (!(e instanceof ActionSkipped)) throw e;
      } finally {
        this.activation = before;
        this.currentAction = action;
      }
    }
    return used;
  }

  /**
   * Item active or summoner spell (timeline { "do": "active", "item": 3074 } or { "do": "active", "summoner": 14 }):
   * waits for its cooldown, then announces "active" to that source's procs. Its procs set any cast time (action busy)
   * and damage delay; with none the active is instant (✔ Gunblade).
   */
  useActive(source: string) {
    const [kind, id] = source.split(':');
    const name = (kind === 'summoner' ? this.data.summoners?.[id]?.name : this.data.items[id]?.name) ?? source;
    const owned = kind === 'summoner' ? this.input.summoners : this.input.items;
    if (!(owned ?? []).includes(Number(id))) {
      this.warn(`${name}: not in the build, active skipped`);
      return;
    }
    const free = this.concurrent ? this.now : Math.max(this.now, this.busyUntil);
    const card = this.cards.get(source);
    const unmodeled = kind === 'summoner' && !card?.procs?.some(p => p.on === 'active');
    const spec = card?.activeRange;
    const reach = this.activeReach(source);
    if (spec !== undefined && !Number.isFinite(reach)) throw new Error(`Missing active range for ${name}`);
    const ready = () => Math.max(this.hooks?.activeReadyAt(this, source, 0) ?? 0, this.cooldownUntil[source] ?? 0);
    if (!Number.isFinite(ready())) this.skip(`${name}: cooldown unknown`);
    const t = this.awaitReady(name, free, ready, () => reach);
    const waited = t > free + 1e-6 ? (t > ready() + 1e-6 ? 'range' : 'cooldown') : undefined;
    if (waited) this.note(`${name} waits ${(t - free).toFixed(3)} s for ${waited}`, free);
    this.newInstance();
    this.entry('action', kind === 'summoner' ? name : `${name} (active)`);
    this.openSpan(source, name, free, t, waited);
    this.fire({ point: 'active', tags: ['ActiveSpell', 'Item'], effectiveness: 1, instance: this.instance, source });
    if (kind === 'summoner') {
      // every card hears a summoner cast (Nimbus Cloak); Teleport always counts as the longest cooldown (📖 wiki Nimbus Cloak)
      const base = Number(id) === 12 ? Infinity : this.data.summoners?.[id]?.cooldown?.[0] ?? 0;
      if (unmodeled) {
        this.warn(`${name}: only the cast trigger is modeled`);
        const cooldown = this.data.summoners?.[id]?.cooldown?.[0] || this.data.summoners?.[id]?.cooldown?.[1];
        this.cooldownUntil[source] = cooldown ? this.now + cooldown * 100 / (100 + this.stat('summonerHaste')) : Infinity;
      }
      this.fire({ point: 'summoner', tags: [], effectiveness: 1, instance: this.instance, source: undefined, summonerCooldown: (base * 100) / (100 + this.stat('summonerHaste')) });
    }
  }

  // ---------------------------------------------------------------- damage

  /** Crit chance as the simulation uses it: average, never (0) or always (1). */
  critChance(): number {
    return this.crit === 'never' ? 0 : this.crit === 'always' ? 1 : Math.min(1, this.stat('critChance'));
  }

  /** Physical or magic for adaptive damage (by the build's adaptive type). */
  resolveType(type: DamageKind): DamageType {
    return type === 'adaptive' ? (this.build.adaptive === 'ap' ? 'magic' : 'physical') : type;
  }

  /**
   * Deals damage now: additive amplifiers (§3.4; ✔ Practice Tool) × resistance (§3.1–3.3) × target multiplier × multiplicative amplifiers.
   * Stats are read at this moment, i.e. when the damage lands (✔).
   * Amplifiers apply to every instance, true-damage procs made from other damage included (Riftmaker, First Strike; ✔ Practice Tool).
   */
  /** Split before mitigation, retaining the original source for both parts. */
  convertedDamage(req: DamageRequest, fraction: number): DamageEvent {
    if (fraction <= 0) return this.damage(req);
    const converted = this.damage({ ...req, raw: req.raw * Math.min(1, fraction), type: 'true' });
    if (fraction >= 1 - 1e-9) return converted;
    const rest = this.damage({ ...req, raw: req.raw * (1 - fraction) });
    return { ...rest, final: converted.final + rest.final };
  }

  damage(req: DamageRequest): DamageEvent {
    if (!Number.isFinite(req.raw)) throw new Error(`Invalid damage from ${req.label}`);
    const type = this.resolveType(req.type);
    const tags: DamageTag[] = this.reacting ? [...(req.tags ?? []), 'Reactive'] : req.tags ?? [];
    const cause = this.cause;
    const tgt = req.target ?? this.target;
    if (tgt.cc.some(c => c.type === 'stasis' && c.until > this.now + EPS)) return this.noDamage(req, tgt);
    // a dead target takes no more damage (the fight may go on against the others)
    if (this.endOnKill && tgt.maxHp > 0 && currentHp(tgt) <= 0) return this.noDamage(req, tgt);
    if (cause.length > MAX_CHAIN) throw new Error(`effect chain too long at ${this.now.toFixed(3)} s: ${[...cause, req.key].join(' → ')}`);
    // effects that come before the damage lands (Voltaic's Galvanize: Firmament's lethality and damage first, 📖 wiki)
    if (this.hooks?.listens?.('beforeDamage')) {
      this.fire({ point: 'beforeDamage', tags, slot: req.slot, effectiveness: 1, instance: req.instance ?? this.instance, cause, targetHp: currentHp(tgt), target: tgt, procScale: req.procScale });
      if (this.endOnKill && tgt.maxHp > 0 && currentHp(tgt) <= 0) return this.noDamage(req, tgt);
    }
    const amps = this.hooks?.amplifiers(this, req, type) ?? [];
    const dealt = amps.filter((a) => a.bucket === 'additive');
    const received = amps.filter((a) => a.bucket === 'multiplicative');
    const dealtMult = 1 + dealt.reduce((s, a) => s + a.value, 0);
    const pen = {
      armor: { flat: this.stat('lethality') + this.stat('armorPenFlat'), percent: req.armorIgnore
        ? 1 - (1 - this.stat('armorPenPercent')) * (1 - req.armorIgnore) : this.stat('armorPenPercent'), bonusPercent: 0 },
      magic: { flat: this.stat('magicPenFlat'), percent: this.stat('magicPenPercent'), bonusPercent: 0 },
    };
    const reduction = this.hooks ? this.hooks.targetReduction(this, tgt) : tgt.reduction;
    const resistMult = mitigation(type, { ...tgt, reduction }, pen);
    const noPen = { flat: 0, percent: 0, bonusPercent: 0 };
    const k = resistMult * tgt.receivedMult;
    // additive: each amplifier is its own part; multiplicative: each one's extra goes to its source, in order
    let parts: DamagePart[] = [{ key: req.key, label: req.label, value: req.raw * k }, ...dealt.map((a) => ({ key: a.key, label: a.label, value: req.raw * a.value * k }))];
    let receivedMult = 1;
    for (const r of received) {
      const sum = parts.reduce((s, p) => s + p.value, 0);
      parts = [...parts, { key: r.key, label: r.label, value: sum * r.value }];
      receivedMult *= 1 + r.value;
    }
    let final = parts.reduce((s, p) => s + p.value, 0);
    if (!Number.isFinite(final)) throw new Error(`Invalid final damage from ${req.label}`);
    const hpBefore = currentHp(tgt);
    // the target's shield takes damage after resistances first (📖 wiki Shield); more damage to shields (stat
    // shieldDamage: Serpent's Fang) on the part it takes, as parts of its sources
    let shielded = 0;
    let shieldExtra = 0;
    const magicBarrier = type === 'magic' ? tgt.magicShield : 0;
    if (tgt.shield + magicBarrier > 0 && final > 0) {
      const more = 1 + this.stat('shieldDamage');
      shielded = Math.min(tgt.shield + magicBarrier, final * more);
      shieldExtra = shielded - shielded / more;
      const magicBlocked = Math.min(magicBarrier, shielded);
      tgt.magicShield -= magicBlocked;
      tgt.shield -= shielded - magicBlocked;
      if (shieldExtra > 0) parts = [...parts, ...this.statShares('shieldDamage', shieldExtra, 'more damage to shields')];
      final += shieldExtra;
    }
    tgt.damageTaken += final - shielded;
    if (this.combatStart === null && tgt.champion) this.combatStart = this.now;
    const ev: DamageEvent = {
      t: this.now, key: req.key, label: req.label, type, raw: req.raw, dealtMult, receivedMult, resistMult, final, parts, tags, slot: req.slot,
      ...(req.launchDistance !== undefined ? { launchDistance: req.launchDistance } : {}),
      ...(amps.length ? { amplifiers: amps } : {}),
      distance: this.distance, hpAfter: currentHp(tgt), activation: this.activation, target: tgt.id, instance: req.instance ?? this.instance, cause,
      targetArmor: effectiveResist(tgt.armor, reduction.armorFlat, reduction.armorPercent, noPen),
      targetMr: effectiveResist(tgt.mr, reduction.mrFlat, reduction.mrPercent, noPen),
      ...(req.strong ? { strong: true } : {}),
      ...(shielded > 0 ? { shielded, shieldExtra } : {}),
    };
    this.damages.push(ev);
    this.log.push({ t: this.now, kind: 'damage', text: req.label, activation: this.activation, damage: ev });
    this.vamp(ev, req, tgt);
    const killed = hpBefore > 0 && ev.hpAfter <= 0;
    if (killed) this.entry('note', `${tgt.name} HP reached 0`);
    this.fire({ point: 'damage', tags, slot: req.slot, damage: ev, effectiveness: 1, instance: ev.instance, cause, targetHp: hpBefore, target: tgt, procScale: req.procScale });
    // a takedown of a champion target; the fight ends with the primary target (endOnKill)
    if (killed && tgt.champion) this.fire({ point: 'takedown', tags, effectiveness: 1, instance: ev.instance, cause, target: tgt });
    if (killed && this.endOnKill && tgt.id === 0 && !this.over) {
      this.endedAt = this.now;
      this.entry('note', 'fight over: the primary target is dead');
    }
    return ev;
  }

  /** What damage() returns for a hit on a dead target: nothing dealt, nothing recorded. */
  private noDamage(req: DamageRequest, tgt: Target): DamageEvent {
    return {
      t: this.now, key: req.key, label: req.label, type: this.resolveType(req.type), raw: 0, dealtMult: 1, receivedMult: 1, resistMult: 1, final: 0,
      parts: [], tags: req.tags ?? [], slot: req.slot, hpAfter: 0, activation: this.activation, target: tgt.id, instance: req.instance ?? this.instance, cause: this.cause,
    };
  }

  // ---------------------------------------------------------------- triggers

  /** Announces a trigger point to procs (loops are impossible: see cause chains in procs.ts and MAX_CHAIN). */
  fire(t: Trigger) {
    this.hooks?.trigger(this, t);
    this.kit.onEvent?.(this, t);
    sampleCharge(this);
  }

  // ---------------------------------------------------------------- log

  entry(kind: LogEntry['kind'], text: string, source?: string, extra: Partial<LogEntry> = {}) {
    this.log.push({ t: this.now, kind, text, activation: this.activation, ...(source ? { source } : {}), ...extra });
  }

  /** An effect heals the champion (or an ally): heal and shield power adds a part for each of its sources (📖 wiki: self heals too). */
  heal(source: string, label: string, amount: number, ally = false, raw = false) {
    this.applyHeal(source, label, amount, 'heal', ally, raw);
  }

  /** A self-heal explicitly classified as drain. HSP applies to the heal, unlike life steal or omnivamp. */
  drain(source: string, label: string, amount: number) {
    this.applyHeal(source, label, amount, 'drain', false, false);
  }

  private applyHeal(source: string, label: string, amount: number, kind: 'heal' | 'drain', ally: boolean, raw: boolean) {
    if (!(amount > 0)) return;
    // raw: a share of another heal that already had them (Moonstone's chain, 📖 wiki: no recursion with heal and shield power)
    const power = raw ? [] : [...this.statShares('healShieldPower', amount * this.stat('healShieldPower'), 'heal and shield power'), ...(ally ? this.healAmpParts(source, 'heal', amount) : [])];
    this.recordHeal(source, label, kind, [{ key: source, label, value: amount, via: 'own heal' }, ...power], ally);
  }

  /** Heal and shield amplifiers as parts of the heal or shield (additive with heal and shield power, A73); heals only on allies (📖 wiki Axiom Arcanist: not self-healing). */
  private healAmpParts(source: string, kind: 'heal' | 'shield', amount: number): DamagePart[] {
    return (this.hooks?.healAmplifiers?.(this, source, kind) ?? []).map((a) => ({ key: a.key, label: a.label, value: amount * a.value, via: 'amplifier' }));
  }

  /** Life steal (basic damage, on-hit, "applies life steal") and omnivamp (all damage) of a damage instance (📖 wiki). */
  private vamp(ev: DamageEvent, req: DamageRequest, tgt: Target) {
    if (ev.final <= 0) return;
    if (req.lifeSteal ?? (ev.tags.includes('BasicAttack') || ev.tags.includes('OnHit'))) {
      const ls = this.stat('lifeSteal');
      if (ls > 0) this.recordHeal('vamp:lifeSteal', 'Life steal', 'lifeSteal', this.statShares('lifeSteal', ev.final * ls, 'life steal'));
    }
    const ov = this.stat('omnivamp');
    // not from Ignite and Smite; a third against minions and monsters from area, pet and persistent damage (📖 wiki)
    if (ov > 0 && ev.key !== 'summoner:14' && ev.key !== 'summoner:11') {
      const third = !tgt.champion && ev.tags.some((t) => t === 'AOE' || t === 'Pet' || t === 'Periodic');
      this.recordHeal('vamp:omnivamp', 'Omnivamp', 'omnivamp', this.statShares('omnivamp', ev.final * ov * (third ? 1 / 3 : 1), 'omnivamp'));
    }
  }

  /** One timer per effect. Refreshes extend it without stacking or postponing the next tick. */
  refreshRegen(key: string, label: string, duration: number, rate: () => number) {
    if (!(duration > 0) || !Number.isFinite(duration)) throw new Error(`Invalid regeneration duration for ${key}`);
    const until = this.now + duration;
    const active = this.timedRegen.get(key);
    if (active) {
      active.until = Math.max(active.until, until);
      active.rate = rate;
      return;
    }
    const effect = { until, rate };
    this.timedRegen.set(key, effect);
    const schedule = () => {
      const from = this.now;
      this.at(Math.min(effect.until, from + 0.5), () => {
        const value = effect.rate() * (this.now - from);
        if (value > 0) this.recordHeal(key, label, 'regen', [{ key, label, value, via: 'regen' }], false, from);
        // The queue keeps time in whole microseconds: a remainder shorter than that would be scheduled at this same
        // moment again and again.
        if (this.now < effect.until - 1e-6) schedule();
        else this.timedRegen.delete(key);
      });
    };
    schedule();
  }

  /** Health regen gathered since the last one, as one heal: base regen, flat regen and "% base health regen" parts. */
  private flushRegen() {
    if (this.manaHealAcc > 0) {
      const heal = this.manaHealAcc;
      this.manaHealAcc = 0;
      this.recordHeal('vamp:manaHealInstead', 'Heal instead of mana', 'regen', this.statShares('manaHealInstead', heal, 'heal instead of mana'));
    }
    const amount = this.regenAcc;
    this.regenAcc = 0;
    const line = this.build.stats.hpRegen;
    if (!(amount > 0) || !line || !(line.total > 0)) { this.regenFrom = this.now; return; }
    const shares = new Map<string, DamagePart>([['vamp:regen', { key: 'vamp:regen', label: 'Base health regen', value: line.base, via: 'regen' }]]);
    for (const p of line.parts) {
      if (p.mode === 'base') continue; // the champion's own regen: the part above
      const v = p.stat === 'hpRegen' ? p.value : p.value * line.base;
      const e = shares.get(p.source) ?? { key: p.source, label: `${p.label}: health regen`, value: 0, via: 'regen' };
      e.value += v;
      shares.set(p.source, e);
    }
    const sum = [...shares.values()].reduce((a, p) => a + p.value, 0);
    this.recordHeal('vamp:regen', 'Health regen', 'regen', [...shares.values()].filter((p) => p.value > 0).map((p) => ({ ...p, value: (amount * p.value) / sum })));
    this.regenFrom = this.now;
  }

  /** Splits an amount between the sources of a stat, in proportion to what each gives (BotRK's and Bloodthirster's life steal). */
  private statShares(stat: string, amount: number, what: string): DamagePart[] {
    if (!(amount > 0)) return [];
    const parts = this.build.parts.filter((p) => p.stat === stat && p.value > 0);
    const sum = parts.reduce((s, p) => s + p.value, 0);
    if (!sum) return [{ key: `vamp:${stat}`, label: what, value: amount, via: what }];
    const by = new Map<string, DamagePart>();
    for (const p of parts) {
      const e = by.get(p.source) ?? { key: p.source, label: `${p.label}: ${what}`, value: 0, via: what };
      e.value += amount * p.value / sum;
      by.set(p.source, e);
    }
    return [...by.values()];
  }

  /** Healing received (on the champion: Spirit Visage) and Grievous Wounds, then overheal (only HP up to max is restored). */
  private recordHeal(key: string, label: string, kind: HealEvent['kind'], parts: DamagePart[], ally = false, from = this.regenFrom) {
    const sum = () => parts.reduce((s, p) => s + p.value, 0);
    if (!ally) parts.push(...this.statShares('healingReceived', sum() * this.stat('healingReceived'), 'healing received'));
    if (ally ? this.allyGrievous : this.grievous) parts.push({ key: 'grievous', label: 'Grievous Wounds', value: -sum() * GRIEVOUS, via: 'Grievous Wounds' });
    const final = sum();
    if (!(final > 0)) return;
    const effective = ally ? final : Math.min(final, Math.max(0, this.stat('hp') - this.hp));
    this.heals.push({ t: this.now, ...(kind === 'regen' ? { from } : {}), key, label, kind, final, effective, parts, activation: this.activation, ...(ally ? { ally: true } : {}) });
    this.entry('heal', ally ? `${label} (ally)` : label, key, { amount: final, ...(ally ? { ally: true } : {}) });
    if (ally) {
      this.allyHealed('heal', final);
      return;
    }
    this.hp += effective;
    if (effective > 0) this.hpChanged();
    if (final - effective > EPS) this.fire({ point: 'overheal', tags: [kind], effectiveness: 1, instance: this.instance, cause: this.cause, overheal: final - effective });
  }

  /**
   * An effect shields the champion (or an ally) for `duration` s (default: until the fight ends). Heal and shield power
   * and shields received (Spirit Visage) add parts. `cap`: an open shield of the same source and label grows instead,
   * up to this much (Bloodthirster's overheal shield).
   */
  shield(source: string, label: string, amount: number, opts: { duration?: number; decay?: boolean; against?: DamageType; ally?: boolean; cap?: number; raw?: boolean } = {}) {
    if (!(amount > 0)) return;
    const power = opts.raw ? [] : [...this.statShares('healShieldPower', amount * this.stat('healShieldPower'), 'heal and shield power'), ...this.healAmpParts(source, 'shield', amount)];
    const parts: DamagePart[] = [{ key: source, label, value: amount, via: 'own shield' }, ...power];
    if (!opts.ally) parts.push(...this.statShares('shieldReceived', parts.reduce((s, p) => s + p.value, 0) * this.stat('shieldReceived'), 'shields received'));
    let final = parts.reduce((s, p) => s + p.value, 0);
    if (opts.cap !== undefined) {
      const open = this.shields.find((s) => s.key === source && s.label === label && !!s.ally === !!opts.ally && this.shieldLeft(s) > 0);
      const room = Math.max(0, opts.cap - (open ? this.shieldLeft(open) : 0));
      const scale = Math.min(1, room / final);
      if (!(scale > 0)) return;
      for (const p of parts) p.value *= scale;
      final *= scale;
      if (open) {
        open.amount += final;
        for (const p of parts) {
          const e = open.parts.find((x) => x.key === p.key && x.via === p.via);
          if (e) e.value += p.value;
          else open.parts.push(p);
        }
        this.sampleHp();
        return;
      }
    }
    this.shields.push({
      t: this.now, key: source, label, amount: final, parts, end: this.now + (opts.duration ?? Infinity), decay: !!opts.decay, absorbed: 0,
      activation: this.activation, ...(opts.against ? { against: opts.against } : {}), ...(opts.ally ? { ally: true } : {}),
    });
    this.entry('shield', opts.ally ? `${label} (ally)` : label, source, { amount: final, ...(opts.ally ? { ally: true } : {}) });
    if (opts.ally) {
      this.allyHealed('shield', final, opts.duration);
      return;
    }
    this.sampleHp();
    this.fire({ point: 'shielded', tags: [], effectiveness: 1, instance: 0, cause: [source], shield: { amount: final, duration: opts.duration ?? Infinity } });
  }

  /** The champion dashes, blinks or teleports (kits, Flash, Rocketbelt): announces "dash" (Sudden Impact). */
  moved(kind: 'dash' | 'blink' | 'teleport', source?: string, toward = 0, chargesEnergized = false, crossTarget = false, pathLength?: number) {
    const before = this.distance;
    if (toward !== 0) this.motion.relocate(this.now, crossTarget ? Math.abs(before - toward) : Math.max(0, before - toward), kind);
    if (chargesEnergized && this.motion.mode !== 'legacy') travelCharge(this, pathLength ?? (crossTarget ? Math.abs(toward) : Math.abs(before - this.distance)));
    this.entry('note', kind, source);
    this.fire({ point: 'dash', tags: [], effectiveness: 1, instance: this.instance, ...(source ? { cause: [source] } : {}) });
  }

  /** Lowers each of the next `count` damage instances within `duration` s by `per`, after resistances (Bone Plating). */
  block(source: string, label: string, per: number, count: number, duration: number) {
    if (!(per > 0) || !(count > 0)) return;
    const amount = per * count;
    this.shields.push({
      t: this.now, key: source, label, amount, parts: [{ key: source, label, value: amount, via: 'damage block' }], end: this.now + duration,
      decay: false, absorbed: 0, activation: this.activation, block: { per, count },
    });
    this.entry('shield', `${label} (${count} × ${Math.round(per)} blocked)`, source, { amount });
  }

  /** What is left of a shield now (a decaying one loses its full value evenly over its duration). */
  shieldLeft(s: ShieldEvent): number {
    if (this.now >= s.end - EPS || this.now < s.t - EPS) return 0;
    const decayed = s.decay && Number.isFinite(s.end) ? (s.amount * (this.now - s.t)) / (s.end - s.t) : 0;
    return Math.max(0, s.amount - s.absorbed - decayed);
  }

  /** The champion's shields left now. */
  shieldTotal(): number {
    return this.shields.reduce((a, s) => a + (s.ally || s.block ? 0 : this.shieldLeft(s)), 0);
  }

  /** Only Adaptive Defenses and Black Shield take precedence over earlier expiries. */
  private shieldsFor(type: DamageType) {
    const priority = (s: ShieldEvent) => Number(s.key === 'champion:Camille:P' || s.key === 'champion:Morgana:E');
    return this.shields.filter(s => !s.ally && !s.block && (!s.against || s.against === type) && this.shieldLeft(s) > 0)
      .sort((a, b) => priority(b) - priority(a) || a.end - b.end);
  }

  /** Resistances and blocks, projected HP for Lifeline, shield absorption, then actual HP loss. */
  takeDamage(type: DamageType, raw: number, attack = false) {
    if (!(raw > 0) || this.diedAt !== null) return;
    if (this.hooks?.listens?.('beforeMitigation')) {
      this.fire({ point: 'beforeMitigation', tags: [], effectiveness: 1, instance: 0 });
    }
    if (type !== 'true') raw *= 1 - this.stat('damageReduction');
    const resist = type === 'physical' ? this.stat('armor') : type === 'magic' ? this.stat('mr') : 0;
    const mitigated = raw * (type === 'true' ? 1 : resistMultiplier(resist));
    // a basic attack of the target, after resistances: Plating (a share off) and Rock Solid (a flat amount, at most 20% of it)
    const plated = attack ? mitigated * (1 - this.stat('attackDamageReduction')) : mitigated;
    const taken = attack ? plated - Math.min(this.stat('attackBlock'), ATTACK_BLOCK_CAP * plated) : plated;
    this.attackReduced += mitigated - taken;
    let left = taken;
    // a damage block takes its part off first (Bone Plating: post-mitigation, true damage too)
    const block = this.shields.find((s) => s.block && s.block.count > 0 && this.now < s.end - EPS);
    if (block) {
      const take = Math.min(block.block!.per, left);
      block.block!.count--;
      block.absorbed += take;
      this.absorbed += take;
      left -= take;
    }
    let list = this.shieldsFor(type);
    if (left > EPS && this.hooks?.listens?.('beforeHurt')) {
      const exposed = left - list.reduce((sum, s) => sum + this.shieldLeft(s), 0);
      if (exposed > EPS) {
        this.fire({ point: 'beforeHurt', tags: [], effectiveness: 1, instance: 0,
          hurt: { type, amount: taken, raw, hpBefore: this.hp, hpAfter: this.hp - exposed } });
        // The new shield may expire before an existing one. Bonus HP is already in this.hp.
        list = this.shieldsFor(type);
      }
    }
    for (const s of list) {
      const take = Math.min(this.shieldLeft(s), left);
      s.absorbed += take;
      this.absorbed += take;
      left -= take;
      if (left <= EPS) break;
    }
    const before = this.hp;
    this.hp -= left;
    this.damageTaken += taken;
    this.hurts.push({ t: this.now, type, amount: taken });
    this.minHp = Math.min(this.minHp, this.hp);
    this.sampleHp();
    if (this.hp <= EPS) {
      this.diedAt = this.now;
      this.entry('note', 'you died');
      if (!this.over) this.endedAt = this.now;
      return;
    }
    // damage fully blocked or absorbed by shields does not count as taking damage (wiki: Bone Plating, Second Wind)
    if (before - this.hp > EPS) this.fire({ point: 'hurt', tags: [], effectiveness: 1, instance: 0, hurt: { type, amount: taken, raw, hpBefore: before, hpAfter: this.hp } });
    this.hpChanged();
  }

  /** The next piece of the target's damage stream; schedules the one after it. */
  private incomingTick = () => {
    const inc = this.incoming!;
    this.incomingDamage(inc.dps * (this.now - this.lastTick));
    this.lastTick = this.now;
    if (this.now < inc.until - EPS) this.at(Math.min(inc.until, this.now + (inc.tick ?? INCOMING_TICK)), this.incomingTick);
  };

  /** The target's damage reaches the champion, less the share an ally takes (Knight's Vow on you). */
  private incomingDamage(raw: number, attack = false) {
    const inc = this.incoming!;
    const share = inc.type === 'true' ? 0 : inc.redirect ?? 0;
    this.redirected += raw * share;
    const amount = raw * (1 - share);
    if (inc.halfMagic && inc.type === 'physical' && !attack) {
      this.takeDamage('physical', amount / 2);
      this.takeDamage('magic', amount / 2);
    } else this.takeDamage(inc.type, amount, attack);
  }

  /** Time between the target's attacks: its attack speed, lowered by yours (Frozen Heart, stat enemyAttackSpeed). */
  private strikeInterval(): number {
    return 1 / (this.incoming!.attacks!.attackSpeed * Math.max(0.01, 1 + this.stat('enemyAttackSpeed')));
  }

  /** One basic attack of the target: its average damage with crits (less with critDamageTaken), then "struck". */
  private strike() {
    const inc = this.incoming!;
    const { attackSpeed, critChance } = inc.attacks!;
    const perAttack = inc.dps / (attackSpeed * (1 + critChance * (ENEMY_CRIT - 1)));
    this.incomingDamage(perAttack * (1 + critChance * (ENEMY_CRIT * (1 + this.stat('critDamageTaken')) - 1)), true);
    this.struck++;
    if (this.diedAt !== null) return;
    this.reacting = true;
    try {
      this.fire({ point: 'struck', tags: ['BasicAttack'], effectiveness: 1, instance: 0 });
    } finally {
      this.reacting = false;
    }
  }

  private strikeTick = () => {
    this.strike();
    this.nextStrike = this.now + this.strikeInterval();
    if (this.nextStrike < this.incoming!.until - EPS) this.at(this.nextStrike, this.strikeTick);
  };

  /**
   * End of the run: once the fight is over (target dead, burst done) the target's damage goes on until `until`, with
   * health regen and shields that are still up; then the last regen is counted.
   */
  finish() {
    const inc = this.incoming;
    while (inc?.attacks && this.diedAt === null && this.nextStrike < inc.until - EPS) {
      this.advance(this.nextStrike);
      this.strike();
      this.nextStrike = this.now + this.strikeInterval();
    }
    while (inc && !(inc.attacks && inc.type === 'physical') && this.diedAt === null && this.lastTick < inc.until - EPS) {
      const t = Math.min(inc.until, this.lastTick + (inc.tick ?? INCOMING_TICK));
      this.advance(t);
      this.incomingDamage(inc.dps * (t - this.lastTick));
      this.lastTick = t;
    }
    this.flushRegen();
    this.closeSpans();
  }

  /** HP changed: the HP and shield line, and the sheet when a card depends on missing HP (in 1% steps). */
  private hpChanged() {
    this.sampleHp();
    if (!this.hpAware) return;
    const missing = Math.round(100 * Math.max(0, 1 - this.hp / this.stat('hp'))) / 100;
    if (missing === this.hpMissing) return;
    this.hpMissing = missing;
    this.recompute();
    this.sampleStats();
  }

  private sampleHp() {
    const s = { t: this.now, hp: Math.round(this.hp * 10) / 10, max: Math.round(this.stat('hp') * 10) / 10, shield: Math.round(this.shieldTotal() * 10) / 10 };
    const last = this.hpSamples.at(-1);
    if (last && last.hp === s.hp && last.max === s.max && last.shield === s.shield) return;
    if (last && last.t === s.t) Object.assign(last, s);
    else this.hpSamples.push(s);
  }

  /** The champion changes form (Jinx's weapon); the first form counts from the fight's start. */
  setForm(form: string) {
    const open = this.forms.at(-1);
    if (open?.end === null && open.form === form) return;
    if (open?.end === null) open.end = this.now;
    this.forms.push({ form, start: this.forms.length ? this.now : 0, end: null });
  }

  /** A buff of an effect starts or ends (timeline bar). */
  buff(source: string, label: string, on: boolean) {
    const open = this.buffs.find((b) => b.source === source && b.label === label && b.end === null);
    if (on && !open) this.buffs.push({ source, label, start: this.now, end: null });
    if (!on && open) open.end = this.now;
  }

  note(text: string, t = this.now) {
    this.log.push({ t, kind: 'note', text, activation: this.activation });
  }

  warn(text: string) {
    if (!this.warnings.includes(text)) this.warnings.push(text);
  }
}

/** Damage taken multiplier of a resistance (negative ones increase damage, §3.1). */
export function resistMultiplier(resist: number): number {
  return resist >= 0 ? 100 / (100 + resist) : 2 - 100 / (100 - resist);
}

/** Kit of a champion without one: basic attacks and item actives only. */
export function emptyKit(alias: string, notModeled: string[] = []): Kit {
  return { alias, hits: {}, actions: {}, notModeled };
}

/** Actions every champion has: basic attack, item actives and summoner spells. */
const GENERIC_ACTIONS: Record<string, (sim: Sim, a: Action) => void> = {
  AA: (sim) => sim.basicAttack(),
  active: (sim, a) => sim.useActive(a.summoner !== undefined ? `summoner:${a.summoner}` : `item:${a.item}`),
};

/** Runs a timeline on a prepared simulation, then all remaining events. */
export function runTimeline(sim: Sim, timeline: Action[]) {
  sim.fire({ point: 'start', tags: [], effectiveness: 1, instance: 0 });
  sim.kit.start?.(sim);
  // automatic item actives: not those the rotation uses itself; numbered below the timeline's own actions (-1 = none)
  const own = new Set(timeline.filter((a) => a.do === 'active' && a.item !== undefined).map((a) => `item:${a.item}`));
  let auto = -1;
  for (const [i, a] of timeline.entries()) {
    if (sim.over) {
      sim.note(`target dead: ${timeline.length - i} action(s) not used`);
      break;
    }
    sim.activation = i;
    try {
      if (a.wait !== undefined) {
        sim.wait(a.wait);
        continue;
      }
      const name = a.do ?? '';
      const handler = sim.kit.actions[name] ?? GENERIC_ACTIONS[name];
      if (!handler) {
        sim.warn(`Unknown action "${name}" for ${sim.kit.alias}`);
        continue;
      }
      sim.useReadyActives(own, () => --auto);
      sim.concurrent = !!a.concurrent && (name === 'active' || !!sim.kit.ui?.instant?.includes(name));
      if (a.concurrent && !sim.concurrent) sim.warn(`${name} cannot overlap another action. Waiting for the previous action.`);
      sim.currentAction = name;
      const before = sim.spans.length;
      const t0 = Math.max(sim.now, sim.busyUntil);
      handler(sim, a);
      // an action that starts no span itself (Katarina's dagger pickup) still gets its row
      if (sim.spans.length === before && sim.log.some((l) => l.activation === i)) {
        sim.closeSpans();
        const start = Math.min(...sim.log.filter((l) => l.activation === i).map((l) => l.t));
        sim.spans.push({ activation: i, row: name, name, free: t0, start, waited: start > t0 + EPS ? 'its moment' : undefined, busyEnd: start, casts: [] });
      }
    } catch (e) {
      if (!(e instanceof FightOver || e instanceof ActionSkipped)) throw e;
    } finally {
      sim.concurrent = false;
    }
  }
  sim.activation = -1;
  sim.timelineEnd = Math.max(sim.now, sim.busyUntil);
  sim.runUntil(sim.timelineEnd);
  // Future charge refills and recast expiry must not change availability at the cursor.
  sim.inputEnd = { cooldowns: { ...sim.cooldownUntil }, stages: sim.kit.ui?.stages ? { ...sim.nextStage } : undefined };
  sim.snapshotEnd();
  sim.runUntil(Infinity);
}
