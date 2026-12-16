// Fight modes (docs/UI_PLAN.md §4): naive sustained (literal priority list, D6) and naive burst (presets).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runSustained } from '../src/combat/modes.ts';
import { runScenario, type Scenario } from '../src/combat/scenario.ts';
import katVideo from '../../verification/cases/combat/2026-12-13_katarina_k11.json' with { type: 'json' };
import katPickup from '../../verification/cases/combat/2026-12-13_katarina_k12.json' with { type: 'json' };

const data = loadGameData('pbe');
const cards = loadEffectCards();
const deps = { data, cards, kits: KITS, loadChampion: (a: string) => loadChampion(a), loadBurst: loadBurstPresets };

function sustained(alias: string, priority: string[], opts: { hp?: number; ranks?: Record<string, number>; seconds?: number; level?: number } = {}) {
  const s = new Sim(data, cards, { champion: loadChampion(alias), level: opts.level ?? 11, ranks: opts.ranks ?? { Q: 5, W: 3, E: 1, R: 2 } },
    KITS[alias], { hp: opts.hp ?? 1e6 }, { distance: 500, crit: 'never' });
  installProcs(s);
  runSustained(s, priority, opts.seconds);
  return s;
}
const actions = (s: Sim) => s.log.filter((l) => l.kind === 'action');
const named = (s: Sim, prefix: string) => actions(s).filter((l) => l.text.startsWith(prefix));

test('sustained: AA on the list blocks everything below it (D6)', () => {
  const s = sustained('Jinx', ['AA', 'W'], { seconds: 5 });
  assert.equal(named(s, 'W').length, 0);
  assert.ok(named(s, 'AA').length > 3);
});

test('sustained: an ability above AA is cast whenever it is ready, attacks fill the gaps', () => {
  const s = sustained('Jinx', ['W', 'AA'], { seconds: 30 });
  const w = named(s, 'W').map((l) => l.t);
  assert.ok(w.length >= 3, `W cast ${w.length} times`);
  const cd = s.cooldownUntil.W - w.at(-1)!; // from a cast's start to the end of its cooldown
  // recast when the cooldown ends, or right after the attack windup in progress
  for (let i = 1; i < w.length; i++) assert.ok(w[i] - w[i - 1] >= cd - 1e-6 && w[i] - w[i - 1] <= cd + 0.3, `W gap ${w[i] - w[i - 1]} (cooldown ${cd})`);
  assert.ok(named(s, 'AA').length > 10);
  assert.ok(actions(s).every((l) => l.t < 30), 'no action starts after 30 s');
  assert.ok(s.damages.every((d) => d.t <= 30 + 1e-9), 'damage after 30 s is not counted');
});

test('sustained: with nothing ready it waits for the first ability; unknown entries warn, unlearned are skipped', () => {
  const s = sustained('Xerath', ['E', 'X'], { seconds: 30, level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 } });
  const e = named(s, 'E').map((l) => l.t);
  assert.ok(e.length >= 2);
  near(e[1] - e[0], s.cooldownUntil.E - e.at(-1)!, 'E recast as soon as its cooldown ends');
  assert.ok(s.warnings.some((w) => w.includes('no action "X"')));
  const r0 = sustained('Xerath', ['R', 'E'], { seconds: 3, ranks: { Q: 1, E: 1 } });
  assert.equal(named(r0, 'R').length, 0, 'R rank 0: skipped');
});

test('sustained: an ability waits for mana instead of being cast without it', () => {
  const s = sustained('Xerath', ['Q'], { seconds: 30, level: 1, ranks: { Q: 1 } });
  assert.ok(named(s, 'Q').length >= 3);
  assert.ok(!s.warnings.some((w) => w.includes('not enough mana')), s.warnings.join('; '));
});

test('sustained: the fight ends when the target dies', () => {
  const s = sustained('Jinx', ['W', 'AA'], { hp: 1500 });
  assert.ok(s.over);
  assert.ok(s.endedAt! < 30);
});

test('default priorities and Burst selections', () => {
  for (const [alias, priority, burst] of [
    ['Xerath', 'W Q E R AA', 'W Q E R'],
    ['Katarina', 'E W Q R AA', 'E W AA Q R E AA'],
    ['Jinx', 'AA', 'W E rockets R'],
    ['Ezreal', 'R Q W E AA', 'R E W Q AA'],
  ]) {
    assert.deepEqual(KITS[alias].priority, priority.split(' '));
    const first = loadBurstPresets(alias)[0];
    assert.equal(first.name, burst);
    if (alias !== 'Jinx') assert.deepEqual(first.timeline.map(a => a.do), burst.split(' '));
  }
});

test('Katarina Burst catches W during a full R, then the landed Q dagger with E', () => {
  for (const level of [6, 11, 18]) {
    const ranks = level === 6 ? { Q: 3, W: 1, E: 1, R: 1 } : level === 11 ? { Q: 5, W: 1, E: 3, R: 2 } : { Q: 5, W: 5, E: 5, R: 3 };
    const r = runScenario({ name: 'kat', champion: 'Katarina', level, ranks, target: { hp: 50000 },
      movement: 'approach', distance: 550, burst: 'E W AA Q R E AA' }, deps);
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.spans.map(s => s.row), ['E', 'W', 'AA', 'Q', 'R', 'E', 'AA']);
    assert.equal(r.damages.filter(d => d.slot === 'E').length, 2);
    assert.equal(r.damages.filter(d => d.key === 'champion:Katarina:AA').length, 2);
    const [, w, , , channel, e] = r.spans;
    const daggers = r.damages.filter(d => d.slot === 'P');
    assert.deepEqual(daggers.map(d => d.activation), [1, 5]);
    near(daggers[0].t, w.start + 1.25, 'W pickup');
    assert.ok(channel.start < daggers[0].t && daggers[0].t < channel.busyEnd);
    assert.equal(r.damages.filter(d => d.slot === 'R').length, 15);
    near(e.start, channel.start + 2.5, 'E immediately after full channel');
    const hit = r.damages.find(d => d.slot === 'Q')!;
    assert.ok(hit.t + 1 < e.start, 'Q dagger already on the ground');
    near(daggers[1].t, e.start, 'Q pickup');
    assert.ok(r.damages.some(d => d.activation === 6 && d.t > daggers[1].t));
  }
});

test('PBE K11: match every recorded dummy total, including the blink with only dagger damage', () => {
  const { champion, level, ranks, items, observations: { K11 } } = katVideo;
  // 18 AP inferred from Q (157) and R (28). The video does not show the rune page.
  const r = runScenario({ name: 'K11', champion, level, ranks, items, runes: [5008, 5008],
    movement: 'approach', distance: 650, target: { hp: 1000, armor: 0, mr: 0 }, burst: 'E W AA Q R E AA (dagger only)' }, deps);
  assert.deepEqual(r.warnings, []);
  const cutoffs = [r.spans[2].start, r.spans[3].busyEnd, r.spans[5].start, r.spans[6].start, Infinity];
  const totals = cutoffs.map(t => Math.round(r.damages
    .filter(d => d.t < t).reduce((sum, d) => sum + d.final, 0)));
  assert.deepEqual(totals, K11.totals.map(t => t.damage));
  const w = r.damages.find(d => d.slot === 'P' && d.activation === 1)!;
  assert.equal(w.t > r.spans[4].start && w.t < r.spans[4].busyEnd, K11.wPickupDuringChannel);
  assert.deepEqual(r.damages.filter(d => d.activation === 5).map(d => d.slot), ['P']);
  assert.equal(totals[3] - totals[2], K11.secondBlinkDamageDelta);
});

test('PBE K12: Shunpo and the landed dagger both hit before the next AA', () => {
  const { champion, level, observations: { K12 } } = katPickup;
  // Reconstruct the same 18 AP as K11. Allow Q to land before blinking.
  const r = runScenario({ name: 'K12', champion, level, ranks: { Q: 3, W: 1, E: 1, R: 1 },
    runes: [5008, 5008], target: { hp: 1000, armor: 0, mr: 0 }, movement: 'approach', distance: 500,
    timeline: [{ do: 'Q' }, { wait: 2.4 }, { do: 'E', to: 'dagger' }, { do: 'AA' }] }, deps);
  assert.deepEqual(r.warnings, []);
  let total = 0;
  assert.deepEqual(r.damages.map(d => {
    total += d.final;
    return [d.key, Math.round(total)];
  }), K12.map(o => ['champion:Katarina:' + o.after, o.total]));
});

test('Katarina W lands independently of other actions and never duplicates a manual pickup', () => {
  const base = { name: 'W', champion: 'Katarina', level: 6, ranks: { W: 1, Q: 3 }, target: { hp: 50000 } };
  for (const steps of [[], [{ do: 'AA' }], [{ wait: 1.15 }, { do: 'Q' }], [{ do: 'pickup' }]]) {
    const r = runScenario({ ...base, movement: 'approach', timeline: [{ do: 'W' }, ...steps] }, deps);
    assert.deepEqual(r.damages.filter(d => d.slot === 'P').map(d => d.t), [1.25]);
    assert.deepEqual(r.warnings, []);
  }
  const kite = runScenario({ ...base, movement: 'kite', timeline: [{ do: 'W' }, { do: 'AA' }, { wait: 2 }] }, deps);
  assert.ok(!kite.damages.some(d => d.slot === 'P'));
});

test('default Q E AA holds position for Q even while kiting and resumes movement afterwards', () => {
  const r = runScenario({ name: 'Q', champion: 'Katarina', level: 6, ranks: { Q: 3, E: 1 },
    movement: 'kite', timeline: [{ do: 'Q' }, { do: 'E' }, { do: 'AA' }, { wait: 2 }] }, deps);
  assert.deepEqual(r.damages.map(d => d.slot ?? 'AA'), ['Q', 'E', 'AA', 'P']);
  const landing = r.damages[0].t + 1;
  near(r.damages[3].t, landing, 'pickup on landing');
  near(r.movement.segments.find(s => s.kind === 'kite')!.start, landing, 'kite resumes');
});

test('Katarina catches W after a cut channel only if she stayed in place', () => {
  const base = { name: 'kat', champion: 'Katarina', level: 6, ranks: { W: 1, R: 1 }, target: { hp: 50000 },
    movement: 'approach' as const };
  for (const [distance, knives] of [[125, 3], [650, 15]]) {
    const r = runScenario({ ...base, distance, timeline: [{ do: 'W' }, { do: 'R', knives }] }, deps);
    assert.equal(r.damages.filter(d => d.slot === 'P').length, distance === 125 ? 1 : 0);
    assert.ok(!r.warnings.some(w => w.includes('outside damage radius')));
  }
});

test('burst: a scenario runs a preset combo; the same as its timeline', () => {
  const preset = loadBurstPresets('Xerath')[0];
  const base: Scenario = { name: 'x', champion: 'Xerath', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: [3020, 4645], target: { hp: 5000 }, distance: 1000 };
  const a = runScenario({ ...base, burst: preset.name }, deps);
  const b = runScenario({ ...base, timeline: preset.timeline }, deps);
  near(a.totalDamage, b.totalDamage, 'same total');
  assert.throws(() => runScenario({ ...base, burst: 'no such combo' }, deps), /no burst combo/);
  const sus = runScenario({ ...base, priority: ['E', 'W', 'Q'], seconds: 10 }, deps);
  near(sus.duration, 10, 'sustained: duration = the window');
});

function near(a: number, b: number, msg: string) {
  assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`);
}

test('Jinx Q uses no mana to switch in sustained and ignores ability haste', () => {
  const sim = new Sim(data, cards, { champion: loadChampion('Jinx'), level: 11,
    ranks: { Q: 5 }, items: [3158] }, KITS.Jinx, { hp: 10000 });
  installProcs(sim);
  sim.mana = 0;
  assert.ok(sim.haste('W') > 0);
  assert.equal(sim.manaCost('Q'), 20);
  runSustained(sim, ['Q'], 1);
  assert.deepEqual(named(sim, 'Q').map(a => a.t), [0, 0.9]);
  assert.equal(sim.manaSpent, 0);
});

test('imported rotations cannot overlap two regular casts by setting concurrent', () => {
  const r = runScenario({ name: 'overlap', champion: 'Xerath', level: 11, ranks: { W: 1, E: 1 },
    timeline: [{ do: 'W' }, { do: 'E', concurrent: true }] }, deps);
  assert.match(r.warnings.join(' '), /cannot overlap/);
  assert.deepEqual(r.log.filter(e => e.kind === 'action').map(e => e.t), [0, 0.25]);
});

test('custom input: a concurrent action starts during the previous one', () => {
  const run = (concurrent: boolean) => {
    const r = runScenario({ name: 'c', champion: 'Jinx', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, timeline: [{ do: 'W' }, { do: 'Q', concurrent }] }, deps);
    return r.log.filter((l) => l.kind === 'action').map((l) => l.t);
  };
  const [w1, q1] = run(true);
  assert.equal(q1, w1);
  const [w2, q2] = run(false);
  assert.ok(q2 > w2 + 0.1, `without concurrent Q waits for the W cast (${q2})`);
});

test('custom input: Combat Start leaves out damage before the marked action', () => {
  const base: Scenario = { name: 'cs', champion: 'Xerath', level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, target: { hp: 1e6 }, timeline: [{ do: 'W' }, { wait: 2 }, { do: 'Q' }] };
  const all = runScenario(base, deps);
  const marked = runScenario({ ...base, combatStart: 2 }, deps);
  const q = all.damages.filter((d) => d.slot === 'Q').reduce((s, d) => s + d.final, 0);
  assert.ok(q > 0 && all.totalDamage > q);
  assert.ok(Math.abs(marked.totalDamage - q) < 1e-6, `${marked.totalDamage} vs Q ${q}`);
  assert.ok(marked.combatStartAt! >= 2);
  assert.equal(all.combatStartAt, null);
});

test('Sustained: optional abilities can be enabled explicitly', () => {
  for (const [alias, slots] of Object.entries({
    Aphelios: 'W', Fiora: 'W', Kaisa: 'R', Kindred: 'R', Mel: 'W', Orianna: 'E', Rakan: 'E',
    Senna: 'E', Seraphine: 'W', Soraka: 'WR', Taliyah: 'R', Udyr: 'WE', Veigar: 'E', Viktor: 'W', Xayah: 'R', Yunara: 'E',
  })) for (const slot of slots) {
    assert.ok(!KITS[alias].priority?.includes(slot), alias + slot);
    const s = sustained(alias, [slot], { seconds: 3 });
    assert.ok(s.spans.some(span => span.row === slot), alias + slot);
  }
});
