// Evaluator for formulas from game files (GameCalculation and mFormulaParts parts).
// Part types and their meaning: docs/DATA_MODEL.md -> "Wzory" (formulas).
//
// The result is a number + the list of terms it was built from: the base and each scaling separately.
// This lets the UI show a breakdown ("80 + 40% AP = 112").

import { growth, statValue, type StatSheet } from './stats.ts';

export type Calc = { __type: string; [k: string]: any };
export type DataValues = Record<string, number | number[]>;

export interface EvalContext {
  sheet: StatSheet;
  /** Ability rank (1–5, R: 1–3). Ignored for items and runes. */
  rank?: number;
  dataValues: DataValues;
  calculations: Record<string, Calc>;
  /** mEffectAmount: per-rank arrays (old Effect1Amount... system). */
  effectAmount?: number[][];
  /** Stat number from the files -> name (from data/normalized/meta.json -> statEnum). */
  statName: (index: number) => string;
  /** Buff counters (stacks), e.g. { "KatarinaPassive": 2 }. */
  buffCounts?: Record<string, number>;
  /** Buffs active on the champion — for HasBuffCastRequirement conditions. */
  buffs?: Set<string>;
  /** Number of owned items of a given "epicness" (ByItemEpicnessCountCalculationPart). */
  epicnessCount?: (epicness: number) => number;
}

export interface Term {
  /** 'flat' = constant part; 'stat' = scaling with a stat; 'other' = e.g. buff counters. */
  kind: 'flat' | 'stat' | 'other';
  value: number;
  stat?: string;
  formula?: 'total' | 'base' | 'bonus';
  coefficient?: number;
  note?: string;
}

export interface EvalResult {
  value: number;
  terms: Term[];
  /** Part types the evaluator does not support (the result may be incomplete). */
  unsupported: string[];
  /** Names of values missing from the data. */
  missing: string[];
}

const FORMULA = ['total', 'base', 'bonus'] as const;

export class Evaluator {
  private stack: string[] = [];
  private ctx: EvalContext;
  constructor(ctx: EvalContext) {
    this.ctx = ctx;
  }

  /** Value from DataValues: a number (items, runes) or a per-rank array (abilities). */
  dv(name: string, out: EvalResult): number {
    const v = this.ctx.dataValues[name] ?? findCaseInsensitive(this.ctx.dataValues, name) ?? this.effectAmount(name);
    if (v === undefined) {
      out.missing.push(name);
      return 0;
    }
    if (Array.isArray(v)) return v[this.ctx.rank ?? 1] ?? v[v.length - 1] ?? 0;
    return v;
  }

  /** "Effect2Amount" from mEffectAmount (old system, e.g. elixirs), as a per-rank array. */
  private effectAmount(name: string): number[] | undefined {
    const m = /^effect(\d+)amount$/i.exec(name);
    return m ? this.ctx.effectAmount?.[Number(m[1]) - 1] : undefined;
  }

  calc(name: string | Calc | undefined): EvalResult {
    if (name === undefined || name === null) return { value: 0, terms: [], unsupported: [], missing: ['(empty reference)'] };
    if (typeof name === 'object') return this.evalCalc(name); // formula given inline instead of a name
    const c = this.ctx.calculations[name] ?? findCaseInsensitive(this.ctx.calculations, name);
    if (!c) return { value: 0, terms: [], unsupported: [], missing: [name] };
    if (this.stack.includes(name)) {
      return { value: 0, terms: [], unsupported: [`cycle: ${[...this.stack, name].join(' -> ')}`], missing: [] };
    }
    this.stack.push(name);
    try {
      return this.evalCalc(c);
    } finally {
      this.stack.pop();
    }
  }

  evalCalc(c: Calc): EvalResult {
    const out: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
    switch (c.__type) {
      case 'GameCalculation': {
        for (const p of c.mFormulaParts ?? []) this.part(p, out, 1);
        if (c.mMultiplier) this.scale(out, this.partValue(c.mMultiplier, out));
        if (c.mRangedMultiplier && this.ctx.sheet.ranged) this.scale(out, this.partValue(c.mRangedMultiplier, out));
        return out;
      }
      case 'GameCalculationModified': {
        const inner = this.calc(c.mModifiedGameCalculation);
        merge(out, inner, 1);
        if (c.mMultiplier) this.scale(out, this.partValue(c.mMultiplier, out));
        if (c.mOverrideSpellLevel) out.unsupported.push('GameCalculationModified.mOverrideSpellLevel');
        return out;
      }
      case 'GameCalculationConditional': {
        const ok = this.requirementsMet(c.mConditionalCalculationRequirements, out);
        const name = ok ? c.mConditionalGameCalculation : c.mDefaultGameCalculation;
        merge(out, this.calc(name), 1);
        return out;
      }
      default:
        out.unsupported.push(c.__type);
        return out;
    }
  }

  private requirementsMet(req: any, out: EvalResult): boolean {
    if (!req) return true;
    const list = Array.isArray(req) ? req : [req];
    return list.every((r) => {
      switch (r.__type) {
        case 'IsRangedCastRequirement':
          return this.ctx.sheet.ranged;
        case 'IsMeleeCastRequirement':
          return !this.ctx.sheet.ranged;
        case 'HasBuffCastRequirement': {
          const has = this.ctx.buffs?.has(r.mBuffName) ?? false;
          return r.mInvertResult ? !has : has;
        }
        case 'HasAllSubRequirementsCastRequirement':
          return this.requirementsMet(r.mSubRequirements, out);
        default:
          out.unsupported.push(`condition ${r.__type}`);
          return false;
      }
    });
  }

  /** Multiplies the result (and every term) by a constant. */
  private scale(out: EvalResult, m: number) {
    out.value *= m;
    for (const t of out.terms) {
      t.value *= m;
      if (t.coefficient !== undefined) t.coefficient *= m;
    }
  }

  /** Value of a single part as a number (for multipliers). */
  partValue(p: any, parent: EvalResult): number {
    const tmp: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
    this.part(p, tmp, 1);
    parent.unsupported.push(...tmp.unsupported);
    parent.missing.push(...tmp.missing);
    return tmp.value;
  }

  private statTerm(out: EvalResult, mStat: number | undefined, mStatFormula: number | undefined, coef: number, sign: number) {
    const stat = this.ctx.statName(mStat ?? 0);
    const formula = FORMULA[mStatFormula ?? 0] ?? 'total';
    const v = coef * statValue(this.ctx.sheet, stat, mStatFormula ?? 0) * sign;
    out.value += v;
    out.terms.push({ kind: 'stat', value: v, stat, formula, coefficient: coef * sign });
  }

  private flat(out: EvalResult, v: number, note?: string) {
    out.value += v;
    out.terms.push({ kind: 'flat', value: v, note });
  }

  /** Adds a formula part to the result (sign = 1; kept for future subtraction support). */
  part(p: any, out: EvalResult, sign: number): void {
    const level = this.ctx.sheet.level;
    switch (p.__type) {
      case 'NumberCalculationPart':
        return this.flat(out, (p.mNumber ?? 0) * sign);
      case 'NamedDataValueCalculationPart':
        return this.flat(out, this.dv(p.mDataValue, out) * sign, p.mDataValue);
      case 'EffectValueCalculationPart': {
        const arr = this.ctx.effectAmount?.[(p.mEffectIndex ?? 1) - 1] ?? [];
        return this.flat(out, (arr[this.ctx.rank ?? 1] ?? 0) * sign, `Effect${p.mEffectIndex}Amount`);
      }
      case 'StatByCoefficientCalculationPart':
        return this.statTerm(out, p.mStat, p.mStatFormula, p.mCoefficient ?? 0, sign);
      case 'StatByNamedDataValueCalculationPart':
        return this.statTerm(out, p.mStat, p.mStatFormula, this.dv(p.mDataValue, out), sign);
      case 'StatBySubPartCalculationPart':
        return this.statTerm(out, p.mStat, p.mStatFormula, this.partValue(p.mSubpart, out), sign);
      case 'AbilityResourceByCoefficientCalculationPart': {
        // mAbilityResource: 0 = primary resource (mana). The resource is treated as the 'mana' stat.
        const v = (p.mCoefficient ?? 0) * statValue(this.ctx.sheet, 'mana', p.mStatFormula ?? 0) * sign;
        out.value += v;
        out.terms.push({ kind: 'stat', value: v, stat: 'mana', formula: FORMULA[p.mStatFormula ?? 0], coefficient: (p.mCoefficient ?? 0) * sign });
        return;
      }
      case 'ByCharLevelInterpolationCalculationPart':
        return this.flat(out, interpolate(p.mStartValue ?? 0, p.mEndValue ?? 0, level, !!p.mScaleByStatProgressionMultiplier) * sign, 'level');
      case 'ByCharLevelInterpolationNamedPart':
        return this.flat(out, interpolate(this.dv(p.StartDataValue, out), this.dv(p.EndDataValue, out), level, false) * sign, 'level');
      case 'ByCharLevelBreakpointsCalculationPart':
        return this.flat(out, breakpoints(p, level) * sign, 'level');
      case 'ByCharLevelFormulaCalculationPart': {
        const vals: number[] = p.values ?? [];
        return this.flat(out, (vals[level] ?? vals[vals.length - 1] ?? 0) * sign, 'level');
      }
      case 'SumOfSubPartsCalculationPart':
        for (const sp of p.mSubparts ?? []) this.part(sp, out, sign);
        return;
      case 'ProductOfSubPartsCalculationPart': {
        // Product: if one side is a constant and the other contains a scaling, keep the terms of the other.
        const a: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
        const b: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
        this.part(p.mPart1, a, 1);
        this.part(p.mPart2, b, 1);
        out.unsupported.push(...a.unsupported, ...b.unsupported);
        out.missing.push(...a.missing, ...b.missing);
        const v = a.value * b.value * sign;
        const aFlat = a.terms.every((t) => t.kind === 'flat');
        const bFlat = b.terms.every((t) => t.kind === 'flat');
        out.value += v;
        if (aFlat && !bFlat) for (const t of b.terms) out.terms.push(scaled(t, a.value * sign));
        else if (bFlat && !aFlat) for (const t of a.terms) out.terms.push(scaled(t, b.value * sign));
        else out.terms.push({ kind: aFlat && bFlat ? 'flat' : 'other', value: v, note: 'product' });
        return;
      }
      case 'ClampSubPartsCalculationPart': {
        const tmp: EvalResult = { value: 0, terms: [], unsupported: [], missing: [] };
        for (const sp of p.mSubparts ?? []) this.part(sp, tmp, 1);
        out.unsupported.push(...tmp.unsupported);
        out.missing.push(...tmp.missing);
        let v = tmp.value;
        // PBE encodes absent bounds as null on some spells (Kai'Sa E, Kalista P). Zero is a valid bound.
        if (p.mFloor != null) v = Math.max(v, typeof p.mFloor === 'object' ? this.partValue(p.mFloor, out) : p.mFloor);
        if (p.mCeiling != null) v = Math.min(v, typeof p.mCeiling === 'object' ? this.partValue(p.mCeiling, out) : p.mCeiling);
        return this.flat(out, v * sign, 'clamp');
      }
      case 'CalculationReferencePart':
        merge(out, this.calc(p.mSpellCalculationKey), sign);
        return;
      case 'BuffCounterByCoefficientCalculationPart': {
        const n = this.ctx.buffCounts?.[p.mBuffName] ?? 0;
        const v = n * (p.mCoefficient ?? 0) * sign;
        out.value += v;
        out.terms.push({ kind: 'other', value: v, note: `stacks ${p.mBuffName} × ${p.mCoefficient}` });
        return;
      }
      case 'BuffCounterByNamedDataValueCalculationPart': {
        const n = this.ctx.buffCounts?.[p.mBuffName] ?? 0;
        const v = n * this.dv(p.mDataValue, out) * sign;
        out.value += v;
        out.terms.push({ kind: 'other', value: v, note: `stacks ${p.mBuffName} × ${p.mDataValue}` });
        return;
      }
      case 'ByItemEpicnessCountCalculationPart': {
        const n = this.ctx.epicnessCount?.(p.epicness) ?? 0;
        return this.flat(out, n * (p.Coefficient ?? 0) * sign, `items of epicness ${p.epicness}`);
      }
      case 'CooldownMultiplierCalculationPart': {
        const ah = statValue(this.ctx.sheet, 'abilityHaste', 0);
        return this.flat(out, (100 / (100 + ah)) * sign, 'CD multiplier');
      }
      default:
        out.unsupported.push(p.__type ?? JSON.stringify(p).slice(0, 40));
    }
  }
}

function scaled(t: Term, m: number): Term {
  return { ...t, value: t.value * m, coefficient: t.coefficient !== undefined ? t.coefficient * m : undefined };
}

function merge(out: EvalResult, inner: EvalResult, sign: number) {
  out.value += inner.value * sign;
  for (const t of inner.terms) out.terms.push(sign === 1 ? t : scaled(t, sign));
  out.unsupported.push(...inner.unsupported);
  out.missing.push(...inner.missing);
}

function findCaseInsensitive<T>(obj: Record<string, T>, name: string): T | undefined {
  const low = name.toLowerCase();
  for (const k of Object.keys(obj)) if (k.toLowerCase() === low) return obj[k];
  return undefined;
}

/** Values are anchored at 1 and 18. The Top quest continues the curve to 20 (A61). */
export function interpolate(start: number, end: number, level: number, statProgression: boolean): number {
  const lv = Math.min(Math.max(level, 1), 20);
  if (statProgression) {
    return start + ((end - start) * growth(lv)) / growth(18);
  }
  return start + ((end - start) * (lv - 1)) / 17;
}

/**
 * Level breakpoints. Verified (Fatetaker, Lifebloom Crown):
 * - starting value mLevel1Value; from lvl 2 it grows by mInitialBonusPerLevel per level,
 * - a breakpoint with mBonusPerLevelAtAndAfter changes the per-level growth from that level on (inclusive),
 * - a breakpoint with mAdditionalBonusAtThisLevel adds a one-time amount,
 * - an empty breakpoint (no fields) stops the growth.
 */
export function breakpoints(p: any, level: number): number {
  const bps: any[] = [...(p.mBreakpoints ?? [])].sort((a, b) => a.mLevel - b.mLevel);
  let v = p.mLevel1Value ?? 0;
  let rate = p.mInitialBonusPerLevel ?? 0;
  for (let l = 2; l <= Math.min(level, 20); l++) {
    for (const bp of bps.filter((b) => b.mLevel === l)) {
      const hasRate = bp.mBonusPerLevelAtAndAfter !== undefined;
      const hasAdd = bp.mAdditionalBonusAtThisLevel !== undefined;
      if (hasRate) rate = bp.mBonusPerLevelAtAndAfter;
      else if (!hasAdd) rate = 0;
      if (hasAdd) v += bp.mAdditionalBonusAtThisLevel;
    }
    v += rate;
  }
  return v;
}
