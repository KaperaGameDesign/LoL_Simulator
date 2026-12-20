// Kit-specific mechanics of Seraphine, Soraka, Smolder, Swain and Syndra. These are model tests:
// mechanics/champions/<Alias>.md lists the sources and verification/CHAMPION_TESTS.md the open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; items?: number[]; state?: Record<string, number>; ranks?: Record<string, number>; targets?: object[] }
function make(alias: string, distance = 100, o: Options = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items ?? [],
    state: o.state ? { ['champion:' + alias]: o.state } : undefined }, KITS[alias],
    o.targets ?? [{ hp: 30000 }, { hp: 25000 }], { movement: 'stand', distance, crit: 'never' });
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
function probe<T>(s: Sim, t: number, read: () => T) {
  const box: { value?: T } = {};
  s.at(t, () => { box.value = read(); });
  return box;
}

// ------------------------------------------------------------------ Seraphine

test('Seraphine: with two Echo stacks a basic ability is cast twice for one cost', () => {
  const s = play(make('Seraphine', 600), 'Q', { wait: 3 });
  near(labelled(s, 'High Note')[0].t, 0.25 + 600 / 1300);
  // 🎮 SR2: the second cast follows 0.299 s after the first.
  near(labelled(s, 'High Note · echo')[0].t, 0.25 + 0.299 + 600 / 1300);
  assert.equal(s.manaSpent, s.manaCost('Q'));
  near(s.cooldownUntil.Q, 0.25 + s.cooldownOf('Q'));
  // The Echo is spent: the next two casts are single, the third one echoes again.
  const three = play(make('Seraphine', 600, { state: { echo: 0 } }), 'Q', 'E', { wait: 7 }, 'Q', { wait: 2 });
  assert.equal(starting(three, 'High Note').length, 3);
  assert.equal(labelled(three, 'High Note · echo').length, 1);
  assert.equal(starting(three, 'Beat Drop').length, 1);
});

test('Seraphine: High Note grows with missing health up to 75%', () => {
  const full = labelled(play(make('Seraphine', 600, { state: { echo: 0 } }), 'Q'), 'High Note')[0];
  const s = make('Seraphine', 600, { state: { echo: 0 }, targets: [{ hp: 1000 }] });
  s.targets[0].damageTaken = 500;
  near(labelled(play(s, 'Q'), 'High Note')[0].raw, full.raw * (1 + 0.75 * 0.5 / 0.75));
  const low = make('Seraphine', 600, { state: { echo: 0 }, targets: [{ hp: 10000 }] });
  low.targets[0].damageTaken = 9000;
  near(labelled(play(low, 'Q'), 'High Note')[0].raw, full.raw * 1.75);
});

test('Seraphine: Beat Drop roots a slowed target and stuns an immobilized one', () => {
  const s = play(make('Seraphine', 600), 'E', { wait: 3 });
  assert.equal(labelled(s, 'Beat Drop').length, 1);
  assert.equal(labelled(s, 'Beat Drop · echo · root').length, 1);
  const stun = play(make('Seraphine', 600, { state: { echo: 0 } }), 'R', 'E', { wait: 3 });
  assert.equal(labelled(stun, 'Beat Drop · stun').length, 1);
});

test('Seraphine: the next attack fires every Note and reaches farther', () => {
  const s = make('Seraphine', 500, { state: { echo: 0 } });
  play(s, 'Q', 'E', 'AA', 'AA', { wait: 2 });
  const notes = labelled(s, 'Harmony Note');
  assert.equal(notes.length, 2);
  near(notes[0].raw, s.calc('P', 'AutoDamage'));
  // 🎮 SR1: the first Note lands 0.031 s before the attack's damage, the second 0.035 s after it.
  const attack = s.damages.find(d => d.label === 'AA')!;
  near(attack.t - notes[0].t, 0.031);
  near(notes[1].t - attack.t, 0.035);
  const four = play(make('Seraphine', 500), 'Q', 'E', 'R', 'AA', { wait: 2 });
  const hit = four.damages.find(d => d.label === 'AA')!;
  assert.deepEqual(labelled(four, 'Harmony Note').map(d => +(d.t - hit.t).toFixed(3)), [-0.031, 0.035, 0.097, 0.132]);
  const w = play(make('Seraphine', 600), 'W', { wait: 4 });
  assert.equal(w.shields.filter(x => x.label === 'Surround Sound').length, 2);
  assert.equal(w.damages.length, 0);
});

// ------------------------------------------------------------------ Soraka

test('Soraka: Starcall lands later at range and returns Rejuvenation after hitting a champion', () => {
  const near0 = play(make('Soraka', 100), 'Q', { wait: 5 });
  // 📖 wiki table: 0.3 s at 100 units, 0.7 s at 500, 1 s at 800.
  near(labelled(near0, 'Starcall')[0].t, 0.25 + 0.3);
  near(labelled(play(make('Soraka', 500), 'Q'), 'Starcall')[0].t, 0.25 + 0.7);
  const s = play(make('Soraka', 800), 'Q', { wait: 5 });
  near(labelled(s, 'Starcall')[0].t, 0.25 + 1);
  const heals = s.heals.filter(h => h.label === 'Rejuvenation');
  assert.equal(heals.length, 12);
  near(heals[0].t, 1.25 + 800 / 1400 + 0.2);
  near(heals.reduce((sum, h) => sum + h.final, 0), s.calc('Q', 'TotalHot'), 1e-6);
});

test('Soraka: Astral Infusion costs less health with Rejuvenation and passes it to the ally', () => {
  const plain = make('Soraka', 500);
  const hp = plain.stat('hp');
  play(plain, 'W');
  near(hp - plain.hp, 0.1 * hp, 1);
  assert.equal(plain.heals.filter(h => h.label === 'Astral Infusion').length, 1);
  assert.equal(plain.heals.filter(h => h.label === 'Rejuvenation (ally)').length, 0);
  const s = make('Soraka', 300);
  const before = probe(s, 1.24, () => s.hp);
  const after = probe(s, 1.26, () => s.hp);
  play(s, 'Q', { wait: 1 }, 'W', { wait: 4 });
  const w = s.spans.find(x => x.row === 'W')!;
  near(w.start, 1.25);
  // Rank 3: 90% of the cost is refunded.
  near(before.value! - after.value!, 0.1 * s.stat('hp') * 0.1, 1);
  assert.equal(s.heals.filter(h => h.label === 'Rejuvenation (ally)').length, 12);
  assert.equal(s.damages.filter(d => d.label !== 'Starcall').length, 0);
});

test('Soraka: Equinox hits on cast and again with the root, Wish heals more below 40%', () => {
  const s = play(make('Soraka', 500), 'E', { wait: 3 });
  near(labelled(s, 'Equinox')[0].t, 0.25);
  near(labelled(s, 'Equinox · eruption')[0].t, 1.75);
  const r = play(make('Soraka'), 'R');
  const base = r.calc('R', 'HealingCalc');
  near(r.heals.find(h => h.label === 'Wish (ally)')!.final, base, 1e-6);
  const low = play(make('Soraka'), { do: 'R', low: true });
  near(low.heals.find(h => h.label === 'Wish (ally)')!.final, base * 1.5, 1e-6);
});

test('Soraka: Axiom Arcanist strengthens Wish on the ally, not on Soraka', () => {
  const wish = (runes: number[]) => {
    const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Soraka'), level: 11, ranks: { Q: 5, W: 3, E: 3, R: 2 }, items: [], runes },
      KITS.Soraka, [{ hp: 30000 }], { distance: 550, movement: 'stand' });
    installProcs(s);
    play(s, 'R');
    return { ally: s.heals.find(h => h.label === 'Wish (ally)')!.final, own: s.heals.find(h => h.label === 'Wish')!.final };
  };
  const amp = deps.data.runes.perks['8224'].dataValues.DamageAmp as number;
  near(wish([8224]).ally / wish([]).ally, 1 + amp, 1e-9);
  near(wish([8224]).own, wish([]).own, 1e-9);
});

// ------------------------------------------------------------------ Smolder

test('Smolder: Super Scorcher Breath casts in one windup and upgrades at 25 and 225 stacks', () => {
  const s = play(make('Smolder', 500), 'Q');
  assert.deepEqual(s.damages.map(d => d.label), ['Super Scorcher Breath']);
  near(s.cooldownUntil.Q - s.cooldownOf('Q'), s.damages[0].t - 500 / 1800);
  const two = play(make('Smolder', 500, { state: { stacks: 30 } }), { do: 'Q', targets: 2 }, { wait: 4 });
  assert.equal(labelled(two, 'Super Scorcher Breath · splash').length, 1);
  near(labelled(two, 'Dragon Practice')[0].raw, 0.25 * 30);
  assert.equal(labelled(two, 'Scorch').length, 0);
  const burn = play(make('Smolder', 500, { state: { stacks: 240 } }), 'Q', { wait: 4 });
  const ticks = labelled(burn, 'Scorch');
  assert.equal(ticks.length, 3);
  near(ticks.reduce((sum, d) => sum + d.raw, 0), 0.00005 * 240 * 30000, 1e-6);
  near(ticks[1].t - ticks[0].t, 1);
  // One stack for the champion hit.
  assert.equal(burn.counters['Dragon Practice'].at(-1)!.v, 241);
});

test('Smolder: a burning champion below 6.5% health is executed', () => {
  const s = make('Smolder', 500, { state: { stacks: 240 }, targets: [{ hp: 2000 }] });
  s.targets[0].damageTaken = 1800;
  play(s, 'Q', { wait: 4 });
  assert.equal(labelled(s, 'Scorch · execute').length, 1);
});

test('Smolder: Flap, Flap, Flap fires 5 bolts and one more per 100 stacks, Mom arrives from behind', () => {
  const s = play(make('Smolder', 500), 'E', { wait: 2 });
  // 🎮 SM1: the first bolt leaves with the cast, the next every 0.25 s.
  assert.deepEqual(labelled(s, 'Flap, Flap, Flap').map(d => +(d.t - 500 / 2000).toFixed(3)), [0, 0.25, 0.5, 0.75, 1]);
  // 🎮 SM3: another ability ends the flight.
  const cut = play(make('Smolder', 500), 'E', { wait: 0.3 }, 'Q', { wait: 2 });
  assert.equal(labelled(cut, 'Flap, Flap, Flap').length, 2);
  assert.equal(labelled(cut, 'Super Scorcher Breath').length, 1);
  const more = play(make('Smolder', 500, { state: { stacks: 230 } }), 'E', { wait: 2 });
  assert.equal(labelled(more, 'Flap, Flap, Flap').length, 7);
  near(labelled(more, 'Dragon Practice')[0].raw, 0.08 * 230);
  const r = play(make('Smolder', 500), 'R', { wait: 2 });
  near(labelled(r, 'MMOOOMMMM! · centre')[0].t, 1 + 1100 / 1700);
  near(labelled(r, 'MMOOOMMMM! · centre')[0].raw, r.calc('R', 'TotalDamage') * 1.5);
  near(r.heals.find(h => h.label === 'MMOOOMMMM!')!.t, 1 + 600 / 1700);
  const edge = play(make('Smolder', 500), { do: 'R', center: false }, { wait: 2 });
  near(labelled(edge, 'MMOOOMMMM!')[0].raw, edge.calc('R', 'TotalDamage'));
});

// ------------------------------------------------------------------ Swain

test('Swain: Death\'s Hand counts its bolts by distance or by hand', () => {
  const raw = (distance: number, bolts?: number) => {
    const s = play(make('Swain', distance), bolts ? { do: 'Q', bolts } : 'Q');
    return [s.damages[0].raw / s.calc('Q', 'InitialDamage'), s.damages[0].label] as const;
  };
  near(raw(525)[0], 1.25);
  assert.equal(raw(525)[1], 'Death\'s Hand (2 bolts)');
  near(raw(400)[0], 1.5);
  near(raw(175)[0], 2);
  near(raw(525, 4)[0], 1.75);
  // 🎮 SW3: one bolt at the very edge, two a little closer, four at 235.
  near(raw(725)[0], 1);
  near(raw(700)[0], 1.25);
  near(raw(235)[0], 1.75);
});

test('Swain: Vision of Empire lands 1.5 s after the cast and takes a Soul Fragment', () => {
  const s = make('Swain', 500, { state: { fragments: 4 } });
  const base = make('Swain', 500).stat('hp');
  near(s.stat('hp'), base + 60);
  play(s, 'W', { wait: 2 });
  near(labelled(s, 'Vision of Empire')[0].t, 1.5);
  near(s.stat('hp'), base + 75);
  near(s.heals.find(h => h.label === 'Soul Fragment')!.final, 0.06 * (base + 75), 1e-6);
});

test('Swain: Nevermove roots on the way back; the pull is automatic or a second cast', () => {
  const s = play(make('Swain', 500), 'E', { wait: 3 });
  // 🎮 SW2: 0.958 s at 525 units, 1.104 s at 235, 0.868 s at 850.
  near(labelled(s, 'Nevermove')[0].t, 0.958 + (1.104 - 0.958) * 25 / 290);
  near(labelled(play(make('Swain', 525), 'E'), 'Nevermove')[0].t, 0.958);
  near(labelled(play(make('Swain', 235), 'E'), 'Nevermove')[0].t, 1.104);
  near(labelled(play(make('Swain', 850), 'E'), 'Nevermove')[0].t, 0.868);
  assert.equal(s.heals.filter(h => h.label === 'Soul Fragment').length, 1);
  assert.equal(s.nextStage.E ?? 1, 1);
  const late = play(make('Swain', 500), { do: 'E', recast: false }, { wait: 1 }, 'E', { wait: 1 });
  assert.equal(late.spans.filter(x => x.row === 'E').length, 2);
  assert.equal(late.manaSpent, late.manaCost('E'));
  near(late.heals.find(h => h.label === 'Soul Fragment')!.t, late.spans.filter(x => x.row === 'E')[1].start);
  const never = play(make('Swain', 500), { do: 'E', recast: false }, { wait: 4 });
  assert.equal(never.heals.filter(h => h.label === 'Soul Fragment').length, 0);
  assert.equal(never.nextStage.E ?? 1, 1);
  near(never.cooldownUntil.E, 0.25 + never.cooldownOf('E'));
});

test('Swain: Demonic Ascension drains every 0.5 s on Demonic Energy, Demonflare comes after 2 s', () => {
  const s = make('Swain', 300);
  const energy = probe(s, 4, () => s.counters['Demonic Energy'].at(-1)!.v);
  play(s, 'R', 'R', { wait: 6 }, 'AA');
  const drains = labelled(s, 'Demonic Ascension');
  near(drains[0].t, 1);
  near(drains[1].t - drains[0].t, 0.5);
  near(drains[0].raw, s.calc('R', 'DamageCalc') * 0.5);
  // Draining a champion keeps the energy full.
  assert.equal(energy.value, 50);
  near(labelled(s, 'Demonflare')[0].t, 0.5 + 2 + 0.25);
  assert.equal(s.manaSpent, s.manaCost('R'));
  // After the last action the energy stops refilling and the Ascension runs out.
  assert.equal(s.nextStage.R ?? 1, 1);
  near(s.cooldownUntil.R, 0.5 + s.cooldownOf('R'));
  // Without a refill 50 energy last 5 s, and a Demonflare that is ready fires by itself at the end.
  const alone = play(make('Swain', 300), 'R');
  assert.equal(labelled(alone, 'Demonic Ascension').length, 10);
  near(labelled(alone, 'Demonflare (auto)')[0].t, 0.5 + 5);
});

// ------------------------------------------------------------------ Syndra

test('Syndra: Dark Spheres last 6 s and add to Unleashed Power', () => {
  const s = play(make('Syndra', 600), 'R', { wait: 2 });
  // 🎮 SY2: three spheres hit 0.63, 0.8 and 1 s after the cast starts.
  assert.deepEqual(starting(s, 'Unleashed Power').map(d => +d.t.toFixed(3)), [0.63, 0.8, 1]);
  const more = make('Syndra', 600);
  const count = probe(more, 1, () => more.counters['Dark Spheres'].at(-1)!.v);
  const after = probe(more, 3, () => more.counters['Dark Spheres'].at(-1)!.v);
  play(more, 'Q', { wait: 1.5 }, 'R', { wait: 8 });
  near(labelled(more, 'Dark Sphere')[0].t, 0.6);
  assert.equal(count.value, 1);
  assert.equal(starting(more, 'Unleashed Power').length, 4);
  // The spheres of the ultimate stay by the target.
  assert.equal(after.value, 4);
  assert.equal(more.counters['Dark Spheres'].at(-1)!.v, 0);
  const gone = play(make('Syndra', 600), 'Q', { wait: 7 }, 'R', { wait: 2 });
  assert.equal(starting(gone, 'Unleashed Power').length, 3);
});

test('Syndra: Scatter the Weak stuns only with a sphere to push', () => {
  assert.equal(labelled(play(make('Syndra', 500), 'E'), 'Scatter the Weak').length, 1);
  assert.equal(labelled(play(make('Syndra', 500), 'Q', 'E'), 'Scatter the Weak · stun').length, 1);
  assert.equal(labelled(play(make('Syndra', 500), 'Q', { do: 'E', stun: false }), 'Scatter the Weak').length, 1);
});

test('Syndra: Splinters add a Q charge, true damage on W, an execute on R and 15% AP', () => {
  const bare = make('Syndra', 500, { items: [3089] });
  const full = make('Syndra', 500, { items: [3089], state: { splinters: 120 } });
  near(full.stat('ap'), bare.stat('ap') / 1.3 * 1.45, 1e-6);
  const s = play(make('Syndra', 500, { state: { splinters: 60 } }), 'Q', 'W', 'Q', { wait: 1 });
  near(labelled(s, 'Force of Will · Transcendent')[0].raw, labelled(s, 'Force of Will')[0].raw * (0.12 + 0.02 * s.stat('ap') / 100), 1e-6);
  const q = s.spans.filter(x => x.row === 'Q');
  near(q[1].start - q[0].start, 1.25);
  const one = play(make('Syndra', 500), 'Q', 'Q');
  const spans = one.spans.filter(x => x.row === 'Q');
  // Rank 2 of Unleashed Power: 20 ability haste for Dark Sphere.
  near(spans[1].start - spans[0].start, 7 / 1.2);
  const kill = make('Syndra', 500, { state: { splinters: 100 }, targets: [{ hp: 2000 }] });
  kill.targets[0].damageTaken = 1500;
  play(kill, 'R', { wait: 1 });
  assert.equal(labelled(kill, 'Unleashed Power · execute').length, 1);
});
