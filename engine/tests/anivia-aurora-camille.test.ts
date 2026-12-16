import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario } from '../src/combat/scenario.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const ranks = { Q: 5, E: 3, W: 1, R: 2 };
function make(alias: string, distance = 100, items: number[] = [], level = 11, skillRanks = ranks) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level, ranks: skillRanks, items }, KITS[alias],
    [{ hp: 30000, armor: 100 }, { hp: 25000 }, { hp: 20000 }, { hp: 15000 }, { hp: 10000 }],
    { movement: 'approach', distance, crit: 'always' });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (string | Action)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  s.finish();
  return s;
}
const hits = (s: Sim, slot: string) => s.damages.filter(d => d.slot === slot);
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-5, x + ' vs ' + y);

test('Anivia Q detonates unless pass-only, both apply Iced, E checks at impact', () => {
  const both = play(make('Anivia'), 'Q', 'E');
  assert.equal(hits(both, 'Q').length, 2);
  assert.ok(both.target.cc.some(c => c.type === 'stun'));
  const pass = play(make('Anivia'), { do: 'Q', passOnly: true }, 'E');
  assert.equal(hits(pass, 'Q').length, 1);
  assert.deepEqual(pass.target.cc.map(c => c.type), ['slow']);
  near(hits(pass, 'E')[0].raw, pass.calc('E', 'EmpoweredDamage'));
  const late = play(make('Anivia', 500), 'Q', { wait: 3.1 }, 'E');
  near(hits(late, 'E')[0].raw, late.calc('E', 'TotalDamage'));
});

test('Anivia from AA range: Custom E can beat Q, default rotations avoid it', () => {
  const manual = play(make('Anivia', 600), 'Q', 'E');
  near(hits(manual, 'E')[0].raw, manual.calc('E', 'TotalDamage'));
  for (const mode of [{ priority: KITS.Anivia.priority, seconds: 3 }, { burst: loadBurstPresets('Anivia')[0].name }]) {
    const r = runScenario({ name: 'Frostbite', champion: 'Anivia', level: 11, ranks, distance: 600, target: { hp: 30000 }, ...mode }, deps);
    near(r.damages.find(d => d.slot === 'E')!.raw, manual.calc('E', 'EmpoweredDamage'));
  }
});

test('Anivia storm grows after three ticks, empowers E, pays upkeep and ticks on toggle off', () => {
  const s = play(make('Anivia'), 'R', { wait: 1.55 }, 'E', 'R', { wait: 5 });
  const ticks = hits(s, 'R');
  assert.deepEqual(ticks.map(x => x.t), [0, 0.5, 1, 1.5, 1.8]);
  near(ticks[3].raw, 3 * ticks[0].raw);
  near(ticks[4].raw, ticks[3].raw);
  near(hits(s, 'E')[0].raw, s.calc('E', 'EmpoweredDamage'));
  near(s.manaSpent, 60 + 1.5 * 45 + 50);
  near(s.cooldownUntil.R, 1.8 + 3);
  assert.equal(s.nextStage.R, 1);
});

test('Anivia storm stops on insufficient mana without a negative balance or phantom ticks', () => {
  const s = make('Anivia');
  s.mana = 85;
  play(s, 'R', { wait: 5 });
  near(s.manaSpent, 82.5);
  assert.ok(s.manaAtEnd! >= 0);
  assert.equal(s.nextStage.R, 1);
  near(hits(s, 'R').at(-1)!.t, 1);
  near(s.cooldownUntil.R, 4);
  const on = play(make('Anivia'), 'R', { wait: 2 });
  assert.equal(hits(on, 'R').length, 5);
  assert.equal(on.inputEnd?.stages.R, 2);
});

test('AN1: R ticks on activation, then pays and ticks together every 0.5 s', () => {
  const s = play(make('Anivia'), 'R', { wait: 0.6 });
  near(s.manaSpent, 60 + 45 / 2);
  assert.deepEqual(hits(s, 'R').map(x => x.t), [0, 0.5]);
});

test('Anivia sustained keeps R active, no toggle spam or Spellblade activation', () => {
  const s = runScenario({ name: 'storm', champion: 'Anivia', level: 11, ranks, priority: ['R'], seconds: 5, target: { hp: 30000 } }, deps);
  assert.equal(s.spans.length, 1);
  near(s.mana.spent, 285);
  const attack = play(make('Anivia', 100, [3057]), 'R', 'AA');
  assert.ok(!attack.damages.some(d => d.key === 'item:3057'));
});

test('AU1: neither recall rearms Spellblade after consuming Q1, nor consumes a saved proc', () => {
  for (const recall of [[{ wait: 2 }, 'Q'], [{ wait: 4 }]]) {
    const spent = play(make('Aurora', 100, [3057]), 'Q', 'AA', ...recall, 'AA');
    const saved = play(make('Aurora', 100, [3057]), 'Q', ...recall, 'AA');
    for (const s of [spent, saved]) {
      assert.equal(hits(s, 'Q').length, 2);
      assert.equal(s.damages.filter(d => d.key === 'item:3057').length, 1);
    }
    assert.ok(spent.damages.find(d => d.key === 'item:3057')!.t < hits(spent, 'Q')[1].t);
  }
});

test('Aurora Q manual and automatic recalls are mutually exclusive and free', () => {
  const auto = play(make('Aurora', 800), 'Q');
  const manual = play(make('Aurora', 800), 'Q', 'Q', { wait: 5 });
  for (const s of [auto, manual]) {
    assert.equal(hits(s, 'Q').length, 2);
    assert.equal(s.manaSpent, 60);
  }
  near(hits(auto, 'Q')[1].t - hits(auto, 'Q')[0].t, 3.5);
  near(hits(manual, 'Q')[1].t - hits(manual, 'Q')[0].t, 0.1);
  assert.equal(auto.inputEnd?.stages.Q, 2);
  assert.equal(manual.inputEnd?.stages.Q, 1);
  const low = make('Aurora');
  low.target.damageTaken = 15000;
  play(low, 'Q', 'Q');
  near(hits(low, 'Q')[1].raw, 145 * (1 + 0.5 * (15000 + 145) / 30000));
});

test('Aurora Q crossing bolts are reduced, passive stacks per enemy and heals for at most four spirits', () => {
  const s = play(make('Aurora'), { do: 'Q', targets: 5, overlap: true }, 'Q', { do: 'R', targets: 5 });
  const bolts = hits(s, 'Q').filter(d => d.target === 0);
  assert.equal(bolts.length, 6);
  near(bolts[2].raw, bolts[1].raw * 0.2);
  assert.equal(hits(s, 'P').length, 5);
  near(hits(s, 'P')[0].raw, 300);
  const heals = s.heals.filter(h => h.label === 'Spirits');
  assert.equal(heals.length, 4);
  near(heals[0].final, 4 * s.calc('P', 'HealCalc'));
});

test('Aurora attacks stack passive, old stacks expire, R does not move her', () => {
  const s = play(make('Aurora'), 'AA', 'R', 'AA');
  assert.equal(hits(s, 'P').length, 1);
  assert.equal(s.distance, 100);
  const stale = play(make('Aurora'), 'AA', 'R', { wait: 4.1 }, 'AA');
  assert.equal(hits(stale, 'P').length, 0);
  const e = play(make('Aurora'), 'E');
  near(e.distance, 350);
});

test('CA1: rank-one cooldown runs from Q1 hit through early, delayed or expired Q2', () => {
  for (const steps of [[{ do: 'Q', fast: true }], [{ wait: 3.49 }, 'Q'], [{ wait: 3.6 }]]) {
    const s = make('Camille', 100, [], 11, { ...ranks, Q: 1 });
    play(s, 'Q', ...steps);
    near(s.cooldownUntil.Q, hits(s, 'Q')[0].t + 9);
    if (steps.length === 2) near(s.cooldownUntil.Q - s.spans[1].start, 5.51);
    assert.equal(s.underlyingCooldown.Q, undefined);
  }
});

test('Camille both Q attacks reset the timer, fast Q2 stays physical and cannot crit', () => {
  const s = play(make('Camille'), 'AA', 'Q', { do: 'Q', fast: true });
  const q = hits(s, 'Q');
  near(s.spans[1].start, s.spans[0].busyEnd);
  near(s.spans[2].start - q[0].t, 0.25);
  assert.equal(s.manaSpent, 25);
  assert.deepEqual(q.map(d => d.type), ['physical','physical']);
  for (const d of q) near(d.raw, s.stat('ad') + s.calc('Q', 'BonusDamage'));
  assert.equal(s.shields.filter(x => x.label === 'Adaptive Defenses').length, 1);
});

test('Camille empowered Q2 converts attack and Spellblade before armor, leaving Recurve physical', () => {
  const s = play(make('Camille', 100, [3057,1043]), 'Q', 'Q');
  const q = hits(s, 'Q');
  near(s.spans[1].start - q[0].t, 1.5);
  assert.deepEqual(q.map(d => d.type), ['physical','true','physical']);
  near(q[1].raw, (s.stat('ad') + s.calc('Q', 'EmpoweredBonusDamage')) * 0.8);
  near(q[1].final, q[1].raw);
  near(q[2].final, q[2].raw / 2);
  const sheen = s.damages.filter(d => d.key === 'item:3057');
  assert.deepEqual(sheen.map(d => d.type), ['physical','true','physical']);
  near(sheen[1].raw, sheen[0].raw * 0.8);
  assert.deepEqual(s.damages.filter(d => d.key === 'item:1043').map(d => d.type), ['physical','physical']);
  const max = play(make('Camille', 100, [], 18), 'Q', 'Q');
  assert.deepEqual(hits(max, 'Q').map(d => d.type), ['physical', 'true']);
});

test('Camille outer W heals only for post-mitigation bonus, inner does not slow', () => {
  const outer = play(make('Camille', 400), 'W');
  const inner = play(make('Camille'), { do: 'W', outer: false });
  near(outer.heals.find(h => h.label === 'Tactical Sweep')!.final, hits(outer, 'W')[0].final - hits(inner, 'W')[0].final);
  assert.equal(inner.target.cc.length, 0);
  assert.equal(outer.target.cc[0].type, 'slow');
});

test('Camille Hookshot has two travel distances, a landing range and a timed AS buff', () => {
  const short = play(make('Camille'), { do: 'E', wall: 100, enemy: 350 }, 'AA');
  const far = play(make('Camille'), { do: 'E', wall: 400, enemy: 600 }, 'AA');
  assert.ok(hits(short, 'E')[0].t < hits(far, 'E')[0].t);
  near(far.spans[1].start, hits(far, 'E')[0].t);
  const miss = play(make('Camille'), { do: 'E', enemy: 1100 });
  assert.equal(hits(miss, 'E').length, 0);
  near(miss.distance, 300);
  const s = make('Camille');
  const base = s.stat('attackSpeed');
  KITS.Camille.actions.E(s, { do: 'E' });
  s.runUntil(1.5);
  assert.ok(s.stat('attackSpeed') > base);
  s.runUntil(7);
  near(s.stat('attackSpeed'), base);
});

test('Camille R current-HP proc ends with the zone, Q2 window expires', () => {
  const s = play(make('Camille'), 'R', 'Q', { wait: 4 }, 'Q');
  assert.equal(hits(s, 'R').length, 1);
  near(hits(s, 'R')[0].raw, 30000 * 0.06);
  assert.equal(s.spans.at(-1)?.stage, 1);
  assert.equal(s.manaSpent, 150);
  const outside = play(make('Camille'), 'R', { do: 'E', wall: 500, enemy: 500 }, 'AA');
  assert.equal(hits(outside, 'R').length, 0);
});
