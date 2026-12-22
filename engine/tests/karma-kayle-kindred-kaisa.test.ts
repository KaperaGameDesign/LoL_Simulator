// Kit-specific mechanics of Karma, Kayle, Kindred and Kai'Sa. These are model tests: mechanics/champions/<Alias>.md
// lists the sources and verification/CHAMPION_TESTS.md the measurements and open questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { evolutionStats, evolutions } from '../src/combat/kits/Kaisa.ts';

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
interface Options { level?: number; items?: number[]; runes?: number[]; state?: Record<string, number>; crit?: 'never' | 'always' | 'expected'; ranks?: Record<string, number>; targets?: object[] }
function make(alias: string, distance = 100, o: Options = {}) {
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion(alias), level: o.level ?? 11, ranks: o.ranks ?? { Q: 5, W: 3, E: 3, R: 2 }, items: o.items ?? [], runes: o.runes ?? [],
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
/** Reads a value at a time inside the fight. runTimeline also runs the expiries that follow the last action. */
function probe<T>(s: Sim, t: number, read: () => T) {
  const box: { value?: T } = {};
  s.at(t, () => { box.value = read(); });
  return box;
}
const times = (s: Sim, label: string) => labelled(s, label).map(d => Math.round(d.t * 1000) / 1000);

// ------------------------------------------------------------------ Karma

test('Karma: Mantra has four ranks, the first one from level 1', () => {
  assert.deepEqual(KITS.Karma.freeRanks, { R: 1 });
  const cd = (R: number) => make('Karma', 100, { ranks: { Q: 1, R } }).cooldownOf('R');
  assert.deepEqual([1, 2, 3, 4].map(cd), [40, 38, 36, 34]);
  assert.deepEqual(play(make('Karma', 100, { level: 1, ranks: { Q: 1, R: 1 } }), 'R', 'Q').warnings, []);
});

test('Karma: Mantra turns the next Q into Soulflare with a field 1.5 s after the impact, once', () => {
  const s = play(make('Karma', 500), 'R', 'Q', { wait: 8 }, 'Q');
  const plain = s.calc('Q', 'TotalDamage');
  const [first, second] = labelled(s, 'Soulflare').concat(labelled(s, 'Inner Flame'));
  near(first.raw, plain + s.calc('R', 'RQImpactDamage'));
  near(first.t, 0.25 + 500 / 1700);
  const [field] = labelled(s, 'Soulflare · field');
  near(field.raw, s.calc('R', 'RQFieldDamage'));
  near(field.t - first.t, 1.5);
  near(second.raw, plain);
  assert.equal(s.damages.length, 3);
  assert.equal(play(make('Karma', 500), 'R', { do: 'Q', field: false }).damages.length, 1);
  assert.equal(play(make('Karma', 500), 'Q').damages.length, 1);
});

test('Karma: every champion damaged by an ability takes 4 s off Mantra', () => {
  const s = make('Karma', 500);
  runTimeline(s, [{ do: 'R' }, { do: 'Q' }]);
  s.runUntil(3);
  near(s.cooldownUntil.R, s.cooldownOf('R') - 8);
  const two = make('Karma', 500);
  runTimeline(two, [{ do: 'R' }, { do: 'Q', targets: 2 }]);
  two.runUntil(3);
  near(two.cooldownUntil.R, two.cooldownOf('R') - 16);
  const monster = make('Karma', 500, { targets: [{ hp: 30000, champion: false }] });
  runTimeline(monster, [{ do: 'R' }, { do: 'Q' }]);
  monster.runUntil(3);
  near(monster.cooldownUntil.R, monster.cooldownOf('R'));
});

test('Karma: the tether hits again and roots after 2 s, Renewal heals twice and roots longer', () => {
  const s = play(make('Karma', 500), 'W');
  const [a] = labelled(s, 'Focused Resolve'), [b] = labelled(s, 'Focused Resolve · root');
  near(a.raw, b.raw);
  near(b.t - a.t, 2);
  near(s.target.cc.find(c => c.type === 'root')!.until - b.t, s.dv('W', 'RootDuration'));
  assert.equal(play(make('Karma', 500), { do: 'W', root: false }).damages.length, 1);
  const m = make('Karma', 500);
  m.hp = m.stat('hp') / 2;
  play(m, 'R', 'W');
  assert.equal(m.heals.filter(h => h.label === 'Renewal').length, 2);
  near(m.heals[0].final, m.calc('R', 'RWHealAmount') * m.stat('hp') / 2, 1);
  near(m.target.cc.find(c => c.type === 'root')!.until - labelled(m, 'Renewal · root')[0].t, m.dv('W', 'RootDuration') + m.dv('R', 'RWBonusRoot'));
});

test('Karma: Defiance adds the bonus shield', () => {
  const plain = play(make('Karma'), 'E'), mantra = play(make('Karma'), 'R', 'E');
  near(plain.shields[0].amount, plain.calc('E', 'TotalShield'));
  near(mantra.shields[0].amount, mantra.calc('E', 'TotalShield') + mantra.calc('R', 'REBonusShield'));
});

test('Karma: Mantra-empowered abilities are the ultimate for Axiom Arcanist and Malignance, plain ones are not', () => {
  const perk = deps.data.runes.perks['8224'].dataValues;
  const single = perk.DamageAmp as number, area = perk.AOEAmp as number;
  const run = (runes: number[], ...steps: (string | Action)[]) => play(make('Karma', 500, { runes }), ...steps);
  const dealt = (s: Sim, label: string) => labelled(s, label)[0].final;
  const [a, b] = [run([], 'R', 'Q'), run([8224], 'R', 'Q')];
  near(dealt(b, 'Soulflare') / dealt(a, 'Soulflare'), 1 + area);
  near(dealt(b, 'Soulflare · field') / dealt(a, 'Soulflare · field'), 1 + area);
  near(dealt(run([8224], 'Q'), 'Inner Flame'), dealt(run([], 'Q'), 'Inner Flame'));
  // Focused Resolve is not area damage: the full amplifier, on both hits of Renewal
  const [w, wx] = [run([], 'R', 'W'), run([8224], 'R', 'W')];
  near(dealt(wx, 'Renewal') / dealt(w, 'Renewal'), 1 + single);
  near(dealt(wx, 'Renewal · root') / dealt(w, 'Renewal · root'), 1 + single);
  near(dealt(run([8224], 'W'), 'Focused Resolve'), dealt(run([], 'W'), 'Focused Resolve'));
  // the cast after the empowered one is plain again
  const later = run([8224], 'R', 'Q', { wait: 8 }, 'Q');
  near(dealt(later, 'Inner Flame'), dealt(run([], 'Q'), 'Inner Flame'));
  // Defiance: the whole shield; Inspire and the self-heal of Renewal stay as they are
  const total = (s: Sim) => s.shields[0].parts.reduce((t, p) => t + p.value, 0);
  const [e, ex] = [run([], 'R', 'E'), run([8224], 'R', 'E')];
  near(total(ex) / total(e), 1 + single);
  near(total(run([8224], 'E')), total(run([], 'E')));
  const healed = (s: Sim) => s.heals.reduce((t, h) => t + h.parts.reduce((x, p) => x + p.value, 0), 0);
  const hurt = (runes: number[]) => { const s = make('Karma', 500, { runes }); s.hp = s.stat('hp') / 2; return play(s, 'R', 'W'); };
  near(healed(hurt([8224])), healed(hurt([])));
  // Malignance: Hatefog from Soulflare, not from Inner Flame
  const fog = (s: Sim) => s.damages.filter(d => d.key === 'item:3118').length;
  assert.ok(fog(play(make('Karma', 500, { items: [3118] }), 'R', 'Q')) > 0);
  assert.equal(fog(play(make('Karma', 500, { items: [3118] }), 'Q')), 0);
});

// ------------------------------------------------------------------ Kayle

test('Kayle: Arisen and Transcendent change range, range type and Zeal', () => {
  const at = (level: number) => make('Kayle', 100, { level });
  assert.deepEqual([1, 6, 11, 16].map(l => at(l).stat('attackRange')), [175, 525, 525, 625]);
  assert.deepEqual([1, 6, 16].map(l => at(l).sheet.ranged), [false, true, true]);
  const s = make('Kayle', 100, { level: 1 });
  const stacked = probe(s, 6.5, () => s.sheet.bonus.attackSpeed);
  play(s, 'AA', 'AA', 'AA', 'AA', 'AA', 'AA');
  near(stacked.value!, 0.3);
  near(at(16).sheet.bonus.attackSpeed - at(15).sheet.bonus.attackSpeed, 0.3, 0.02);
  near(make('Kayle', 100, { level: 16 }).sheet.bonus.attackSpeed - make('Kayle', 100, { level: 16, state: { zeal: 5 } }).sheet.bonus.attackSpeed, 0);
});

test('Kayle: fire waves start with the attack that reaches five Zeal stacks, from level 11', () => {
  const wave = (level: number, attacks: number) => labelled(play(make('Kayle', 400, { level }), ...Array(attacks).fill('AA')), 'Fire wave');
  assert.equal(wave(10, 7).length, 0);
  assert.equal(wave(11, 4).length, 0);
  assert.equal(wave(11, 7).length, 3);
  assert.equal(wave(16, 2).length, 2);
  const s = play(make('Kayle', 400, { level: 16, crit: 'always' }), 'AA');
  near(labelled(s, 'Fire wave')[0].raw, s.calc('P', 'PassiveWaveDamage') * s.stat('critDamage'));
});

test('Kayle: Starfire Spellblade resets the attack timer and adds missing-health damage to one attack', () => {
  const s = play(make('Kayle', 100, { level: 6 }), 'AA', 'E', 'AA', 'AA');
  const attacks = s.spans.filter(x => x.row === 'AA');
  assert.ok(attacks[1].start - attacks[0].start < 0.5 / s.stat('attackSpeed'), 'second attack follows the first windup');
  assert.equal(labelled(s, 'Starfire Spellblade · passive').length, 3);
  const [active] = labelled(s, 'Starfire Spellblade');
  assert.equal(labelled(s, 'Starfire Spellblade').length, 1);
  // 🎮 KY1: the cooldown starts with the empowered attack, or when the buff runs out unused.
  const launched = s.cooldownUntil.E - s.cooldownOf('E');
  assert.ok(launched > attacks[1].start && launched < attacks[1].start + 0.4, 'cooldown starts when the empowered attack launches');
  const unused = play(make('Kayle', 100, { level: 6 }), 'E', { wait: 8 });
  near(unused.cooldownUntil.E, unused.dv('E', 'BuffDuration') + unused.cooldownOf('E'));
  const missing = 30000 - active.hpAfter - active.final;
  near(active.raw, s.calc('E', 'ActiveTotalExecuteDamage') * missing, 1e-3);
  // before Arisen the empowered attack reaches 525
  const early = play(make('Kayle', 500, { level: 1, ranks: { E: 1 } }), 'E', 'AA');
  assert.deepEqual(early.warnings, []);
  near(early.spans.find(x => x.row === 'AA')!.start, 0);
  assert.equal(labelled(early, 'Starfire Spellblade').length, 1);
});

test('Kayle: the sword leaves 0.264 s after the cast and sunders for 4 s after its damage', () => {
  const s = make('Kayle', 500, { targets: [{ hp: 30000, armor: 100, mr: 100 }] });
  const sundered = probe(s, 1, () => ({ ...s.target.reduction }));
  play(s, 'Q');
  const [q] = labelled(s, 'Radiant Blast');
  near(q.t, 0.264 + 500 / 1600);
  near(q.resistMult, 0.5);
  near(sundered.value!.mrPercent, 0.15);
  near(sundered.value!.armorPercent, 0.15);
  near(s.target.reduction.mrPercent, 0);
  const r = play(make('Kayle', 100), 'R');
  near(labelled(r, 'Divine Judgment')[0].t, 2.5);
  near(r.spans[0].busyEnd, 0.5);
});

// ------------------------------------------------------------------ Kindred

test('Kindred: Marks add range in steps and feed Q, W and E', () => {
  const range = (marks: number) => make('Kindred', 100, { state: { marks } }).stat('attackRange');
  assert.deepEqual([0, 3, 4, 6, 7, 10, 25, 40].map(range), [500, 500, 575, 575, 600, 625, 750, 750]);
  assert.equal(make('Kindred').stat('attackRange'), 575, 'four Marks by default');
  const s = make('Kindred', 400, { state: { marks: 6 } });
  const before = s.sheet.bonus.attackSpeed;
  const dancing = probe(s, 1, () => s.sheet.bonus.attackSpeed);
  play(s, 'Q');
  near(dancing.value! - before, 0.35 + 0.05 * 6);
});

test('Kindred: one arrow per enemy, an attack reset, and no Mounting Dread stack from the arrow', () => {
  assert.equal(play(make('Kindred', 400), 'Q').damages.length, 1);
  assert.equal(play(make('Kindred', 400), { do: 'Q', targets: 2 }).damages.length, 2);
  const s = play(make('Kindred', 400), 'AA', 'Q', 'AA');
  const [a, b] = s.spans.filter(x => x.row === 'AA');
  assert.ok(b.start - a.start < 0.8 / s.stat('attackSpeed'), 'the dash resets the attack timer');
  assert.equal(labelled(play(make('Kindred', 400), 'E', 'AA', 'Q', 'AA'), 'Mounting Dread · pounce').length, 0);
  const e = play(make('Kindred', 400, { state: { marks: 4 } }), 'E', 'AA', 'Q', 'AA', 'AA', 'AA');
  const [pounce] = labelled(e, 'Mounting Dread · pounce');
  assert.equal(labelled(e, 'Mounting Dread · pounce').length, 1);
  near(pounce.t, e.damages.filter(d => d.label === 'AA')[2].t);
  const missing = 30000 - pounce.hpAfter - pounce.final;
  near(pounce.raw, e.calc('E', 'BaseBiteDamage') + (0.05 + 0.005 * 4) * missing, 1e-3);
});

test('Kindred: Wolf bites on his own timer (🎮 KI1)', () => {
  const bites = (items: number[]) => {
    const s = make('Kindred', 400, { level: 3, items, ranks: { Q: 1, W: 1, E: 1 } });
    runTimeline(s, [{ do: 'W' }]);
    s.runUntil(12);
    return times(s, "Wolf's Frenzy");
  };
  const plain = bites([]);
  assert.equal(plain.length, 5);
  near(plain[0], 0.63);
  near(plain[1] - plain[0], 1.78, 0.01);
  const fast = bites([3046]);
  assert.equal(fast.length, 6);
  near(fast[1] - fast[0], 1.52, 0.03);
  const s = make('Kindred', 400, { state: { marks: 5 } });
  runTimeline(s, [{ do: 'W' }]);
  s.runUntil(1);
  near(s.damages[0].raw, s.calc('W', 'BaseWolfDamage') + (0.015 + 0.01 * 5) * 30000);
});

test("Kindred: Wolf's Frenzy cuts the cooldown of Dance of Arrows and hastes only what is left after the zone", () => {
  const s = make('Kindred', 400, { items: [3158] });
  runTimeline(s, [{ do: 'Q' }, { do: 'W' }]);
  near(s.cooldownUntil.Q - s.spans[1].start, s.dv('Q', 'CDNewValue'));
  const haste = s.haste('W');
  assert.ok(haste > 0);
  near(s.cooldownUntil.W - s.spans[1].start, 8.5 + (s.spell('W').cooldown[3] - 8.5) * 100 / (100 + haste));
  const q = make('Kindred', 400);
  runTimeline(q, [{ do: 'W' }, { do: 'Q' }]);
  near(q.cooldownUntil.Q - q.spans[1].start, q.dv('Q', 'CDNewValue'));
  const alone = make('Kindred', 400);
  runTimeline(alone, [{ do: 'Q' }]);
  near(alone.cooldownUntil.Q, 9);
});

// ------------------------------------------------------------------ Kai'Sa

test("Kai'Sa: evolutions count items and level growth only", () => {
  const bare = make('Kaisa', 400, { level: 18 });
  const have = evolutionStats(bare);
  near(have.ad, 44.2);
  near(have.attackSpeed, 30.6);
  assert.deepEqual(evolutions(bare), { Q: false, W: false, E: false });
  assert.deepEqual(evolutions(make('Kaisa', 400, { level: 18, items: [3031] })), { Q: true, W: false, E: false });
  assert.deepEqual(evolutions(make('Kaisa', 400, { level: 1, items: [3031] })), { Q: false, W: false, E: false });
  assert.deepEqual(evolutions(make('Kaisa', 400, { level: 1, items: [3089] })), { Q: false, W: true, E: false });
  assert.deepEqual(evolutions(make('Kaisa', 400, { level: 18, items: [3046] })), { Q: false, W: false, E: false });
  assert.deepEqual(evolutions(make('Kaisa', 400, { level: 18, items: [3046, 2510] })), { Q: false, W: false, E: true });
});

test("Kai'Sa: Living Weapon includes Awe once and ignores adaptive AD", () => {
  const muramana = (level: number, items: number[] = []) => make('Kaisa', 400, { level, items: [3042, ...items], runes: [5008, 5008] });
  near(evolutionStats(muramana(1)).ad, 35 + 0.02 * 1345);
  near(evolutionStats(make('Kaisa', 400, { level: 1, items: [3004] })).ad, 35 + 0.02 * 845);
  assert.equal(evolutions(muramana(13)).Q, false);
  assert.equal(evolutions(muramana(14)).Q, true);
  assert.equal(evolutions(muramana(11, [1055])).Q, true);
  assert.equal(evolutions(muramana(11, [1056])).Q, false);
  assert.deepEqual(evolutions(muramana(10, [6655])), { Q: true, W: true, E: false });
  // KS4: full Manaflow Band contributes indirectly through Awe.
  const extraMana = (level: number) => new Sim(deps.data, deps.cards, {
    champion: loadChampion('Kaisa'), level, ranks: { Q: 1 }, items: [3042],
    runes: [8226], state: { 'rune:8226': { mana: 250 } },
  }, KITS.Kaisa, [{ hp: 30000 }], { distance: 400 });
  near(evolutionStats(extraMana(1)).ad, 66.9);
  assert.equal(evolutions(extraMana(11)).Q, false);
  assert.equal(labelled(play(extraMana(12), 'Q'), 'Icathian Rain').length, 12);
});

test("Kai'Sa: Icathian Rain lands on the measured times, later missiles deal a quarter (🎮 KS1)", () => {
  const s = play(make('Kaisa', 400), 'Q');
  assert.deepEqual(times(s, 'Icathian Rain'), [0.4, 0.56, 0.69, 0.86, 0.99, 1.16]);
  const full = s.calc('Q', 'TotalIndividualMissileDamage');
  near(s.damages[0].raw, full);
  for (const d of s.damages.slice(1)) near(d.raw, full / 4);
  near(s.damages.reduce((a, d) => a + d.raw, 0), s.calc('Q', 'MaxDamageTotal'), 1e-3);
  const evolved = play(make('Kaisa', 400, { level: 18, items: [3031] }), 'Q');
  assert.equal(labelled(evolved, 'Icathian Rain').length, 12);
  near(labelled(evolved, 'Icathian Rain').at(-1)!.t, 1.23);
  assert.equal(labelled(play(make('Kaisa', 400), { do: 'Q', missiles: 2 }), 'Icathian Rain').length, 2);
  // attacks go on while the missiles fly
  const mixed = play(make('Kaisa', 400), 'Q', 'AA');
  near(mixed.spans.find(x => x.row === 'AA')!.start, 0);
});

test("Kai'Sa: the fifth Plasma stack ruptures, and a rupture keeps the stacks left over from the same application", () => {
  // the last value before the stacks run out
  const last = (s: Sim) => s.counters.Plasma.at(-2)!.v;
  const five = play(make('Kaisa', 400), 'AA', 'AA', 'AA', 'AA', 'AA');
  const wounds = labelled(five, 'Caustic Wounds');
  assert.equal(wounds.length, 5);
  near(wounds[2].raw, five.calc('P', 'PBaseDamage') + 2 * five.calc('P', 'PCurrentPerStackDamage'));
  assert.equal(labelled(five, 'Caustic Wounds · rupture').length, 1);
  assert.equal(five.counters.Plasma.at(-1)!.v, 0);
  assert.deepEqual(five.counters.Plasma.map(c => c.v), [1, 2, 3, 4, 0]);
  const w = play(make('Kaisa', 400), 'AA', 'AA', 'AA', 'AA', 'W');
  assert.equal(labelled(w, 'Caustic Wounds · rupture').length, 1);
  assert.equal(last(w), 1);
  const [rupture] = labelled(w, 'Caustic Wounds · rupture');
  near(rupture.raw, w.calc('P', 'PExecutePercentage') * (30000 - rupture.hpAfter - rupture.final), 1e-3);
  // an evolved Void Seeker applies three and refunds 75% of its cooldown on a champion
  const e = make('Kaisa', 400, { items: [3089] });
  play(e, 'W');
  assert.equal(last(e), 3);
  near(e.cooldownUntil.W, 0.4 + e.cooldownOf('W') * 0.25);
  // Dusk and Dawn repeats on-hit effects, so the attack applies two stacks
  const d = play(make('Kaisa', 400, { items: [2510] }), 'Q', { wait: 1.3 }, 'AA');
  assert.equal(last(d), 2);
});

test("Kai'Sa: Supercharge blocks attacks while charging, Killer Instinct takes its dash distance", () => {
  const s = make('Kaisa', 400, { level: 1, ranks: { E: 1 } });
  const charged = probe(s, 2, () => s.sheet.bonus.attackSpeed);
  play(s, 'E', 'AA');
  // 🎮 KS3: 1.2 s at level 1 without items, 0.8 s with 50% bonus attack speed.
  near(s.spans.find(x => x.row === 'AA')!.start, 1.2);
  near(charged.value!, 0.4);
  const fast = play(make('Kaisa', 400, { level: 18, items: [3046, 2510] }), 'E', 'AA');
  near(fast.spans.find(x => x.row === 'AA')!.start, 0.6);
  const mid = play(make('Kaisa', 400, { level: 1, ranks: { E: 1 }, items: [3046] }), 'E', 'AA');
  near(mid.spans.find(x => x.row === 'AA')!.start, 1.2 / (1 + mid.sheet.bonus.attackSpeed), 1e-3);
  const r = play(make('Kaisa', 400), 'AA', 'R', 'AA');
  const [a, b] = r.spans.filter(x => x.row === 'AA');
  near(r.spans.find(x => x.row === 'R')!.busyEnd - r.spans.find(x => x.row === 'R')!.start, 200 / 3800);
  assert.ok(b.start - a.start < 0.6 / r.stat('attackSpeed'), 'the dash resets the attack timer');
  const far = play(make('Kaisa', 400), { do: 'R', flight: 1900 });
  near(far.spans[0].busyEnd, 0.5);
  near(far.shields[0].amount, far.calc('R', 'RCalculatedShieldValue'));
});
