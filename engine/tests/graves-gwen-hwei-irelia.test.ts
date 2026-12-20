// Kit-specific mechanics of Graves, Gwen, Hwei and Irelia. These are model tests: mechanics/champions/<Alias>.md
// lists the sources and verification/CHAMPION_TESTS.md the open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { reloadRate, reloadTime } from '../src/combat/kits/Graves.ts';
import { runScenario } from '../src/combat/scenario.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const ranks = { Q: 5, W: 3, E: 3, R: 2 };
interface Options { level?: number; items?: number[]; state?: Record<string, number>; crit?: 'never' | 'always' | 'expected'; targets?: object[] }
function make(alias: string, distance = 100, o: Options = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks, items: o.items ?? [],
    state: o.state ? { ['champion:' + alias]: o.state } : undefined }, KITS[alias],
    o.targets ?? [{ hp: 30000 }, { hp: 25000 }], { movement: 'approach', distance, crit: o.crit ?? 'never' });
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
const lastCount = (s: Sim, key: string) => s.counters[key].at(-1)!.v;

// ------------------------------------------------------------------ Graves

test('Graves: four pellets, only the first is basic damage, a crit fires six stronger ones', () => {
  const s = play(make('Graves', 400), 'AA');
  const single = s.calc('P', 'SingleBulletDamage');
  assert.equal(s.damages.length, 4);
  near(s.damages[0].raw, single);
  assert.deepEqual(s.damages.map(d => d.tags.includes('BasicAttack')), [true, false, false, false]);
  for (const d of s.damages.slice(1)) near(d.raw, s.calc('P', 'MultiBulletDamage'));
  const two = play(make('Graves', 400), { do: 'AA', pellets: 2 });
  assert.equal(two.damages.length, 2);
  const crit = play(make('Graves', 400, { crit: 'always' }), 'AA');
  assert.equal(crit.damages.length, 6);
  near(crit.damages[0].raw, single * 1.5);
  const expected = play(make('Graves', 400, { crit: 'expected', items: [3031] }), 'AA');
  const chance = expected.critChance(), boost = 1 + 0.5 * (expected.stat('critDamage') - 1);
  const ad = expected.calc('P', 'SingleBulletDamage');
  near(expected.damages.reduce((a, d) => a + d.raw, 0), (1 - chance) * ad * (1 + 3 * 0.333) + chance * boost * ad * (1 + 5 * 0.333), 1e-3);
});

test('Graves: every pellet applies a stack of Carve, each one after the first hits through the stacks before it', () => {
  const armor = 100, targets = [{ hp: 30000, armor }];
  // Carve lasts 6 s: the count is read inside the fight, after the attacks have landed
  const carve = (o: Options, ...steps: (string | Action)[]) => {
    const s = make('Graves', 400, { items: [3071], targets, ...o });
    const box = { n: -1 };
    s.at(3, () => { box.n = s.target.stacks.count('target:item:3071:carve'); });
    play(s, ...steps);
    return box.n;
  };
  assert.equal(carve({}, 'AA'), 4);
  assert.equal(carve({}, { do: 'AA', pellets: 2 }), 2);
  assert.equal(carve({}, 'AA', 'AA'), 5);
  assert.equal(carve({ crit: 'always' }, 'AA'), 5);
  // an ability still applies one stack a cast
  assert.equal(carve({}, { do: 'Q', hits: 'pass' }), 1);
  // the n-th pellet meets the armor left by the pellets before it
  const shred = deps.data.items['3071'].dataValues.ShredPerStack as number;
  const s = play(make('Graves', 400, { items: [3071], targets }), 'AA');
  s.damages.filter(d => d.key === 'champion:Graves:AA').forEach((d, i) => near(d.final / d.raw, 100 / (100 + armor * (1 - i * shred)), 1e-6));
});

test('Graves: two shells, a reload lockout, and Quickdraw loads a shell and resets the attack timer', () => {
  // 🎮 GR1 recordings
  near(reloadTime(make('Graves', 400, { level: 1 })), 2.16, 0.03);
  near(reloadTime(make('Graves', 400, { level: 15 })), 1.52, 0.03);
  near(reloadTime(make('Graves', 400, { level: 1, items: [3046, 6675] })), 1.6, 0.03);
  // the game's stat panel shows the reload rate
  near(reloadRate(make('Graves', 400, { level: 1 })), 0.475, 1e-3);
  near(reloadRate(make('Graves', 400, { level: 15 })), 0.665, 1e-3);
  near(reloadRate(make('Graves', 400, { level: 1, items: [3046, 6675] })), 0.643, 1e-3);
  assert.ok(reloadTime(make('Graves', 400, { level: 18 })) < reloadTime(make('Graves', 400, { level: 1 })));
  assert.ok(reloadTime(make('Graves', 400, { items: [3006] })) < reloadTime(make('Graves', 400)));
  const s = play(make('Graves', 400, { level: 1 }), 'AA', 'AA', 'AA');
  const [first, second, third] = s.spans;
  // 🎮 GR2: 1.52 s between the two shots at 0.475 attack speed
  near(second.start - first.start, 1.52, 0.02);
  near(third.start - second.busyEnd, reloadTime(s), 1e-3);
  // one shot, then idle: the top-up starts after a reload time, takes 1.26 s and blocks attacks
  const idle = play(make('Graves', 400, { level: 1 }), 'AA', { wait: 2.5 }, 'AA');
  near(idle.spans[1].start, idle.spans[0].busyEnd + reloadTime(idle) + 1.26, 1e-3);
  const quick = play(make('Graves', 400, { items: [3006, 3085, 3094] }), 'AA', 'AA', 'E', 'AA', 'AA');
  const e = quick.spans.find(x => x.row === 'E')!;
  near(quick.spans[3].start, e.busyEnd);
  assert.ok(quick.spans[4].start - quick.spans[3].start > reloadTime(quick) - 1e-3, 'the single loaded shell is followed by a full reload');
  assert.equal(lastCount(quick, 'Shells'), 2);
});

test('Graves: pellets shorten Quickdraw, True Grit follows the dash direction and expires', () => {
  const s = play(make('Graves', 400), 'E', 'AA');
  near(s.cooldownUntil.E, s.cooldownOf('E') - 4 * s.dv('E', 'CooldownPerHit'));
  const grit = (toward: boolean) => {
    const g = make('Graves', 400);
    runTimeline(g, [{ do: 'E', toward }]);
    return g;
  };
  const armor = make('Graves', 400).stat('armor');
  const front = make('Graves', 400), back = make('Graves', 400);
  runTimeline(front, [{ do: 'E' }, { wait: 0.6 }]);
  runTimeline(back, [{ do: 'E', toward: false }, { wait: 0.6 }]);
  void grit;
  near(front.statSamples.find(x => x.t === 0)!.stats.armor - armor, 2 * front.dv('E', 'ArmorPerStack'), 1e-3);
  near(back.statSamples.find(x => x.t === 0)!.stats.armor - armor, back.dv('E', 'ArmorPerStack'), 1e-3);
  near(front.stat('armor'), armor, 1e-3);
  assert.ok(back.distance > 400 && front.distance < 400);
});

test('Graves Q: a wall detonates early, without one the round waits 2 s, and either pass can be left out', () => {
  const wall = play(make('Graves', 400), 'Q');
  const shell = labelled(wall, 'End of the Line · shell')[0], boom = labelled(wall, 'End of the Line · detonation')[0];
  near(shell.t, 0.25 + 400 / 3000);
  near(boom.t, 0.25 + 600 / 3000 + 0.2 + 200 / 1600);
  near(boom.raw, wall.calc('Q', 'TotalDetonationDamage'));
  const open = play(make('Graves', 400), { do: 'Q', wall: false });
  near(labelled(open, 'End of the Line · detonation')[0].t, 0.25 + 800 / 3000 + 2 + 400 / 1600);
  const far = play(make('Graves', 400), { do: 'Q', wallDistance: 500 });
  near(labelled(far, 'End of the Line · detonation')[0].t, labelled(open, 'End of the Line · detonation')[0].t);
  assert.equal(play(make('Graves', 400), { do: 'Q', hits: 'pass' }).damages.length, 1);
  const late = play(make('Graves', 400), { do: 'Q', hits: 'detonation' });
  assert.deepEqual(late.damages.map(d => d.label), ['End of the Line · detonation']);
});

test('Graves R: the shell or the cone, never both on one enemy', () => {
  const shell = play(make('Graves', 400), { do: 'R', targets: 2 });
  assert.deepEqual(shell.damages.map(d => [d.target, d.label]), [[0, 'Collateral Damage · shell'], [1, 'Collateral Damage · explosion']]);
  near(shell.damages[0].raw, shell.calc('R', 'Damage'));
  near(shell.damages[1].raw, shell.calc('R', 'FalloffDamage'));
  const cone = play(make('Graves', 400), { do: 'R', hit: 'explosion' });
  assert.deepEqual(cone.damages.map(d => d.label), ['Collateral Damage · explosion']);
  near(cone.distance, 800);
});

// ------------------------------------------------------------------ Gwen

test('Gwen Q: one snip per Snippy stack, the center converts half to true damage and applies A Thousand Cuts', () => {
  const full = play(make('Gwen', 100, { state: { snippy: 4 } }), 'Q');
  const minis = labelled(full, 'Snip Snip!'), final = labelled(full, 'Snip Snip! · final snip');
  assert.deepEqual(minis.map(d => +d.t.toFixed(2)), [0.1, 0.2, 0.3, 0.36, 0.44]);
  assert.deepEqual(labelled(play(make('Gwen', 100, { state: { snippy: 1 } }), 'Q'), 'Snip Snip!').filter(d => d.type === 'magic').map(d => +d.t.toFixed(2)), [0.1, 0.44]);
  near(final[0].t, 0.5);
  near(minis[0].raw, full.calc('Q', 'MiniSwipeDamage') / 2);
  assert.equal(full.damages.filter(d => d.type === 'true').length, 6);
  assert.equal(labelled(full, 'A Thousand Cuts').length, 6);
  near(labelled(full, 'A Thousand Cuts')[0].raw, full.calc('P', 'PercentHealth1000Cuts') * 30000);
  const edge = play(make('Gwen', 100, { state: { snippy: 4 } }), { do: 'Q', center: false });
  assert.equal(edge.damages.length, 6);
  assert.ok(edge.damages.every(d => d.type === 'magic'));
  near(edge.damages.reduce((a, d) => a + d.raw, 0), edge.calc('Q', 'MaxDamage'));
  assert.equal(play(make('Gwen', 100), 'Q').damages.filter(d => d.label.startsWith('Snip')).length, 4, 'no stacks: two snips, each split in the center');
  const stacked = play(make('Gwen', 100), 'AA', 'AA', 'Q');
  assert.equal(labelled(stacked, 'Snip Snip!').length, 3);
});

test('Gwen E: attack reset, on-hit for 4 s, cooldown from the cast with a refund on the first attack', () => {
  const s = play(make('Gwen', 100), 'AA', 'E', 'AA', 'AA');
  const e = s.spans.find(x => x.row === 'E')!;
  near(s.spans[2].start, e.start);
  assert.equal(labelled(s, "Skip 'n Slash").length, 2);
  near(labelled(s, "Skip 'n Slash")[0].raw, s.calc('E', 'OnHitDamage'));
  near(s.cooldownUntil.E, e.start + s.cooldownOf('E') * (1 - s.dv('E', 'CDRefund')));
  const late = play(make('Gwen', 100), 'E', { wait: 4.1 }, 'AA');
  assert.equal(labelled(late, "Skip 'n Slash").length, 0);
  near(late.cooldownUntil.E, late.cooldownOf('E'));
  near(late.stat('attackRange'), make('Gwen').stat('attackRange'));
});

test('Gwen R: 1, 3 and 5 needles, each with A Thousand Cuts, on a cooldown that runs from the first cast', () => {
  const s = play(make('Gwen', 100), 'R', 'R', 'R');
  assert.deepEqual([1, 2, 3].map(n => labelled(s, `R${n} Needlework`).length), [1, 3, 5]);
  assert.equal(labelled(s, 'A Thousand Cuts').length, 9);
  assert.deepEqual(s.spans.map(x => +x.start.toFixed(2)), [0, 1, 2]);
  near(s.cooldownUntil.R, s.cooldownOf('R'));
  assert.equal(s.manaSpent, 100);
  const once = play(make('Gwen', 100), 'R', { wait: 9 });
  near(once.cooldownUntil.R, once.cooldownOf('R'));
  assert.equal(once.nextStage.R, 1);
});

// ------------------------------------------------------------------ Irelia

test('Irelia: one Unsteady mark however many sources, and one Bladesurge reset from it', () => {
  // E and R both mark before the first Q: the second Q has to wait for the cooldown
  const s = play(make('Irelia', 500), 'E', 'E', { wait: 0.5 }, 'R', { wait: 0.5 }, 'Q', 'Q', 'Q');
  const q = s.spans.filter(x => x.row === 'Q');
  near(q[1].start - q[0].busyEnd, 0.2, 1e-3);
  assert.equal(q[2].waited, 'cooldown');
  near(q[2].start - q[1].start, s.cooldownOf('Q'), 1e-3);
  near(s.cooldownOf('Q'), (6 - s.dv('R', 'CooldownAmount')) * 100 / (100 + s.haste('Q')));
});

test('Irelia E: two casts in a row, the stun and mark follow the second blade', () => {
  const s = play(make('Irelia', 500), 'E', 'E');
  assert.deepEqual(s.spans.map(x => [x.name, +x.start.toFixed(2)]), [['E1 Flawless Duet', 0], ['E2 Flawless Duet', 0.25]]);
  near(labelled(s, 'Flawless Duet')[0].t, 0.75);
  assert.ok(s.target.cc.some(c => c.type === 'stun'));
  assert.equal(s.manaSpent, 50);
  // 🎮 IR1: from the second cast
  near(s.cooldownUntil.E, 0.25 + s.cooldownOf('E'));
  const alone = play(make('Irelia', 500), 'E', { wait: 4 });
  near(alone.cooldownUntil.E, 3.5 + alone.cooldownOf('E'));
  assert.equal(alone.damages.length, 0);
  assert.equal(alone.nextStage.E, 1);
});

test('Irelia W: damage follows the charge time', () => {
  const dmg = (charge?: number) => {
    const s = play(make('Irelia', 100), { do: 'W', charge });
    return { raw: s.damages[0].raw, s };
  };
  const full = dmg();
  near(full.raw, full.s.calc('W', 'MaxDamageCalc'));
  near(full.s.damages[0].t, 1.5 + 0.25);
  near(dmg(0).raw, full.s.calc('W', 'MinDamageCalc'));
  near(dmg(0.75).raw, full.raw);
  near(dmg(0.375).raw, (full.s.calc('W', 'MinDamageCalc') + full.raw) / 2);
});

test('Irelia: Ionian Fervor from ability hits or from the fight start', () => {
  const s = play(make('Irelia', 500), ...loadBurstPresets('Irelia')[0].timeline);
  // E, Q, R and Q give four stacks: only the second attack has the on-hit
  assert.equal(labelled(s, 'Ionian Fervor').length, 1);
  near(labelled(s, 'Ionian Fervor')[0].raw, 10 + 3 * 10);
  const pre = make('Irelia', 100, { state: { fervor: 4 } });
  const base = make('Irelia', 100).stat('attackSpeed');
  assert.ok(pre.stat('attackSpeed') > base);
  play(pre, 'AA', 'Q');
  assert.equal(labelled(pre, 'Ionian Fervor').length, 2, 'attack and Bladesurge both apply the on-hit');
  near(pre.stat('attackSpeed'), base, 1e-3);
});

// ------------------------------------------------------------------ Hwei

test('Hwei: the spells of a subject share its cooldown and cost', () => {
  const s = play(make('Hwei', 500), { do: 'Q', spell: 'QQ' }, { do: 'Q', spell: 'QW' }, { do: 'W', spell: 'WW' }, { do: 'W', spell: 'WQ' });
  const [qq, qw, ww, wq] = s.spans;
  assert.deepEqual(s.spans.map(x => x.row), ['Q', 'Q', 'W', 'W']);
  near(qw.start, qq.busyEnd + s.cooldownOf('Q'));
  near(wq.start, ww.busyEnd + s.cooldownOf('W'));
  assert.equal(s.manaSpent, 2 * 120 + 2 * 100);
  assert.ok(s.shields.length === 1 && s.shields[0].amount > 0);
  near(s.shields[0].amount, s.calc('W', 'Tooltip_WWShieldAmount'), 1e-3);
});

test('Hwei: a different ability detonates the mark, and the consuming cast cannot mark again', () => {
  // EE lands first and marks. The fissure consumes it, so its own lava leaves no new mark for a third spell.
  const s = play(make('Hwei', 500), { do: 'Q', spell: 'QE' }, { do: 'E', spell: 'EE' });
  assert.equal(labelled(s, 'Signature of the Visionary').length, 1);
  near(labelled(s, 'Signature of the Visionary')[0].t, labelled(s, 'Molten Fissure')[0].t + 0.85);
  // the same ability twice never detonates
  const same = play(make('Hwei', 500), { do: 'Q', spell: 'QQ' }, { do: 'Q', spell: 'QQ' });
  assert.equal(labelled(same, 'Signature of the Visionary').length, 0);
  const two = play(make('Hwei', 500), { do: 'Q', spell: 'QQ' }, { do: 'E', spell: 'EQ' });
  assert.equal(labelled(two, 'Signature of the Visionary').length, 1);
  near(labelled(two, 'Signature of the Visionary')[0].raw, two.calc('P', 'TotalDamage'));
});

test('Hwei QE: one eruption under the target, then lava ticks for as long as it stays', () => {
  const at = (distance: number) => labelled(play(make('Hwei', distance), { do: 'Q', spell: 'QE' }), 'Molten Fissure')[0].t;
  near(at(100), 0.35 + 0.6);
  near(at(500), 0.35 + 0.6 + 2 * 0.2);
  near(at(1150), 0.35 + 0.6 + 6 * 0.2);
  const s = play(make('Hwei', 500), { do: 'Q', spell: 'QE' });
  assert.equal(labelled(s, 'Molten Fissure').length, 1);
  assert.equal(labelled(s, 'Molten Fissure · lava').length, 10);
  near(labelled(s, 'Molten Fissure · lava')[0].raw, s.calc('Q', 'DamagePerSecond', 'HweiQE') / 4);
  assert.equal(labelled(play(make('Hwei', 500), { do: 'Q', spell: 'QE', lava: 1 }), 'Molten Fissure · lava').length, 4);
});

test('Hwei WE: a spell on its way spends a charge without touching the mark, an attack with a charge detonates it', () => {
  const s = play(make('Hwei', 500), { do: 'Q', spell: 'QW' }, { do: 'W', spell: 'WE', concurrent: true }, { wait: 1.2 }, 'AA', 'AA', 'AA');
  const [bolt, we] = s.spans;
  near(we.start, bolt.start);
  const lights = labelled(s, 'Stirring Lights');
  assert.equal(lights.length, 3);
  near(lights[0].t, labelled(s, 'Severing Bolt')[0].t);
  near(lights[0].raw, s.calc('W', 'OnHitDamage', 'HweiWE'));
  // 🎮 HW2: the charge spent by the bolt is part of the bolt's cast. The first attack with a charge is a second cast.
  assert.equal(labelled(s, 'Signature of the Visionary').length, 1);
  near(labelled(s, 'Signature of the Visionary')[0].t, lights[1].t + 0.85);
  assert.equal(lastCount(s, 'Stirring Lights'), 0);
  // 🎮 HW1: lava and Spiraling Despair ticks spend charges, with no signature from them
  for (const spell of [{ do: 'Q', spell: 'QE' }, { do: 'R' }]) {
    const ticks = play(make('Hwei', 500), { do: 'W', spell: 'WE' }, spell);
    assert.equal(labelled(ticks, 'Stirring Lights').length, 3);
    assert.ok(labelled(ticks, 'Stirring Lights')[2].t - labelled(ticks, 'Stirring Lights')[0].t < 0.6);
    assert.equal(labelled(ticks, 'Signature of the Visionary').length, 0);
  }
  const plain = play(make('Hwei', 500), { do: 'Q', spell: 'QW' }, { wait: 1.2 }, 'AA', 'AA', 'AA');
  assert.ok(s.mana > plain.mana - 100, 'each charge restores mana');
  const slow = play(make('Hwei', 500), { do: 'Q', spell: 'QW' }, { do: 'W', spell: 'WW', concurrent: true });
  assert.match(slow.warnings.join(' '), /cannot overlap/);
});

test('Hwei QW and QQ bonus damage', () => {
  const bolt = (extra: Action = {}) => {
    const s = make('Hwei', 500);
    s.target.damageTaken = 15000;
    return play(s, { do: 'Q', spell: 'QW', ...extra });
  };
  const s = bolt();
  const base = s.calc('Q', 'Damage', 'HweiQW');
  near(labelled(s, 'Severing Bolt')[0].raw, base * (1 + (s.dv('Q', 'BonusDamageMult', 'HweiQW') - 1) * 0.5));
  near(labelled(bolt({ isolated: false }), 'Severing Bolt')[0].raw, base);
  const fire = play(make('Hwei', 500), 'Q');
  near(fire.damages[0].raw, fire.calc('Q', 'Damage', 'HweiQQ') + 30000 * fire.dv('Q', 'BonusDamage', 'HweiQQ') / 100);
});

test('New kits: Sustained with every default and Burst presets run without warnings from range', () => {
  for (const alias of ['Graves', 'Gwen', 'Hwei', 'Irelia']) {
    const base = { name: alias, champion: alias, level: 13, ranks: { Q: 5, W: 2, E: 3, R: 2 }, target: { hp: 100000 }, distance: 700 };
    const r = runScenario({ ...base, priority: [...new Set([...KITS[alias].priority!, 'W'])], seconds: 20 }, deps);
    assert.deepEqual(r.warnings, [], alias);
    assert.ok(r.totalDamage > 0);
    const b = runScenario({ ...base, burst: loadBurstPresets(alias)[0].name }, deps);
    assert.deepEqual(b.warnings, [], alias + ' burst');
  }
});
