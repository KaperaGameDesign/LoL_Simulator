// Automatic item actives (Scenario.autoActives): every active of the build is used once it is ready and in range,
// without being in the rotation. Rules: mechanics/auto_actives.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { runScenario, type Scenario, type ScenarioResult } from '../src/combat/scenario.ts';
import type { Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const GUNBLADE = 3146, ROCKETBELT = 3152, RAVENOUS = 3074, TITANIC = 3748, LICH_BANE = 3100;
function run(champion: string, items: number[], steps: (string | Action)[], o: Partial<Scenario> = {}): ScenarioResult {
  return runScenario({
    name: champion, champion, level: 11, ranks: { Q: 5, W: 3, E: 2, R: 1 }, items, target: { hp: 30000, armor: 50, mr: 50 },
    crit: 'never', movement: 'approach', autoActives: true, timeline: steps.map((x) => (typeof x === 'string' ? { do: x } : x)), ...o,
  }, deps);
}
const uses = (r: ScenarioResult, item: number) => r.spans.filter((s) => s.row === 'item:' + item);
const from = (r: ScenarioResult, item: number) => r.countedDamages.filter((d) => d.key === 'item:' + item);
const damage = (r: ScenarioResult) => r.targets[0].damage;
const COMBO = ['E', 'E', 'AA', 'W', 'AA', 'Q', 'AA'];

test('Off by default: an active outside the rotation is not used', () => {
  const r = run('Sylas', [GUNBLADE], COMBO, { autoActives: undefined });
  assert.equal(uses(r, GUNBLADE).length, 0);
  assert.equal(from(r, GUNBLADE).length, 0);
});

test('Gunblade is used once, at the start, and the rotation keeps its own action numbers', () => {
  const off = run('Sylas', [GUNBLADE], COMBO, { autoActives: false }), on = run('Sylas', [GUNBLADE], COMBO);
  assert.equal(uses(on, GUNBLADE).length, 1);
  assert.equal(uses(on, GUNBLADE)[0].start, 0);
  const bolt = from(on, GUNBLADE);
  assert.equal(bolt.length, 1);
  assert.ok(Math.abs(damage(on) - damage(off) - bolt[0].final) < 1e-6, 'the active adds its own damage and nothing else');
  // the active is numbered below the timeline: the spans of the rotation match the run without it
  assert.ok(uses(on, GUNBLADE)[0].activation < -1);
  assert.equal(bolt[0].activation, uses(on, GUNBLADE)[0].activation);
  const own = (r: ScenarioResult) => r.spans.filter((s) => s.activation >= 0).map((s) => [s.activation, s.name, s.start]);
  assert.deepEqual(own(on), own(off));
  assert.deepEqual(on.warnings, []);
});

test('With the active counted, Gunblade is no longer behind Lich Bane only for its unused active', () => {
  const gunOff = run('Sylas', [GUNBLADE], COMBO, { autoActives: false }), gunOn = run('Sylas', [GUNBLADE], COMBO);
  const lichOff = run('Sylas', [LICH_BANE], COMBO, { autoActives: false }), lichOn = run('Sylas', [LICH_BANE], COMBO);
  assert.equal(damage(lichOn), damage(lichOff), 'an item with no active is unchanged');
  assert.ok(damage(gunOn) > damage(gunOff));
});

test('An active the rotation uses itself is not used a second time', () => {
  const r = run('Sylas', [GUNBLADE], ['E', 'E', { do: 'active', item: GUNBLADE }, 'AA']);
  assert.equal(uses(r, GUNBLADE).length, 1);
  assert.equal(uses(r, GUNBLADE)[0].activation, 2);
  assert.equal(from(r, GUNBLADE).length, 1);
});

test('Nothing waits or walks for an active: out of range it is used once the rotation brings the target into range', () => {
  // Gunblade reaches 700. From 760 Chain Lash (775) is cast first; nothing moves, so the active never comes.
  const far = run('Sylas', [GUNBLADE], ['Q', 'Q'], { distance: 760, movement: 'stand' });
  assert.equal(uses(far, GUNBLADE).length, 0);
  assert.equal(far.spans.filter((s) => s.row === 'Q')[0].start, 0, 'the rotation does not wait for it');
  // Abscond dashes 400 closer: the active goes before the next action
  const closer = run('Sylas', [GUNBLADE], ['E', 'Q'], { distance: 760, movement: 'stand' });
  assert.equal(uses(closer, GUNBLADE).length, 1);
  assert.ok(uses(closer, GUNBLADE)[0].start > 0);
  assert.ok(uses(closer, GUNBLADE)[0].start <= closer.spans.find((s) => s.row === 'Q')!.start);
});

test('Several actives go in slot order, each after the cast time of the one before', () => {
  const r = run('Sylas', [ROCKETBELT, GUNBLADE], COMBO);
  const belt = uses(r, ROCKETBELT)[0], gun = uses(r, GUNBLADE)[0];
  assert.equal(belt.start, 0);
  assert.ok(gun.start >= belt.busyEnd - 1e-9, 'Gunblade after the Rocketbelt cast');
  assert.notEqual(belt.activation, gun.activation);
  assert.equal(from(r, ROCKETBELT).length, 1);
});

test('Titanic Hydra is held until an attack has gone out, then empowers the next one once', () => {
  const r = run('Aatrox', [TITANIC], ['AA', 'AA', 'AA', 'AA']);
  const attacks = r.spans.filter((s) => s.row === 'AA');
  const titanic = uses(r, TITANIC);
  assert.equal(titanic.length, 1, 'once: it is not armed again while armed or on cooldown');
  assert.ok(titanic[0].start >= attacks[0].busyEnd - 1e-9, 'not before the first attack');
  assert.ok(titanic[0].start <= attacks[1].start + 1e-9);
  assert.equal(r.countedDamages.filter((d) => d.label.includes('Titanic Crescent')).length, 1);
  // a rotation without attacks never arms it
  assert.equal(uses(run('Aatrox', [TITANIC], ['Q', 'Q', 'Q']), TITANIC).length, 0);
});

test('Ravenous Hydra has its cast time: the rotation starts after it', () => {
  const r = run('Aatrox', [RAVENOUS], ['AA', 'Q']);
  const hydra = uses(r, RAVENOUS)[0];
  assert.equal(hydra.start, 0);
  assert.ok(hydra.busyEnd > 0);
  assert.ok(r.spans.find((s) => s.row === 'AA')!.start >= hydra.busyEnd - 1e-9);
});

test('Sustained: actives come first and again when their cooldown ends', () => {
  const base = { timeline: undefined, priority: KITS.Sylas.priority, seconds: 70, target: { hp: 1e6, armor: 50, mr: 50 } };
  const off = run('Sylas', [GUNBLADE], [], { ...base, autoActives: false }), on = run('Sylas', [GUNBLADE], [], base);
  assert.equal(uses(off, GUNBLADE).length, 0);
  assert.equal(uses(on, GUNBLADE).length, 2, 'at the start and after the 60 s cooldown');
  assert.equal(on.spans[0].row, 'item:' + GUNBLADE);
  const second = uses(on, GUNBLADE)[1].start;
  assert.ok(second >= 60 - 1e-6 && second < 62, 'second use right after the 60 s cooldown: ' + second);
  assert.ok(damage(on) > damage(off));
  assert.equal(new Set(on.spans.map((s) => s.activation)).size, on.spans.length, 'every action has its own number');
});
