// Minion rules of the champion kits: what a lane minion (`minion` on the target) takes from an ability, next to the
// same cast on a target that is not a minion. Sources and simplifications: the "Miniony" note in
// mechanics/champions/<Alias>.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { runScenario, type ScenarioResult } from '../src/combat/scenario.ts';
import type { Action } from '../src/combat/sim.ts';
import type { TargetSpec } from '../src/combat/damage.ts';
import { KITS } from '../src/combat/kits/index.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; ranks?: Record<string, number>; items?: number[]; state?: Record<string, number | boolean> }
function run(champion: string, steps: (string | Action)[], targets: TargetSpec[], o: Options = {}): ScenarioResult {
  return runScenario({
    name: champion, champion, level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items,
    state: o.state ? { ['champion:' + champion]: o.state } : undefined,
    distance: 100, movement: 'stand', crit: 'never', targets, timeline: steps.map(x => typeof x === 'string' ? { do: x } : x),
  }, deps);
}
const minion = (hp = 30000, type: TargetSpec['minion'] = 'caster'): TargetSpec => ({ hp, armor: 0, mr: 0, minion: type });
const dummy = (hp = 30000): TargetSpec => ({ hp, armor: 0, mr: 0 });
const monster = (hp = 30000): TargetSpec => ({ hp, armor: 0, mr: 0, champion: false });
const hits = (r: ScenarioResult, label: string, target = 0) => r.countedDamages.filter(d => d.label === label && d.target === target);
const starting = (r: ScenarioResult, label: string, target = 0) => r.countedDamages.filter(d => d.label.startsWith(label) && d.target === target);
const heal = (r: ScenarioResult, label: string) => r.heals.filter(h => h.label === label).reduce((sum, h) => sum + h.final, 0);
const near = (x: number, y: number, eps = 1e-6) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);

test('Aatrox: a minion takes 65% of The Darkin Blade at level 11, a doubled chain with no pull, and heals him for a quarter', () => {
  const steps = ['Q', 'W', 'AA', { wait: 3 }];
  const m = run('Aatrox', steps, [minion()]), d = run('Aatrox', steps, [dummy()]), n = run('Aatrox', steps, [monster()]);
  near(hits(m, 'Q1 sweet spot')[0].raw / hits(d, 'Q1 sweet spot')[0].raw, 0.65);
  near(hits(run('Aatrox', ['Q'], [minion()], { level: 1, ranks: { Q: 1 } }), 'Q1 sweet spot')[0].raw
    / hits(run('Aatrox', ['Q'], [dummy()], { level: 1, ranks: { Q: 1 } }), 'Q1 sweet spot')[0].raw, 0.55);
  near(hits(m, 'W Infernal Chains')[0].raw, 2 * hits(d, 'W Infernal Chains')[0].raw);
  assert.equal(hits(m, 'W chain pull').length, 0);
  assert.equal(hits(d, 'W chain pull').length, 1);
  // Deathbringer Stance: the same damage, a quarter of the healing.
  near(hits(m, 'Deathbringer Stance')[0].raw, hits(d, 'Deathbringer Stance')[0].raw);
  near(heal(m, 'Deathbringer Stance'), 0.25 * hits(m, 'Deathbringer Stance')[0].final);
  near(heal(d, 'Deathbringer Stance'), hits(d, 'Deathbringer Stance')[0].final);
  // A monster is as before: full blade, a pull, no empowered attack.
  near(hits(n, 'Q1 sweet spot')[0].raw, hits(d, 'Q1 sweet spot')[0].raw);
  assert.equal(hits(n, 'W chain pull').length, 1);
  assert.equal(hits(n, 'Deathbringer Stance').length, 0);
});

test('Ahri: a Fox-Fire flame deals double damage to a minion below 20% health', () => {
  const o = { level: 1, ranks: { W: 1 } };
  // The first flame deals 40 and leaves 6 of 46 health.
  const m = run('Ahri', ['W', { wait: 3 }], [minion(46)], o), d = run('Ahri', ['W', { wait: 3 }], [dummy(46)], o);
  near(hits(m, 'W flame 1')[0].raw, 40);
  near(hits(m, 'W flame 2')[0].raw, 2 * 16);
  near(hits(d, 'W flame 2')[0].raw, 16);
  // Above the threshold the flames are the usual ones.
  const healthy = run('Ahri', ['W', { wait: 3 }], [minion(100)], o);
  assert.deepEqual(starting(healthy, 'W flame').map(x => x.raw), [40, 16, 16]);
});

test('Aphelios: Infernum splashes minions for 23% of the attack, 30% from level 9', () => {
  for (const [level, share, others] of [[5, 0.23, 0.75], [11, 0.3, 1]]) {
    const r = run('Aphelios', ['AA', { wait: 1 }], [dummy(), minion(), monster(), dummy()], { level, state: { w1: 4 } });
    const attack = hits(r, 'AA (Infernum)')[0].raw;
    near(hits(r, 'Infernum (splash)', 1)[0].raw / attack, share);
    near(hits(r, 'Infernum (splash)', 2)[0].raw / attack, others);
    near(hits(r, 'Infernum (splash)', 3)[0].raw / attack, others);
  }
});

test('Aurora: the returning bolt of Twofold Hex deals 40% to minions', () => {
  const steps = ['Q', { wait: 0.6 }, 'Q', { wait: 1 }];
  const m = run('Aurora', steps, [minion()]), d = run('Aurora', steps, [dummy()]), n = run('Aurora', steps, [monster()]);
  near(hits(m, 'Q1 Twofold Hex')[0].raw, hits(d, 'Q1 Twofold Hex')[0].raw);
  // Both targets miss the same share of health, so the missing-health growth cancels out.
  near(hits(m, 'Q2 return')[0].raw / hits(d, 'Q2 return')[0].raw, 0.4, 1e-3);
  near(hits(n, 'Q2 return')[0].raw, hits(d, 'Q2 return')[0].raw);
});

test('Gwen: snips deal 80% to minions and eleven times their damage below 20% health; A Thousand Cuts is uncapped and adds a flat bonus below 40%', () => {
  const m = run('Gwen', ['Q', { wait: 1 }], [minion(1000)]), d = run('Gwen', ['Q', { wait: 1 }], [dummy(1000)]), n = run('Gwen', ['Q', { wait: 1 }], [monster(1000)]);
  for (const label of ['Snip Snip!', 'Snip Snip! (center)', 'Snip Snip! · final snip', 'Snip Snip! · final snip (center)']) {
    near(hits(m, label)[0].raw / hits(d, label)[0].raw, 0.8);
    near(hits(n, label)[0].raw, hits(d, label)[0].raw);
  }
  // 1% of 1000 health: not capped on a minion, capped at 3 (+5% AP) on a monster.
  near(hits(m, 'A Thousand Cuts')[0].raw, 10);
  near(hits(d, 'A Thousand Cuts')[0].raw, 10);
  near(hits(n, 'A Thousand Cuts')[0].raw, 3);
  // Level 1, four attacks on 300 health: A Thousand Cuts deals 1% of it, plus 8 once the minion is below 40%.
  const steps = ['AA', 'AA', 'AA', 'AA', 'Q', { wait: 1 }], o = { level: 1, ranks: { Q: 1 } };
  const low = run('Gwen', steps, [minion(300)], o), other = run('Gwen', steps, [dummy(300)], o);
  assert.deepEqual(hits(low, 'A Thousand Cuts').map(x => x.raw), [3, 3, 3 + 8, 3 + 8]);
  assert.deepEqual(hits(other, 'A Thousand Cuts').slice(0, 4).map(x => x.raw), [3, 3, 3, 3]);
  // The minion is left at 20 of 300: the snip executes it for eleven times its damage.
  near(hits(low, 'A Thousand Cuts')[3].hpAfter, 20);
  near(hits(low, 'Snip Snip!')[0].raw, 11 * hits(other, 'Snip Snip!')[0].raw);
});

test('Hwei: Severing Bolt deals 50% to minions, Molten Fissure and its lava 60%', () => {
  const bolt = [{ do: 'Q', spell: 'QW' }, { wait: 3 }], fissure = [{ do: 'Q', spell: 'QE', lava: 0.5 }, { wait: 3 }];
  near(hits(run('Hwei', bolt, [minion()]), 'Severing Bolt')[0].raw / hits(run('Hwei', bolt, [dummy()]), 'Severing Bolt')[0].raw, 0.5);
  const m = run('Hwei', fissure, [minion()]), d = run('Hwei', fissure, [dummy()]), n = run('Hwei', fissure, [monster()]);
  near(hits(m, 'Molten Fissure')[0].raw / hits(d, 'Molten Fissure')[0].raw, 0.6);
  assert.equal(hits(m, 'Molten Fissure · lava').length, 2);
  for (const tick of hits(m, 'Molten Fissure · lava')) near(tick.raw / hits(d, 'Molten Fissure · lava')[0].raw, 0.6);
  near(hits(n, 'Molten Fissure')[0].raw, hits(d, 'Molten Fissure')[0].raw);
});

test('Kai\'Sa: every Icathian Rain missile hits a minion in full, and for double below 35% health', () => {
  const d = hits(run('Kaisa', ['Q', { wait: 2 }], [dummy(1000)]), 'Icathian Rain').map(x => x.raw);
  const full = d[0];
  assert.deepEqual(d.slice(1), Array(5).fill(full * 0.25));
  assert.deepEqual(hits(run('Kaisa', ['Q', { wait: 2 }], [minion(1000)]), 'Icathian Rain').map(x => x.raw), Array(6).fill(full));
  // 500 health: four missiles leave 120 (24%), the fifth one is doubled.
  const low = hits(run('Kaisa', ['Q', { wait: 2 }], [minion(500)]), 'Icathian Rain').map(x => x.raw);
  assert.deepEqual(low, [full, full, full, full, 2 * full]);
});

test('Katarina: a dagger\'s slash applies on-hit effects to champions, not to minions', () => {
  // Nashor's Tooth: once from Shunpo, once more from the dagger on a champion.
  const steps = ['Q', 'E', { wait: 2 }];
  const m = run('Katarina', steps, [minion()], { items: [3115] }), d = run('Katarina', steps, [dummy()], { items: [3115] });
  near(hits(m, 'Sinister Steel (dagger)')[0].raw, hits(d, 'Sinister Steel (dagger)')[0].raw);
  assert.equal(starting(m, 'Nashor\'s Tooth').length, 1);
  assert.equal(starting(d, 'Nashor\'s Tooth').length, 2);
});

test('Kindred: Wolf bites a minion like a champion, without the monster bonus and cap', () => {
  const steps = ['W', { wait: 3 }];
  const m = hits(run('Kindred', steps, [minion(2000)]), "Wolf's Frenzy"), d = hits(run('Kindred', steps, [dummy(2000)]), "Wolf's Frenzy");
  const n = hits(run('Kindred', steps, [monster(2000)]), "Wolf's Frenzy");
  assert.ok(m.length > 1);
  assert.deepEqual(m.map(x => x.raw), d.map(x => x.raw));
  assert.ok(n[0].raw > d[0].raw * 1.5, 'a monster still takes the 165% bite');
});

test('LeBlanc: the sigil and its mimicked copy deal 10 (+8 per level) more to minions, the mark does not', () => {
  const steps = ['Q', 'W', { do: 'R', spell: 'Q' }, { wait: 2 }];
  const m = run('Leblanc', steps, [minion()]), d = run('Leblanc', steps, [dummy()]), n = run('Leblanc', steps, [monster()]);
  near(hits(m, 'Sigil of Malice')[0].raw - hits(d, 'Sigil of Malice')[0].raw, 10 + 8 * 10);
  near(hits(m, 'Mimic: Sigil of Malice')[0].raw - hits(d, 'Mimic: Sigil of Malice')[0].raw, 10 + 8 * 10);
  near(hits(m, 'Sigil of Malice · mark')[0].raw, hits(d, 'Sigil of Malice · mark')[0].raw);
  near(hits(n, 'Sigil of Malice')[0].raw, hits(d, 'Sigil of Malice')[0].raw);
});

test('Malzahar: Voidlings deal triple damage to a minion with Malefic Visions, which kills a minion left at 30 health or less', () => {
  const steps = ['W', { wait: 3 }, 'E', { wait: 5 }], o = { state: { swarm: 0 } };
  const m = run('Malzahar', steps, [minion()], o), d = run('Malzahar', steps, [dummy()], o);
  const base = hits(d, 'Voidling 1')[0].raw;
  assert.ok(hits(d, 'Voidling 1').every(x => Math.abs(x.raw - base) < 1e-9));
  const visions = hits(m, 'Malefic Visions');
  const from = visions[0].t, to = visions.at(-1)!.t;
  const bites = hits(m, 'Voidling 1');
  assert.ok(bites.some(x => x.t < from) && bites.some(x => x.t > to));
  // The visions start with the cast, 0.25 s before their first tick.
  for (const bite of bites) near(bite.raw, bite.t > from - 0.25 && bite.t <= to ? 3 * base : base);
  assert.equal(bites.filter(x => Math.abs(x.raw - 3 * base) < 1e-9).length, 3);
  // Level 11: the threshold is 30. Ticks of 9.375 leave 26.875 of 130 after the eleventh.
  const kill = run('Malzahar', ['E', { wait: 5 }], [minion(130)]), alive = run('Malzahar', ['E', { wait: 5 }], [dummy(130)]);
  assert.equal(hits(kill, 'Malefic Visions').length, 11);
  near(hits(kill, 'Malefic Visions · execute')[0].final, 26.875);
  assert.equal(kill.targetHp.left, 0);
  assert.equal(hits(alive, 'Malefic Visions · execute').length, 0);
  assert.equal(hits(alive, 'Malefic Visions').length, 14);
});

test('Mel: Solar Snare deals 50% to minions and the flat part of Overwhelm is 55% against them', () => {
  const steps = ['E', { wait: 2 }];
  const m = run('Mel', steps, [minion()]), d = run('Mel', steps, [dummy()]), n = run('Mel', steps, [monster()]);
  near(hits(m, 'Solar Snare')[0].raw / hits(d, 'Solar Snare')[0].raw, 0.5);
  assert.equal(hits(m, 'Solar Snare · field').length, hits(d, 'Solar Snare · field').length);
  for (const tick of hits(m, 'Solar Snare · field')) near(tick.raw / hits(d, 'Solar Snare · field')[0].raw, 0.5);
  near(hits(n, 'Solar Snare')[0].raw, hits(d, 'Solar Snare')[0].raw);
  // Level 1, one stack stored: 50 + 2 on a champion, 27.5 + 2 on a minion. Two attacks of 52 leave 40 of 144 health.
  const o = { level: 1, ranks: { Q: 1 } };
  const kill = run('Mel', ['AA', 'AA', { wait: 2 }], [dummy(144)], o), alive = run('Mel', ['AA', 'AA', { wait: 2 }], [minion(144)], o);
  near(hits(kill, 'Overwhelm (1)')[0].raw, 52);
  assert.equal(starting(alive, 'Overwhelm').length, 0);
  // 125 health: 21 left, under the 29.5 stored against a minion.
  near(hits(run('Mel', ['AA', 'AA', { wait: 2 }], [minion(125)], o), 'Overwhelm (1)')[0].raw, 0.55 * 50 + 2);
});

test('Seraphine: Beat Drop deals 70% to minions', () => {
  const m = run('Seraphine', ['E', { wait: 2 }], [minion()]), d = run('Seraphine', ['E', { wait: 2 }], [dummy()]), n = run('Seraphine', ['E', { wait: 2 }], [monster()]);
  assert.ok(starting(m, 'Beat Drop').length >= 1);
  starting(m, 'Beat Drop').forEach((x, i) => near(x.raw / starting(d, 'Beat Drop')[i].raw, 0.7));
  near(starting(n, 'Beat Drop')[0].raw, starting(d, 'Beat Drop')[0].raw);
});

test('Smolder: MMOOOMMMM! deals half damage to minions, in the centre too', () => {
  for (const center of [true, false]) {
    const steps = [{ do: 'R', center }, { wait: 3 }];
    const label = center ? 'MMOOOMMMM! · centre' : 'MMOOOMMMM!';
    const d = hits(run('Smolder', steps, [dummy()]), label)[0].raw;
    near(hits(run('Smolder', steps, [minion()]), label)[0].raw, 0.5 * d);
    near(hits(run('Smolder', steps, [monster()]), label)[0].raw, d);
  }
});

test('Udyr: Awakened lightning has a minimum against minions and the storm deals a level-based share to them', () => {
  const o = { level: 11, ranks: { Q: 5, W: 1, E: 1, R: 4 } };
  const claw = ['Q', 'Q', 'AA', { wait: 2 }];
  const m = hits(run('Udyr', claw, [minion(1200)], o), 'Wilding Claw (lightning)'), d = hits(run('Udyr', claw, [dummy(1200)], o), 'Wilding Claw (lightning)');
  assert.equal(m.length, 6);
  // 40 to 160 over levels 1 to 18: more than the strike's share of 1200 health.
  for (const strike of m) near(strike.raw, 40 + 120 * 10 / 17);
  assert.ok(d.every(x => x.raw < 40));
  // A big minion takes the usual share of its health.
  near(hits(run('Udyr', claw, [minion(30000)], o), 'Wilding Claw (lightning)')[0].raw, hits(run('Udyr', claw, [dummy(30000)], o), 'Wilding Claw (lightning)')[0].raw);
  for (const [level, share] of [[1, 0.5], [6, 0.6], [11, 0.7], [16, 0.8]]) {
    const ranks = { R: 1 };
    const storm = hits(run('Udyr', ['R', { wait: 5 }], [minion()], { level, ranks }), 'Wingborne Storm');
    const full = hits(run('Udyr', ['R', { wait: 5 }], [dummy()], { level, ranks }), 'Wingborne Storm');
    assert.equal(storm.length, full.length);
    near(storm[0].raw / full[0].raw, share);
    near(hits(run('Udyr', ['R', { wait: 5 }], [monster()], { level, ranks }), 'Wingborne Storm')[0].raw, full[0].raw);
  }
});

test('Viktor: the aftershock of an augmented Hextech Ray deals half damage to minions', () => {
  const steps = ['E', { wait: 3 }], o = { state: { augE: true } };
  const m = run('Viktor', steps, [minion()], o), d = run('Viktor', steps, [dummy()], o), n = run('Viktor', steps, [monster()], o);
  near(hits(m, 'Hextech Ray')[0].raw, hits(d, 'Hextech Ray')[0].raw);
  near(hits(m, 'Aftershock')[0].raw, 0.5 * hits(d, 'Aftershock')[0].raw);
  near(hits(n, 'Aftershock')[0].raw, hits(d, 'Aftershock')[0].raw);
});

test('Volibear: Sky Splitter is capped against a minion', () => {
  const o = { level: 4, ranks: { Q: 1, W: 1, E: 1, R: 1 } };
  const steps = ['E', { wait: 3 }];
  // Rank 1: 80 (+11% of 3000 health) = 410, capped at 150.
  near(hits(run('Volibear', steps, [minion(3000, 'siege')], o), 'Sky Splitter')[0].raw, 150);
  near(hits(run('Volibear', steps, [dummy(3000)], o), 'Sky Splitter')[0].raw, 410);
  near(hits(run('Volibear', steps, [monster(3000)], o), 'Sky Splitter')[0].raw, 410);
  // Under the cap nothing changes.
  near(hits(run('Volibear', steps, [minion(500)], o), 'Sky Splitter')[0].raw, 80 + 0.11 * 500);
});

test('Xayah: Bladecaller\'s feathers deal half damage to minions', () => {
  const steps = ['Q', 'E', { wait: 2 }];
  const m = hits(run('Xayah', steps, [minion()]), 'Bladecaller'), d = hits(run('Xayah', steps, [dummy()]), 'Bladecaller');
  assert.ok(m.length >= 1 && m.length === d.length);
  m.forEach((x, i) => near(x.raw, 0.5 * d[i].raw));
  near(hits(run('Xayah', steps, [monster()]), 'Bladecaller')[0].raw, d[0].raw);
  near(hits(run('Xayah', steps, [minion()]), 'Double Daggers')[0].raw, hits(run('Xayah', steps, [dummy()]), 'Double Daggers')[0].raw);
});

test('Yone: Spirit Cleave has a minimum against minions: 40 at level 1, 170 at 11, 410 at 18', () => {
  const total = (r: ScenarioResult) => starting(r, 'Spirit Cleave').reduce((sum, x) => sum + x.raw, 0);
  for (const [level, floor] of [[1, 40], [8, 110], [11, 170], [18, 410]]) {
    const o = { level, ranks: { W: 1 } };
    // Rank 1: 10 (+8% of 500 health) = 50.
    near(total(run('Yone', ['W', { wait: 2 }], [minion(500)], o)), Math.max(50, floor));
    near(total(run('Yone', ['W', { wait: 2 }], [dummy(500)], o)), 50);
    near(total(run('Yone', ['W', { wait: 2 }], [monster(500)], o)), 50);
  }
  // Above the minimum the damage is the usual one, half physical and half magic.
  const big = starting(run('Yone', ['W', { wait: 2 }], [minion(5000)], { level: 11, ranks: { W: 1 } }), 'Spirit Cleave');
  assert.deepEqual(big.map(x => [x.type, x.raw]), [['physical', 205], ['magic', 205]]);
});

test('Yunara: Arc of Judgment deals 50%, 75% and 100% to minions by level, its bead executes them, and spread attacks deal 250% to low ones', () => {
  const ranks = { Q: 1, W: 3 };
  for (const [level, share] of [[5, 0.5], [9, 0.75], [13, 1]]) {
    const d = hits(run('Yunara', ['W', { wait: 2 }], [dummy()], { level, ranks }), 'Arc of Judgment')[0].raw;
    near(hits(run('Yunara', ['W', { wait: 2 }], [minion()], { level, ranks }), 'Arc of Judgment')[0].raw, share * d);
    near(hits(run('Yunara', ['W', { wait: 2 }], [monster()], { level, ranks }), 'Arc of Judgment')[0].raw, d);
  }
  // Level 5: 67.5 on the hit and 10.125 a tick. 130 health: the first tick leaves 52.375, within six more ticks.
  const linger = [{ do: 'W', linger: 4 }, { wait: 2 }], o = { level: 5, ranks };
  const kill = run('Yunara', linger, [minion(130)], o);
  assert.equal(hits(kill, 'Arc of Judgment (linger)').length, 1);
  near(hits(kill, 'Arc of Judgment (execute)')[0].final, 130 - 67.5 - 10.125);
  // 300 health is out of reach of the execute, and a target that is not a minion is never executed.
  const safe = run('Yunara', linger, [minion(300)], o), other = run('Yunara', linger, [dummy(240)], o);
  assert.equal(hits(safe, 'Arc of Judgment (linger)').length, 4);
  assert.equal(hits(safe, 'Arc of Judgment (execute)').length, 0);
  assert.equal(hits(other, 'Arc of Judgment (linger)').length, 4);
  assert.equal(hits(other, 'Arc of Judgment (execute)').length, 0);
  // Spread attacks: a minion and a dummy of 100 health next to the target. The third attack finds them at 23.6%.
  const spread = run('Yunara', ['Q', 'AA', 'AA', 'AA', { wait: 1 }], [dummy(), minion(100), dummy(100)], { state: { stacks: 8 } });
  const onMinion = hits(spread, 'Cultivation of Spirit (spread)', 1), onDummy = hits(spread, 'Cultivation of Spirit (spread)', 2);
  assert.equal(onMinion.length, 3);
  near(onMinion[1].raw, onDummy[1].raw);
  near(onMinion[2].raw, 2.5 * onDummy[2].raw);
});
