// Kit-specific mechanics of Xayah, Yone, Yunara, Ziggs and Aphelios. These are model tests:
// mechanics/champions/<Alias>.md lists the sources and verification/CHAMPION_TESTS.md the open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { weaponOrder } from '../src/combat/kits/Aphelios.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; items?: number[]; state?: Record<string, number | boolean>; ranks?: Record<string, number>; targets?: object[]; crit?: 'never' | 'always' | 'average' }
function make(alias: string, distance = 100, o: Options = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items ?? [],
    state: o.state ? { ['champion:' + alias]: o.state } : undefined }, KITS[alias],
    o.targets ?? [{ hp: 30000, champion: true }, { hp: 25000 }], { movement: 'stand', distance, crit: o.crit ?? 'never' });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (string | Action)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  s.finish();
  return s;
}
const labelled = (s: Sim, label: string) => s.damages.filter(d => d.label === label);
const starting = (s: Sim, label: string) => s.damages.filter(d => d.label.startsWith(label));
const near = (x: number, y: number, eps = 1e-5) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);

// ------------------------------------------------------------------ Xayah

test('Xayah: Bladecaller recalls the feathers of the daggers, the attacks and Featherstorm, each 5% weaker', () => {
  const s = play(make('Xayah'), 'Q', 'AA', 'AA', 'R', 'E', { wait: 1 });
  const blades = labelled(s, 'Bladecaller').filter(d => d.target === 0);
  assert.equal(blades.length, 2 + 2 + 5);
  blades.forEach((d, i) => near(d.raw / blades[0].raw, 1 - 0.05 * i));
  assert.equal(s.targets[0].cc.filter(c => c.type === 'root').length, 1, 'the third feather roots');
  near(s.targets[0].cc[0].until - s.targets[0].cc[0].t, 1.25);
  near(s.targets[0].cc[0].t, blades[2].t);
});

test('Xayah: attacks leave feathers only with Clean Cuts; the option limits the feathers that hit', () => {
  const plain = play(make('Xayah'), 'AA', 'AA', 'E', { wait: 1 });
  assert.equal(labelled(plain, 'Bladecaller').length, 0);
  assert.match(plain.warnings.join(' '), /no feathers/);
  const some = play(make('Xayah'), 'Q', 'AA', 'AA', { do: 'E', feathers: 2 }, { wait: 1 });
  assert.equal(labelled(some, 'Bladecaller').length, 2);
});

test('Xayah: Deadly Plumage adds 25% of each attack and the daggers hit the second enemy for less', () => {
  const s = play(make('Xayah'), 'W', 'AA', { do: 'Q', targets: 2 }, { wait: 1 });
  near(labelled(s, 'Deadly Plumage')[0].raw / labelled(s, 'AA')[0].raw, 0.25);
  const daggers = labelled(s, 'Double Daggers');
  assert.equal(daggers.length, 4);
  assert.ok(daggers.find(d => d.target === 1)!.raw < daggers.find(d => d.target === 0)!.raw);
});

test('Xayah: two casts give five Clean Cuts, not six', () => {
  const s = play(make('Xayah'), 'Q', 'W', 'AA', 'AA', 'AA', 'AA', 'AA', 'AA', 'AA', 'E', { wait: 1 });
  assert.equal(labelled(s, 'Bladecaller').filter(d => d.target === 0).length, 2 + 5);
});

test('Xayah: measured dagger and feather timings (XA1, XA2)', () => {
  const s = play(make('Xayah', 525, { level: 2, ranks: { Q: 1, E: 1 } }), 'Q', { wait: 1 }, 'E', { wait: 1 });
  const end = s.spans[0].busyEnd;
  near(end - s.spans[0].start, 0.248, 0.002);
  const daggers = labelled(s, 'Double Daggers');
  near(daggers[0].t - end, 0.35, 1e-6);
  near(daggers[1].t - end, 0.6, 1e-6);
  const blades = labelled(s, 'Bladecaller');
  assert.equal(blades.length, 2);
  near(blades[0].t - s.spans[1].start, 0.368, 0.002);
  near(blades[1].t, blades[0].t);
  const fast = play(make('Xayah', 525, { level: 2, ranks: { Q: 1 }, items: [3085, 3046, 1042] }), 'Q', { wait: 1 });
  const bonus = (fast.stat('attackSpeed') / 0.658 - 1) * 100;
  near(fast.spans[0].busyEnd - fast.spans[0].start, Math.max(0.1, 0.25 - 0.0007 * bonus), 1e-6);
});

// ------------------------------------------------------------------ Yone

test('Yone: critical strike chance is doubled, the excess becomes attack damage, crits deal 5% less', () => {
  const bare = make('Yone');
  const one = make('Yone', 100, { items: [3031] });
  const three = make('Yone', 100, { items: [3031, 3036, 3033] });
  near(one.stat('critChance'), 2 * 0.25);
  assert.ok(three.stat('critChance') >= 1);
  near(three.stat('critDamage') / (one.stat('critDamage')), 1, 1e-9);
  assert.ok(one.stat('critDamage') < 2.4 && bare.stat('critDamage') < 2);
});

test('Yone: every second attack is split into physical and magic damage', () => {
  const s = play(make('Yone'), 'AA', 'AA', 'AA', 'AA');
  assert.equal(labelled(s, 'AA (Azakana)').length, 2);
  const magic = labelled(s, 'AA (Azakana)')[0];
  assert.equal(magic.type, 'magic');
});

test('Yone: the third Mortal Steel dashes and knocks up; Soul Unbound repeats a share of the damage as true damage', () => {
  const s = play(make('Yone'), 'Q', { wait: 3 }, 'Q', { wait: 3 }, 'Q', { wait: 1 });
  assert.equal(labelled(s, 'Mortal Steel').length, 2);
  assert.equal(labelled(s, 'Mortal Steel (dash)').length, 1);
  const e = play(make('Yone'), 'E', 'Q', 'AA', 'E', { wait: 1 });
  const stored = e.damages.filter(d => d.label !== 'Soul Unbound').reduce((sum, d) => sum + d.final, 0);
  const mark = labelled(e, 'Soul Unbound');
  assert.equal(mark.length, 1);
  assert.equal(mark[0].type, 'true');
  near(mark[0].raw / stored, e.dv('E', 'DeathmarkPercent'), 1e-6);
  const auto = play(make('Yone'), 'E', 'Q', { wait: 6 });
  assert.equal(labelled(auto, 'Soul Unbound').length, 1, 'the return comes by itself after 5 s');
});

test('Yone: measured casts and cooldowns (YO1, YO2)', () => {
  const bare = play(make('Yone', 100, { level: 3, ranks: { Q: 1, W: 1, E: 1 } }), 'Q', 'W', { wait: 1 });
  near(bare.spans[0].busyEnd - bare.spans[0].start, 0.343, 0.01);
  near(bare.spans[1].busyEnd - bare.spans[1].start, 0.489, 0.01);
  const fast = make('Yone', 100, { level: 3, ranks: { Q: 1, W: 1, E: 1 }, items: [3046, 3085, 1042] });
  play(fast, 'Q', 'W', { wait: 1 });
  assert.ok(fast.stat('attackSpeed') / 0.625 - 1 > 1.12);
  near(fast.cooldownUntil.Q - fast.spans[0].start, 4 / 3, 1e-3);
  near(fast.cooldownUntil.W - fast.spans[1].start, 6, 1e-3);
  near(fast.spans[0].busyEnd - fast.spans[0].start, 0.175, 0.01);
  const e = play(make('Yone'), 'E', { wait: 1 }, 'E', { wait: 1 });
  const back = e.spans[1].busyEnd;
  near(e.cooldownUntil.E - back, e.cooldownOf('E'), 1e-6);
  const auto = play(make('Yone'), 'E', { wait: 6 });
  near(auto.cooldownUntil.E - 5, auto.cooldownOf('E'), 1e-6);
});

// ------------------------------------------------------------------ Yunara

test('Yunara: Cultivation of Spirit needs eight stacks, spreads attacks and stops stack gain', () => {
  const empty = play(make('Yunara', 100, { state: { stacks: 0 } }), 'Q');
  assert.match(empty.warnings.join(' '), /8 Unleash stacks/);
  const s = play(make('Yunara', 100, { state: { stacks: 0 } }), 'AA', 'AA', 'AA', 'AA', { wait: 0.5 }, 'Q', 'AA', { wait: 1 });
  assert.deepEqual(s.warnings, []);
  assert.equal(labelled(s, 'Cultivation of Spirit (on-hit)').length, 5);
  assert.equal(labelled(s, 'Cultivation of Spirit (active)').length, 1);
  const spread = labelled(s, 'Cultivation of Spirit (spread)');
  assert.equal(spread.length, 1);
  assert.equal(spread[0].target, 1);
  near(spread[0].raw / labelled(s, 'AA')[4].raw, 0.3);
});

test('Yunara: the fight starts without stacks unless they are set; Cultivation of Spirit resets the attack timer', () => {
  assert.match(play(make('Yunara'), 'Q').warnings.join(' '), /8 Unleash stacks/);
  const s = play(make('Yunara', 100, { state: { stacks: 8 } }), 'AA', 'Q', 'AA', { wait: 1 });
  assert.deepEqual(s.warnings, []);
  const attacks = s.spans.filter(x => x.row === 'AA');
  const q = s.spans.find(x => x.row === 'Q')!;
  near(attacks[1].start, q.start, 1e-6);
  const plain = play(make('Yunara', 100, { state: { stacks: 8 } }), 'AA', 'AA');
  assert.ok(plain.spans[1].start > attacks[1].start + 0.3);
});

test('Yunara: spread attacks carry on-hit effects at 30% (YU2)', () => {
  const s = play(make('Yunara', 100, { level: 1, ranks: { Q: 1 }, items: [1043], state: { stacks: 8 } }), 'Q', 'AA', { wait: 1 });
  const side = s.damages.filter(d => d.target === 1);
  const own = labelled(s, 'Cultivation of Spirit (on-hit)')[0].raw + labelled(s, 'Cultivation of Spirit (active)')[0].raw;
  near(labelled(s, 'Cultivation of Spirit (spread on-hit)')[0].raw, own * 0.3);
  assert.ok(side.some(d => Math.abs(d.raw - 15 * 0.3) < 1e-6), 'Recurve Bow: 30% of 15 · ' + side.map(d => d.label + ' ' + d.raw.toFixed(2)).join(', '));
  assert.equal(side.length, 3);
});

test('Yunara: Spellblade stays on the main target, Nashor\'s on-hit spreads at 30%', () => {
  const tri = play(make('Yunara', 100, { level: 1, ranks: { Q: 1 }, items: [3078], state: { stacks: 8 } }), 'Q', 'AA', { wait: 1 });
  const side = tri.damages.filter(d => d.target === 1);
  assert.equal(side.length, 2, side.map(d => d.label + ' ' + d.raw.toFixed(1)).join(', '));
  assert.ok(tri.damages.some(d => d.target === 0 && /Spellblade/i.test(d.label)));
  const nashor = play(make('Yunara', 100, { level: 1, ranks: { Q: 1 }, items: [3115], state: { stacks: 8 } }), 'Q', 'AA', { wait: 1 });
  const main = nashor.damages.filter(d => d.target === 0 && d.type === 'magic').reduce((a, d) => a + d.raw, 0);
  const spread = nashor.damages.filter(d => d.target === 1 && d.type === 'magic').reduce((a, d) => a + d.raw, 0);
  near(spread / main, 0.3, 1e-6);
});

test('Ziggs: mines thrown 550 units hit 0.82 s after the cast (ZI1)', () => {
  const s = play(make('Ziggs', 550), 'E', { wait: 2 });
  near(starting(s, 'Hexplosive Minefield')[0].t, 0.25 + 0.82, 1e-3);
});

test('Yunara: transcended, the arc is an instant-hit Arc of Ruin and both replaced abilities are free', () => {
  const s = play(make('Yunara', 500), 'R', 'W', 'E', { wait: 1 });
  const ruin = labelled(s, 'Arc of Ruin');
  assert.equal(ruin.length, 1);
  near(ruin[0].raw, s.calc('R', 'Calc_RW_Damage'));
  assert.equal(s.manaSpent, 100);
  const plain = play(make('Yunara', 500), { do: 'W', linger: 4 }, { wait: 2 });
  assert.equal(labelled(plain, 'Arc of Judgment').length, 1);
  assert.equal(labelled(plain, 'Arc of Judgment (linger)').length, 4);
  // 10 s cooldown outside the data.
  const cd = plain.cooldownUntil.W - plain.spans[0].busyEnd;
  near(cd, 10 * 100 / (100 + plain.stat('basicAbilityHaste')), 1e-6);
});

test('Yunara: Vow of the First Lands repeats a tenth of a crit as magic damage', () => {
  const s = play(make('Yunara', 100, { items: [3031], crit: 'always' }), 'AA');
  const vow = labelled(s, 'Vow of the First Lands');
  assert.equal(vow.length, 1);
  near(vow[0].raw / labelled(s, 'AA')[0].raw, 0.1 + 0.001 * s.stat('ap'), 1e-6);
});

// ------------------------------------------------------------------ Ziggs

test('Ziggs: three mines hit by default, the first in full and the rest at 40%; the option goes up to eleven', () => {
  const s = play(make('Ziggs'), 'E', { wait: 2 });
  const mines = starting(s, 'Hexplosive Minefield');
  assert.equal(mines.length, 3);
  near(mines[1].raw / mines[0].raw, 0.4);
  near(mines[2].raw / mines[0].raw, 0.4);
  assert.equal(starting(play(make('Ziggs'), { do: 'E', mines: 11 }, { wait: 2 }), 'Hexplosive Minefield').length, 11);
  assert.equal(starting(play(make('Ziggs'), { do: 'E', mines: 40 }, { wait: 2 }), 'Hexplosive Minefield').length, 11);
});

test('Ziggs: Short Fuse is ready at the start and comes back sooner with ability casts', () => {
  const slow = play(make('Ziggs'), 'AA', { wait: 7 }, 'AA', { wait: 1 });
  assert.equal(labelled(slow, 'Short Fuse').length, 1);
  const fast = play(make('Ziggs'), 'AA', { wait: 0.5 }, 'Q', 'W', { wait: 5 }, 'AA', { wait: 1 });
  assert.equal(labelled(fast, 'Short Fuse').length, 2);
});

test('Ziggs: the bomb bounces past 850 units, the Mega Inferno Bomb lands 1.617 s after the cast starts', () => {
  const close = play(make('Ziggs', 800), 'Q', { wait: 2 });
  const far = play(make('Ziggs', 1100), 'Q', { wait: 2 });
  near(labelled(close, 'Bouncing Bomb')[0].t, 0.25 + 800 / 1700, 1e-6);
  near(labelled(far, 'Bouncing Bomb')[0].t, 0.25 + 850 / 1700 + 0.495, 1e-6);
  const r = play(make('Ziggs', 1500), 'R', { wait: 3 });
  near(labelled(r, 'Mega Inferno Bomb')[0].t, 1.617, 1e-6);
  const edge = play(make('Ziggs', 1500), { do: 'R', center: false }, { wait: 3 });
  assert.ok(labelled(edge, 'Mega Inferno Bomb')[0].raw < labelled(r, 'Mega Inferno Bomb')[0].raw);
});

// ------------------------------------------------------------------ Aphelios

test('Aphelios: the weapon order is free; repeats fall out and the rest follows', () => {
  assert.deepEqual(weaponOrder([4, 5, 1, 2, 3]), ['Infernum', 'Crescendum', 'Calibrum', 'Severum', 'Gravitum']);
  assert.deepEqual(weaponOrder([3, 3, 3, 3, 3]), ['Gravitum', 'Calibrum', 'Severum', 'Infernum', 'Crescendum']);
  assert.deepEqual(weaponOrder([]), ['Calibrum', 'Severum', 'Gravitum', 'Infernum', 'Crescendum']);
  const s = play(make('Aphelios', 100, { state: { w1: 4, w2: 3, w3: 1, w4: 2, w5: 5 } }), 'AA', 'W', 'AA');
  assert.equal(labelled(s, 'AA (Infernum)').length, 1);
  assert.equal(labelled(s, 'AA (Gravitum)').length, 1);
  near(labelled(s, 'AA (Infernum)')[0].raw / labelled(s, 'AA (Gravitum)')[0].raw, 1.1);
  assert.equal(labelled(s, 'Infernum (splash)').length, 1);
});

test('Aphelios: the skill points go into stats by level', () => {
  const low = make('Aphelios', 100, { level: 3 }), high = make('Aphelios', 100, { level: 18 }), none = make('Aphelios', 100, { level: 18, state: { ad: 0, as: 0, leth: 0 } });
  near(high.stat('ad') - none.stat('ad'), 6 * 4);
  near(high.stat('lethality') - none.stat('lethality'), 6 * 4.5);
  near(low.stat('lethality'), 0);
  assert.ok(low.stat('ad') > 0);
});

test('Aphelios: Moonshot marks, the next attack comes from the off-hand weapon and detonates the mark', () => {
  const s = play(make('Aphelios', 500), 'Q', 'AA', 'AA', { wait: 1 });
  assert.equal(labelled(s, 'Moonshot (Calibrum)').length + labelled(s, 'Moonshot').length, 1);
  assert.equal(labelled(s, 'AA (Severum)').length, 1);
  assert.equal(labelled(s, 'AA (Calibrum)').length, 1);
  const mark = labelled(s, 'Calibrum mark');
  assert.equal(mark.length, 1);
  near(mark[0].raw, 15 + 0.15 * (s.sheet.bonus.ad ?? 0), 1e-6);
});

test('Aphelios: an empty weapon goes to the end of the queue and each weapon keeps its own ability cooldown', () => {
  const steps: (string | Action)[] = [];
  for (let i = 0; i < 50; i++) steps.push('AA');
  steps.push('AA', 'Q', { wait: 3 });
  const s = play(make('Aphelios', 100, { targets: [{ hp: 1e6, champion: true }] }), ...steps);
  assert.equal(labelled(s, 'AA (Calibrum)').length, 50);
  assert.equal(labelled(s, 'AA (Gravitum)').length, 1, 'the next weapon replaces the empty one, the off-hand stays');
  assert.equal(labelled(s, 'Binding Eclipse').length, 1, 'the main weapon is Gravitum now and its attack slowed the enemy');
  const two = play(make('Aphelios'), 'Q', 'W', 'Q', { wait: 3 });
  assert.deepEqual(two.warnings, []);
  assert.ok(starting(two, 'Onslaught').length >= 6, 'Severum\'s ability is ready while Calibrum\'s cools down');
});

test('Aphelios: Crescendum attacks grow with chakrams, the sentry shoots with the off-hand weapon', () => {
  const s = play(make('Aphelios', 100, { state: { w1: 5, w2: 4, w3: 1, w4: 2, w5: 3 } }), 'AA', 'Q', { wait: 5 }, 'W', 'Q', { wait: 0.2 }, 'W', 'AA', { wait: 1 });
  const shots = labelled(s, 'Sentry (Infernum)');
  assert.ok(shots.length >= 3);
  const attacks = labelled(s, 'AA (Crescendum)');
  assert.equal(attacks.length, 2);
  near(attacks[1].raw, attacks[0].raw);
  const strikes = labelled(s, 'Chakram');
  assert.equal(strikes.length, 1, 'a chakram from the Duskwave volley of the off-hand Crescendum');
  near(strikes[0].raw / attacks[1].raw, 0.16);
  near(strikes[0].t - attacks[1].t, 0.333, 1e-6);
});

test('Aphelios: measured timings of Onslaught, Duskwave, the sentry and the Vigil', () => {
  const on = play(make('Aphelios', 100, { level: 2, state: { w1: 2, w2: 5, w3: 1, w4: 3, w5: 4, ad: 0, as: 0, leth: 0 } }), 'Q', { wait: 3 });
  const hits = starting(on, 'Onslaught');
  const stamps = [...new Set(hits.map(d => +d.t.toFixed(4)))];
  assert.equal(stamps.length, 6);
  assert.equal(hits.length, 7, 'the first strike deals its damage twice');
  near(stamps[0], 0.5, 1e-4);
  near(stamps.at(-1)!, 1.7, 1e-4);
  near((stamps[2] - stamps[1]) / (stamps[1] - stamps[0]), 2, 1e-2);
  assert.equal(starting(on, 'Onslaught (Crescendum)').length, 4);
  for (const as of [0.65, 1.1]) {
    const item = play(make('Aphelios', 100, { level: 2, items: as > 1 ? [3085, 3046] : [3085, 1042], state: { w1: 2, w2: 1, w3: 3, w4: 4, w5: 5, ad: 2, as: 0, leth: 0 } }), 'Q', { wait: 3 });
    const bonus = item.stat('attackSpeed') / 0.665 - 1;
    assert.equal(new Set(starting(item, 'Onslaught').map(d => +d.t.toFixed(4))).size, Math.floor(6 * (1 + bonus / 3) + 1e-9), `${as}: ${bonus}`);
  }
  const dusk = play(make('Aphelios', 100, { state: { w1: 4, w2: 1, w3: 2, w4: 3, w5: 5 } }), 'Q', { wait: 1 });
  near(labelled(dusk, 'Duskwave')[0].t, 0.15, 1e-6);
  const sentry = make('Aphelios', 100, { level: 2, state: { w1: 5, w2: 1, w3: 2, w4: 3, w5: 4, ad: 0, as: 2, leth: 0 } });
  play(sentry, 'Q', { wait: 6 });
  assert.equal(starting(sentry, 'Sentry').length, 3, '0.79 attack speed: three shots');
  near(starting(sentry, 'Sentry')[0].t - 0.25, 1.106 / sentry.stat('attackSpeed'), 1e-6);
  const r = play(make('Aphelios', 550), 'R', { wait: 2 });
  near(labelled(r, 'Moonlight Vigil')[0].t, 0.5 + 485 / 2050, 1e-6);
});

test('Aphelios: Moonlight Vigil follows with an attack of the main weapon; Infernum adds damage, Gravitum roots', () => {
  const calibrum = play(make('Aphelios', 500), 'R', { wait: 2 });
  const infernum = play(make('Aphelios', 500, { state: { w1: 4, w2: 1, w3: 2, w4: 3, w5: 5 } }), 'R', { wait: 2 });
  near(labelled(infernum, 'Moonlight Vigil')[0].raw - labelled(calibrum, 'Moonlight Vigil')[0].raw, infernum.calc('R', 'InfernumRBonusDamage'), 1e-6);
  assert.equal(labelled(calibrum, 'Moonlight Vigil attack (Calibrum)').length, 1);
  near(labelled(calibrum, 'Moonlight Vigil attack (Calibrum)')[0].t - labelled(calibrum, 'Moonlight Vigil')[0].t, 0.3, 1e-6);
  const gravitum = play(make('Aphelios', 500, { state: { w1: 3, w2: 1, w3: 2, w4: 4, w5: 5 } }), 'R', { wait: 1 }, 'Q', { wait: 2 });
  assert.deepEqual(gravitum.warnings, []);
  assert.equal(labelled(gravitum, 'Binding Eclipse').length, 1, 'the Vigil\'s Gravitum attack slowed the enemy');
});

test('Xayah: immediate Q E waits for one dagger, empty E creates no span', () => {
  const s = play(make('Xayah', 525), 'Q', 'E');
  near(s.spans[1].start, labelled(s, 'Double Daggers')[0].t);
  assert.equal(labelled(s, 'Bladecaller').length, 1);
  const empty = play(make('Xayah'), 'E');
  assert.equal(empty.spans.length, 0);
  assert.equal(empty.manaSpent, 0);
  assert.match(empty.warnings.join(' '), /no feathers/);
});

test('Aphelios: Gravitum slow must still be active after waiting for Q', () => {
  const s = play(make('Aphelios', 100, { state: { w1: 3 } }), 'AA', 'Q', 'AA', 'Q');
  assert.match(s.warnings.join(' '), /slow expired/);
  assert.equal(s.spans.filter(x => x.row === 'Q').length, 1);
  assert.equal(s.manaSpent, 60);
  assert.equal(labelled(s, 'Binding Eclipse').length, 1);
});
