// Tooltip generator: template from lol.stringtable (@Name@ placeholders) + values from data.
// Used for quality control: a tooltip assembled from our data must look like the in-game tooltip.

import { Evaluator, type EvalContext, type EvalResult } from './formula.ts';

export interface Placeholder {
  token: string;      // full text between @...@
  name: string;       // value name
  source: 'calc' | 'dataValue' | 'effect' | 'spell' | 'stat' | 'ui' | 'missing';
  value?: number;
  text: string;       // as inserted into the text
  calc?: EvalResult;
}

export interface Rendered {
  text: string;
  placeholders: Placeholder[];
  problems: string[];
}

/** Extra values outside DataValues/calculations: e.g. ability Cooldown/Cost or item stats. */
export type Extra = Record<string, number | undefined>;

/** "Interface" values (hotkey, level etc.) — not game numbers. */
const UI_VARS = new Set([
  'hotkey', 'level', 'spelltags', 'spellmodifierdescriptionappend', 'spellmodifierpickdescriptionappend',
  'itemactiveness', 'extendedstats', 'sellbackmodifier', 'sourcename', 'extendedkeybind', 'abilityresourcename',
]);

const TOKEN_RE = /@([^@\s<>]{1,80})@/g;

export function renderTemplate(
  template: string,
  ctx: EvalContext,
  extra: Extra = {},
  displayHints: Record<string, { percent?: boolean; precision?: number }> = {},
): Rendered {
  const ev = new Evaluator(ctx);
  const placeholders: Placeholder[] = [];
  const problems: string[] = [];

  const body = template.replace(TOKEN_RE, (_m, token: string) => {
    // grammar: Name[.precision | .X:Y][*multiplier]
    const [left, multStr] = token.split('*');
    const mult = multStr !== undefined ? Number(multStr) : 1;
    const [name, precStr] = left.split('.');
    const precision = precStr !== undefined && /^-?\d+$/.test(precStr) ? Number(precStr) : undefined;
    const low = name.toLowerCase();

    // @XMeleeRangedSplit@ = value of formula X shown as "melee / ranged"
    if (low.endsWith('meleerangedsplit') && low !== 'meleerangedsplit') {
      const base = name.slice(0, -'MeleeRangedSplit'.length);
      const cn = Object.keys(ctx.calculations).find((k) => k.toLowerCase() === base.toLowerCase());
      if (cn) {
        const c = ctx.calculations[cn];
        const pct = !!c.mDisplayAsPercent;
        const show = (ranged: boolean) => {
          const v = new Evaluator({ ...ctx, sheet: { ...ctx.sheet, ranged } }).calc(cn).value * (pct ? 100 : 1);
          return formatNumber(v, c.mPrecision, true) + (pct ? '%' : '');
        };
        const t = `${show(false)} melee / ${show(true)} ranged`;
        placeholders.push({ token, name, source: 'calc', text: t });
        return t;
      }
      // or a value pair: XMelee / XRanged or X / RangedX
      const pair = meleeRangedPair(ctx, base);
      if (pair) {
        const pct = pair.every((v) => Math.abs(v) < 1); // heuristic: fractions are shown as %
        const f = (v: number) => (pct ? formatNumber(v * 100, undefined, false) + '%' : formatNumber(v, undefined, false));
        const t = `${f(pair[0])} melee / ${f(pair[1])} ranged`;
        placeholders.push({ token, name, source: 'dataValue', text: t });
        return t;
      }
    }
    if (UI_VARS.has(low) || low === 'meleerangedsplit') {
      placeholders.push({ token, name, source: 'ui', text: '' });
      return low === 'level' ? String(ctx.rank ?? '') : '';
    }

    let value: number | undefined;
    let source: Placeholder['source'] = 'missing';
    let calc: EvalResult | undefined;
    let percent = false;
    let calcPrecision: number | undefined;

    const calcName = Object.keys(ctx.calculations).find((k) => k.toLowerCase() === low);
    const dvName = Object.keys(ctx.dataValues).find((k) => k.toLowerCase() === low);
    const extraName = Object.keys(extra).find((k) => k.toLowerCase() === low && extra[k] !== undefined);
    const eff = /^effect(\d+)amount(nl)?$/.exec(low);

    if (calcName) {
      calc = ev.calc(calcName);
      value = calc.value;
      source = 'calc';
      const c = ctx.calculations[calcName];
      percent = !!c.mDisplayAsPercent || !!displayHints[calcName]?.percent;
      calcPrecision = c.mPrecision ?? displayHints[calcName]?.precision;
      if (calc.unsupported.length) problems.push(`${name}: unsupported ${[...new Set(calc.unsupported)].join(', ')}`);
      if (calc.missing.length) problems.push(`${name}: missing values ${[...new Set(calc.missing)].join(', ')}`);
    } else if (dvName) {
      const v = ctx.dataValues[dvName];
      value = Array.isArray(v) ? v[ctx.rank ?? 1] : v;
      source = 'dataValue';
    } else if (extraName) {
      value = extra[extraName];
      source = low.startsWith('flat') || low.startsWith('percent') ? 'stat' : 'spell';
    } else if (meleeRangedPair(ctx, name)) {
      // @BonusAS@ with data BonusASMelee / BonusASRanged -> value for the champion type
      const pair = meleeRangedPair(ctx, name)!;
      value = ctx.sheet.ranged ? pair[1] : pair[0];
      source = 'dataValue';
    } else if (eff) {
      const arr = ctx.effectAmount?.[Number(eff[1]) - 1] ?? [];
      value = arr[(ctx.rank ?? 1) + (eff[2] ? 1 : 0)];
      source = 'effect';
    }

    if (value === undefined || Number.isNaN(value)) {
      problems.push(`missing: @${token}@`);
      placeholders.push({ token, name, source: 'missing', text: `⟨?${name}⟩` });
      return `⟨?${name}⟩`;
    }
    let shown = value * mult;
    let suffix = '';
    if (percent && multStr === undefined) {
      shown *= 100;
      suffix = '%';
    }
    const text = formatNumber(shown, precision ?? calcPrecision, source === 'calc') + suffix;
    placeholders.push({ token, name, source, value, text, calc });
    return text;
  });

  return { text: stripMarkup(body), placeholders, problems };
}

function dvValue(ctx: EvalContext, name: string): number | undefined {
  const k = Object.keys(ctx.dataValues).find((x) => x.toLowerCase() === name.toLowerCase());
  if (!k) return undefined;
  const v = ctx.dataValues[k];
  return Array.isArray(v) ? v[ctx.rank ?? 1] : v;
}

/** Value pair [melee, ranged] by the naming convention in the files: XMelee/XRanged or X/RangedX. */
function meleeRangedPair(ctx: EvalContext, base: string): [number, number] | undefined {
  const m = dvValue(ctx, base + 'Melee') ?? dvValue(ctx, base);
  const r = dvValue(ctx, base + 'Ranged') ?? dvValue(ctx, 'Ranged' + base);
  if (m === undefined || r === undefined) return undefined;
  if (dvValue(ctx, base + 'Melee') === undefined && dvValue(ctx, 'Ranged' + base) === undefined && dvValue(ctx, base + 'Ranged') === undefined) return undefined;
  return [m, r];
}

/** Numbers as in game: formulas rounded (by default to integers for values >= 10), raw values to 2 decimals. */
export function formatNumber(v: number, precision: number | undefined, isCalc: boolean): string {
  let p = precision;
  if (p === undefined || p < 0) p = isCalc && Math.abs(v) >= 10 ? 0 : 2;
  const r = Number(v.toFixed(p));
  return String(r);
}

export function stripMarkup(s: string): string {
  return s
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/%i:[A-Za-z0-9_]+%/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li>/gi, '\n• ')
    .replace(/<\/(section|li|mainText|titleLeft|subtitleLeft)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
