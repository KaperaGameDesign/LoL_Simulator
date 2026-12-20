// Kit-specific mechanics of Orianna, Rakan, Ryze and Senna. These are model tests: mechanics/champions/<Alias>.md
// lists the sources and verification/CHAMPION_TESTS.md the open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { attackTiming } from '../src/stats.ts';
import { computeBuild } from '../src/build.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; items?: number[]; state?: Record<string, number>; ranks?: Record<string, number>; targets?: object[]; movement?: string }
function make(alias: string, distance = 100, o: Options = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items ?? [],
    state: o.state ? { ['champion:' + alias]: o.state } : undefined }, KITS[alias],
    o.targets ?? [{ hp: 30000 }, { hp: 25000 }], { movement: (o.movement ?? 'stand') as 'stand', distance, crit: 'never' });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (string | Action)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  s.finish();
  return s;
}
const labelled = (s: Sim, label: string) => s.damages.filter(d => d.label === label);
const near = (x: number, y: number, eps = 1e-5) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
function probe<T>(s: Sim, t: number, read: () => T) {
  const box: { value?: T } = {};
  s.at(t, () => { box.value = read(); });
  return box;
}

// ------------------------------------------------------------------ Orianna

test('Orianna: Q flies to the enemy at 1400, the next Q damages at once', () => {
  const s = play(make('Orianna', 525), 'Q', { wait: 4 }, 'Q');
  const [first, second] = labelled(s, 'Command: Attack');
  near(first.t, 525 / 1400);
  near(first.raw, s.calc('Q', 'TotalDamage'));
  const again = s.spans.filter(x => x.row === 'Q')[1];
  near(second.t, again.start);
  // Enemies after the first take 70%.
  const two = labelled(play(make('Orianna', 525), { do: 'Q', targets: 2 }), 'Command: Attack');
  near(two[1].raw, two[0].raw * 0.7);
});

test('Orianna: W and R wait for the Ball and need it on the enemy', () => {
  const s = play(make('Orianna', 525), 'Q', 'W');
  near(labelled(s, 'Command: Dissonance')[0].t, 525 / 1400);
  const r = play(make('Orianna', 525), 'Q', 'R');
  near(labelled(r, 'Command: Shockwave')[0].t, 525 / 1400 + 0.5);
  // The Ball on Orianna reaches only an enemy standing next to her: 225 for W, 415 for R.
  const far = play(make('Orianna', 525), 'W', 'R');
  assert.equal(far.damages.length, 0);
  assert.equal(far.manaSpent, far.manaCost('W') + far.manaCost('R'));
  const mid = play(make('Orianna', 400), 'W', 'R');
  assert.deepEqual(mid.damages.map(d => d.label), ['Command: Shockwave']);
  assert.equal(play(make('Orianna', 200), 'W').damages.length, 1);
});

test('Orianna: E brings the Ball back through the enemy, shields on arrival and returns the resistances', () => {
  const s = make('Orianna', 525);
  const home = s.stat('armor');
  const away = probe(s, 1, () => s.stat('armor'));
  const back = probe(s, 3, () => s.stat('armor'));
  play(s, 'Q', { wait: 1.5 }, 'E', 'W');
  near(home - away.value!, s.dv('E', 'DefenseBonus'));
  near(back.value!, home);
  const e = s.spans.find(x => x.row === 'E')!;
  near(labelled(s, 'Command: Protect')[0].t, e.start);
  near(labelled(s, 'Command: Protect')[0].raw, s.calc('E', 'TotalDamageTooltip'));
  const shield = s.shields.find(x => x.label === 'Command: Protect')!;
  near(shield.t, e.start + 525 / 1850);
  // W after E fires from Orianna once the Ball is back: no damage at 525.
  assert.equal(labelled(s, 'Command: Dissonance').length, 0);
  // The pass can be turned off: the enemy is not on the Ball's way back.
  assert.equal(play(make('Orianna', 525), 'Q', { wait: 1.5 }, { do: 'E', pass: false }).damages.filter(d => d.label === 'Command: Protect').length, 0);
  // With the Ball at home E only shields.
  assert.equal(play(make('Orianna', 525), 'E').damages.length, 0);
});

test('Orianna: Clockwork Windup stacks twice on the same target', () => {
  const s = play(make('Orianna', 300), 'AA', 'AA', 'AA', 'AA');
  const base = labelled(s, 'Clockwork Windup')[0].raw;
  near(base, s.calc('P', 'TotalDamage'));
  near(labelled(s, 'Clockwork Windup (1)')[0].raw, base * 1.15);
  assert.equal(labelled(s, 'Clockwork Windup (2)').length, 2);
  near(labelled(s, 'Clockwork Windup (2)')[0].raw, base * 1.3);
});

// ------------------------------------------------------------------ Rakan

test('Rakan: Grand Entrance knocks up 0.35 s after landing', () => {
  const s = play(make('Rakan', 500), 'W');
  const [hit] = labelled(s, 'Grand Entrance');
  // 🎮 RA1: 0.472 s in place, 0.701 s at the full 650 units.
  near(hit.t, 0.472 + (0.701 - 0.472) * 400 / 650);
  near(labelled(play(make('Rakan', 100), 'W'), 'Grand Entrance')[0].t, 0.472);
  near(labelled(play(make('Rakan', 750), 'W'), 'Grand Entrance')[0].t, 0.701);
  near(hit.raw, s.calc('W', 'TotalDamage'));
  near(s.distance, 100);
});

test('Rakan: Gleaming Quill heals 3 s after hitting a champion, Fey Feathers shields at the start', () => {
  const s = play(make('Rakan', 600), 'Q', { wait: 4 });
  const [hit] = labelled(s, 'Gleaming Quill');
  near(hit.t, 0.25 + 600 / 1850);
  const heal = s.heals.find(h => h.label === 'Gleaming Quill')!;
  near(heal.t, hit.t + 3);
  const shield = s.shields.find(x => x.label === 'Fey Feathers')!;
  near(shield.t, 0);
  near(shield.amount, s.calc('P', 'TotalShield'));
});

test('Rakan: Battle Dance recasts once for free and its cooldown runs from the first cast', () => {
  const s = play(make('Rakan'), 'E', 'E');
  assert.equal(s.manaSpent, s.manaCost('E'));
  assert.equal(s.shields.filter(x => x.label === 'Battle Dance').length, 2);
  near(s.cooldownOf('E'), 16);
  near(s.cooldownUntil.E, 16);
  assert.equal(s.damages.length, 0);
  const once = play(make('Rakan'), 'E', { wait: 6 });
  near(once.cooldownUntil.E, 16);
  assert.equal(once.nextStage.E, 1);
});

test('Rakan: The Quickness touches after the run and charms each enemy once', () => {
  const s = play(make('Rakan', 100), 'R', { wait: 4 });
  // 🎮 RA1: no cast time.
  near(labelled(s, 'The Quickness')[0].t, 0);
  assert.equal(labelled(s, 'The Quickness').length, 1);
  const far = play(make('Rakan', 800), 'R', { wait: 4 });
  near(labelled(far, 'The Quickness')[0].t, (800 - 280) / (far.stat('moveSpeed') * 1.75), 1e-3);
});

// ------------------------------------------------------------------ Ryze

test('Ryze: Overload deals more to a target with Flux, by Realm Warp rank, and consumes it', () => {
  const plain = labelled(play(make('Ryze'), 'Q'), 'Overload')[0];
  const s = play(make('Ryze'), 'E', 'Q', 'Q');
  near(labelled(s, 'Overload · Flux')[0].raw, plain.raw * 1.7);
  // The Flux is gone and Q is on cooldown: the second Q is a plain one after 5 s.
  near(labelled(s, 'Overload')[0].raw, plain.raw);
  const none = play(make('Ryze', 100, { ranks: { Q: 5, W: 3, E: 3, R: 0 } }), 'E', 'Q');
  near(labelled(none, 'Overload · Flux')[0].raw, plain.raw * 1.1);
  // The bounce reaches other enemies with Flux.
  const two = play(make('Ryze'), { do: 'E', targets: 2 }, { do: 'Q', targets: 2 });
  near(labelled(two, 'Overload · bounce')[0].raw, plain.raw * 1.7);
});

test('Ryze: W and E reset Overload and charge Runes, W roots a target with Flux', () => {
  const s = make('Ryze');
  const runes = probe(s, 1.3, () => s.counters.Runes.at(-1)!.v);
  play(s, 'Q', 'E', 'Q', 'W', 'Q');
  const q = s.spans.filter(x => x.row === 'Q');
  assert.equal(q.length, 3);
  near(q[1].start, 0.5);
  near(q[2].start, 1.0);
  assert.equal(runes.value, 0);
  assert.equal(labelled(s, 'Rune Prison').length, 1);
  const root = play(make('Ryze'), 'E', 'W', 'Q');
  assert.equal(labelled(root, 'Rune Prison · root').length, 1);
  // Rune Prison took the Flux: Overload gets no bonus.
  assert.equal(labelled(root, 'Overload · Flux').length, 0);
  const two = make('Ryze');
  const charged = probe(two, 0.6, () => two.counters.Runes.at(-1)!.v);
  play(two, 'E', 'W');
  assert.equal(charged.value, 2);
});

// ------------------------------------------------------------------ Senna

test('Senna: Mist stacks give AD, and range and crit per 20, crit damage is 80%', () => {
  const bare = make('Senna');
  const s = make('Senna', 100, { state: { souls: 65 } });
  near(s.stat('ad') - bare.stat('ad'), 0.75 * 65);
  near(s.stat('attackRange') - bare.stat('attackRange'), 60);
  near(s.stat('critChance') - bare.stat('critChance'), 0.3);
  near(bare.stat('critDamage'), loadChampion('Senna').stats.critDamageMultiplier * 0.8);
  // Crit above 100% becomes life steal at 35%.
  const over = make('Senna', 100, { state: { souls: 240 } });
  near(over.stat('critChance'), 1);
  near(over.stat('lifeSteal') - bare.stat('lifeSteal'), 0.35 * 0.2);
});

test('Senna: the second hit on a champion takes current health, then the target is immune for a while', () => {
  const s = play(make('Senna', 500), 'AA', 'AA', 'AA', 'AA');
  const mist = labelled(s, 'Absolution');
  assert.equal(mist.length, 1);
  const second = s.damages.filter(d => d.label === 'AA')[1];
  near(mist[0].t, second.t);
  near(mist[0].raw, s.calc('P', 'BonusCurentHealthDamage') / 100 * (mist[0].hpAfter + mist[0].final), 1e-3);
  assert.equal(labelled(s, 'Relic Cannon').length, 4);
  near(labelled(s, 'Relic Cannon')[0].raw, 0.2 * make('Senna').stat('ad'));
  near(labelled(s, 'Relic Cannon')[3].raw, 0.2 * s.stat('ad'));
  // Abilities mark and take it too.
  const q = play(make('Senna', 500), 'AA', 'Q');
  near(labelled(q, 'Absolution')[0].t, labelled(q, 'Piercing Darkness')[0].t);
});

test('Senna: Piercing Darkness casts in 80% of the windup, carries on-hit effects and attacks shorten its cooldown', () => {
  const s = play(make('Senna', 500), 'Q', 'AA', 'AA');
  const cast = 0.8 * attackTiming(loadChampion('Senna'), s.stat('attackSpeed'), KITS.Senna.attackWindup!(11)).windupTime;
  near(labelled(s, 'Piercing Darkness')[0].t, cast);
  assert.equal(labelled(s, 'Relic Cannon').length, 3);
  near(s.cooldownUntil.Q, cast + s.cooldownOf('Q') - 2);
  assert.ok(s.heals.some(h => h.label === 'Piercing Darkness'));
});

test('Senna: Last Embrace roots 1 s after the hit, Dawning Shadow shields with Mist', () => {
  const s = play(make('Senna', 600, { state: { souls: 40 } }), 'W', 'R', { wait: 2 });
  near(labelled(s, 'Last Embrace')[0].t, 0.25 + 600 / 1200);
  const shield = s.shields.find(x => x.label === 'Dawning Shadow')!;
  near(shield.amount, s.dv('R', 'Shield') + 0.5 * s.stat('ap') + 60);
  assert.equal(labelled(s, 'Dawning Shadow').length, 1);
  // The second ability hit takes the Mist that the first one marked.
  assert.equal(labelled(s, 'Absolution').length, 1);
});

// Measured in game (RY1): level 1, no runes. Mana shows rounded down, AP rounded.
test('Ryze: Arcane Mastery settles the mana and AP loop as measured', () => {
  const sheet = (...items: number[]) => {
    const r = computeBuild(deps.data, deps.cards, { champion: loadChampion('Ryze'), level: 1, items });
    return [Math.round(r.stats.ap.total), Math.floor(r.stats.mana.total)];
  };
  assert.deepEqual(sheet(), [0, 300]);
  assert.deepEqual(sheet(3135), [95, 328]);
  assert.deepEqual(sheet(3003), [77, 969]);
  assert.deepEqual(sheet(3040), [92, 1420]);
  assert.deepEqual(sheet(3040, 3089), [296, 1684]);
  // Muramana joins the loop: its AD reads the mana that the passive added.
  assert.deepEqual(sheet(3089, 3042, 3040), [332, 3063]);
  assert.equal(Math.round(computeBuild(deps.data, deps.cards, { champion: loadChampion('Ryze'), level: 1, items: [3089, 3042, 3040] }).stats.ad.total), 151);
  // No AP item: nothing loops. Another champion with the same items is untouched by the loop.
  const other = computeBuild(deps.data, deps.cards, { champion: loadChampion('Orianna'), level: 1, items: [3040, 3089] });
  near(other.stats.ap.total, (70 + 130 + 0.02 * 1000) * 1.3);
});

// 🎮 SE2: 0.5 s from the start of the attack to the damage at level 1 (0.625 AS), 0.36 s at level 13 (0.739 AS).
test('Senna: the attack is a beam whose windup shortens with level', () => {
  const one = play(make('Senna', 500, { level: 1, ranks: { Q: 1, W: 0, E: 0, R: 0 } }), 'AA', 'AA');
  near(one.stat('attackSpeed'), 0.625);
  const hits = one.damages.filter(d => d.label === 'AA');
  near(hits[0].t, 0.5);
  near(hits[1].t - hits[0].t, 1.6);
  const later = play(make('Senna', 500, { level: 13 }), 'AA');
  near(later.stat('attackSpeed'), 0.739, 2e-3);
  near(later.damages.find(d => d.label === 'AA')!.t, 0.36, 5e-3);
  // Piercing Darkness: 80% of that, and it does not wait for the attack timer.
  const q = play(make('Senna', 500, { level: 1, ranks: { Q: 1, W: 0, E: 0, R: 0 } }), 'AA', 'Q');
  near(q.damages.find(d => d.label === 'Piercing Darkness')!.t, 0.5 + 0.4);
  // 🎮 the Q counts as an attack for Energized (6 stacks), not twice.
  assert.equal(KITS.Senna.hits.Q.onAttack, true);
});

test('Senna: Axiom Arcanist strengthens the Dawning Shadow shield', () => {
  const shield = (runes: number[]) => {
    const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Senna'), level: 12, ranks: { Q: 5, W: 4, E: 1, R: 2 }, items: [], runes },
      KITS.Senna, [{ hp: 30000 }], { distance: 550, movement: 'stand' });
    installProcs(s);
    play(s, 'R');
    return s.shields[0].parts.reduce((t, p) => t + p.value, 0);
  };
  const amp = deps.data.runes.perks['8224'].dataValues.DamageAmp as number;
  assert.ok(Math.abs(shield([8224]) / shield([]) - (1 + amp)) < 1e-9);
});

test('Senna: Carve from Relic Cannon, physical Aery and separate Q targets', () => {
  for (const [actions, aery, expected] of [
    [['AA'], false, 2], [['Q'], false, 2], [['Q','AA'], false, 4],
    [['AA','Q','AA'], false, 5], [['Q','AA'], true, 5],
    [['AA','Q'], true, 5],
  ] as const) {
    const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Senna'), level: 12,
      ranks: { Q: 5, W: 4, E: 1, R: 2 }, items: [3071], runes: aery ? [8214] : [] },
      KITS.Senna, [{hp:30000,armor:100}], {distance:550, movement:'stand'});
    installProcs(s);
    const count = probe(s, 3.5, () => s.target.stacks.count('target:item:3071:carve'));
    play(s, ...actions, {wait:4});
    assert.equal(count.value, expected, actions.join('-') + ' Aery=' + aery);
  }
  const s = make('Senna', 500, {items:[3071]});
  const counts = probe(s, 1, () => s.targets.map(t => t.stacks.count('target:item:3071:carve')));
  play(s, {do:'Q',targets:2}, {wait:2});
  assert.deepEqual(counts.value,[2,2]);
});

test('SE4: Shiv refunds Q once per charged Q or AA regardless of bounces', () => {
  for (const n of [1, 3]) {
    const setup = () => make('Senna', 500, {items:[3087,3071], targets:Array.from({length:n},()=>({hp:30000}))});
    const q = play(setup(), {do:'Q', targets:n});
    near(q.cooldownUntil.Q, labelled(q,'Piercing Darkness')[0].t + q.cooldownOf('Q') - 1);
    const aa = setup();
    aa.cooldownUntil.Q = 10;
    play(aa, 'AA');
    near(aa.cooldownUntil.Q, 9);
    const both = play(setup(), {do:'Q', targets:n}, 'AA');
    near(both.cooldownUntil.Q, labelled(both,'Piercing Darkness')[0].t + both.cooldownOf('Q') - 2);
  }
});

test('SE3: charged Shiv and Cleaver on three champions in line', () => {
  const q = {do:'Q',targets:3};
  function check(steps: Action[], expected: number[], collected: number[], items = [3071,3087]) {
    const s = make('Senna', 500, {items, state:{souls:19}, targets:Array.from({length:3},()=>({hp:30000,armor:100}))});
    const stacks = probe(s, 3, () => s.targets.map(t => t.stacks.count('target:item:3071:carve')));
    play(s,...steps,{wait:3});
    assert.deepEqual(stacks.value,expected);
    assert.deepEqual(labelled(s,'Absolution').map(d=>d.target),collected);
    assert.equal(s.state['champion:Senna'].souls,19+collected.length);
    assert.equal(s.stat('attackRange'),collected.length ? 620 : 600);
    assert.deepEqual(s.damages.filter(d=>d.key==='item:3087').map(d=>d.target),items.includes(3087)?[0,1,2]:[]);
  }
  check([q],[2,2,2],[1,2]);
  check([{do:'AA'}],[2,1,1],[]);
  check([{do:'AA'},q],[4,3,3],[0,1,2]);
  check([{do:'AA'},{do:'R',targets:3}],[3,2,2],[0,1,2]);
  check([q],[2,2,2],[],[3071,3094]);
});
