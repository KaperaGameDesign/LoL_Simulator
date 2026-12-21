// Sylas: Unshackled stacks and the empowered attack, Chain Lash's two hits, Kingslayer's heal, Abscond and Abduct.
// Numbers are the PBE data's; timings and rules from the wiki are listed in mechanics/champions/Sylas.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { runScenario, type ScenarioResult } from '../src/combat/scenario.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { attackTiming } from '../src/stats.ts';
import type { TargetSpec } from '../src/combat/damage.ts';
import { KITS } from '../src/combat/kits/index.ts';

const data = loadGameData();
const cards = loadEffectCards();
const deps = { data, cards, kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const champion = loadChampion('Sylas');
const RANKS = { Q: 1, W: 1, E: 1, R: 0 };
interface Options { level?: number; ranks?: Record<string, number>; items?: number[]; crit?: 'never' | 'always'; distance?: number }
function run(steps: (string | Action)[], targets: TargetSpec[] = [dummy()], o: Options = {}): ScenarioResult {
  return runScenario({
    name: 'Sylas', champion: 'Sylas', level: o.level ?? 1, ranks: o.ranks ?? RANKS, items: o.items, distance: o.distance ?? 100, movement: 'stand',
    crit: o.crit ?? 'never', targets, timeline: steps.map((x) => (typeof x === 'string' ? { do: x } : x)),
  }, deps);
}
const dummy = (hp = 30000): TargetSpec => ({ hp, armor: 0, mr: 0 });
const minion = (hp = 30000): TargetSpec => ({ hp, armor: 0, mr: 0, minion: 'caster' });
const hits = (r: ScenarioResult, label: string, target = 0) => r.countedDamages.filter((d) => d.label === label && d.target === target);
const near = (x: number, y: number, msg = '', eps = 1e-6) => assert.ok(Math.abs(x - y) < eps, `${msg} ${x} vs ${y}`);
const AD = 61; // level 1, no items

test('Sylas: an ability cast makes the next attack an Unshackled one: 130% AD + 30% AP magic damage', () => {
  const plain = run(['AA']);
  assert.deepEqual(plain.countedDamages.map((d) => [d.label, d.type, d.raw]), [['AA', 'physical', AD]]);

  const r = run(['W', 'AA', 'AA']);
  const burst = hits(r, 'Petricite Burst');
  assert.equal(burst.length, 1, 'one stack, one empowered attack');
  assert.equal(burst[0].type, 'magic');
  near(burst[0].raw, 1.3 * AD);
  assert.ok(burst[0].tags.includes('BasicAttack'));
  assert.equal(hits(r, 'AA').length, 1, 'the second attack is a normal one');
  assert.equal(hits(r, 'AA')[0].type, 'physical');

  // AP: Amplifying Tome, 20 AP
  near(hits(run(['W', 'AA'], [dummy()], { items: [1052] }), 'Petricite Burst')[0].raw, 1.3 * AD + 0.3 * 20);
});

test('Sylas: one stack per cast, three at most, all gone 4 s after the last cast', () => {
  // W, Abscond, Abduct and Q: four casts, three stacks
  const four = run(['W', 'E', 'E', 'Q', 'AA', 'AA', 'AA', 'AA']);
  assert.equal(hits(four, 'Petricite Burst').length, 3);
  assert.equal(hits(four, 'AA').length, 1);
  // Abscond alone gives a stack
  assert.equal(hits(run(['E', 'AA']), 'Petricite Burst').length, 1);
  // 4 s after the cast the stack is gone
  assert.equal(hits(run(['W', { wait: 3.5 }, 'AA']), 'Petricite Burst').length, 1);
  assert.equal(hits(run(['W', { wait: 4.1 }, 'AA']), 'Petricite Burst').length, 0);
  const buff = run(['W', { wait: 5 }]).buffs.find((b) => b.label === 'Unshackled')!;
  near(buff.end! - buff.start, 4, 'Unshackled lasts');
});

test('Sylas: the Unshackled attack has 125% bonus attack speed and applies on-hit once', () => {
  // attack time at level 1: 1 / 0.645, and 1 / (0.645 × 2.25) with a stack
  const normal = run(['AA', 'AA']), fast = run(['W', 'Q', 'AA', 'AA']);
  const gap = (r: ScenarioResult) => { const a = r.countedDamages.filter((d) => d.tags.includes('BasicAttack')); return a[1].t - a[0].t; };
  near(gap(normal), 1 / 0.645, 'attack time', 1e-3);
  near(gap(fast), 1 / (0.645 * 2.25), 'attack time with a stack left', 1e-3);
  // The attack that spends the last stack: its windup at the bonus speed, the rest of the timer at the normal one.
  const last = run(['W', 'AA', 'AA']);
  const quick = attackTiming(champion, 0.645 * 2.25);
  const starts = last.spans.filter((x) => x.row === 'AA').map((x) => x.start);
  const timer = starts[1] - starts[0];
  near(timer, quick.windupTime + (1 - quick.windupTime / quick.attackTime) / 0.645, 'attack timer after the last stack', 1e-3);
  assert.ok(timer > 1.35 && timer < 1 / 0.645, 'close to the normal attack time: ' + timer);
  // the next attack is a normal one again: its hit comes a full normal attack time after the empowered hit
  near(gap(last), 1 / 0.645, 'hit to hit', 1e-3);
  // Recurve Bow: 15 on-hit, once
  const bow = run(['W', 'AA'], [dummy()], { items: [1043] });
  assert.equal(hits(bow, 'Recurve Bow: Sting').length, 1);
  near(hits(bow, 'Recurve Bow: Sting')[0].raw, 15);
});

test('Sylas: the Unshackled attack crits for 175% and only on its target', () => {
  const r = run(['W', 'AA'], [dummy(), dummy()], { crit: 'always' });
  near(hits(r, 'Petricite Burst')[0].raw, 1.3 * AD * 1.75);
  near(hits(r, 'Petricite Burst · splash', 1)[0].raw, 0.4 * AD);
  near(hits(run(['AA'], [dummy()], { crit: 'always' }), 'AA')[0].raw, AD * 2, 'a normal attack crits as usual');
});

test('Sylas: Unshackled splashes the other enemies for 40% AD + 20% AP, without on-hit, and executes low minions', () => {
  const r = run(['W', 'AA'], [dummy(), dummy(), dummy()], { items: [1043, 1052] });
  for (const id of [1, 2]) {
    const splash = hits(r, 'Petricite Burst · splash', id);
    assert.equal(splash.length, 1);
    near(splash[0].raw, 0.4 * AD + 0.2 * 20);
    assert.ok(splash[0].tags.includes('AOE') && !splash[0].tags.includes('ActiveSpell'));
  }
  assert.equal(hits(r, 'Recurve Bow: Sting').length, 1);
  assert.equal(r.countedDamages.filter((d) => d.key === 'item:1043' && d.target !== 0).length, 0);
  assert.equal(hits(r, 'Petricite Burst · splash', 0).length, 0, 'the target of the attack takes no splash');
  // a minion left below 25 health by the splash dies; a champion does not
  const splash = 0.4 * AD;
  const low = run(['W', 'AA'], [dummy(), minion(splash + 24), minion(splash + 26), dummy(splash + 10)]);
  near(low.targets[1].left, 0, 'minion left at 24');
  near(low.targets[2].left, 26, 'minion left at 26');
  near(low.targets[3].left, 10, 'a champion at 10');
  assert.equal(hits(low, 'Petricite Burst · execute', 1)[0].type, 'true');
});

test('Sylas: a stack with under 0.5 s left when the attack starts lasts 1 s more', () => {
  // The stack from W would end at 4.0 s. An attack started at 3.9 s keeps it through its windup.
  const r = run(['W', { wait: 3.75 }, 'AA']);
  const burst = hits(r, 'Petricite Burst');
  assert.equal(burst.length, 1);
  assert.ok(burst[0].t > 3.9);
});

test('Sylas Q: the lash when the 0.4 s cast ends at any distance, the explosion 0.6 s later, 40% of it on minions', () => {
  const r = run(['Q', { wait: 2 }], [dummy(), dummy()], { distance: 360, ranks: { Q: 3, W: 1, E: 1, R: 0 }, level: 5 });
  const lash = hits(r, 'Chain Lash')[0], boom = hits(r, 'Chain Lash · explosion')[0];
  near(lash.raw, 80);
  near(boom.raw, 170);
  near(lash.t, 0.4, 'lash');
  near(hits(run(['Q'], [dummy()], { distance: 775 }), 'Chain Lash')[0].t, 0.4, 'lash at full range');
  near(boom.t - lash.t, 0.6, 'explosion delay');
  assert.equal(hits(r, 'Chain Lash', 1).length, 0, 'one target unless the action says more');
  const two = run([{ do: 'Q', targets: 2 }, { wait: 2 }], [dummy(), dummy()]);
  assert.equal(hits(two, 'Chain Lash', 1).length + hits(two, 'Chain Lash · explosion', 1).length, 2);
  near(r.mana.spent, 55);

  const m = run(['Q', { wait: 2 }], [minion()]);
  near(hits(m, 'Chain Lash')[0].raw, 40, 'the lash is not reduced');
  near(hits(m, 'Chain Lash · explosion')[0].raw, 60 * 0.4);
  const away = run([{ do: 'Q', detonate: false }, { wait: 2 }]);
  assert.equal(hits(away, 'Chain Lash · explosion').length, 0);
  assert.equal(hits(away, 'Chain Lash').length, 1);
  // the stack comes at the end of the cast, so an attack queued behind Q is empowered
  assert.equal(hits(run(['Q', 'AA']), 'Petricite Burst').length, 1);
});

test('Sylas W: damage on anything, the heal only off a champion and up to double at 40% health', () => {
  const r = run(['W'], [dummy()], { ranks: { Q: 1, W: 3, E: 1, R: 0 }, level: 5, items: [1052] });
  near(hits(r, 'Kingslayer')[0].raw, 145 + 0.6 * 20);
  near(hits(r, 'Kingslayer')[0].t, 0.15, 'strike');
  near(r.mana.spent, 70);
  const healed = (hpShare: number, target: TargetSpec = { hp: 30000, armor: 0, mr: 0 }) => {
    const s = new Sim(data, cards, { champion, level: 1, ranks: RANKS }, KITS.Sylas, target, { distance: 100, movement: 'stand', crit: 'never' });
    installProcs(s);
    s.hp = hpShare * s.stat('hp');
    runTimeline(s, [{ do: 'W' }]);
    s.finish();
    return s.heals.filter((h) => h.label === 'Kingslayer').reduce((sum, h) => sum + h.final, 0);
  };
  near(healed(0.4), 40, 'twice the minimum at 40% health');
  near(healed(0.2), 40, 'no more below 40%');
  near(healed(0.7), 20 * 1.5, 'halfway');
  near(healed(0.4, { hp: 30000, armor: 0, mr: 0, minion: 'melee' }), 0, 'no heal off a minion');
});

test('Sylas E: Abscond is a dash with the cost and the cooldown, Abduct is free and deals the damage', () => {
  const dash = run(['E', { wait: 5 }], [dummy()], { distance: 600 });
  assert.equal(dash.countedDamages.length, 0);
  near(dash.mana.spent, 65);
  assert.deepEqual(dash.spans.map((s) => s.name), ['E1 Abscond']);
  // the window ended without Abduct: the cooldown has been running since Abscond (13 s at rank 1)
  near(dash.endState!.wait.E, 13 - dash.endState!.at, 'cooldown left', 1e-3);
  assert.ok(dash.endState!.at > 5);

  const r = run(['E', 'E', { wait: 3 }], [dummy()], { distance: 600 });
  assert.deepEqual(r.spans.filter((s) => s.row === 'E').map((s) => [s.name, s.stage]), [['E1 Abscond', 1], ['E2 Abduct', 2]]);
  near(r.mana.spent, 65, 'Abduct costs nothing');
  const hit = hits(r, 'Abduct')[0];
  near(hit.raw, 80);
  // Abscond: 400 units at 1450. Abduct: 0.25 s cast, then the chains fly the remaining 200 units at 1600.
  const cast = 400 / 1450;
  near(hit.t, cast + 0.25 + 200 / 1600, 'chains land', 1e-3);
  near(r.endState!.wait.E, 13 - r.endState!.at, 'the cooldown still counts from Abscond', 1e-3);
  // both casts gave a stack
  assert.equal(hits(run(['E', 'E', 'AA', 'AA', 'AA'], [dummy()], { distance: 600 }), 'Petricite Burst').length, 2);
  // a missed chain: no damage, the stack stays
  const miss = run(['E', { do: 'E', miss: true }, 'AA', 'AA'], [dummy()], { distance: 300 });
  assert.equal(hits(miss, 'Abduct').length, 0);
  assert.equal(hits(miss, 'Petricite Burst').length, 2);
});

test('Sylas: the combo at level 9 with Q maxed matches the hand count', () => {
  // 5/2/1, Lost Chapter (40 AP): E2 112, W 134, Q 136 + 312, three attacks of 130% AD + 12
  const r = run(['E', 'E', 'AA', 'W', 'AA', 'Q', 'AA', { wait: 2 }], [dummy()], { level: 9, ranks: { Q: 5, W: 2, E: 1, R: 1 }, items: [3802] });
  const ad = r.stats.ad;
  near(r.targets[0].damage, 112 + 134 + 136 + 312 + 3 * (1.3 * ad + 0.3 * 40), 'combo', 1e-6);
  assert.deepEqual(r.warnings, []);
});
