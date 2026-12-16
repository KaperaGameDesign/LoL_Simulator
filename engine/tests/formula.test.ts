// Evaluator unit tests — behaviour of the individual formula part types.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakpoints, interpolate, Evaluator } from '../src/formula.ts';
import { growth, neutralSheet } from '../src/stats.ts';

test('stat growth curve', () => {
  assert.equal(growth(1), 0);
  assert.equal(Number(growth(7).toFixed(4)), 4.845);
  assert.equal(Number(growth(18).toFixed(4)), 17);
});

test('linear interpolation lvl 1–18', () => {
  assert.equal(interpolate(15, 45, 1, false), 15);
  assert.equal(interpolate(15, 45, 18, false), 45);
  assert.equal(Number(interpolate(15, 45, 7, false).toFixed(3)), 25.588);
});

test('Top quest extends both growth curves unless a breakpoint stops them', () => {
  const p = { mLevel1Value: 1, mInitialBonusPerLevel: 1 };
  assert.equal(breakpoints(p, 20), 20);
  assert.equal(breakpoints({ ...p, mBreakpoints: [{ mLevel: 19 }] }, 20), 18);
  assert.equal(interpolate(0, 17, 20, true), growth(20));
});

test('level breakpoints: growth from a breakpoint, empty breakpoint stops it', () => {
  const p = { mLevel1Value: 0.2, mBreakpoints: [{ mLevel: 9, mBonusPerLevelAtAndAfter: 0.0417 }, { mLevel: 15 }] };
  assert.equal(breakpoints(p, 8), 0.2);
  assert.equal(Number(breakpoints(p, 9).toFixed(4)), 0.2417);
  assert.equal(Number(breakpoints(p, 14).toFixed(4)), 0.4502);
  assert.equal(Number(breakpoints(p, 18).toFixed(4)), 0.4502);
});

test('level breakpoints: one-time jumps', () => {
  const p = { mLevel1Value: 1, mBreakpoints: [9, 12, 15].map((l) => ({ mLevel: l, mAdditionalBonusAtThisLevel: 1 })) };
  assert.deepEqual([1, 9, 11, 12, 15, 18].map((l) => breakpoints(p, l)), [1, 2, 2, 3, 4, 4]);
});

test('clamp accepts null bounds in PBE data and keeps explicit zero bounds', () => {
  function clamp(value: number, mFloor: number | null, mCeiling: number | null) {
    return new Evaluator({
      sheet: neutralSheet(1, true), dataValues: {}, statName: String,
      calculations: { Value: { __type: 'GameCalculation', mFormulaParts: [
        { __type: 'ClampSubPartsCalculationPart', mFloor, mCeiling,
          mSubparts: [{ __type: 'NumberCalculationPart', mNumber: value }] },
      ] } },
    }).calc('Value').value;
  }
  assert.equal(clamp(0.3, 0.6, null), 0.6);
  assert.equal(clamp(1.2, 0.6, null), 1.2);
  assert.equal(clamp(5, null, 0), 0);
  assert.equal(clamp(-4, 0, null), 0);
});

test('ranged multiplier and result terms', () => {
  const sheet = neutralSheet(1, true);
  sheet.bonus.ap = 100;
  const ev = new Evaluator({
    sheet,
    dataValues: { Base: 40 },
    calculations: {
      Dmg: {
        __type: 'GameCalculation',
        mFormulaParts: [
          { __type: 'NamedDataValueCalculationPart', mDataValue: 'Base' },
          { __type: 'StatByCoefficientCalculationPart', mStat: 0, mCoefficient: 0.5 },
        ],
        mRangedMultiplier: { __type: 'NumberCalculationPart', mNumber: 0.5 },
      },
    },
    statName: (i) => (i === 0 ? 'ap' : `stat${i}`),
  });
  const r = ev.calc('Dmg');
  assert.equal(r.value, 45); // (40 + 0.5 × 100) × 0.5
  assert.equal(r.terms.find((t) => t.kind === 'stat')?.coefficient, 0.25);
});

test('attack speed: total AS multiplier and 3.003 cap', async () => {
  const { total } = await import('../src/stats.ts');
  const jinx = { level: 1, ranged: true, base: { attackSpeed: 0.625 }, bonus: { attackSpeed: 0.3 }, attackSpeedRatio: 0.625 };
  assert.ok(Math.abs(total(jinx, 'attackSpeed') - 0.8125) < 1e-9);
  assert.ok(Math.abs(total({ ...jinx, attackSpeedMultiplier: 1.25 }, 'attackSpeed') - 1.015625) < 1e-9);
  assert.equal(total({ ...jinx, bonus: { attackSpeed: 10 } }, 'attackSpeed'), 3.003);
  assert.ok(total({ ...jinx, bonus: { attackSpeed: 10 }, attackSpeedCap: 90 }, 'attackSpeed') > 6);
});
