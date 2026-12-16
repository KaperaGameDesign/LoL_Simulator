// Connects normalized data (items, runes, abilities) with the evaluator and the tooltip generator.
// Platform-independent code: data comes in as plain objects (Node: fs, browser: fetch).

import { Evaluator, type EvalContext, type EvalResult } from './formula.ts';
import { renderTemplate, type Extra, type Rendered } from './tooltip.ts';
import type { StatSheet } from './stats.ts';

export interface Meta {
  statEnum: Record<string, { stat: string; confidence: string }>;
  itemStatFields: Record<string, string>;
}

export interface GameData {
  meta: Meta;
  items: Record<string, any>;
  runes: { styles: any[]; perks: Record<string, any> };
  strings: Record<string, string>;
  /** Summoner spells by id (normalize.py: client list + Shared/Spells). */
  summoners?: Record<string, any>;
}

export function statNameFn(meta: Meta) {
  return (i: number) => meta.statEnum[String(i)]?.stat ?? `stat${i}`;
}

export function text(data: GameData, key: string | null | undefined): string | undefined {
  return key ? data.strings[key.toLowerCase()] : undefined;
}

// ------------------------------------------------------------------ items

export function itemContext(data: GameData, item: any, sheet: StatSheet, extra: Partial<EvalContext> = {}): EvalContext {
  return {
    sheet,
    dataValues: item.dataValues,
    calculations: item.calculations,
    // Items have one value per effect (Effect1Amount = effectAmount[0]); the engine expects per-rank arrays.
    effectAmount: (item.effectAmount ?? []).map((v: number) => [v, v, v]),
    statName: statNameFn(data.meta),
    ...extra,
  };
}

/** Item stats under the names used in tooltip templates (e.g. FlatArmorMod, PercentAttackSpeedMod). */
export function itemTemplateStats(data: GameData, item: any): Extra {
  const out: Extra = {};
  for (const [field, stat] of Object.entries(data.meta.itemStatFields)) {
    // field missing from data = 0 (e.g. Yun Tal has @FlatCritChanceMod@ in its template, although crit comes from the passive)
    const v = item.stats[stat] ?? 0;
    const name = field.replace(/^m(?=[A-Z])/, '');
    out[name] = v;
    out[field] = v;
  }
  return out;
}

export function renderItem(data: GameData, item: any, sheet: StatSheet): Rendered {
  const tpl = text(data, item.tooltip.key) ?? '';
  return renderTemplate(tpl, itemContext(data, item, sheet), itemTemplateStats(data, item));
}

// ------------------------------------------------------------------ runes

export function runeContext(data: GameData, perk: any, sheet: StatSheet): EvalContext {
  return { sheet, dataValues: perk.dataValues, calculations: perk.calculations, statName: statNameFn(data.meta) };
}

/** Misc sources (buffs, dragons): their values are written in the card (`data`), not in the game files. */
export function miscContext(data: GameData, values: Record<string, number | number[]> | undefined, sheet: StatSheet): EvalContext {
  return { sheet, dataValues: values ?? {}, calculations: {}, statName: statNameFn(data.meta) };
}

export function renderRune(data: GameData, perk: any, sheet: StatSheet): Rendered {
  const tpl = text(data, perk.tooltip.key) ?? '';
  return renderTemplate(tpl, runeContext(data, perk, sheet));
}

// ------------------------------------------------------------------ abilities

export function spellContext(data: GameData, spell: any, rank: number, sheet: StatSheet, extra: Partial<EvalContext> = {}): EvalContext {
  return {
    sheet,
    rank,
    dataValues: spell.dataValues,
    calculations: spell.calculations,
    effectAmount: spell.effectAmount,
    statName: statNameFn(data.meta),
    ...extra,
  };
}

/** Summoner spell: an ability at rank 1; its cooldown is also a dataValue ("Cooldown") for cards. */
export function summonerContext(data: GameData, spell: any, sheet: StatSheet): EvalContext {
  return spellContext(data, spell, 1, sheet, { dataValues: { ...spell.dataValues, Cooldown: spell.cooldown } });
}

export function renderSummoner(data: GameData, spell: any, sheet: StatSheet): Rendered {
  const tpl = text(data, spell.tooltip?.key) ?? '';
  return renderTemplate(tpl, summonerContext(data, spell, sheet), spellExtra(spell, 1));
}

export function spellExtra(spell: any, rank: number): Extra {
  return {
    Cooldown: spell.cooldown?.[rank],
    CooldownNL: spell.cooldown?.[rank + 1],
    Cost: spell.cost?.[rank],
    CostNL: spell.cost?.[rank + 1],
    Range: spell.castRange?.[rank],
  };
}

export function renderSpell(data: GameData, spell: any, rank: number, sheet: StatSheet): Rendered {
  const tpl = text(data, spell.tooltip?.key) ?? '';
  return renderTemplate(tpl, spellContext(data, spell, rank, sheet), spellExtra(spell, rank));
}

/** All formulas of an object evaluated in the given context. */
export function evaluateAll(ctx: EvalContext): Record<string, EvalResult> {
  const ev = new Evaluator(ctx);
  const out: Record<string, EvalResult> = {};
  for (const k of Object.keys(ctx.calculations)) out[k] = ev.calc(k);
  return out;
}
