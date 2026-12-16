// Current values of a build's effects for the page (docs/UI_LISTS.md §2): what each item, rune, summoner and Misc card
// does right now, from its effect card: proc damage (min–max when it depends on distance or the target's HP),
// damage amplifiers, heals, mana restored, cooldowns; or the card's own list (`values`) when it has one.
// Stats the cards give are in the build's parts, not here.

import { evalExpr, type Card, type CardValue, type Expr } from '../effects.ts';
import { hastedCooldown, installProcs, type ProcSystem } from './procs.ts';
import { effectSources, type Source } from '../build.ts';
import type { Sim } from './sim.ts';

export interface EffectValue {
  /** Proc or amplifier name (the card's own name for it). */
  label: string;
  min: number;
  max: number;
  /** 'magic', 'physical', 'true' (adaptive resolved), 's' for cooldowns and durations, '%', 'mana', 'heal', 'shield', a stat (AP, AD, armor, MR, HP). */
  unit: string;
  /** What the range depends on, or how the damage is dealt ("on-hit", "over 3 s", "× 3"). */
  note?: string;
}

/** Variables that make a value depend on the target's HP. */
const HP_VARS = ['targetHp', 'targetHpPercent', 'targetMissingHpPercent', 'targetHpAfter', 'targetHpAfterPercent'];

/**
 * Values by source key. The sim gives the stats, the target (for %HP effects) and the control state; nothing is run.
 * A value that depends on distance is shown from 0 to 2000 units, one that depends on the target's HP from full HP to 5%.
 */
export function effectValues(sim: Sim): Map<string, EffectValue[]> {
  const ps = installProcs(sim);
  const out = new Map<string, EffectValue[]>();
  const seen = new Set<string>();
  for (const src of effectSources(sim.data, sim.cards, sim.input)) {
    if (src.key.startsWith('champion:') || seen.has(src.key) || !src.card) continue;
    seen.add(src.key);
    const card = src.card;
    const list: EffectValue[] = [];
    const add = (label: string, expr: Expr | undefined, unit: string, scale = 1, note?: string) => {
      if (expr === undefined) return;
      const r = range(sim, ps, src, card, expr);
      if (!r) return;
      const [min, max] = [r[0] * scale, r[1] * scale];
      if (Math.abs(max) < 1e-9 && Math.abs(min) < 1e-9) return;
      list.push({ label, min, max, unit, note: [note, r[2]].filter(Boolean).join(', ') || undefined });
    };
    if (card.values) {
      for (const v of card.values) cardValue(sim, ps, src, card, v, list);
      if (list.length) out.set(src.key, list);
      continue;
    }
    for (const proc of card.procs ?? []) {
      for (const a of proc.do) {
        if ('damage' in a) {
          const hits = a.hits !== undefined ? single(sim, ps, src, card, a.hits) : 1;
          if (a.other && proc.do.some((b) => 'damage' in b && !b.other && JSON.stringify(b.damage) === JSON.stringify(a.damage))) continue; // the same damage on the second target
          add(a.label ?? proc.name, a.damage, damageUnit(sim, a.damageType), 1, [a.onHit ? 'on-hit' : '', hits > 1 ? `× ${hits}` : ''].filter(Boolean).join(', '));
          if (a.drain !== undefined) add(`${proc.name} heal`, a.drain, '%', 100, 'of damage dealt');
        } else if ('dot' in a) {
          const duration = single(sim, ps, src, card, a.duration);
          add(a.label ?? proc.name, a.perSecond, damageUnit(sim, a.damageType), duration, `over ${round(duration)} s`);
        } else if ('mana' in a) add(`${proc.name} mana`, a.mana, 'mana');
        else if ('heal' in a) add(a.label ? `${proc.name}: ${a.label}` : `${proc.name} heal`, a.heal, 'heal');
        else if ('shield' in a) add(a.label ? `${proc.name}: ${a.label}` : `${proc.name} shield`, a.shield, 'shield');
      }
      if (proc.cooldown !== undefined) {
        const k = hastedCooldown(sim, src, proc, 1);
        add(`${proc.name} cooldown`, proc.cooldown, 's', k, k < 1 ? `with ${src.key.startsWith('item:') ? 'item' : 'summoner'} haste` : undefined);
      }
    }
    for (const amp of card.amps ?? []) add(amp.name, amp.value, '%', 100);
    if (list.length) out.set(src.key, list);
  }
  return out;
}

const round = (v: number) => Math.round(v * 100) / 100;

/** One entry of a card's `values`: units resolved (adaptive damage and force by the build's adaptive type, % × 100). */
function cardValue(sim: Sim, ps: ProcSystem, src: Source, card: Card, v: CardValue, list: EffectValue[]) {
  let unit = v.unit;
  let scale = 1;
  if (unit === 'adaptive') unit = damageUnit(sim, 'adaptive');
  else if (unit === 'force') [unit, scale] = sim.build.adaptive === 'ap' ? ['AP', 1] : ['AD', 0.6];
  else if (unit === '%') scale = 100;
  const exprs = v.range ?? (v.value === undefined ? [] : [v.value]);
  const rs = exprs.map((e) => range(sim, ps, src, card, e));
  if (!rs.length || rs.some((r) => !r)) return;
  const min = Math.min(...rs.map((r) => r![0])) * scale;
  const max = Math.max(...rs.map((r) => r![1])) * scale;
  if (Math.abs(max) < 1e-9 && Math.abs(min) < 1e-9) return;
  list.push({ label: v.label, min, max, unit, note: [v.note, rs.length === 1 ? rs[0]![2] : undefined].filter(Boolean).join(', ') || undefined });
}

function damageUnit(sim: Sim, type: string): string {
  if (type === 'adaptive') return sim.build.adaptive === 'ap' ? 'magic' : 'physical';
  return type;
}

function single(sim: Sim, ps: ProcSystem, src: Source, card: Card, expr: Expr): number {
  try {
    return evalExpr(expr, ps.env(sim, src, card));
  } catch {
    return 1;
  }
}

/** [min, max, what it depends on] of an expression over distance and the target's HP; null when it cannot be computed. */
function range(sim: Sim, ps: ProcSystem, src: Source, card: Card, expr: Expr): [number, number, string?] | null {
  const s = JSON.stringify(expr);
  const uses = (v: string) => s.includes(`"var":"${v}"`);
  // every 10 units, to tell where the value stops growing (Comet: full damage from 750)
  const distances = uses('distance') ? Array.from({ length: 201 }, (_, k) => k * 10) : [undefined];
  const hps = HP_VARS.some(uses) ? [1, 0.05] : [undefined];
  const t = sim.target;
  const values: number[] = [];
  let capAt: number | undefined;
  for (const d of distances) {
    for (const h of hps) {
      const extra: Record<string, number> = {};
      if (d !== undefined) extra.distance = d;
      if (h !== undefined) {
        const hp = t.maxHp * h;
        Object.assign(extra, { targetHp: hp, targetHpPercent: h, targetMissingHpPercent: 1 - h, targetHpAfter: hp, targetHpAfterPercent: h });
      }
      try {
        const v = evalExpr(expr, ps.env(sim, src, card, undefined, extra));
        if (Number.isFinite(v)) values.push(v);
        if (d !== undefined && h === hps[0] && v > Math.max(...values.slice(0, -1), -Infinity) + 1e-6) capAt = d;
      } catch {
        // a variable that only exists during a hit (damageDealt...): not shown
      }
    }
  }
  if (!values.length) return null;
  const by = [distances.length > 1 ? `by distance, max from ${capAt ?? 0}` : '', hps.length > 1 ? 'by target HP' : ''].filter(Boolean).join(', ');
  const min = Math.min(...values);
  const max = Math.max(...values);
  return [min, max, max - min > 1e-6 ? by : undefined];
}
