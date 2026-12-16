// Combat engine: damage formulas, event timing, cooldowns, mana, attribution, Xerath kit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { computeBuild } from '../src/build.ts';
import { attackTiming } from '../src/stats.ts';
import { effectiveResist, makeTarget, mitigation, resistMultiplier } from '../src/combat/damage.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { runScenario, type Scenario } from '../src/combat/scenario.ts';
import { KITS } from '../src/combat/kits/index.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const xerath = loadChampion('Xerath');
const deps = { data, cards, kits: KITS, loadChampion: (a: string) => loadChampion(a) };
const RANKS = { Q: 5, W: 5, E: 5, R: 3 };

function run(timeline: Action[], opts: { items?: number[]; target?: any; distance?: number; level?: number } = {}) {
  const sim = new Sim(data, cards, { champion: xerath, level: opts.level ?? 18, ranks: RANKS, items: opts.items }, KITS.Xerath, opts.target ?? {}, { distance: opts.distance ?? 1000 });
  runTimeline(sim, timeline);
  return sim;
}
const hits = (sim: Sim, prefix: string) => sim.damages.filter((d) => d.label.startsWith(prefix));

// ---------------------------------------------------------------- damage formulas (combat_formulas §3)

test('resistance multiplier: positive and negative', () => {
  near(resistMultiplier(100), 0.5, '100');
  near(resistMultiplier(0), 1, '0');
  near(resistMultiplier(-20), 2 - 100 / 120, '-20');
});

test('penetration order: wiki example 300 armor -> 122.3', () => {
  // 100 base + 200 bonus, 30 flat reduction, 30% reduction, 45% bonus pen, 10 lethality
  near(effectiveResist({ base: 100, bonus: 200 }, 30, 0.3, { flat: 10, percent: 0, bonusPercent: 0.45 }), 122.3, 'armor', 1e-9);
});

test('flat penetration does not go below 0; flat reduction does', () => {
  near(effectiveResist({ base: 20, bonus: 0 }, 0, 0, { flat: 30, percent: 0, bonusPercent: 0 }), 0, 'pen');
  near(effectiveResist({ base: 18, bonus: 0 }, 30, 0.5, { flat: 10, percent: 0.5, bonusPercent: 0 }), -12, 'reduction');
});

test('true damage ignores resistances', () => {
  const t = makeTarget({ armor: 200, mr: 200 });
  const none = { flat: 0, percent: 0, bonusPercent: 0 };
  near(mitigation('true', t, { armor: none, magic: none }), 1, 'true');
  near(mitigation('magic', t, { armor: none, magic: none }), 1 / 3, 'magic');
});

test('percent penetration from several items multiplies: Void Staff 40% + Cryptbloom 30% = 58%', () => {
  const r = computeBuild(data, cards, { champion: xerath, level: 18, items: [3135, 3137] });
  near(r.stats.magicPenPercent.total, 1 - 0.6 * 0.7, 'magicPenPercent');
});

// ---------------------------------------------------------------- Xerath kit timing

test('E lands after cast time + distance / missile speed', () => {
  const sim = run([{ do: 'E' }], { distance: 1000 });
  const [e] = hits(sim, 'E ');
  near(e.t, 0.25 + 1000 / 1400, 'E hit time');
  near(e.raw, sim.calc('E', 'TooltipTotalDamage'), 'E damage');
});

test('W blasts DamageDelay after the cast; the center deals ×1.667', () => {
  const sim = run([{ do: 'W' }, { wait: 5 }, { do: 'W', center: true }]);
  const [w1, w2] = hits(sim, 'W ');
  near(w1.t, 0.25 + 0.5, 'W hit time');
  near(w2.raw / w1.raw, 1.667, 'sweet spot', 1e-9);
});

test('Q: charge + 0.5 s release; cooldown starts on release and the next Q waits for it', () => {
  const sim = run([{ do: 'Q', charge: 1 }, { do: 'Q', charge: 0 }], { distance: 700 });
  const [q1, q2] = hits(sim, 'Q ');
  const release = 0.005 + 1;
  near(q1.t, release + 0.5, 'Q1 hit');
  const cd = (5 * 100) / (100 + sim.haste('Q')); // rank 5: 5 s
  near(q2.t, release + cd + 0.005 + 0.5, 'Q2 waits for the cooldown');
  assert.ok(sim.log.some((l) => l.text.includes('waits')), 'the wait is logged');
});

test('R: shots every CDPerShot, each previous hit adds RampDamageCalc', () => {
  const sim = run([{ do: 'R' }], { target: { hp: 1e6 } });
  const shots = hits(sim, 'R shot');
  assert.equal(shots.length, 6); // rank 3
  shots.forEach((s, i) => near(s.t, 0.5 + i * 0.6 + 0.6, `shot ${i + 1} time`));
  const base = sim.calc('R', 'TooltipTotalDamage');
  const ramp = sim.calc('R', 'RampDamageCalc');
  shots.forEach((s, i) => near(s.raw, base + i * ramp, `shot ${i + 1} damage`));
});

test('the fight ends when the primary target dies (UI_PLAN D3): later actions are not used, nothing else lands', () => {
  const e = hits(run([{ do: 'E' }], { target: { hp: 1e6 } }), 'E')[0].final;
  // E kills during the wait: Q never starts, nothing is dealt after the kill
  const sim = run([{ do: 'E' }, { wait: 2 }, { do: 'Q' }], { target: { hp: e * 0.9 } });
  assert.equal(sim.damages.length, 1);
  near(sim.endedAt!, sim.damages[0].t, 'ends at the killing hit');
  assert.ok(!sim.log.some((l) => l.kind === 'action' && l.text.startsWith('Q')), 'Q not used');
  assert.ok(sim.log.some((l) => l.text === 'target dead: 1 action(s) not used'));
  // a dead secondary target takes no more damage; the fight goes on against the primary one
  const w = hits(run([{ do: 'W' }], { target: { hp: 1e6 } }), 'W')[0].final;
  const two = new Sim(data, cards, { champion: xerath, level: 18, ranks: RANKS }, KITS.Xerath, [{ hp: 1e6 }, { hp: w * 0.5 }], { distance: 1000 });
  runTimeline(two, [{ do: 'W', targets: 2 }, { do: 'W', targets: 2 }]);
  assert.equal(two.damages.filter((d) => d.target === 1).length, 1, 'one hit on the secondary target, then it is dead');
  assert.equal(two.damages.filter((d) => d.target === 0).length, 2);
  assert.equal(two.endedAt, null);
});

test('mana: costs are paid, a missing mana pool is reported', () => {
  const sim = run([{ do: 'E' }, { do: 'W' }, { do: 'Q' }, { do: 'R' }], { level: 1 }); // ranks 5/5/5/3, 400 mana
  assert.equal(sim.manaSpent, 80 + 120 + 120 + 100);
  assert.ok(sim.warnings.some((w) => w.includes('not enough mana')));
});

test('basic attack: windup + missile travel, physical damage with armor', () => {
  const sim = run([{ do: 'AA' }], { distance: 500, target: { armor: 100 } });
  const [aa] = sim.damages;
  const tm = attackTiming(xerath, sim.stat('attackSpeed'));
  near(aa.t, tm.windupTime + 500 / 2000, 'AA hit time');
  near(aa.final, sim.stat('ad') * 0.5, 'AA damage vs 100 armor');
});

test('out of range is reported (no movement)', () => {
  const sim = run([{ do: 'E' }], { distance: 1500 });
  assert.ok(sim.warnings.some((w) => w.includes('out of range')));
});

// ---------------------------------------------------------------- scenario and attribution

test('scenario: sources sum to the total; marginal value of items', () => {
  const sc: Scenario = {
    name: 'test', champion: 'Xerath', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: [3020, 3089], runes: [5008],
    target: { hp: 3000, mr: 50 }, distance: 1000, timeline: [{ do: 'E' }, { do: 'W' }, { do: 'Q' }, { do: 'R' }], marginal: true,
  };
  const r = runScenario(sc, deps);
  near(r.bySource.reduce((s, b) => s + b.damage, 0), r.totalDamage, 'sum of sources', 1e-6);
  const rab = r.marginal!.find((m) => m.key === 'item:3089')!;
  assert.ok(rab.delta > 0, 'Rabadon adds damage');
  near(rab.without + rab.delta, r.totalDamage, 'without + delta = total');
  assert.equal(r.killedAt, null);
});

test('scenario: a sustained fight measures items in DPS lost, each run over its own length', () => {
  const sc: Scenario = {
    name: 'test', champion: 'Xerath', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: [3020, 3089], runes: [5008],
    target: { hp: 3000, mr: 50 }, distance: 1000, priority: ['R', 'E', 'W', 'Q'], seconds: 30, marginal: true,
  };
  const r = runScenario(sc, deps);
  const rab = r.marginal!.find((m) => m.key === 'item:3089')!;
  assert.equal(rab.metric, 'dps');
  near(rab.without + rab.delta, r.dps, 'without + delta = DPS');
  near(rab.share, rab.delta / r.dps, 'share of DPS');
  assert.ok(rab.share > 0.05, `Rabadon: ${(rab.share * 100).toFixed(1)}% of DPS`);
});

test('scenario: action spans show the wait for a cooldown and the busy time', () => {
  const r = runScenario({
    name: 'test', champion: 'Xerath', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, target: { hp: 1e6 }, distance: 700,
    timeline: [{ do: 'Q' }, { do: 'Q' }],
  }, deps);
  const [q1, q2] = r.spans;
  assert.equal(q1.row, 'Q');
  near(q1.busyEnd - q1.start, 0.5 + (q1.casts.at(-1)!.t - q1.start), 'busy until the beam lands');
  assert.equal(q2.waited, 'cooldown');
  near(q2.free, q1.busyEnd, 'free when the first Q ends');
  assert.ok(q2.start > q2.free + 1, `waits ${q2.start - q2.free} s`);
});

test('scenario: a burst ends with the last damage, burns included', () => {
  const r = runScenario({
    name: 'test', champion: 'Xerath', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: [2503], target: { hp: 1e6 }, distance: 700,
    timeline: [{ do: 'Q' }],
  }, deps);
  const lastAction = Math.max(...r.spans.map((s) => s.busyEnd));
  assert.ok(r.damages.at(-1)!.t > lastAction + 1, 'the Blackfire burn ticks after the last action');
  near(r.duration, r.damages.at(-1)!.t - r.spans[0].start, 'duration to the last tick');
});

test('scenario with several targets: damage per target, the report names them', async () => {
  const { scenarioMarkdown } = await import('../src/combat/report.ts');
  const sc: Scenario = { name: 'two', champion: 'Xerath', level: 18, ranks: RANKS, targets: [{ hp: 2000 }, { hp: 2000, name: 'B' }], timeline: [{ do: 'W', targets: 2 }, { do: 'E' }] };
  const r = runScenario(sc, deps);
  assert.equal(r.targets.length, 2);
  near(r.targets[0].damage + r.targets[1].damage, r.totalDamage, 'per target sums to the total', 1e-6);
  assert.ok(r.targets[0].damage > r.targets[1].damage, 'E only on the primary target');
  const md = scenarioMarkdown(sc, r, { items: [], runes: [] });
  assert.ok(md.includes('| B |') && md.includes('→ B'));
});
