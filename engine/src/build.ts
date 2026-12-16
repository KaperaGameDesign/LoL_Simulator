// Build stat sheet: champion + level + items + runes + effect state -> stats with a breakdown.
// Every stat is a sum of contributions (Part) with their source, so the breakdown falls straight out of the calculation.
//
// Phase order (effects.ts -> Mode):
//   0. champion (base with level) and item stats from data
//   1. flat       2. adaptive (type chosen after phase 1)       3. convert (e.g. AP from mana)
//   4. amplify / amplifyBonus (percent of the total or bonus stat)      5. AS multiplier and cap
// Then derived values: MS with soft caps, regeneration, tenacity, crit cap.

import { AS_CAP, championSheet, total, type ChampionData, type StatSheet } from './stats.ts';
import { Evaluator, type EvalContext, type EvalResult } from './formula.ts';
import { itemContext, miscContext, runeContext, spellContext, summonerContext, type GameData } from './entities.ts';
import { checkCondition, evalExpr, type Card, type Control, type Effect, type ExprEnv, type Mode } from './effects.ts';

export interface BuildInput {
  champion: ChampionData & Record<string, any>;
  level: number;
  /** Ability ranks (Q, W, E, R). Champion card effects from an ability at rank 0 are skipped. */
  ranks?: Record<string, number>;
  items?: number[];
  /** Runes including shards (a shard may appear twice). */
  runes?: number[];
  /** Card control state: { "item:3124": { stacks: 4 }, "champion:Jinx": { excited: 1 } }. */
  state?: Record<string, Record<string, number | boolean>>;
  /** Game time in minutes (Misc "game minute": Gathering Storm, Conditioning, objectives). Default 0. */
  minute?: number;
  /** Missing HP as a fraction of max HP (combat engine; 0 = full HP): effects such as Overlord's Bloodmail read it. */
  hpMissing?: number;
  /** In combat (the fight engine, the page's in-combat stats view): out-of-combat effects (Relentless Hunter) are off. */
  inCombat?: boolean;
  /**
   * Misc (docs/UI_LISTS.md §3): active sources outside the inventory, as card sources: buffs and objectives
   * ("misc:red", "misc:dragons", "misc:baron"...) and consumed elixirs ("item:2140"). Their state goes in `state`.
   */
  misc?: string[];
  /**
   * Completed role quest (mechanics/economy_minions_gold_xp_turrets.md §5). Top: level cap 20; Mid: card misc:quest-mid
   * (+8% bonus AD and AP); Bot: a 7th item slot (boots). Jungle (Primal Smite) and Support change nothing in the sheet.
   */
  quest?: 'top' | 'jungle' | 'mid' | 'bot' | 'support';
  /** Summoner spells by id (summoners.json; 14 Ignite, 3 Exhaust...). Unsealed Spellbook ones only show values. */
  summoners?: number[];
}

/** Elixirs of which only one is active at a time (wiki). */
const EXCLUSIVE_ELIXIRS = ['item:2138', 'item:2139', 'item:2140'];

export interface Part {
  stat: string;
  value: number;
  /** item:3089, rune:8010, champion:Jinx, level */
  source: string;
  label: string;
  mode: Mode | 'base' | 'item';
}

export interface StatLine {
  base: number;
  bonus: number;
  total: number;
  parts: Part[];
}

export interface ControlView {
  source: string;
  sourceName: string;
  control: Control;
  value: number;
  max: number;
}

export interface BuildResult {
  /** Sheet for ability and item formulas (base / bonus). */
  sheet: StatSheet;
  stats: Record<string, StatLine>;
  parts: Part[];
  controls: ControlView[];
  adaptive: 'ad' | 'ap';
  warnings: string[];
  /** Levels gained from effects (Rod of Ages at max stacks: card field `levelUp`); `sheet.level` includes them. */
  levelUps: { source: string; name: string }[];
}

/** Stats combined multiplicatively: 1 − Π(1 − x) (combat_formulas §4.2, §4.3, §3.2 percent penetration). */
const MULTIPLICATIVE = new Set(['tenacity', 'slowResist', 'armorPenPercent', 'magicPenPercent', 'damageReduction', 'attackDamageReduction']);
const PHASES: Mode[][] = [['flat'], ['adaptive'], ['convert'], ['amplify', 'amplifyBonus'], ['asMultiplier', 'asCap']];

/** An effect source of a build: the champion, each distinct item, each rune occurrence. */
export interface Source {
  key: string;
  name: string;
  card?: Card;
  /** Formula context of the source on a given sheet (ability-dependent for champion cards). */
  ctx: (sheet: StatSheet, spell?: string) => EvalContext | null;
}

/** Effect sources of a build, in a fixed order (champion, items in slot order, runes). Shared with the combat engine. */
export function effectSources(data: GameData, cards: Map<string, Card>, input: BuildInput, warnings: string[] = []): Source[] {
  const ch = input.champion;
  const items = (input.items ?? []).filter((id) => id);
  const sources: Source[] = [];
  const champKey = `champion:${ch.alias}`;
  sources.push({
    key: champKey, name: ch.name as string, card: cards.get(champKey),
    ctx: (sh, slot) => {
      if (!slot) return null;
      const ab = ch.spells?.[slot];
      const sp = ab?.spells?.[ab.root];
      if (!sp) return null;
      const rank = slot === 'P' ? 1 : input.ranks?.[slot] ?? 0;
      return rank > 0 ? spellContext(data, sp, rank, sh) : null;
    },
  });
  for (const id of new Set(items)) {
    const it = data.items[String(id)];
    if (it) sources.push({ key: `item:${id}`, name: it.name, card: cards.get(`item:${id}`), ctx: (sh) => itemContext(data, it, sh) });
  }
  for (const id of input.runes ?? []) {
    const pk = data.runes.perks[String(id)];
    if (!pk) { warnings.push(`Unknown rune ${id}`); continue; }
    sources.push({ key: `rune:${id}`, name: pk.name, card: cards.get(`rune:${id}`), ctx: (sh) => runeContext(data, pk, sh) });
  }
  for (const id of new Set(input.summoners ?? [])) {
    const sp = data.summoners?.[String(id)];
    if (!sp) { warnings.push(`Unknown summoner spell ${id}`); continue; }
    sources.push({ key: `summoner:${id}`, name: sp.name, card: cards.get(`summoner:${id}`), ctx: (sh) => summonerContext(data, sp, sh) });
  }
  const misc = [...(input.misc ?? []), ...(input.quest && cards.has(`misc:quest-${input.quest}`) ? [`misc:quest-${input.quest}`] : [])];
  for (const key of new Set(misc)) {
    const [kind, id] = key.split(':');
    const card = cards.get(key);
    const it = kind === 'item' ? data.items[id] : undefined;
    if (it) sources.push({ key, name: it.name, card, ctx: (sh) => itemContext(data, it, sh) });
    else if (kind === 'misc' && card) sources.push({ key, name: card.name ?? id, card, ctx: (sh) => miscContext(data, card.data, sh) });
    else warnings.push(`Unknown misc source ${key}`);
  }
  if ((input.misc ?? []).filter((k) => EXCLUSIVE_ELIXIRS.includes(k)).length > 1) warnings.push('Only one elixir (Iron, Sorcery, Wrath) is active at a time');
  return sources;
}

export function computeBuild(data: GameData, cards: Map<string, Card>, input: BuildInput): BuildResult {
  const r = computeAtLevel(data, cards, input);
  // a level from an effect (Rod of Ages at 10 stacks: 📖 wiki, the level cap stays): the whole sheet again at that level
  const ups = r.controls.filter((c) => cards.get(c.source)?.levelUp === c.control.id && c.value >= c.max - 1e-9);
  const cap = input.quest === 'top' ? 20 : 18;
  const level = Math.min(cap, input.level + ups.length);
  if (level <= input.level) return r;
  return { ...computeAtLevel(data, cards, { ...input, level }), levelUps: ups.slice(0, level - input.level).map((c) => ({ source: c.source, name: c.sourceName })) };
}

function computeAtLevel(data: GameData, cards: Map<string, Card>, input: BuildInput): BuildResult {
  const ch = input.champion;
  const level = input.level;
  const warnings: string[] = [];
  const sheet0 = championSheet(ch, level);
  const base = sheet0.base;
  const bonus: Record<string, number> = {};
  const parts: Part[] = [];
  let asMultiplier = 1;
  let asCap = AS_CAP;
  let adaptive: 'ad' | 'ap' = 'ad';

  const add = (p: Part) => {
    if (!p.value) return;
    if (ch.stats.resource.type === 1 && ['mana', 'manaRegen', 'baseManaRegenPercent', 'missingManaRestore'].includes(p.stat)) return;
    bonus[p.stat] = (bonus[p.stat] ?? 0) + p.value;
    parts.push(p);
  };
  const sheet = (): StatSheet => ({
    level, ranged: sheet0.ranged, base, bonus: { ...bonus }, attackSpeedRatio: sheet0.attackSpeedRatio,
    attackSpeedMultiplier: asMultiplier, attackSpeedCap: asCap, adaptive,
  });

  // ---------------------------------------------------------------- 0. champion and items
  for (const [stat, v] of Object.entries(base)) if (v) parts.push({ stat, value: v, source: 'level', label: `${ch.name} (lvl ${level})`, mode: 'base' });
  add({ stat: 'attackSpeed', value: sheet0.bonus.attackSpeed ?? 0, source: 'level', label: `${ch.name}: AS growth with level`, mode: 'flat' });

  const items = (input.items ?? []).filter((id) => id);
  if (level > 18 && input.quest !== 'top') warnings.push(`Level ${level}: levels 19–20 need the completed Top quest`);
  if (level > 20) warnings.push(`Level ${level}: the cap is 20`);
  const slots = input.quest === 'bot' ? 7 : 6;
  if (items.length > slots) warnings.push(`${items.length} items: ${slots} slots${slots === 6 ? ' (7 with the completed Bot quest)' : ''}`);
  for (const id of items) {
    const it = data.items[String(id)];
    if (!it) { warnings.push(`Unknown item ${id}`); continue; }
    for (const [stat, v] of Object.entries<number>(it.stats)) add({ stat, value: v, source: `item:${id}`, label: it.name, mode: 'item' });
  }

  // ---------------------------------------------------------------- effect sources
  const sources = effectSources(data, cards, input, warnings);

  const itemStatTypes = jackStatTypes(data, items);

  /** Card expression environment: source data, formulas on the current sheet, controls. */
  const envFor = (src: Source, spell: string | undefined, vars: Record<string, number>): ExprEnv | null => {
    const sh = sheet();
    const ctx = src.ctx(sh, spell);
    if (!ctx) return null;
    const note = (r: EvalResult, what: string) => {
      if (r.missing.length) warnings.push(`${src.name}: missing from data ${r.missing.join(', ')} (${what})`);
      if (r.unsupported.length) warnings.push(`${src.name}: unsupported ${r.unsupported.join(', ')} (${what})`);
    };
    return {
      level, ranged: sh.ranged, vars,
      data: (name) => {
        const r: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
        const v = new Evaluator(ctx).dv(name, r);
        note(r, name);
        return v;
      },
      calc: (name) => {
        const r = new Evaluator(ctx).calc(name);
        note(r, name);
        return r.value;
      },
      stat: (name, part) => {
        if (part === 'base') return base[name] ?? 0;
        if (part === 'bonus') return bonus[name] ?? 0;
        if (part === 'items') return parts.filter((p) => p.stat === name && p.mode === 'item').reduce((s, p) => s + p.value, 0);
        if (part === 'own') return parts.filter((p) => p.stat === name && p.source === src.key).reduce((s, p) => s + p.value, 0);
        // total move speed: flat and percent bonuses so far, with the soft caps (Swiftmarch's adaptive force)
        if (name === 'moveSpeed') return moveSpeed(base.moveSpeed, bonus.moveSpeedFlat ?? 0, bonus.moveSpeedPercent ?? 0, parts.filter((p) => p.stat === 'moveSpeedMultiplier').reduce((s, p) => s * (1 + p.value), 1) - 1);
        return total(sh, name);
      },
    };
  };

  // ---------------------------------------------------------------- controls (effect state)
  const controls: ControlView[] = [];
  const varsBySource = new Map<string, Record<string, number>>();
  for (const src of sources) {
    if (varsBySource.has(src.key)) continue;
    const vars: Record<string, number> = { level, ranged: sheet0.ranged ? 1 : 0, itemStatTypes, minute: input.minute ?? 0, hpMissing: input.hpMissing ?? 0, inCombat: input.inCombat ? 1 : 0,
      // the completed Jungle quest: the companion fully grown, Primal Smite
      questJungle: input.quest === 'jungle' ? 1 : 0 };
    varsBySource.set(src.key, vars);
    for (const c of src.card?.controls ?? []) {
      const env = envFor(src, c.spell ?? src.card!.spell, vars);
      const max = c.type === 'toggle' ? 1 : c.max !== undefined && env ? evalExpr(c.max, env) : Infinity;
      const given = input.state?.[src.key]?.[c.id];
      let value = given !== undefined ? Number(given) : c.default === 'max' ? max : Number(c.default ?? 0);
      value = Math.max(0, Math.min(value, max));
      vars[c.id] = value;
      if (env && !c.internal) controls.push({ source: src.key, sourceName: src.name, control: c, value, max });
    }
  }

  // ---------------------------------------------------------------- effect phases
  // A feedback effect reads the finished sheet and feeds a stat that the sheet was built from (Ryze: mana from AP,
  // while Seraph's gives AP from mana and Rabadon's amplifies it). The game recomputes such loops until the numbers
  // stop moving (measured, RY1); here all phases repeat with the feedback values of the previous pass.
  const feedback = new Map<string, number>();
  const before = { bonus: { ...bonus }, parts: parts.length, warnings: warnings.length, asMultiplier, asCap };
  const feedbackEffects = sources.flatMap((src) => (src.card?.effects ?? []).filter((ef) => ef.mode === 'feedback').map((ef) => ({ src, ef })));
  for (let pass = 0; pass < 100; pass++) {
    for (const key of Object.keys(bonus)) delete bonus[key];
    Object.assign(bonus, before.bonus);
    parts.length = before.parts;
    warnings.length = before.warnings;
    asMultiplier = before.asMultiplier;
    asCap = before.asCap;
    for (const { src, ef } of feedbackEffects) {
      for (const stat of Array.isArray(ef.stat) ? ef.stat : [ef.stat!]) {
        add({ stat, value: feedback.get(`${src.key}|${ef.name}|${stat}`) ?? 0, source: src.key, label: ef.name.startsWith(src.name) ? ef.name : `${src.name}: ${ef.name}`, mode: 'feedback' });
      }
    }
    for (const phase of PHASES) {
      if (phase[0] === 'adaptive') adaptive = chooseAdaptive(parts, ch);
      // amplify uses values from the start of the phase, so several amplifiers add up (they do not multiply)
      const snapshot = sheet();
      for (const src of sources) {
        for (const ef of src.card?.effects ?? []) {
          const mode = ef.mode ?? 'flat';
          if (!phase.includes(mode)) continue;
          const env = envFor(src, ef.spell ?? src.card!.spell, varsBySource.get(src.key)!);
          if (!env || !checkCondition(ef.when, env)) continue;
          applyEffect(src, ef, mode, env, snapshot);
        }
      }
    }
    // the next pass: value × the stat's total without this effect's own share
    let moved = 0;
    const done = sheet();
    for (const { src, ef } of feedbackEffects) {
      const env = envFor(src, ef.spell ?? src.card!.spell, varsBySource.get(src.key)!);
      const v = env && checkCondition(ef.when, env) && ef.value !== undefined ? evalExpr(ef.value, env) : 0;
      for (const stat of Array.isArray(ef.stat) ? ef.stat : [ef.stat!]) {
        const key = `${src.key}|${ef.name}|${stat}`;
        const old = feedback.get(key) ?? 0;
        const next = v * (total(done, stat) - old);
        moved = Math.max(moved, Math.abs(next - old));
        feedback.set(key, next);
      }
    }
    if (moved < 1e-9) break;
  }

  function applyEffect(src: Source, ef: Effect, mode: Mode, env: ExprEnv, snapshot: StatSheet) {
    const label = ef.name.startsWith(src.name) ? ef.name : `${src.name}: ${ef.name}`;
    const stats = ef.stat === undefined ? [] : Array.isArray(ef.stat) ? ef.stat : [ef.stat];
    const v = ef.value !== undefined ? evalExpr(ef.value, env) : 0;
    if (mode === 'adaptive') {
      const value = adaptive === 'ap' ? (ef.ap ? evalExpr(ef.ap, env) : v) : ef.ad ? evalExpr(ef.ad, env) : 0.6 * v;
      add({ stat: adaptive, value, source: src.key, label, mode });
    } else if (mode === 'asMultiplier') {
      asMultiplier *= 1 + v;
      parts.push({ stat: 'attackSpeedMultiplier', value: v, source: src.key, label, mode });
    } else if (mode === 'asCap') {
      asCap = Math.max(asCap, v);
      parts.push({ stat: 'attackSpeedCap', value: v, source: src.key, label, mode });
    } else {
      for (const stat of stats) {
        const value = mode === 'amplify' ? v * total(snapshot, stat) : mode === 'amplifyBonus' ? v * (snapshot.bonus[stat] ?? 0) : v;
        add({ stat, value, source: src.key, label, mode });
      }
    }
  }

  // ---------------------------------------------------------------- derived values
  for (const stat of MULTIPLICATIVE) {
    const list = parts.filter((p) => p.stat === stat);
    if (list.length) bonus[stat] = 1 - list.reduce((s, p) => s * (1 - p.value), 1);
  }
  // multiplicative move speed bonuses multiply each other too (📖 wiki Movement speed; Mercurial Scimitar)
  const msMult = parts.filter((p) => p.stat === 'moveSpeedMultiplier');
  if (msMult.length) bonus.moveSpeedMultiplier = msMult.reduce((s, p) => s * (1 + p.value), 1) - 1;
  // healing and shields received: each source multiplies the others (📖 wiki Spirit Visage: multiplicative with
  // other healing modifiers; Immortal Path, Revitalize below 40% HP)
  for (const stat of ['healingReceived', 'shieldReceived']) {
    const bySource = new Map<string, number>();
    for (const p of parts.filter((x) => x.stat === stat)) bySource.set(p.source, (bySource.get(p.source) ?? 0) + p.value);
    if (bySource.size) bonus[stat] = [...bySource.values()].reduce((s, v) => s * (1 + v), 1) - 1;
  }
  const final = sheet();
  const stats: Record<string, StatLine> = {};
  const partsOf = (...names: string[]) => parts.filter((p) => names.includes(p.stat));
  for (const stat of new Set([...Object.keys(base), ...Object.keys(bonus)])) {
    stats[stat] = { base: base[stat] ?? 0, bonus: bonus[stat] ?? 0, total: total(final, stat), parts: partsOf(stat) };
  }
  stats.attackSpeed.parts = partsOf('attackSpeed', 'attackSpeedMultiplier', 'attackSpeedCap');
  stats.critChance = { ...stats.critChance ?? line(), total: Math.min(1, total(final, 'critChance')) };

  const ms = moveSpeed(base.moveSpeed, bonus.moveSpeedFlat ?? 0, bonus.moveSpeedPercent ?? 0, bonus.moveSpeedMultiplier ?? 0);
  stats.moveSpeed = { base: base.moveSpeed, bonus: ms - base.moveSpeed, total: ms, parts: partsOf('moveSpeed', 'moveSpeedFlat', 'moveSpeedPercent', 'moveSpeedMultiplier') };
  for (const [stat, pct] of [['hpRegen', 'baseHpRegenPercent'], ['manaRegen', 'baseManaRegenPercent']] as const) {
    const t = (base[stat] ?? 0) * (1 + (bonus[pct] ?? 0)) + (bonus[stat] ?? 0);
    stats[stat] = { base: base[stat] ?? 0, bonus: t - (base[stat] ?? 0), total: t, parts: partsOf(stat, pct) };
  }
  for (const [stat, extra] of [['basicAbilityHaste', 'basicHaste'], ['ultimateAbilityHaste', 'ultimateHaste']] as const) {
    const t = total(final, 'abilityHaste') + (bonus[extra] ?? 0);
    stats[stat] = { base: 0, bonus: t, total: t, parts: partsOf('abilityHaste', extra) };
  }

  // sheet for formulas: bonus MS and regeneration as shown in the HUD
  const outSheet = sheet();
  outSheet.bonus.moveSpeed = stats.moveSpeed.bonus;
  outSheet.bonus.hpRegen = stats.hpRegen.bonus;
  outSheet.bonus.manaRegen = stats.manaRegen.bonus;
  return { sheet: outSheet, stats, parts, controls, adaptive, warnings: [...new Set(warnings)], levelUps: [] };
}

const line = (): StatLine => ({ base: 0, bonus: 0, total: 0, parts: [] });

/**
 * Adaptive type (combat_formulas §3.9): bonus AD > AP -> AD, AP > AD -> AP, tie -> champion type
 * (mAdaptiveForceToAbilityPowerWeight). AD and AP from champion passives do not count.
 */
function chooseAdaptive(parts: Part[], ch: ChampionData): 'ad' | 'ap' {
  const sum = (stat: string) => parts.filter((p) => p.stat === stat && p.mode !== 'base' && !p.source.startsWith('champion:')).reduce((s, p) => s + p.value, 0);
  const ad = sum('ad');
  const ap = sum('ap');
  if (ad > ap) return 'ad';
  if (ap > ad) return 'ap';
  return ((ch.stats as any).adaptiveApWeight ?? 0) >= 0.5 ? 'ap' : 'ad';
}

/**
 * Jack of All Trades: percent base regeneration counts, flat regeneration and slow resist do not.
 * Sterak's Gage's AD and Yun Tal's crit from their passives count.
 */
const JACK_SKIP = new Set(['slowResist', 'hpRegen', 'manaRegen']);
const JACK_PASSIVE: Record<string, string[]> = { 3053: ['ad'], 3032: ['critChance'] };
export function jackStatTypes(data: GameData, items: number[]): number {
  const types = new Set<string>();
  for (const id of items) {
    for (const k of [...Object.keys(data.items[String(id)]?.stats ?? {}), ...(JACK_PASSIVE[id] ?? [])]) if (!JACK_SKIP.has(k)) types.add(k);
  }
  return types.size;
}

/**
 * What one source adds to a final stat (Expr part "own"): its parts; for move speed, the speed with them minus the
 * speed without them (soft caps included), so a % bonus shows as flat MS (Celerity).
 */
export function ownShare(res: Pick<BuildResult, 'stats' | 'parts' | 'sheet'>, name: string, source: string): number {
  const own = (stat: string) => res.parts.filter((p) => p.stat === stat && p.source === source).reduce((s, p) => s + p.value, 0);
  if (name !== 'moveSpeed') return own(name);
  const b = res.sheet.bonus;
  const mult = (1 + (b.moveSpeedMultiplier ?? 0)) / (1 + own('moveSpeedMultiplier')) - 1;
  const without = moveSpeed(res.sheet.base.moveSpeed, (b.moveSpeedFlat ?? 0) - own('moveSpeedFlat'), (b.moveSpeedPercent ?? 0) - own('moveSpeedPercent'), mult);
  return res.stats.moveSpeed.total - without;
}

/** Move speed with soft caps (combat_formulas §4.4), without slows: (base + flat) × (1 + additive %) × multipliers. */
export function moveSpeed(baseMS: number, flat: number, percent: number, multiplier = 0): number {
  const raw = (baseMS + flat) * (1 + percent) * (1 + multiplier);
  if (raw > 490) return raw * 0.5 + 230;
  if (raw > 415) return raw * 0.8 + 83;
  if (raw < 220) return 110 + raw * 0.5;
  return raw;
}
