import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario } from '../src/combat/scenario.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import measurements from '../../verification/cases/combat/2026-12-22_varus.json' with { type: 'json' };
import passive from '../../verification/cases/combat/2026-12-23_varus.json' with { type: 'json' };

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion };
const ranks = { Q: 5, W: 5, E: 5, R: 3 };
const target = { hp: 10000, armor: 0, mr: 0 };
const base = { name: 'Varus', champion: 'Varus', level: 18, distance: 400, ranks, target, marginal: false };
function make(items: number[] = [], targets: object[] = [target], level = 18, vengeance = 0) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Varus'), level, ranks, items,
    state: { 'champion:Varus': { vengeance } } }, KITS.Varus, targets, { distance: 400, movement: 'approach' });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (Action | string)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  return s;
}
const hits = (s: Sim, label: string) => s.damages.filter(d => d.label === label);
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-5, x + ' vs ' + y);
const charged = { do: 'Q', charge: 1.25 };

test('Varus: three stacks, charged arrow, rupture, missing health and total cooldown refunds', () => {
  const s = play(make(), 'AA', 'AA', 'AA', 'W', charged);
  const release = s.spans.at(-1)!.start + 1.25;
  const [arrow, blight, active] = s.damages.slice(-3);
  near(arrow.t, release + 400 / 1900);
  near(arrow.raw, 425);
  near(blight.raw, 3 * 450 * 1.7);
  near(active.raw, (10000 - blight.hpAfter) * .17);
  near(s.cooldownUntil.Q, release + 12 * .439);
  near(s.cooldownUntil.W, release + 40 * .439);
  assert.equal(s.manaSpent, 70);
  assert.equal(hits(s, 'Blighted Quiver').length, 3);
});

test('Varus: pierce falloff, tap, partial charge, minimum range charge and timeout', () => {
  const s = play(make([], [target, target]), { do: 'Q', targets: 2 });
  near(s.damages[0].raw, 250);
  near(s.damages[1].raw, 212.5);
  near(play(make(), { do: 'Q', charge: .625, pierced: 7 }).damages[0].raw, 250 * 1.35 * .33);
  const long = runScenario({ ...base, distance: 1595, timeline: [{ do: 'Q' }] }, deps);
  near(long.damages[0].t, 1.25 + 1595 / 1900);
  const timeout = play(make(), 'W', { do: 'Q', charge: 4 });
  assert.equal(timeout.damages.length, 0);
  near(timeout.manaAtEnd!, timeout.startMana - 35 + 4 * timeout.stat('manaRegen'));
  near(timeout.cooldownUntil.W, 44);
});

test('VA1: W uses missing HP after both the arrow and Blight', () => {
  const { hp, beforeQ, arrow, blight, active } = measurements.observations.VA1;
  const s = play(make([], [{ ...target, hp }]), 'AA', 'AA', 'AA', 'W', charged);
  const [last, q, stacks, w] = s.damages.slice(-4);
  assert.equal(Math.round(last.hpAfter), beforeQ);
  near(q.raw, arrow);
  assert.ok(Math.abs(stacks.raw - blight) <= .51);
  assert.equal(Math.round(w.raw), active);
});

test('VA2: both tap and full Q lose a fraction of remaining damage per unit', () => {
  const { tap, full } = measurements.observations.VA2;
  for (const [charge, observed] of [[0, tap], [1.25, full]] as const) {
    const s = play(make([], [target, target, target]), { do: 'Q', charge, targets: 3 });
    const raw = hits(s, 'Piercing Arrow').map(d => d.raw);
    assert.equal(raw.length, 3);
    // Normalize to the measured first hit: actual tap duration is unknown.
    assert.deepEqual(raw.map(d => Math.round(d / raw[0] * observed[0])), observed);
    near(play(make(), { do: 'Q', charge, pierced: 2 }).damages[0].raw, raw[2]);
  }
});

test('Varus: W recast, expiry, overlap and Spellblade', () => {
  assert.equal(hits(play(make([3057]), 'W', 'AA'), 'Sheen: Spellblade').length, 0);
  assert.equal(hits(play(make([3057]), 'Q', 'AA'), 'Sheen: Spellblade').length, 1);
  assert.equal(hits(play(make(), 'W', 'W', 'Q'), 'Empowered arrow').length, 0);
  assert.equal(hits(play(make(), 'W', { wait: 6 }, 'Q'), 'Empowered arrow').length, 0);
  assert.equal(hits(play(make(), charged, { do: 'W', concurrent: true }), 'Empowered arrow').length, 1);
});

test('Varus: Rageblade repeats, expiry and delayed E consumption', () => {
  const s = play(make([3124]), ...Array(10).fill('AA'));
  assert.equal(hits(s, 'Blighted Quiver').length, 12);
  assert.equal(hits(play(make(), 'AA', { wait: 7 }, 'E'), 'Blight').length, 0);
  const e = play(make(), 'AA', { wait: .25 }, 'E', { wait: .21 }, 'AA');
  const [first, second] = hits(e, 'Blight');
  near(first.t, e.spans[1].start + .2419 + .5);
  near(second.t, first.t + .3);
  near(first.raw, 450);
  near(second.raw, 450);
  near(e.cooldownUntil.E, e.spans[1].start + .2419 + 10 * .78);
});

test('Varus: R spreads once, applies delayed marks per target and detonates existing marks', () => {
  const s = play(make([], [target, target]), 'AA', { do: 'R', targets: 2 }, { wait: 4.1 }, { do: 'E', targets: 2 });
  const [a, b] = hits(s, 'Chain of Corruption');
  near(a.t, s.spans[1].start + .2419 + 400 / 1500);
  near(b.t, a.t + 2);
  assert.deepEqual(hits(s, 'Blight').map(d => Math.round(d.raw)), [450, 1350, 1350]);
  assert.equal(s.manaSpent, 190);
  for (const [delay, n] of [[.5, 0], [.8, 1], [1.4, 2], [1.9, 3]]) {
    const sample = play(make(), 'R', { wait: delay + 400 / 1500 - 400 / 1900 }, 'Q');
    near(hits(sample, 'Blight')[0]?.raw ?? 0, n * 450);
  }
});

test('Varus VA3: external AS updates Living Vengeance before Bloodmail amplifies AD', () => {
  const { level, items, runes, observations: { VA3 } } = passive;
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Varus'), level, ranks, items, runes },
    KITS.Varus, [target], { distance: 400, movement: 'approach' });
  installProcs(s);
  const check = (expected: number[]) =>
    assert.deepEqual([Math.round(s.stat('ad')), Number(s.stat('attackSpeed').toFixed(2))], expected);
  check(VA3.baseline);
  s.setState('champion:Varus', 'vengeance', 1);
  check(VA3.unit);
  s.fire({point:'attack', tags:[], effectiveness:1, instance:1, target:s.target});
  check(VA3.flurry);
  s.setState('item:2501', 'missing', 70);
  check(VA3.lowHealth);
  s.runUntil(6.1);
  near(s.stat('ad'), 241.08 * 1.1);
});

test('Varus: Living Vengeance converts bonus AS, expires and upgrades on a takedown', () => {
  const s = make([1042], [target], 1, 1);
  const external = make([1042], [target], 1).sheet.bonus.attackSpeed;
  near(s.stat('ap'), external * 14);
  s.kit.start!(s);
  s.runUntil(2);
  s.fire({point:'takedown', tags:[], effectiveness:1, instance:1, target:s.target});
  near(s.stat('ap'), external * 42);
  s.runUntil(6);
  near(s.stat('ap'), external * 42);
  s.runUntil(7.1);
  near(s.stat('ap'), 0);
});

test('Varus: sustained waits for separate stack sets, pure poke can fire without attacks', () => {
  const r = runScenario({ ...base, priority: KITS.Varus.priority, seconds: 10 }, deps);
  const ruptures = r.damages.filter(d => d.label === 'Blight');
  near(ruptures[0].raw, 1350);
  near(ruptures[1].raw, 1350);
  const poke = runScenario({ ...base, priority: ['W','Q'], seconds: 4 }, deps);
  assert.equal(poke.damages.filter(d => d.label === 'Empowered arrow').length, 1);
});
