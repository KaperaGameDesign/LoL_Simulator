import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData, loadBurstPresets } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario, type Scenario } from '../src/combat/scenario.ts';
import { Sim, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { survival } from '../src/combat/survival.ts';

const deps = { loadChampion, loadBurst: loadBurstPresets, cards: loadEffectCards(), data: loadGameData(), kits: KITS };
function run(champion: string, moves: (string | Action)[], opts: Partial<Scenario> = {}) {
  const timeline = moves.map(x => typeof x === 'string' ? { do: x } : x);
  return runScenario({ name: 'movement', champion, level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 },
    target: { hp: 50000 }, timeline, ...opts }, deps);
}
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-5, `${a} vs ${b}`);
}

test('default start uses each champion’s AA range, excluding a one-shot RFC bonus', () => {
  assert.equal(run('Jinx', ['AA'], { items: [3094] }).movement.initial, 525);
  assert.equal(run('Katarina', ['AA']).movement.initial, 125);
  assert.equal(run('Xerath', ['AA'], { distance: 0 }).movement.initial, 0);
});

test('cast from range, then walk only after cast lock, including walking time in DPS', () => {
  const r = run('Xerath', ['E', 'AA'], { distance: 900 });
  near(r.spans[0].start, 0);
  near(r.spans[1].start, 0.25 + 375 / 340);
  assert.equal(r.spans[1].waited, 'range');
  near(r.movement.distance, 525);
  near(r.movement.walked, 375);
  near(r.duration, r.damages.at(-1)!.t);
});

test('kiting begins after windup + delay, preserves radius and never penalizes the AA timer', () => {
  const kite = (reactionMs: number) => run('Xerath', ['AA', 'AA'], { items: [3094], movement: 'kite', reactionMs });
  const a = kite(0), b = kite(150), c = kite(2000);
  for (const r of [a, b, c]) {
    near(r.spans[1].start, a.spans[1].start);
    near(r.movement.distance, 525);
    near(r.duration, a.duration);
  }
  assert.equal(c.movement.walked, 0);
  for (const r of [a, b]) {
    const m = r.movement;
    const start = r.spans[0].busyEnd + m.reactionMs / 1000;
    near(m.segments[0].start, start);
    const units = (r.spans[1].start - start) * r.statSamples[0].stats.moveSpeed;
    const sample = m.energy.filter(p => p.t <= r.spans[1].start).at(-1)!;
    assert.equal(sample.stacks, Math.floor(units / 24));
    assert.ok(m.segments.every(s => s.end > s.start && s.end <= r.duration + 1e-6));
  }
  assert.ok(a.movement.walked > b.movement.walked);
});

test('approach after consuming RFC runs concurrently with the attack timer', () => {
  const aa = (distance: number) => run('Jinx', ['AA', 'AA'], { distance, items: [3094] });
  const r = aa(650);
  near(r.spans[0].start, 0);
  near(r.spans[1].start, aa(525).spans[1].start);
  near(r.movement.walked, 125);
});

test('recheck range the instant walking finishes charging RFC', () => {
  const sim = new Sim(deps.data, deps.cards, { champion: loadChampion('Jinx'), level: 1, items: [3094],
    state: { 'item:3094': { charged: false } } }, KITS.Jinx, { hp: 5000 }, { movement: 'approach', distance: 650 });
  installProcs(sim);
  sim.fire({ point: 'start', instance: 0, tags: [], effectiveness: 1 });
  sim.charge.stacks = 99;
  sim.basicAttack();
  near(sim.distance, 626);
  near(sim.motion.report.walked, 24);
});

test('stand skips impossible attacks, spells and targeted actives without spending resources', () => {
  const r = run('Xerath', ['AA', 'E', { do: 'active', summoner: 14 }, { do: 'active', item: 3146 }],
    { movement: 'stand', distance: 1600, summoners: [14], items: [3146] });
  assert.equal(r.totalDamage, 0);
  assert.equal(r.mana.spent, 0);
  assert.equal(r.spans.length, 0);
  assert.equal(r.warnings.length, 4);
  assert.ok(run('Xerath', ['AA'], { movement: 'legacy', distance: 1600 }).totalDamage > 0);
});

test('Flash charges Energized without adding walked distance, then Ignite approaches to 600', () => {
  const r = run('Xerath', [{ do: 'active', summoner: 4 }, { do: 'active', summoner: 14 }],
    { distance: 1100, summoners: [4, 14], items: [3094], state: { 'item:3094': { charged: false } } });
  near(r.movement.distance, 600);
  near(r.movement.walked, 100);
  assert.equal(r.movement.energy.findLast(e => e.t === 0)?.stacks, 16);
  assert.equal(r.movement.energy.at(-1)?.stacks, 20);
});

test('sustained approach stops at the deadline, even before first AA', () => {
  const r = run('Jinx', [], { distance: 3000, priority: ['AA'], seconds: 1 });
  near(r.movement.walked, 325);
  assert.equal(r.totalDamage, 0);
  near(r.duration, 1);
});

test('Fleet updates MS mid-kite and restores it on expiration', () => {
  const withFleet = run('Xerath', ['AA', 'AA'], { movement: 'kite', runes: [8021] });
  const base = run('Xerath', ['AA', 'AA'], { movement: 'kite' });
  assert.ok(withFleet.movement.walked > base.movement.walked);
  near(withFleet.duration, base.duration);
});

test('Heartsteel starts its timer at 700, not at the start of approach. Gains retain fractions', () => {
  const opts = { items: [3084], level: 1, ranks: { Q: 1 } };
  const far = run('Jinx', ['AA'], { ...opts, distance: 2100 });
  assert.ok(far.duration > 3 && !far.damages.some(d => d.key === 'item:3084'));
  const close = run('Jinx', [{ wait: 3 }, 'AA'], opts);
  near(close.statSamples.at(-1)!.stats.hp - close.statSamples[0].stats.hp, 16.06);
});

test('Immolate checks range on ticks even when the triggering hit was far away', () => {
  const r = run('Xerath', ['E', { wait: 0.7 }, { do: 'active', summoner: 4 }],
    { summoners: [4], distance: 700, items: [3068] });
  const ticks = r.damages.filter(d => d.key === 'item:3068');
  assert.ok(ticks.length && ticks.every(d => d.distance === 300 && d.t > 0.95));
});

test('Hexoptics uses separation at impact and keeps launch distance for inspection', () => {
  const r = run('Jinx', ['AA', { do: 'active', summoner: 4 }], { distance: 500, items: [2523], summoners: [4] });
  const hit = r.damages[0];
  assert.equal(hit.launchDistance, 500);
  assert.equal(hit.distance, 100);
  near(hit.amplifiers!.find(a => a.key === 'item:2523')!.value, 0.02);
});

test('Katarina wakes on the dagger reset. A remote W dagger does not hit the target', () => {
  near(run('Katarina', ['W', 'E', 'E']).spans.at(-1)!.start, 1.25);
  const remote = run('Katarina', ['W', 'E'], { distance: 1200 });
  assert.equal(remote.totalDamage, 0);
  assert.equal(remote.movement.distance, 1200);
});

test('HPS ends on the last hit regardless of delayed buff expiry', () => {
  for (const runes of [[], [8008]]) near(run('Jinx', ['AA'], { runes }).hps, 2.45);
});

test('pre-hit HP for BotRK on Runaan, and primary-only damage for charts', () => {
  const r = run('Jinx', ['AA'], { items: [3153, 3085], target: { hp: 3000 } });
  assert.deepEqual(r.damages.filter(d => d.key === 'item:3153').map(d => Math.round(d.raw)), [210, 210]);
  const combo = run('Jinx', ['Q', { do: 'AA', targets: 2 }], { primaryOnly: true });
  assert.equal(combo.targets.length, 2);
  assert.ok(combo.damages.some(d => d.target === 1));
  assert.ok(combo.countedDamages.every(d => d.target === 0));
  near(combo.totalDamage, combo.countedDamages.reduce((n, d) => n + d.final, 0));
});

test('empty measurement does not start survival search, invalid formulas do not yield silent zero', () => {
  const sc: Scenario = { name: 'marker', champion: 'Xerath', level: 11, ranks: { Q: 5 }, timeline: [{ do: 'Q' }], combatStart: 1 };
  const r = runScenario(sc, deps);
  assert.ok(r.pendingStart && r.duration === 0 && !r.countedDamages.length);
  assert.equal(r.targetDamage.all, 0);
  assert.equal(r.targetDamage.breakdown[0].sources.length, 0);
  assert.throws(() => survival(sc, deps, r), /Combat Start/);
  const ch = structuredClone(loadChampion('Xerath'));
  delete ch.spells.Q.spells[ch.spells.Q.root].dataValues.BaseDamage;
  assert.throws(() => runScenario(sc, { ...deps, loadChampion: () => ch }), /BaseDamage/);
});

test('Runaan uses the same enemies as Fishbones, up to two bolts with separate on-hits', () => {
  for (const targets of [2, 3, 5]) {
    const r = run('Jinx', ['Q', { do: 'AA', targets }], { items: [3085, 3153], primaryOnly: true, distance: 100 });
    assert.equal(r.targets.length, targets);
    assert.equal(r.secondTarget, undefined);
    const [main, ...others] = r.targetDamage.breakdown;
    near(r.totalDamage, main.damage);
    near(r.targetDamage.all, r.damages.reduce((s, hit) => s + hit.final, 0));
    near(r.targetDamage.all, main.damage + others.reduce((s, t) => s + t.damage, 0));
    assert.equal(main.sources.find(s => s.key === 'item:3085')?.hits, Math.min(2, targets - 1));
    assert.equal(main.sources.find(s => s.key === 'item:3153')?.hits, 1);
    assert.ok(r.damages.filter(d => d.target === 0 && d.key === 'item:3085').every(d => d.tags.includes('Proc')));
    for (const t of others) {
      const expected = ['champion:Jinx:Q'];
      if (t.target <= 2) expected.push('item:3085', 'item:3153');
      assert.deepEqual(t.sources.map(s => s.key).sort(), expected.sort());
      assert.ok(t.sources.every(s => s.hits === 1));
    }
  }
});

test('one target with Runaan gets a labeled item dummy, with bolts included once in all damage', () => {
  const r = run('Jinx', ['AA'], { items: [3085], primaryOnly: true });
  assert.equal(r.targets.length, 2);
  assert.ok(r.targets[1].secondary);
  assert.equal(r.secondTarget?.hits, 1);
  near(r.targetDamage.all, r.totalDamage + r.secondTarget!.damage);
  near(r.targetDamage.champions, r.targetDamage.all);
});

test('all damage excludes setup, and ally healing credit excludes non-champions', () => {
  const r = run('Jinx', ['AA', { wait: 1 }, 'AA'], { items: [3085], primaryOnly: true, combatStart: 2,
    targets: [{ hp: 50000 }, { hp: 50000, champion: false }] });
  assert.equal(r.damages.length, 4);
  const hits = r.damages.filter(d => d.t >= r.measurementStart);
  assert.equal(hits.length, 2);
  near(r.targetDamage.all, hits[0].final + hits[1].final);
  near(r.targetDamage.champions, r.totalDamage);
  assert.equal(r.targetDamage.breakdown[1].sources[0].hits, 1);
});

test('AoE totals preserve primary DPS and count mixed damage as one impact per knife', () => {
  const w = run('Xerath', [{ do: 'W', center: true, targets: 3 }], { primaryOnly: true });
  near(w.targetDamage.all, w.totalDamage * 3);
  near(w.dps, run('Xerath', [{ do: 'W', center: true }]).dps);
  const r = run('Katarina', [{ do: 'R', targets: 3 }], { primaryOnly: true, items: [1036] });
  near(r.targetDamage.all, 3 * r.totalDamage);
  for (const t of r.targetDamage.breakdown) {
    assert.equal(t.sources.length, 1);
    assert.equal(t.sources[0].hits, 15);
    assert.equal(t.sources[0].label, 'R Death Lotus');
    near(t.damage, r.damages.filter(d => d.target === t.target).reduce((s, d) => s + d.final, 0));
  }
});

test('invalid inputs fail explicitly', () => {
  assert.throws(() => run('Jinx', ['AA'], { target: { hp: 0 } }), /HP/);
  assert.throws(() => run('Jinx', ['AA'], { reactionMs: NaN }), /delay/);
  assert.throws(() => run('Jinx', ['AA'], { distance: -1 }), /distance/);
  assert.throws(() => run('Jinx', [{ wait: Infinity }]), /wait/);
});
