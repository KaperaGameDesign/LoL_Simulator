import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../../verification/cases/combat/2026-12-12_jinx_a63_m1.json' with { type: 'json' };
import rockets from '../../verification/cases/combat/2026-12-12_jinx_j4_m2_j7.json' with { type: 'json' };
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline } from '../src/combat/sim.ts';

const { observations: { A63, M1 }, reconstruction: setup } = session;
const { observations: { J4, M2, J7 } } = rockets;
const data = loadGameData(), cards = loadEffectCards(), champion = loadChampion(session.champion);

test('PBE J4: one Get Excited stack multiplies the penalized rocket AS', () => {
  for (const excited of [0, 1]) {
    const sim = new Sim(data, cards, { champion, level: J4.level, items: J4.items, ranks: { Q: 1 },
      state: { 'champion:Jinx': { rockets: true, excited } } }, KITS.Jinx, {}, {});
    assert.equal(Number(sim.stat('attackSpeed').toFixed(3)), excited ? J4.afterTowerAS : J4.rocketAS);
  }
});

test('PBE M2: full Flashes retain fractional Energized charge, cap at 100 and leave walking at zero', () => {
  const sim = new Sim(data, cards, { champion, level: 1, runes: [8021], summoners: [4],
    state: { 'rune:8021': { charged: false } } }, KITS.Jinx, {}, { movement: 'stand', distance: 3000 });
  installProcs(sim);
  sim.fire({ point: 'start', tags: [], instance: 0, effectiveness: 1 });
  sim.charge.stacks = M2.fullFlashStacks[0];
  for (const expected of [...M2.fullFlashStacks.slice(1), 100]) {
    sim.useActive('summoner:4');
    sim.runUntil(sim.now);
    assert.equal(sim.motion.report.energy.at(-1)?.stacks, expected);
    sim.runUntil(sim.now + 310);
  }
  assert.equal(sim.motion.report.walked, 0);
  assert.equal(sim.distance, 1000);
});

test('PBE J7: Jinx rockets with Runaan overlap without striking the same target twice per bolt', () => {
  function shot(count: number, rocketOverlap?: string, crit = false) {
    const sim = new Sim(data, cards, { champion, level: J7.level, ranks: J7.ranks, items: J7.items,
      runes: rockets.reconstruction.shards }, KITS.Jinx, Array.from({ length: count }, () => ({ hp: 10000 })),
      { assumeNearby: false, movement: 'stand', distance: 500, crit: crit ? 'always' : 'never' });
    installProcs(sim);
    runTimeline(sim, [{ do: 'Q' }, { do: 'AA', targets: count, rocketOverlap }]);
    // Keep individual damage popups separate from the dummy's rounded aggregate crit.
    return sim.targets.map(t => crit ? Math.round(t.damageTaken) : sim.damages
      .filter(d => d.target === t.id).reduce((total, d) => total + Math.floor(d.final), 0));
  }
  assert.deepEqual(shot(1), J7.solo);
  assert.deepEqual(shot(2), J7.pair);
  assert.deepEqual(shot(2, undefined, true), J7.pairCrit);
  for (const [observed, mode] of [[J7.three, undefined], [J7.four, 'edge']] as const) {
    const [main, ...others] = shot(Object.keys(observed).length, mode);
    const [primary, ...rest] = Object.values(observed);
    const sum = (parts: number[]) => parts.reduce((a, b) => a + b, 0);
    assert.equal(main, sum(primary));
    assert.deepEqual(others.sort(), rest.map(sum).sort());
  }
  const packed = shot(3, 'packed');
  assert.deepEqual(packed, [184, 184, 184]);
});

function make(items: number[], runes: number[], distance: number, crit = false) {
  const sim = new Sim(data, cards, {
    champion, level: setup.level, ranks: setup.ranks, items, runes: [...runes, ...setup.shards], summoners: [4],
  }, KITS.Jinx, setup.target, { movement: 'stand', distance, crit: crit ? 'always' : 'never' });
  installProcs(sim);
  return sim;
}

test('PBE A63: stationary Fleet and Statikk share the attack cycle, including the first attack after charging', () => {
  const sim = make(A63.items, A63.runes, 500);
  sim.hp = A63.hp[1][0];
  runTimeline(sim, Array.from({ length: A63.attacks }, () => ({ do: 'AA' })));
  const attacks = sim.damages.filter(d => d.key === 'champion:Jinx:AA');
  const bolts = sim.damages.filter(d => d.key === 'item:3087');
  const heals = sim.heals.filter(h => h.key === 'rune:8021');
  assert.equal(attacks.length, A63.attacks);
  assert.deepEqual(bolts.map(d => d.activation + 1), A63.procs);
  assert.deepEqual(heals.map(h => h.activation + 1), A63.procs);
  assert.deepEqual(sim.buffs.filter(b => b.source === 'rune:8021').map(b => b.start), bolts.map(d => d.t));
  for (const [n, expected] of Object.entries(A63.energizedAfter)) {
    const t = attacks[Number(n) - 1].t;
    assert.equal(sim.motion.report.energy.findLast(e => e.t <= t)?.stacks, expected, 'AA ' + n);
  }
  // HUD HP deltas can differ by one point between attacks due to rounding and regeneration.
  const hpDeltas = [...Object.values(A63.hp).map(([before, after]) => after - before), A63.healOn17];
  assert.equal(sim.statSamples[0].stats.moveSpeed, A63.moveSpeed[0]);
  for (const [i, bolt] of bolts.entries()) {
    assert.equal(Math.floor(bolt.final), A63.magic);
    assert.equal(Math.floor(attacks[bolt.activation].final), A63.physical);
    assert.ok(Math.abs(heals[i].effective - hpDeltas[i]) < 1);
    assert.equal(Math.round(sim.statSamples.findLast(s => s.t <= bolt.t)!.stats.moveSpeed), A63.moveSpeed[1]);
  }
});

test('PBE M1: C44 follows distance at impact for Jinx rockets, in both directions', () => {
  function shot(distance: number, move: 'in' | 'out' | 'stay', fleet = false, crit = false) {
    const sim = make(M1.items, fleet ? [8021] : [], distance, crit);
    // The rotation editor only supports Flash toward a target. Inject an outward blink in flight.
    if (move === 'out') sim.at(0.30, () => sim.motion.relocate(sim.now, setup.far, 'blink'));
    runTimeline(sim, [{ do: 'Q' }, { do: 'AA' }, ...(move === 'in' ? [{ do: 'active', summoner: 4 }] : [])]);
    const hit = sim.damages.find(d => d.key === 'champion:Jinx:AA')!;
    assert.equal(hit.launchDistance, distance);
    assert.equal(hit.distance, move === 'in' ? setup.near : move === 'out' ? setup.far : distance);
    if (fleet) assert.equal(Math.round(sim.heals.find(h => h.key === 'rune:8021')!.final), M1.fleetHeal);
    return Math.round(hit.final);
  }
  assert.equal(shot(setup.far, 'stay', true), M1.farWithFleet);
  assert.equal(shot(setup.far, 'stay'), M1.farWithoutFleet);
  assert.equal(shot(setup.far, 'in'), M1.flashIn);
  assert.equal(shot(setup.near, 'stay'), M1.stationaryAfterFlash);
  assert.equal(shot(setup.near, 'out'), M1.flashOut);
  assert.equal(shot(setup.near, 'out', false, true), M1.flashOutCrit);
});
