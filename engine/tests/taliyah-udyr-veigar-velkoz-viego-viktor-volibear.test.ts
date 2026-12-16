// Kit-specific mechanics of Taliyah, Udyr, Veigar, Vel'Koz, Viego, Viktor and Volibear. These are model tests:
// mechanics/champions/<Alias>.md lists the sources and verification/CHAMPION_TESTS.md the open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { attackTiming } from '../src/stats.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; items?: number[]; state?: Record<string, number | boolean>; ranks?: Record<string, number>; targets?: object[] }
function make(alias: string, distance = 100, o: Options & { movement?: 'stand' | 'approach' } = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items ?? [],
    state: o.state ? { ['champion:' + alias]: o.state } : undefined }, KITS[alias],
    o.targets ?? [{ hp: 30000 }, { hp: 25000 }], { movement: o.movement ?? 'stand', distance, crit: 'never' });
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
const times = (list: { t: number }[], from = 0) => list.map(d => +(d.t - from).toFixed(3));
function probe<T>(s: Sim, t: number, read: () => T) {
  const box: { value?: T } = {};
  s.at(t, () => { box.value = read(); });
  return box;
}
const UDYR = { ranks: { Q: 6, W: 1, E: 1, R: 5 } };

// ------------------------------------------------------------------ Taliyah

test('Taliyah: five rocks, the later ones at 40%, then a boulder from the Worked Ground', () => {
  const s = play(make('Taliyah', 540), 'Q', { wait: 4 }, { do: 'Q', targets: 2 }, { wait: 2 });
  const rocks = starting(s, 'Threaded Volley').filter(d => !d.label.includes('boulder') && d.target === 0);
  // 🎮 TA1: 0.05 s after the cast from point blank, 0.6 s after the cast starts from 1000 units.
  assert.deepEqual(times(rocks, 0.25 + 0.05 + 540 * 0.0003), [0, 0.5, 1, 1.25, 1.5]);
  near(labelled(play(make('Taliyah', 1000), 'Q', { wait: 3 }), 'Threaded Volley')[0].t, 0.6);
  near(rocks[1].raw, rocks[0].raw * 0.4);
  near(rocks[0].raw, s.calc('Q', 'RockDamage'));
  const boulder = labelled(s, 'Threaded Volley (boulder)');
  near(boulder[0].raw, s.calc('Q', 'RockDamage') * 1.8);
  near(boulder[1].raw, s.calc('Q', 'RockDamage'));
  assert.equal(s.manaSpent, s.manaCost('Q') + 10);
  // The boulder takes half the cooldown and uses the ground up: the Q after it is a volley again.
  const span = s.spans.filter(x => x.row === 'Q')[1];
  near(s.cooldownUntil.Q, span.start + 0.25 + s.cooldownOf('Q') / 2);
  const off = play(make('Taliyah', 540), 'Q', { wait: 4 }, { do: 'Q', ground: false }, { wait: 2 });
  assert.equal(labelled(off, 'Threaded Volley (boulder)').length, 0);
  assert.equal(labelled(play(make('Taliyah', 540), { do: 'Q', rocks: 3 }, { wait: 3 }), 'Threaded Volley (40%)').length, 2);
});

test('Taliyah: Seismic Shove throws the enemy through the stones of Unraveled Earth', () => {
  const s = play(make('Taliyah', 400), 'E', 'W', { wait: 3 });
  // 🎮 TA2: 0.55 s after the 0.25 s cast.
  near(labelled(s, 'Unraveled Earth')[0].t, 0.8);
  const stones = labelled(s, 'Unraveled Earth (stone)').filter(d => d.target === 0);
  const shove = s.spans.find(x => x.row === 'W')!.start + 0.8;
  assert.deepEqual(times(stones, shove), [0.05, 0.05, 0.05, 0.05]);
  assert.deepEqual(stones.map(d => +(d.raw / stones[0].raw).toFixed(2)), [1, 0.75, 0.5, 0.25]);
  near(stones[0].raw, s.calc('E', 'DetonationDamage'));
  assert.ok(s.targets[0].cc.some(c => c.type === 'stun' && Math.abs(c.t - (shove + 0.8)) < 1e-6));
  // Without the stones the shove deals nothing.
  const lone = play(make('Taliyah', 400), 'W', { wait: 3 });
  assert.equal(lone.damages.length, 0);
  assert.ok(lone.targets[0].cc.some(c => c.type === 'airborne' && Math.abs(c.t - 0.8) < 1e-6));
  // 🎮 TA2: Unraveled Earth right after the shove erupts under the thrown enemy: two stones 0.1 s later.
  const late = play(make('Taliyah', 400), 'W', 'E', { wait: 3 });
  const erupted = labelled(late, 'Unraveled Earth')[0].t;
  near(erupted, 0.25 + 0.8);
  assert.deepEqual(times(labelled(late, 'Unraveled Earth (stone)').filter(d => d.target === 0), erupted), [0.1, 0.1]);
  assert.ok(late.targets[0].cc.some(c => c.type === 'stun' && Math.abs(c.t - 1.6) < 1e-6));
  assert.equal(labelled(play(make('Taliyah', 400), 'E', { do: 'W', stones: 2 }, { wait: 3 }), 'Unraveled Earth (stone)').length, 2);
});

// ------------------------------------------------------------------ Udyr

test('Udyr: a stance empowers two attacks and puts the other abilities on a 1.5 s cooldown', () => {
  const s = make('Udyr', 100, UDYR);
  const shared = probe(s, 0.1, () => [s.cooldownUntil.Q, s.cooldownUntil.R, s.cooldownUntil.W]);
  play(s, 'Q', 'AA', 'AA', 'AA', { wait: 1 });
  near(shared.value![1], 1.5);
  near(shared.value![2], 1.5);
  const claws = labelled(s, 'Wilding Claw');
  assert.equal(claws.length, 2);
  near(claws[0].raw, s.calc('Q', 'MaxHPOnHit1') * 30000);
  assert.equal(labelled(s, 'Wilding Claw (on-hit)').length, 3);
  assert.equal(labelled(s, 'Wilding Claw (lightning)').length, 0);
  // Rank 6 exists and R takes basic ability haste.
  near(s.dv('Q', 'AttackSpeedBase'), 0.8);
  assert.equal(KITS.Udyr.rankCap!('R', 11), 6);
  assert.equal(KITS.Udyr.rankCap!('R', 3), 2);
});

test('Udyr: Awaken is a free second cast and runs on Awakened Spirit', () => {
  const s = play(make('Udyr', 100, UDYR), 'Q', 'Q', 'AA', 'AA', 'AA', { wait: 2 });
  assert.equal(s.manaSpent, s.manaCost('Q'));
  near(s.spans.filter(x => x.row === 'Q')[1].start, 0.25);
  // 🎮 UD1: the Awaken starts the ability's cooldown again.
  near(s.cooldownUntil.Q, 0.25 + s.cooldownOf('Q'));
  // Two attacks call six strikes each, 0.2 s apart.
  const strikes = labelled(s, 'Wilding Claw (lightning)');
  assert.equal(strikes.length, 12);
  near(strikes[1].t - strikes[0].t, 0.2);
  near(strikes[0].raw, s.calc('Q', 'EmpoweredLightningBonus') * 30000);
  near(labelled(s, 'Wilding Claw')[0].raw, s.calc('Q', 'Q2TotalOnHitHPDamage') * 30000);
  // Awakened Spirit is now on cooldown: the next Q after its own cooldown is a plain cast.
  const again = play(make('Udyr', 100, UDYR), 'Q', 'Q', { wait: 7 }, 'Q', 'Q', { wait: 1 });
  const casts = again.spans.filter(x => x.row === 'Q');
  assert.deepEqual(casts.map(x => x.stage), [2, 1, 1, 1].map((_, i) => [1, 2, 1, 1][i]));
  assert.ok(casts[3].start >= casts[2].start + again.cooldownOf('Q') - 1e-6);
  // Not ready at the start: no Awaken at all.
  const cold = play(make('Udyr', 100, { ...UDYR, state: { awaken: false } }), 'Q', 'Q', { wait: 1 });
  assert.deepEqual(cold.spans.filter(x => x.row === 'Q').map(x => x.stage), [1, 1]);
});

test('Udyr: Wingborne Storm ticks around him; Awakened it follows the enemy with maximum health damage', () => {
  const s = play(make('Udyr', 100, UDYR), 'R', { wait: 5 });
  const ticks = labelled(s, 'Wingborne Storm').filter(d => d.target === 0);
  // 🎮 UD3: the first tick 0.0625 s after the cast, then every 0.5347 s.
  assert.deepEqual(times(ticks), [0, 1, 2, 3, 4, 5, 6, 7].map(i => +(0.0625 + i * 0.5347222222).toFixed(3)));
  near(ticks[0].raw, s.calc('R', 'StormDamage') / 2);
  assert.equal(labelled(play(make('Udyr', 600, UDYR), 'R', { wait: 5 }), 'Wingborne Storm').length, 0);
  const awake = play(make('Udyr', 600, UDYR), 'R', 'R', { wait: 5 });
  const glacial = labelled(awake, 'Wingborne Storm (max health)').filter(d => d.target === 0);
  assert.equal(glacial.length, 8);
  near(glacial.reduce((sum, d) => sum + d.raw, 0), awake.calc('R', 'PercentHPBlast') * 30000, 1e-6);
  // Two attacks in the stance pulse on every enemy.
  const pulse = play(make('Udyr', 100, UDYR), 'R', 'AA', 'AA', 'AA', { wait: 1 });
  assert.equal(labelled(pulse, 'Wingborne Storm (pulse)').length, 4);
});

test('Udyr: Iron Mantle shields and heals on two attacks, Blazing Stampede stuns once', () => {
  const s = play(make('Udyr', 100, UDYR), 'W', 'AA', 'AA', 'AA', { wait: 1 });
  near(s.shields.find(x => x.label === 'Iron Mantle')!.amount, s.calc('W', 'TotalShield'));
  // 🎮 UD2: 40 mana at level 1, 23 at level 18, a point less each level.
  assert.equal(s.manaSpent, 30);
  assert.equal(make('Udyr', 100, { ...UDYR, level: 1, ranks: { Q: 0, W: 1, E: 0, R: 0 } }).manaCost('W'), 40);
  assert.equal(make('Udyr', 100, { ...UDYR, level: 18 }).manaCost('R'), 23);
  assert.equal(make('Udyr', 100, { ...UDYR, level: 18 }).manaCost('Q'), 20);
  assert.equal(s.heals.filter(h => h.label === 'Iron Mantle (on-hit)').length, 2);
  const awake = play(make('Udyr', 100, UDYR), 'W', 'W', { wait: 5 });
  assert.equal(awake.shields.filter(x => x.label.startsWith('Iron Mantle')).length, 2);
  assert.equal(awake.heals.filter(h => h.label === 'Iron Mantle').length, 16);
  const e = play(make('Udyr', 100, UDYR), 'E', 'AA', 'AA', { wait: 1 });
  assert.equal(e.targets[0].cc.filter(c => c.type === 'stun').length, 1);
  assert.equal(e.damages.filter(d => d.label !== 'AA').length, 0);
});

test('Udyr: Wilding Claw and Monk Training speed up the attacks', () => {
  const s = make('Udyr', 100, UDYR);
  const base = s.stat('attackSpeed');
  const during = probe(s, 0.1, () => s.stat('attackSpeed'));
  const after = probe(s, 4.5, () => s.stat('attackSpeed'));
  play(s, 'Q', { wait: 5 });
  assert.ok(during.value! > base * 1.5, `${during.value} vs ${base}`);
  near(after.value!, base);
});

test('Udyr: for items the Awakened casts are the ultimate, a plain Wingborne Storm is not', () => {
  // Experimental Hexplate: Overdrive on the Awakened cast only.
  const speed = (...steps: (string | Action)[]) => {
    const s = make('Udyr', 100, { ...UDYR, items: [3073] });
    const at = probe(s, 3, () => s.stat('attackSpeed'));
    play(s, ...steps, { wait: 4 });
    return at.value!;
  };
  assert.ok(speed('R', 'R') > speed('R') * 1.2, speed('R', 'R') + ' vs ' + speed('R'));
  assert.ok(speed('W', 'W') > speed('W') * 1.2);
  // Malignance: the lightning of Awakened Wilding Claw and the Awakened storm, not the plain abilities.
  const fog = (...steps: (string | Action)[]) => play(make('Udyr', 100, { ...UDYR, items: [3118] }), ...steps, { wait: 5 }).damages.filter(d => d.key === 'item:3118').length;
  assert.equal(fog('R'), 0);
  assert.equal(fog('Q', 'AA', 'AA'), 0);
  assert.ok(fog('R', 'R') > 0);
  assert.ok(fog('Q', 'Q', 'AA') > 0);
});

// ------------------------------------------------------------------ Veigar

test('Veigar: abilities that hit a champion add Phenomenal Evil; Dark Matter cools down faster with stacks', () => {
  const s = make('Veigar', 500);
  const ap = s.stat('ap');
  play(s, 'Q', 'W', { wait: 2 });
  near(s.stat('ap'), ap + 2);
  near(labelled(s, 'Baleful Strike')[0].t, 0.25 + 500 / 2200);
  near(labelled(s, 'Dark Matter')[0].t, s.spans.find(x => x.row === 'W')!.start + 1.221);
  near(s.cooldownOf('W'), 8);
  const stacked = make('Veigar', 500, { state: { stacks: 120 } });
  near(stacked.stat('ap'), ap + 120);
  near(stacked.cooldownOf('W'), 8 * 0.8);
  // Baleful Strike stops at the second enemy.
  const three = play(make('Veigar', 500, { targets: [{ hp: 3000 }, { hp: 3000 }, { hp: 3000 }] }), { do: 'Q', targets: 3 }, { wait: 1 });
  assert.equal(labelled(three, 'Baleful Strike').length, 2);
});

test('Veigar: Primordial Burst doubles by missing health, Event Horizon stuns as the cage forms', () => {
  const full = labelled(play(make('Veigar', 500), 'R', { wait: 1 }), 'Primordial Burst')[0];
  const half = make('Veigar', 500, { targets: [{ hp: 10000 }] });
  half.targets[0].damageTaken = 5000;
  near(labelled(play(half, 'R', { wait: 1 }), 'Primordial Burst')[0].raw, full.raw * 1.75);
  const low = make('Veigar', 500, { targets: [{ hp: 10000 }] });
  low.targets[0].damageTaken = 8000;
  near(labelled(play(low, 'R', { wait: 1 }), 'Primordial Burst')[0].raw, full.raw * 2);
  // 🎮 VG1: about 0.5 s of flight from 650 units.
  near(labelled(play(make('Veigar', 650), 'R', { wait: 1 }), 'Primordial Burst')[0].t, 0.25 + 0.5);
  const e = play(make('Veigar', 500), 'E', { wait: 1 });
  assert.ok(e.targets[0].cc.some(c => c.type === 'stun' && Math.abs(c.t - 0.75) < 1e-6));
  assert.equal(play(make('Veigar', 500), { do: 'E', stun: false }, { wait: 1 }).targets[0].cc.length, 0);
});

// ------------------------------------------------------------------ Vel'Koz

test('Vel\'Koz: three ability hits deconstruct for true damage', () => {
  const s = play(make('Velkoz', 500), 'E', 'W', { wait: 3 });
  // Tectonic Disruption and both hits of Void Rift.
  const proc = labelled(s, 'Organic Deconstruction').filter(d => d.target === 0);
  assert.equal(proc.length, 1);
  assert.equal(proc[0].type, 'true');
  near(proc[0].raw, s.calc('P', 'TotalDamage'));
  near(labelled(s, 'Tectonic Disruption')[0].t, 0.25 + 0.25 + 0.3 * 500 / 800);
  const w = s.spans.find(x => x.row === 'W')!.start;
  // 🎮 VK1: 0.618 s and 1.583 s after the cast starts from 525 units.
  near(labelled(s, 'Void Rift')[0].t, w + 0.25 + 0.368 * 500 / 525);
  near(labelled(s, 'Void Rift (collapse)')[0].t, w + 1.583);
  // Two hits are not enough, and the stacks run out after 7 s.
  assert.equal(labelled(play(make('Velkoz', 500), 'W', { wait: 10 }, 'Q', { wait: 2 }), 'Organic Deconstruction').length, 0);
});

test('Vel\'Koz: Void Rift holds two charges', () => {
  const s = play(make('Velkoz', 500), 'W', 'W', 'W', { wait: 3 });
  const casts = s.spans.filter(x => x.row === 'W').map(x => x.start);
  near(casts[1] - casts[0], 1.5);
  assert.ok(casts[2] - casts[0] >= 15, String(casts[2]));
});

test('Vel\'Koz: the ray strikes as measured and burns Researched champions with true damage', () => {
  const s = play(make('Velkoz', 500), 'R', { wait: 1 });
  const ticks = labelled(s, 'Life Form Disintegration Ray').filter(d => d.target === 0);
  // 🎮 VK2: ten strikes, 14/13 of the tooltip in all, spread evenly.
  assert.deepEqual(times(ticks), [0.042, 0.576, 0.847, 1.111, 1.375, 1.646, 1.91, 2.181, 2.444, 2.708]);
  near(ticks[0].raw, s.calc('R', 'TotalDamage') * 14 / 13 / 10);
  near(ticks.reduce((sum, d) => sum + d.raw, 0), s.calc('R', 'TotalDamage') * 14 / 13, 1e-6);
  assert.deepEqual(ticks.map(d => d.type), [...Array(7).fill('magic'), 'true', 'true', 'true']);
  near(labelled(s, 'Organic Deconstruction')[0].t, 2.181);
  // On a champion Researched beforehand the whole ray is true damage.
  const researched = play(make('Velkoz', 500), 'E', 'W', { wait: 2 }, 'R', { wait: 1 });
  assert.ok(labelled(researched, 'Life Form Disintegration Ray').filter(d => d.target === 0).every(d => d.type === 'true'));
  near(s.spans.find(x => x.row === 'R')!.busyEnd, 0.25 + 2.6);
  const short = play(make('Velkoz', 500), { do: 'R', channel: 1 }, { wait: 1 });
  assert.equal(labelled(short, 'Life Form Disintegration Ray').filter(d => d.target === 0).length, 4);
});

// ------------------------------------------------------------------ Viego

test('Viego: attacks deal current health on-hit, and a marked target is struck twice', () => {
  const plain = play(make('Viego', 100), 'AA', { wait: 1 });
  const hit = labelled(plain, 'Blade of the Ruined King');
  assert.equal(hit.length, 1);
  near(hit[0].raw, 30000 * plain.dv('Q', 'PercentHealthOnHit') / 100);
  assert.equal(labelled(plain, 'Second strike').length, 0);
  const s = play(make('Viego', 100), 'Q', 'AA', 'AA', { wait: 1 });
  // 📖 wiki: the stab takes 140% of the attack windup.
  near(labelled(s, 'Blade of the Ruined King (stab)')[0].t, 1.4 * attackTiming(s.champion, s.stat('attackSpeed')).windupTime);
  const second = labelled(s, 'Second strike');
  assert.equal(second.length, 1);
  near(second[0].raw, s.calc('Q', 'SecondAttackDamage'));
  // The second strike applies on-hit effects too: three on-hits from two attacks.
  assert.equal(labelled(s, 'Blade of the Ruined King').length, 3);
  near(s.heals.find(h => h.label === 'Second strike')!.final, second[0].final * 1.5, 1e-6);
  // The minimum damage on a target with little health.
  const tiny = play(make('Viego', 100, { targets: [{ hp: 200 }] }), 'AA');
  near(labelled(tiny, 'Blade of the Ruined King')[0].raw, tiny.dv('Q', 'MinDamageOnHit'));
});

test('Viego: Spectral Maw stuns longer when charged, Harrowed Path gives attack speed', () => {
  const tap = play(make('Viego', 400), 'W', { wait: 1 });
  near(labelled(tap, 'Spectral Maw')[0].t, 400 / 1300);
  near(tap.targets[0].cc.find(c => c.type === 'stun')!.until - labelled(tap, 'Spectral Maw')[0].t, 0.25);
  const charged = play(make('Viego', 800), { do: 'W', charge: 1 }, { wait: 1 });
  near(labelled(charged, 'Spectral Maw')[0].t, 1 + 800 / 1300);
  near(charged.targets[0].cc.find(c => c.type === 'stun')!.until - labelled(charged, 'Spectral Maw')[0].t, 1.25);
  const s = make('Viego', 100);
  const base = s.stat('attackSpeed');
  const during = probe(s, 1, () => s.stat('attackSpeed'));
  const after = probe(s, 8.5, () => s.stat('attackSpeed'));
  play(s, 'E', { wait: 9 });
  assert.ok(during.value! > base * 1.2);
  near(after.value!, base);
});

test('Viego: Heartbreaker adds missing health and uses up a mark', () => {
  const s = make('Viego', 300, { targets: [{ hp: 10000 }, { hp: 10000 }] });
  s.targets[0].damageTaken = 6000;
  play(s, 'R', { wait: 1 });
  const main = labelled(s, 'Heartbreaker').find(d => d.target === 0)!;
  near(main.t, 0.5);
  near(main.raw, s.calc('R', 'TotalDamage') + s.calc('R', 'TotalPercentHealth') / 100 * 6000);
  assert.equal(labelled(s, 'Blade of the Ruined King').length, 1);
  assert.equal(labelled(s, 'Second strike').length, 0);
  const marked = play(make('Viego', 300), 'Q', 'R', { wait: 1 });
  assert.equal(labelled(marked, 'Second strike').length, 1);
});

// ------------------------------------------------------------------ Viktor

test('Viktor: Siphon Power shields and turns the next attack into Discharge', () => {
  const s = play(make('Viktor', 500), 'Q', 'AA', 'AA', { wait: 1 });
  near(labelled(s, 'Siphon Power')[0].t, 0.25 + 500 / 2000);
  const discharge = labelled(s, 'Discharge');
  assert.equal(discharge.length, 1);
  assert.equal(discharge[0].type, 'magic');
  near(discharge[0].raw, s.calc('Q', 'AttackTotalDMG'));
  assert.equal(labelled(s, 'AA').length, 1);
  const shield = s.shields.find(x => x.label === 'Siphon Power')!.amount;
  near(shield, s.calc('Q', 'ShieldLevelScaling'));
  const aug = play(make('Viktor', 500, { state: { augQ: true } }), 'Q', { wait: 1 });
  near(aug.shields.find(x => x.label === 'Siphon Power')!.amount, shield * 1.6);
  // Discharge runs out after 4 s.
  assert.equal(labelled(play(make('Viktor', 500), 'Q', { wait: 4.5 }, 'AA', { wait: 1 }), 'Discharge').length, 0);
});

test('Viktor: Aftershock needs the augment; the storm bursts and strikes six more times; the field stuns late', () => {
  const plain = play(make('Viktor', 500), 'E', { wait: 2 });
  // 🎮 VT3: started on the enemy the ray hits at once; past 550 units it burns 500 units in 0.4 s.
  near(labelled(plain, 'Hextech Ray')[0].t, 0.02);
  near(labelled(play(make('Viktor', 1050), 'E', { wait: 2 }), 'Hextech Ray')[0].t, 0.02 + 0.4);
  assert.equal(labelled(plain, 'Aftershock').length, 0);
  const aug = play(make('Viktor', 500, { state: { augE: true } }), 'E', { wait: 2 });
  near(labelled(aug, 'Aftershock')[0].t, 0.02 + 1);
  near(labelled(aug, 'Aftershock')[0].raw, aug.calc('E', 'AftershockDamage'));
  const r = play(make('Viktor', 500), 'R', { wait: 8 });
  near(labelled(r, 'Arcane Storm')[0].t, 0.25);
  assert.deepEqual(times(labelled(r, 'Arcane Storm (bolt)').filter(d => d.target === 0), 0.25), [1, 2, 3, 4, 5, 6]);
  const w = play(make('Viktor', 500), 'W', { wait: 3 });
  assert.equal(w.damages.length, 0);
  assert.ok(w.targets[0].cc.some(c => c.type === 'stun' && Math.abs(c.t - 2) < 1e-6));
});

// ------------------------------------------------------------------ Volibear

test('Volibear: five stacks of The Relentless Storm arm Lightning Claws', () => {
  const s = make('Volibear', 100, { state: { stacks: 4 } });
  const base = make('Volibear', 100).stat('attackSpeed');
  assert.ok(s.stat('attackSpeed') > base);
  play(s, 'AA', 'AA', { wait: 1 });
  // The first attack brings the fifth stack; the second one strikes both enemies.
  const claws = labelled(s, 'Lightning Claws');
  assert.equal(claws.length, 2);
  near(claws[0].raw, s.calc('P', 'ChainLightningDamage'));
  near(claws[0].t, labelled(s, 'AA')[1].t);
  // The stacks fall off 6 s after the last hit.
  const late = make('Volibear', 100, { state: { stacks: 5 } });
  const gone = probe(late, 7.5, () => late.stat('attackSpeed'));
  play(late, 'AA', { wait: 8 });
  near(gone.value!, base);
});

test('Volibear: Statikk Shiv calls Lightning Claws from every enemy the spark jumps to', () => {
  // 🎮 VO3: three dummies take the claws three times each, a lone one once.
  const three = play(make('Volibear', 100, { items: [3087], state: { stacks: 5 }, targets: [{ hp: 30000 }, { hp: 30000 }, { hp: 30000 }] }), 'AA', { wait: 1 });
  for (const i of [0, 1, 2]) assert.equal(labelled(three, 'Lightning Claws').filter(d => d.target === i).length, 3);
  const one = play(make('Volibear', 100, { items: [3087], state: { stacks: 5 }, targets: [{ hp: 30000 }] }), 'AA', { wait: 1 });
  assert.equal(labelled(one, 'Lightning Claws').length, 1);
  // Without the item: one chain.
  const plain = play(make('Volibear', 100, { state: { stacks: 5 }, targets: [{ hp: 30000 }, { hp: 30000 }, { hp: 30000 }] }), 'AA', { wait: 1 });
  assert.equal(labelled(plain, 'Lightning Claws').filter(d => d.target === 0).length, 1);
});

test('Volibear: Frenzied Maul wounds, then bites harder and heals', () => {
  const s = make('Volibear', 100);
  s.hp = s.stat('hp') - 1000;
  play(s, 'W', { wait: 5 }, 'W', { wait: 1 });
  near(labelled(s, 'Frenzied Maul')[0].raw, s.calc('W', 'TotalDamage'));
  near(labelled(s, 'Frenzied Maul (Wounded)')[0].raw, s.calc('W', 'EmpoweredDamage'));
  assert.equal(s.heals.filter(h => h.label === 'Frenzied Maul').length, 1);
  // After 8 s the Wound is gone.
  assert.equal(labelled(play(make('Volibear', 100), 'W', { wait: 9 }, 'W', { wait: 1 }), 'Frenzied Maul (Wounded)').length, 0);
});

test('Volibear: Thundering Smash stuns and frees the attack timer; Sky Splitter and Stormbringer', () => {
  const s = play(make('Volibear', 100), 'Q', 'AA', { wait: 1 });
  const smash = labelled(s, 'Thundering Smash')[0];
  near(smash.raw, s.calc('Q', 'CalculatedDamage'));
  assert.ok(s.targets[0].cc.some(c => c.type === 'stun' && Math.abs(c.until - c.t - 1) < 1e-6));
  near(s.spans.find(x => x.row === 'AA')!.start, smash.t);
  // 🎮 VO1: the cooldown starts when the smash lands.
  near(s.cooldownUntil.Q, smash.t + s.cooldownOf('Q'));
  // 🎮 VO4: the bonus speed, doubled towards a champion, lasts its 4 s whether or not the smash has landed.
  const far = make('Volibear', 700, { movement: 'approach' });
  const pace = far.stat('moveSpeed');
  const running = probe(far, 0.2, () => far.stat('moveSpeed'));
  const still = probe(far, 3.9, () => far.stat('moveSpeed'));
  const done = probe(far, 4.1, () => far.stat('moveSpeed'));
  play(far, 'Q', { wait: 5 });
  near(still.value!, running.value!);
  assert.ok(running.value! > pace * 1.3, running.value + ' vs ' + pace);
  near(done.value!, pace);
  assert.equal(labelled(far, 'Thundering Smash').length, 1);
  const e = play(make('Volibear', 100), 'E', { wait: 3 });
  near(labelled(e, 'Sky Splitter')[0].t, 2);
  near(labelled(e, 'Sky Splitter')[0].raw, e.calc('E', 'CalculatedDamage') + e.dv('E', 'PercentDamage') * 30000);
  assert.equal(e.shields.filter(x => x.label === 'Sky Splitter').length, 1);
  assert.equal(play(make('Volibear', 100), { do: 'E', shield: false }, { wait: 3 }).shields.length, 0);
  const r = make('Volibear', 100);
  const hp = r.stat('hp');
  const range = r.stat('attackRange');
  const during = probe(r, 2, () => [r.stat('hp'), r.stat('attackRange')]);
  const after = probe(r, 12.5, () => [r.stat('hp'), r.stat('attackRange')]);
  play(r, 'R', { wait: 13 });
  near(labelled(r, 'Stormbringer')[0].t, 1);
  near(during.value![0], hp + r.dv('R', 'HealthAmount'));
  near(during.value![1], range + 50);
  near(after.value![0], hp);
  assert.equal(labelled(play(make('Volibear', 100), { do: 'R', center: false }, { wait: 2 }), 'Stormbringer').length, 0);
});
