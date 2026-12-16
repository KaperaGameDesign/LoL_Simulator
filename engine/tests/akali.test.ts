import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario } from '../src/combat/scenario.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const ranks = { Q: 5, E: 3, W: 1, R: 2 };
function make(distance = 125, movement: 'approach' | 'stand' | 'kite' = 'approach', items: number[] = [], runes: number[] = []) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Akali'), level: 11, ranks, items, runes },
    KITS.Akali, { hp: 30000 }, { movement, distance });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (string | Action)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  s.finish();
  return s;
}
const count = (s: Sim, slot: string) => s.damages.filter(d => d.slot === slot).length;
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-5, x + ' vs ' + y);
const only = { do: 'AA', attackMode: 'only' };

test('Akali burst has three empowered attacks and one deliberate exit', () => {
  const s = play(make(), ...loadBurstPresets('Akali')[0].timeline);
  assert.deepEqual(s.warnings, []);
  assert.deepEqual(s.spans.map(x => x.row + (x.stage ?? '')), ['Q','AA','R1','E1','E2','W','AA','R2','Q','AA']);
  assert.equal(count(s, 'P'), 3);
  assert.equal(s.motion.report.segments.filter(x => x.kind === 'exitRing').length, 1);
  assert.ok(s.spans[7].start >= s.spans[2].start + 2.5 - 1e-6);
  assert.equal(s.energySpent, 170);
  assert.equal(s.manaSpent, 0);
});

test('Auto walks less from Q tip, returns to 250 and only slows at the edge', () => {
  const close = play(make(), 'Q', 'AA');
  const far = play(make(550), 'Q', 'AA');
  const outward = (s: Sim) => s.motion.report.segments.filter(x => x.kind === 'exitRing').reduce((n, x) => n + x.units, 0);
  near(outward(far), 25);
  near(outward(close), 450);
  near(outward(play(make(0), 'Q', 'AA')), 575);
  assert.equal(close.target.cc.length, 0);
  assert.equal(far.target.cc[0].type, 'slow');
  assert.ok(close.spans[1].start > far.spans[1].start + 0.7);
  for (const s of [close, far]) {
    near(s.spans[1].distance, 250);
    assert.equal(count(s, 'P'), 1);
    assert.equal(s.stat('attackRange'), 125);
  }
});

test('Exit ring prepares a Kama without attacking, expires and respects movement policy', () => {
  const manual = play(make(), 'Q', 'exitRing', { do: 'AA', attackMode: 'fast' });
  assert.equal(count(manual, 'P'), 1);
  assert.equal(manual.spans[1].row, 'exitRing');
  assert.ok(manual.spans[1].busyEnd > manual.spans[1].start);
  const stale = play(make(), 'Q', 'exitRing', { wait: 4.1 }, only);
  assert.equal(stale.damages.length, 1);
  assert.match(stale.warnings.join(), /no empowered/);
  const stand = play(make(125, 'stand'), 'Q', 'AA');
  assert.equal(stand.damages.length, 2);
  assert.equal(stand.motion.report.segments.length, 0);
  assert.equal(count(play(make(), 'Q', { do: 'AA', attackMode: 'fast' }), 'P'), 0);
});

test('E1 and E2 give one Kama, including after Q, without walking out or paying twice', () => {
  for (const d of [0, 125, 550]) {
    const s = play(make(d), 'Q', 'E', 'E', only, 'AA');
    assert.equal(count(s, 'P'), 1);
    assert.equal(count(s, 'E'), 2);
    assert.equal(s.energySpent, 100);
    assert.equal(s.motion.report.segments.some(x => x.kind === 'exitRing'), false);
    near(s.spans[3].distance, 0);
    assert.deepEqual(s.warnings, []);
  }
});

test('AK3: E2 has no extra lockout after E1 animation and mark', () => {
  for (const distance of [0, 125, 550, 825]) {
    const s = play(make(distance), 'E', 'E');
    const [flip, recast] = s.spans;
    const hit = s.damages.find(d => d.slot === 'E')!.t;
    if (distance === 0) assert.ok(hit < flip.busyEnd);
    if (distance === 825) assert.ok(hit > flip.busyEnd);
    assert.equal(recast.stage, 2);
    near(recast.start, Math.max(flip.busyEnd, hit));
  }
});

test('AK1: delaying R2 delays the full cooldown, independently of the 2.5 s lockout', () => {
  const s = play(make(), 'R', { wait: 7 }, 'R');
  const recast = s.spans.at(-1)!;
  assert.equal(recast.stage, 2);
  assert.ok(recast.start > 7);
  near(s.cooldownUntil.R, recast.start + 90);
});

test('A missed E1 flips without a hit, a mark or a recast', () => {
  const s = play(make(), { do: 'E', miss: true }, 'AA');
  assert.equal(count(s, 'E'), 0);
  assert.equal(count(s, 'P'), 0);
  assert.equal(s.motion.report.segments[0].to, 525);
  assert.equal(s.cooldownUntil.E, 13);
});

test('R1 and R2 each empower when separated by AA, execute caps at 30% HP', () => {
  const s = make();
  s.target.damageTaken = 22000;
  play(s, 'R', only, 'R', only);
  assert.equal(count(s, 'P'), 2);
  near(s.cooldownUntil.R, s.spans[2].start + 90);
  near(s.damages.filter(d => d.slot === 'R')[1].raw, s.calc('R', 'Cast2DamageMax'));
  for (const slot of ['R', 'E']) {
    const expired = play(make(), slot, { wait: 11 }, slot);
    assert.equal(expired.spans.at(-1)?.stage, 1);
  }
});

test('W raises the cap temporarily, restores in ticks, then clamps energy', () => {
  const s = make();
  KITS.Akali.actions.W(s, { do: 'W' });
  s.runUntil(0.45);
  near(s.stat('energy'), 300);
  near(s.energy, 252); // Regen only starts once the cap increases at 0.25 s.
  s.runUntil(0.7);
  near(s.energy, 300);
  s.runUntil(8);
  near(s.energy, 200);
});

test('Mana items cannot fund Q. Presence of Mind restores energy on damage', () => {
  const s = play(make(125, 'approach', [1027]), 'Q', 'Q', 'Q', 'Q');
  assert.equal(s.stat('mana'), 0);
  assert.equal(count(s, 'Q'), 3);
  assert.match(s.warnings.join(), /not enough energy/);
  const pom = play(make(125, 'approach', [], [8009]), 'Q');
  near(pom.energyAtEnd!, 138.5);
});

test('Sustained honors AA modes and waits for energy on a Q-only priority', () => {
  const run = (priority: string[], attackMode?: string) => runScenario({ name: 'Akali', champion: 'Akali', level: 11, ranks,
    movement: 'approach', distance: 125, target: { hp: 30000 }, seconds: 12, priority, attackMode }, deps);
  assert.deepEqual(KITS.Akali.priority, ['R','Q','E','W','AA']);
  assert.equal(run(['AA'], 'only').damages.length, 0);
  assert.ok(run(['Q','AA']).damages.some(d => d.slot === 'P'));
  assert.ok(!run(['Q','AA'], 'fast').damages.some(d => d.slot === 'P'));
  const q = run(['Q']);
  assert.equal(q.energy?.spent, 280);
  near(q.spans[3].start, 8);
});
