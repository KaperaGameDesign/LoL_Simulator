// Effect cards: hand-written description of effect logic (item passives, runes, shards, champion passives)
// that is not in the game files. A card takes its numbers from the data (dataValues, formulas), so after a patch
// we only change a card when Riot changes HOW the effect works. Format: effects/README.md.

import { interpolate } from './formula.ts';

/** Numeric expression in a card. */
export type Expr =
  | number
  | { data: string } // value from the source's dataValues (item, rune, champion ability)
  | { calc: string } // source formula evaluated on the current sheet
  | { var: string } // card control value or built-in variable (level, ranged, itemStatTypes, minute, hpMissing)
  | { stat: string; part?: 'base' | 'bonus' | 'total' | 'items' | 'own' } // stat from the current sheet; own: what this card adds to it
  | { add: Expr[] }
  | { mul: Expr[] }
  | { div: [Expr, Expr] }
  | { min: Expr[] }
  | { max: Expr[] }
  | { floor: Expr }
  | { ranged: [Expr, Expr] } // [melee, ranged]
  | { byLevel: [Expr, Expr] } // anchor values at 1 and 18, continues to 20
  | { curve: { input: Expr; start: number; step: number; values: number[] } };

/**
 * How an effect changes stats (and in which calculation phase):
 *  flat          +value to the stat's bonus (phase 1)
 *  adaptive      adaptive force: AD = `ad` (default 0.6 × value) or AP = `ap` (default value) (phase 2)
 *  convert       +value computed from other stats, e.g. AP from mana (phase 3; conversions don't see each other)
 *  amplify       +value × total stat, e.g. Rabadon +30% AP (phase 4)
 *  amplifyBonus  +value × bonus stat, e.g. Jak'Sho +30% bonus resists (phase 4)
 *  asMultiplier  multiplies total AS by (1 + value), does not count as bonus AS (phase 5)
 *  asCap         raises the AS cap to the value (phase 5)
 */
export type Mode = 'flat' | 'adaptive' | 'convert' | 'amplify' | 'amplifyBonus' | 'asMultiplier' | 'asCap' | 'feedback';
export const MODES: Mode[] = ['flat', 'adaptive', 'convert', 'amplify', 'amplifyBonus', 'asMultiplier', 'asCap', 'feedback'];

/** State control: a toggle (0/1) or a number (stacks, collected mana etc.). */
export interface Control {
  id: string;
  type: 'toggle' | 'number';
  label: string;
  max?: Expr;
  step?: number;
  /** Default: state in Practice Tool right after purchase, full HP, out of combat. 'max' = the max value. */
  default?: number | boolean | 'max';
  /**
   * Default on the page (D2, docs/UI_LISTS.md §1): game state starts at max; this overrides it for controls without a
   * max or with another usual value (Dark Harvest 10 souls). Tests and scenarios keep `default`.
   */
  uiDefault?: number | boolean;
  /** Combat state: the value in the page's "in-combat stats (max stacks)" view; default max (numbers) or on (toggles). */
  combatMax?: number | boolean;
  /** Transient state set by the combat kit, never a build or pre-stack option. */
  internal?: boolean;
  /** Champion cards: ability whose data is used for `max` (default: the card's `spell`). */
  spell?: string;
  /**
   * Combat state (docs/UI_LISTS.md §0): built during the fight by procs or the kit (Conqueror stacks, Jinx's rockets),
   * not a setup input. A simulation starts from its value in the card state: 0 by default, or pre-stacked (§1.5).
   * Without it a control is game state: what the champion gathered before the fight (Tear, Mejai).
   */
  combat?: boolean;
  /**
   * A combat condition the simulation cannot know (under crowd control): a checkbox on the fight column, the same for
   * the whole fight (default off); the in-combat stats view shows it on.
   */
  assume?: boolean;
}

/** Condition: a toggle id or a comparison of expressions. */
export type Condition = string | { atLeast: [Expr, Expr] };

export interface Effect {
  name: string;
  mode?: Mode;
  stat?: string | string[];
  value?: Expr;
  ad?: Expr;
  ap?: Expr;
  when?: Condition;
  /** Champion cards: ability that dataValues and formulas come from (P, Q, W, E, R). */
  spell?: string;
  /** How we know the effect works this way: tooltip, wiki, test (with the case name). */
  basis: string;
  note?: string;
}

// ---------------------------------------------------------------- combat: procs and damage amplifiers

/** Moments the combat engine announces (engine/src/combat/sim.ts). */
export type TriggerPoint = 'start' | 'cast' | 'attack' | 'hit' | 'beforeDamage' | 'damage' | 'cc' | 'takedown' | 'active' | 'summoner' | 'energized' | 'beforeMitigation' | 'beforeHurt' | 'hurt' | 'overheal' | 'shielded' | 'dash' | 'manaSpent' | 'struck' | 'allyHealed';
export const TRIGGER_POINTS: TriggerPoint[] = ['start', 'cast', 'attack', 'hit', 'beforeDamage', 'damage', 'cc', 'takedown', 'active', 'summoner', 'energized', 'beforeMitigation', 'beforeHurt', 'hurt', 'overheal', 'shielded', 'dash', 'manaSpent', 'struck', 'allyHealed'];

/** Crowd control types (wiki: Types of Crowd Control). Effects match a type or a group (condition `cc`, `targetHasCC`). */
export const CC_TYPES = [
  'airborne', 'charm', 'flee', 'root', 'sleep', 'stasis', 'stun', 'suppression', 'suspension', 'taunt',
  'blind', 'disarm', 'ground', 'nearsight', 'polymorph', 'silence', 'slow', 'cripple',
] as const;
export type CcType = (typeof CC_TYPES)[number];
const IMMOBILIZE: CcType[] = ['airborne', 'charm', 'flee', 'root', 'sleep', 'stasis', 'stun', 'suppression', 'suspension', 'taunt'];
/** CC groups effects name (wiki). */
export const CC_GROUPS: Record<string, CcType[]> = {
  /** Immobilizing CC (Imperial Mandate, Aftershock). */
  immobilize: IMMOBILIZE,
  /** Impaired movement: immobilized, grounded or slowed (📖 wiki Approach Velocity). */
  moveImpair: [...IMMOBILIZE, 'ground', 'slow'],
  /** "Impaired" movement or actions: what Cheap Shot accepts; cripple does not count (📖 wiki). */
  impair: [...IMMOBILIZE, 'blind', 'disarm', 'ground', 'nearsight', 'polymorph', 'silence', 'slow'],
};

/** A CC type matches a name: the same type, or a group it belongs to. */
export function ccMatches(type: CcType, name: string): boolean {
  return type === name || (CC_GROUPS[name]?.includes(type) ?? false);
}

export type DamageType = 'physical' | 'magic' | 'true';
export type DamageKind = DamageType | 'adaptive';

/**
 * Damage tags as Riot's engine has them (wiki: Damage → Tags). An instance can have any combination:
 *  BasicAttack  basic attacks, empowered attacks, attack-like abilities
 *  ActiveSpell  actively used champion and item abilities; always triggers "ability effects"
 *  AOE          area damage, or damage to several units
 *  Periodic     damage over time and repeated hits
 *  Proc         secondary effects (on-hit, item and rune effects); self-limiting: it starts no further chain
 *  Item         damage from non-champion spells (items, summoner spells)
 *  OnHit        on-hit effects (so that Rageblade and co. can repeat them)
 *  Pet          damage from summoned units
 * Defaults the engine gives: champion ability ActiveSpell (+ what the kit adds, e.g. AOE); basic attack BasicAttack;
 * card damage Proc (+ Item for items, + OnHit for on-hit damage, + what the card adds); DoT ticks + Periodic;
 * item actives ActiveSpell + Item. Exceptions the wiki lists (e.g. Aftershock: Proc + ActiveSpell) go in the card.
 */
export const DAMAGE_TAGS = ['BasicAttack', 'ActiveSpell', 'AOE', 'Periodic', 'Proc', 'Item', 'OnHit', 'Pet', 'Reactive'] as const;
export type DamageTag = (typeof DAMAGE_TAGS)[number];

/** Named damage classes: the groups effects react to, defined once (condition `damageClass`). */
export const DAMAGE_CLASSES = {
  /** BasicAttack: the attack's own damage (on-hit procs are Proc, not BasicAttack). */
  basic: { all: ['BasicAttack'] },
  /** Ability damage from any source, items included (wiki: Ability effects → from any source; ✔ Gunblade → Luden's). */
  ability: { all: ['ActiveSpell'] },
  /** Ability damage from champion abilities only (wiki: Ability effects → champion ability damage; ✔ Shojin, Manaflow). */
  championAbility: { all: ['ActiveSpell'], none: ['Item', 'Proc'] },
  /** Attacks or abilities (Electrocute, First Strike, Eclipse). */
  attackOrAbility: { any: ['BasicAttack', 'ActiveSpell'] },
  /** Not Proc (Cheap Shot, Dark Harvest: "non-proc damage"). */
  nonProc: { none: ['Proc'] },
} satisfies Record<string, { all?: DamageTag[]; any?: DamageTag[]; none?: DamageTag[] }>;
export type DamageClass = keyof typeof DAMAGE_CLASSES;

export function inDamageClass(tags: readonly string[], name: DamageClass): boolean {
  const c: { all?: readonly string[]; any?: readonly string[]; none?: readonly string[] } = DAMAGE_CLASSES[name];
  return (c.all ?? []).every((t) => tags.includes(t)) && (!c.any || c.any.some((t) => tags.includes(t))) && (c.none ?? []).every((t) => !tags.includes(t));
}

/** Proc / amplifier condition; all conditions of a list must hold. */
export type ProcCondition =
  | { tag: string } // the trigger has this damage tag (DAMAGE_TAGS)
  /** The damage is in this class (DAMAGE_CLASSES). */
  | { damageClass: DamageClass }
  /** The on-hit is (true) or is not (false) an extra one, e.g. Rageblade's. */
  | { repeat: boolean }
  /** The trigger does not come from this source's effect, directly or further down the chain (exceptions, e.g. First Strike). */
  | { notCausedBy: string }
  /** Holds if all conditions of any one group hold. */
  | { or: ProcCondition[][] }
  | { anyTag: string[] }
  | { notTag: string }
  | { damageType: DamageType | DamageType[] }
  | { cooldownReady: string } // an internal cooldown key is ready (e.g. "spellblade")
  | { cooldownReadyOnTarget: string } // the same for a per-target cooldown (cooldownPerTarget), on the trigger's target
  | { onCooldown: string } // an internal cooldown key is not ready
  /** Only the first time per attack/cast instance (one Conqueror grant per ability cast). */
  /** Only once per attack or cast; with `again` (s), the same cast can pass again that long after (Conqueror: 4 s). */
  | { oncePerCast: string; again?: Expr }
  /** The trigger's attack/cast was marked with this id (see the `mark` action; Energized attacks). */
  | { marked: string }
  | { slot: string | string[] } // ability slot of the trigger (Q, W, E, R, P = passive), or one of a list
  | { armed: string } // a "next attack" empowerment of this card is armed
  | { notArmed: string }
  | { stacksAtLeast: [string, Expr] }
  | { targetHpBelow: Expr } // fraction of max HP, before the damage
  | { targetHpAbove: Expr }
  /** The "cc" trigger's CC is this type or in this group (`immobilize`, `impair`). */
  | { cc: string }
  /**
   * The target has CC of this type or group. CC the same cast or attack applied in this tick does not count:
   * damage that lands together with its own CC does not benefit from it (📖 wiki Cheap Shot; ✔ Xerath E).
   */
  | { targetHasCC: string }
  /** This hit applies CC of this type or group (its cast or attack applied it in this tick; Imperial Mandate). */
  | { appliesCC: string }
  | { distanceAtLeast: Expr }
  | { nearbyFor: Expr; radius: Expr }
  /** [window s, fraction]: the trigger's target took at least this fraction of its max HP within the last `window` s (Stormraider's Surge). */
  | { recentDamage: [Expr, Expr] }
  | { atLeast: [Expr, Expr] }
  /** The champion's HP is below / above this fraction of its max HP (beforeHurt uses projected HP after current protection). */
  | { hpBelow: Expr }
  | { hpAbove: Expr }
  /** [window s, amount]: the champion took at least this much damage (after resistances) within the last `window` s (Guardian). */
  | { takenWithin: [Expr, Expr] }
  /** [s, type?]: the champion took no damage (of this type) for this long (Kaenic Rookern). */
  | { notHurtFor: [Expr, DamageType?] }
  /** "overheal": the heal that went over max HP was of this kind (lifeSteal, omnivamp, drain, heal, regen). */
  | { healKind: string }
  | { ranged: boolean }
  /** Counter: true on every n-th trigger (within `window` s; `distinct`: one count per attack/cast instance). */
  /**
   * Every Nth counted trigger. `window` (s): sliding by default (each count expires on its own); `from: "first"`:
   * the count restarts once the first counted hit is older than the window (Electrocute); `from: "last"`: each hit
   * restarts the timer (Press the Attack). `perTarget`: a separate count on each target (hits "on the same champion").
   */
  | { every: Expr; id: string; window?: Expr; distinct?: boolean; from?: 'first' | 'last'; perTarget?: boolean; label?: string };

export type ProcAction =
  /** A damage instance (`hits`: that many separate instances, `interval` s apart after `delay`). onHit: scaled by on-hit effectiveness of the trigger. */
  | {
      damage: Expr; damageType: DamageKind; onHit?: boolean; tags?: string[]; label?: string; delay?: Expr; hits?: Expr; interval?: Expr;
      /** The champion heals this fraction of the damage dealt (Unending Despair, Fatetaker; heal and shield power applies). */
      drain?: Expr;
      /** Life steal applies to it (Ravenous Hydra's cleave). */
      lifeSteal?: boolean;
      /** Hits another nearby enemy. Use secondTarget to assume a nearby enemy in a single-target scenario. */
      other?: boolean;
    }
  /** Damage over time: `perSecond` for `duration` s, a tick every `tick` s; stats are read when it is applied. A new application extends it. */
  | { dot: string; within?: Expr; perSecond: Expr; duration: Expr; tick: Expr; firstTick?: Expr; damageType: DamageKind; label?: string; strongAfter?: Expr }
  /**
   * Stacks on the champion (or on the target: `onTarget`); a negative `add` removes stacks. `control` keeps a card control equal to the stack count.
   * `timeline`: "stack" marks each stack gained (a small dot, a big one at max); "buff" draws a bar while there are stacks (`label`).
   * `decay`: the control falls evenly from the stack count to 0 over the duration, in DECAY_STEP steps (Stridebreaker's
   * decaying move speed). `hits`: added that many times, `interval` s apart after `delay` (Jak'Sho: a stack a second).
   */
  | {
      stacks: string; add?: Expr; max?: Expr; duration: Expr; policy?: 'refresh' | 'independent'; control?: string; onTarget?: boolean; reduce?: TargetReduction;
      timeline?: 'stack' | 'buff'; label?: string; decay?: boolean | 'strongest'; delay?: Expr; hits?: Expr; interval?: Expr;
    }
  | { regen: Expr; duration: Expr } // total health regen at current missing HP, refreshed on reapplication
  /**
   * The champion heals (`delay` s later), or an ally (`target`: "ally"), or both. Heal and shield power, healing
   * received and Grievous Wounds apply; the champion's heal stops at max HP (overheal). `hits`: that many heals of
   * `heal` each, `interval` s apart after `delay` (a heal over time).
   */
  | { heal: Expr; label?: string; delay?: Expr; target?: 'self' | 'ally' | 'both'; hits?: Expr; interval?: Expr; raw?: boolean; healKind?: 'drain' }
  /**
   * A shield on the champion (or an ally, or both) for `duration` s (default: the rest of the fight); `decay`: it
   * shrinks to 0 over the duration; `against`: it only blocks that damage type; `cap`: an open shield of this source
   * grows instead, up to this much (Bloodthirster).
   */
  | { shield: Expr; label?: string; duration?: Expr; decay?: boolean; against?: DamageType; target?: 'self' | 'ally' | 'both'; cap?: Expr; raw?: boolean }
  /**
   * Arms a "next attack" empowerment for `window` s; consumed by `consume`. Ids are shared by all cards ("spellblade":
   * one for all Spellblade items). `value`: a number kept with it, read as `{"var": id}` while armed (Shield Bash: the shield).
   */
  | { arm: string; window: Expr; value?: Expr }
  /** The champion dashes, blinks or teleports (Flash, Hextech Rocketbelt): announces "dash" (Sudden Impact). */
  | { moved: 'dash' | 'blink' | 'teleport'; toward?: number; chargesEnergized?: boolean }
  /** The next `count` damage instances the champion takes within `duration` s are lowered by `block` each, after resistances (Bone Plating). */
  | { block: Expr; count: Expr; duration: Expr; label?: string }
  | { consume: string }
  /** Marks the current attack/cast instance (condition `marked`). */
  | { mark: string }
  | { clear: string }
  /** Lowers the remaining internal cooldown of `key` (default: this proc's) by a fraction of it (Arcane Comet refunds). */
  | { cooldownReduce: Expr; key?: string }
  /** Lowers the remaining cooldown of the champion's abilities in `slot` by a fraction of it (Axiom Arcanist, Transcendence). */
  | { abilityCooldownReduce: Expr; slot: string | string[] }
  /** Lowers the remaining internal cooldown of `key` (default: this proc's) by seconds (Scout's Slingshot). */
  | { cooldownReduceBy: Expr; key?: string }
  /** Puts this card's proc `claimCooldown` (by name) on its internal cooldown for `for` s (Heartsteel not charged at the fight start). */
  | { claimCooldown: string; for: Expr }
  /** Raises a card control permanently, up to `max` (Yun Tal's crit, Grasp's HP); the sheet follows. */
  | { addToControl: string; value: Expr; max?: Expr }
  /** Resets the basic attack timer: the next attack can start at once (Titanic Hydra, Rocketbelt). */
  | { resetAttack: true }
  /** The champion cannot act for `busy` s from now (an item active's cast time). */
  | { busy: Expr }
  /** Applies crowd control to the target for `duration` s (Exhaust's slow), `delay` s from now; announces "cc". */
  | { cc: CcType; duration: Expr; delay?: Expr; lifetime?: Expr }
  /** Restores mana (Presence of Mind, Essence Reaver). */
  | { mana: Expr }
  /** An effect on the ally (Ardent Censer's attack speed, Shurelya's move speed): a timeline dot and a line in the ally summary. */
  | { allyBuff: string }
  /** Special logic in code: engine/src/combat/scripts/. */
  | { script: string; [param: string]: unknown };

/** Resistance reduction per stack of a target debuff (fractions for percent). */
export interface TargetReduction {
  armorPercent?: Expr;
  mrPercent?: Expr;
  armorFlat?: Expr;
  mrFlat?: Expr;
}

/**
 * Which enemies an effect works on, for fights against lane minions (the lane view; Target.minion):
 *  champions  not on minions      minions  only on minions      all  on both
 * Default: runes "champions" (their tooltips name champions), everything else "all". Other targets (the dummy,
 * monsters) are not minions: "minions" effects skip them and the rest behave as before.
 */
export type EffectTargets = 'champions' | 'minions' | 'all';

export interface Proc {
  name: string;
  on: TriggerPoint;
  /** See EffectTargets. */
  targets?: EffectTargets;
  when?: ProcCondition[];
  /**
   * Internal cooldown in seconds (starts when the proc fires). Item cooldowns are shortened by item haste, summoner
   * spells by summoner haste (📖 wiki Haste: item haste covers item passives too), unless `static`.
   */
  cooldown?: Expr;
  /** The cooldown is a fixed hit limit, not shortened by haste (Black Cleaver's Carve). */
  static?: boolean;
  /** Shared cooldown key for unique passives (e.g. "spellblade"); default: the card's source. */
  cooldownKey?: string;
  /** The cooldown runs separately for each target (Heartsteel). */
  cooldownPerTarget?: boolean;
  /** Its damage (DoTs too) is scaled by the triggering hit's procScale (Katarina R: effects the wiki lists, ✔ K7; runes not, ✔ K10). */
  takesProcScale?: boolean;
  do: ProcAction[];
  /**
   * Timeline: a dot when it fires ("dot"), or none ("none"). Default: a dot unless all it does shows on its own (damage,
   * a heal, stacks or a buff marked with `timeline`, a script).
   */
  mark?: 'dot' | 'none';
  basis: string;
  note?: string;
}

/**
 * A value shown on the page for the card (Effect Values), instead of the ones read from its procs: `value`, or a
 * `range` [min, max]. Units: magic, physical, true, adaptive (damage), heal, shield, s, % (fraction × 100), force
 * (adaptive force: AP, or 60% as AD), or a stat's short name (armor, MR, HP, MS).
 */
export interface CardValue {
  label: string;
  value?: Expr;
  range?: [Expr, Expr];
  unit: string;
  note?: string;
}

/** Damage amplifier: `additive` ones add up into one multiplier (§3.4; ✔ Practice Tool), each `multiplicative` one multiplies on top. */
export interface Amp {
  name: string;
  /** See EffectTargets. */
  targets?: EffectTargets;
  value: Expr;
  /**
   * What it makes stronger: damage (default), and/or the champion's heals and shields (Axiom Arcanist on the ultimate).
   * Heal and shield amplifiers add to heal and shield power (A73, additive model); their conditions see the slot of the healing
   * ability (a kit's heal from source "champion:Janna:R" has slot R).
   */
  to?: ('damage' | 'heal' | 'shield')[];
  when?: ProcCondition[];
  bucket?: 'additive' | 'multiplicative';
  /** "buff": a timeline bar from the first damage it makes stronger to the end of the fight (Shadowflame's crit below 40% HP). */
  timeline?: 'buff';
  basis: string;
  note?: string;
}

export interface Card {
  /** Targeted actives. Self-casts and untargeted movement omit this. */
  activeRange?: number | 'summoner' | { data: string };
  /** item:3089, rune:8010, champion:Jinx, summoner:14, misc:red (buffs and objectives: BuildInput.misc) */
  source: string;
  /** Misc cards: display name (items, runes and champions take it from the data). */
  name?: string;
  /**
   * Misc cards: values used by `{data: ...}`, written by hand because the game files do not have them
   * (wiki, patch notes; per-rank arrays are not used). Each card says where they come from in `basis`.
   */
  data?: Record<string, number>;
  /** Champion cards: default ability for effects and controls. */
  spell?: string;
  controls?: Control[];
  effects?: Effect[];
  /** Combat: effects that react to events (on hit, on cast, on damage...). */
  procs?: Proc[];
  /** Combat: damage amplifiers. */
  amps?: Amp[];
  /** Page: the values to show (replace the ones read from procs and amplifiers). */
  values?: CardValue[];
  /**
   * Page: the item becomes another one when this control reaches its max (Archangel's Staff into Seraph's Embrace at
   * 360 charged mana); picking the item into a slot starts the control from 0 again.
   */
  transform?: { into: number; control: string };
  /** Create a nearby dummy when a cleave or bolt has no other combo target. */
  secondTarget?: boolean;
  /** The champion gains a level (up to the cap) while this control is at its max (Rod of Ages' 10 stacks). */
  levelUp?: string;
  /** Parts of the effect deliberately left out (e.g. damage, which comes with the combat engine). */
  notModeled?: string[];
  /** File the card was loaded from (filled in by the loader). */
  file?: string;
}

/** Environment in which card expressions are evaluated. */
export interface ExprEnv {
  data(name: string): number;
  calc(name: string): number;
  stat(name: string, part: 'base' | 'bonus' | 'total' | 'items' | 'own'): number;
  vars: Record<string, number>;
  level: number;
  ranged: boolean;
}

export function evalExpr(e: Expr, env: ExprEnv): number {
  if (typeof e === 'number') return e;
  if ('data' in e) return env.data(e.data);
  if ('calc' in e) return env.calc(e.calc);
  if ('var' in e) {
    if (!(e.var in env.vars)) throw new Error(`unknown variable ${e.var}`);
    return env.vars[e.var];
  }
  if ('stat' in e) return env.stat(e.stat, e.part ?? 'total');
  if ('add' in e) return e.add.reduce((s, x) => s + evalExpr(x, env), 0);
  if ('mul' in e) return e.mul.reduce((s, x) => s * evalExpr(x, env), 1);
  if ('div' in e) return evalExpr(e.div[0], env) / evalExpr(e.div[1], env);
  if ('min' in e) return Math.min(...e.min.map((x) => evalExpr(x, env)));
  if ('max' in e) return Math.max(...e.max.map((x) => evalExpr(x, env)));
  if ('floor' in e) return Math.floor(evalExpr(e.floor, env) + 1e-9);
  if ('ranged' in e) return evalExpr(e.ranged[env.ranged ? 1 : 0], env);
  if ('byLevel' in e) {
    const [a, b] = e.byLevel.map((x) => evalExpr(x, env));
    return interpolate(a, b, env.level, false);
  }
  if ('curve' in e) {
    const { input, start, step, values } = e.curve;
    if (!(step > 0) || !values.length) throw new Error('Invalid scaling curve');
    const x = Math.min(values.length - 1, Math.max(0, (evalExpr(input, env) - start) / step));
    const i = Math.floor(x);
    return values[i] + (values[Math.ceil(x)] - values[i]) * (x - i);
  }
  throw new Error(`unknown expression ${JSON.stringify(e)}`);
}

export function checkCondition(c: Condition | undefined, env: ExprEnv): boolean {
  if (c === undefined) return true;
  if (typeof c === 'string') return (env.vars[c] ?? 0) > 0;
  return evalExpr(c.atLeast[0], env) >= evalExpr(c.atLeast[1], env) - 1e-9;
}

/** All data names an expression refers to (for checking cards in tests). */
export function exprRefs(e: Expr | undefined, out: { data: string[]; calc: string[]; vars: string[]; stats: string[] } = { data: [], calc: [], vars: [], stats: [] }) {
  if (e === undefined || typeof e === 'number') return out;
  if ('data' in e) out.data.push(e.data);
  else if ('calc' in e) out.calc.push(e.calc);
  else if ('var' in e) out.vars.push(e.var);
  else if ('stat' in e) out.stats.push(e.stat);
  else for (const v of Object.values(e)) for (const x of Array.isArray(v) ? v : [v]) exprRefs(x as Expr, out);
  return out;
}

/** Built-in variables, available in every card. */
export const BUILTIN_VARS = ['level', 'ranged', 'itemStatTypes', 'minute', 'hpMissing', 'inCombat'];
