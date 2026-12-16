// Readable description of a formula result: "80 + 40% AP + 60% bonus AD". Used in reports and (later) in the UI.

import type { EvalResult, Term } from './formula.ts';

const STAT_LABEL: Record<string, string> = {
  ap: 'AP', ad: 'AD', armor: 'armor', mr: 'MR', hp: 'HP', mana: 'mana', attackSpeed: 'AS',
  critChance: 'crit chance', critDamage: 'crit damage', moveSpeed: 'MS', abilityHaste: 'AH',
  lethality: 'lethality', attackRange: 'attack range', currentHp: 'current HP', missingHp: 'missing HP',
};

export function fmt(v: number, digits = 2): string {
  return String(Number(v.toFixed(digits)));
}

export function termText(t: Term): string {
  if (t.kind === 'stat') {
    const pre = t.formula === 'bonus' ? 'bonus ' : t.formula === 'base' ? 'base ' : '';
    return `${fmt((t.coefficient ?? 0) * 100, 2)}% ${pre}${STAT_LABEL[t.stat ?? ''] ?? t.stat}`;
  }
  if (t.note && t.kind === 'other') return `${fmt(t.value)} (${t.note})`;
  return fmt(t.value);
}

/** "80 + 40% AP" — flat parts summed, scalings listed separately. */
export function describe(r: EvalResult): string {
  const flat = r.terms.filter((t) => t.kind === 'flat').reduce((a, t) => a + t.value, 0);
  const rest = r.terms.filter((t) => t.kind !== 'flat');
  const parts: string[] = [];
  if (flat !== 0 || rest.length === 0) parts.push(fmt(flat));
  for (const t of rest) parts.push(termText(t));
  return parts.join(' + ');
}

// ------------------------------------------------------------------ symbolic formula text

const FORMULA_PREFIX = ['', 'base ', 'bonus '];

function pct(x: number) {
  return `${fmt(x * 100, 2)}%`;
}

/**
 * Formula as text, without evaluating: "BaseDamage + QAPRatio × AP", "16% × (1 + 312.5% bonus AS) × bonus AD".
 * statName: stat number -> name (from meta.statEnum).
 */
export function formulaText(c: any, statName: (i: number) => string, calcs: Record<string, any> = {}, depth = 0): string {
  if (!c || depth > 8) return '?';
  const st = (p: any) => `${FORMULA_PREFIX[p.mStatFormula ?? 0]}${STAT_LABEL[statName(p.mStat ?? 0)] ?? statName(p.mStat ?? 0)}`;
  const sub = (p: any) => formulaText(p, statName, calcs, depth + 1);
  switch (c.__type) {
    case 'GameCalculation': {
      let s = (c.mFormulaParts ?? []).map(sub).join(' + ') || '0';
      if (c.mMultiplier) s = `(${s}) × ${sub(c.mMultiplier)}`;
      if (c.mRangedMultiplier) s += `  [ranged × ${sub(c.mRangedMultiplier)}]`;
      return s;
    }
    case 'GameCalculationModified':
      return `${c.mModifiedGameCalculation} × ${sub(c.mMultiplier)}`;
    case 'GameCalculationConditional':
      return `(condition ? ${c.mConditionalGameCalculation} : ${c.mDefaultGameCalculation})`;
    case 'NumberCalculationPart':
      return fmt(c.mNumber ?? 0, 4);
    case 'NamedDataValueCalculationPart':
      return c.mDataValue;
    case 'EffectValueCalculationPart':
      return `Effect${c.mEffectIndex}Amount`;
    case 'StatByCoefficientCalculationPart':
      return `${pct(c.mCoefficient ?? 0)} ${st(c)}`;
    case 'StatByNamedDataValueCalculationPart':
      return `${c.mDataValue} × ${st(c)}`;
    case 'StatBySubPartCalculationPart':
      return `(${sub(c.mSubpart)}) × ${st(c)}`;
    case 'AbilityResourceByCoefficientCalculationPart':
      return `${pct(c.mCoefficient ?? 0)} ${FORMULA_PREFIX[c.mStatFormula ?? 0]}mana`;
    case 'SumOfSubPartsCalculationPart':
      return `(${(c.mSubparts ?? []).map(sub).join(' + ')})`;
    case 'ProductOfSubPartsCalculationPart':
      return `${sub(c.mPart1)} × ${sub(c.mPart2)}`;
    case 'ByCharLevelInterpolationCalculationPart':
      return `${fmt(c.mStartValue ?? 0)}→${fmt(c.mEndValue ?? 0)} (lvl 1–18${c.mScaleByStatProgressionMultiplier ? ', stat growth curve' : ''})`;
    case 'ByCharLevelInterpolationNamedPart':
      return `${c.StartDataValue}→${c.EndDataValue} (lvl 1–18)`;
    case 'ByCharLevelBreakpointsCalculationPart': {
      const bps = (c.mBreakpoints ?? []).map((b: any) =>
        b.mBonusPerLevelAtAndAfter !== undefined ? `from ${b.mLevel}: +${fmt(b.mBonusPerLevelAtAndAfter, 4)}/lvl`
          : b.mAdditionalBonusAtThisLevel !== undefined ? `lvl ${b.mLevel}: +${fmt(b.mAdditionalBonusAtThisLevel, 4)}`
            : `from ${b.mLevel}: stop`);
      const init = c.mInitialBonusPerLevel ? `, +${fmt(c.mInitialBonusPerLevel, 4)}/lvl` : '';
      return `[${fmt(c.mLevel1Value ?? 0, 4)}${init}; ${bps.join('; ')}]`;
    }
    case 'ByCharLevelFormulaCalculationPart': {
      const v = (c.values ?? []).slice(1, 19);
      return `per-level table (${fmt(v[0] ?? 0)}…${fmt(v[v.length - 1] ?? 0)})`;
    }
    case 'ClampSubPartsCalculationPart':
      return `clamp(${(c.mSubparts ?? []).map(sub).join(' + ')})`;
    case 'CalculationReferencePart':
      return c.mSpellCalculationKey;
    case 'BuffCounterByCoefficientCalculationPart':
      return `${fmt(c.mCoefficient ?? 0, 4)} × stacks(${c.mBuffName})`;
    case 'BuffCounterByNamedDataValueCalculationPart':
      return `${c.mDataValue} × stacks(${c.mBuffName})`;
    case 'CooldownMultiplierCalculationPart':
      return 'CD multiplier (AH)';
    default:
      return `⟨${c.__type}⟩`;
  }
}
