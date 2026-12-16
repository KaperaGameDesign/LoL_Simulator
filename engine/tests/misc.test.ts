// Misc sources (docs/UI_LISTS.md §3): buffs, dragons, objectives and elixirs. Their values are in the cards
// (effects/misc/, wiki) or in item data (elixirs); these tests check how the engine applies them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { computeBuild } from '../src/build.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, emptyKit, runTimeline, type Action } from '../src/combat/sim.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const garen = loadChampion('Garen');
const xerath = loadChampion('Xerath');
const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`);

type State = Record<string, Record<string, number | boolean>>;
const build = (misc: string[], opts: { champion?: any; level?: number; minute?: number; state?: State } = {}) =>
  computeBuild(data, cards, { champion: opts.champion ?? garen, level: opts.level ?? 11, misc, minute: opts.minute, state: opts.state });
const fromSource = (r: ReturnType<typeof build>, src: string, stat: string) =>
  r.parts.filter((p) => p.source === src && p.stat === stat).reduce((s, p) => s + p.value, 0);

function fight(misc: string[], timeline: Action[], opts: { hp?: number; level?: number; minute?: number; state?: State } = {}) {
  const s = new Sim(data, cards, { champion: garen, level: opts.level ?? 11, quest: (opts.level ?? 11) > 18 ? 'top' : undefined, ranks: { Q: 1 }, misc, minute: opts.minute, state: opts.state },
    emptyKit('Garen'), { hp: opts.hp ?? 1e6 }, { distance: 125, crit: 'never' });
  installProcs(s);
  runTimeline(s, timeline);
  return s;
}
const dealt = (s: Sim, key: string) => s.damages.filter((d) => d.key === key);

test('blue buff: ability haste 10 / 15 / 20 at levels 1 / 6 / 11, mana regen 1% max mana + 5 per second', () => {
  for (const [level, ah] of [[1, 10], [5, 10], [6, 15], [10, 15], [11, 20], [18, 20]]) {
    near(fromSource(build(['misc:blue'], { level }), 'misc:blue', 'abilityHaste'), ah, `level ${level}`);
  }
  const r = build(['misc:blue'], { champion: xerath });
  near(fromSource(r, 'misc:blue', 'manaRegen'), 0.01 * r.stats.mana.total + 5, 'Xerath mana regen');
  const akali = build(['misc:blue'], { champion: loadChampion('Akali') });
  near(akali.stats.energyRegen.total, 17, 'Akali energy regen');
  near(akali.stats.manaRegen.total, 0, 'Akali mana regen');
});

test('A60: Hand of Baron follows the AD/AP table and clamps at each end', () => {
  const at = (minute: number) => { const r = build(['misc:baron'], { minute }); return [fromSource(r, 'misc:baron', 'ad'), fromSource(r, 'misc:baron', 'ap')]; };
  assert.deepEqual(at(15), [12, 20]);
  assert.deepEqual(at(24), [16, 27]);
  assert.deepEqual(at(30), [26, 43]);
  assert.deepEqual(at(31), [28, 46.5]); // model interpolates between samples
  assert.deepEqual(at(36), [39, 65]);
  assert.deepEqual(at(45), [48, 80]);
});

test('dragons: Infernal amplifies total AD, Hextech gives haste and AS, Chemtech tenacity and heal/shield power', () => {
  const base = build([]);
  const r = build(['misc:dragons'], { state: { 'misc:dragons': { infernal: 2, hextech: 1, chemtech: 1 } } });
  near(r.stats.ad.total, base.stats.ad.total * 1.06, 'AD × 1.06');
  near(fromSource(r, 'misc:dragons', 'abilityHaste'), 5, 'Hextech AH');
  near(fromSource(r, 'misc:dragons', 'attackSpeed'), 0.05, 'Hextech AS');
  near(fromSource(r, 'misc:dragons', 'healShieldPower'), 0.06, 'Chemtech HSP');
  near(fromSource(r, 'misc:dragons', 'tenacity'), 0.06, 'Chemtech tenacity');
});

test('elixirs: stats from item data (EffectNAmount); only one of Iron, Sorcery, Wrath at a time', () => {
  near(fromSource(build(['item:2140']), 'item:2140', 'ad'), 30, 'Wrath AD');
  near(fromSource(build(['item:2138']), 'item:2138', 'hp'), 300, 'Iron HP');
  near(fromSource(build(['item:2139'], { champion: xerath }), 'item:2139', 'ap'), 50, 'Sorcery AP');
  near(fromSource(build(['item:2152'], { champion: xerath }), 'item:2152', 'ap'), 25, 'Force: adaptive AP');
  assert.deepEqual(build(['item:2140']).warnings, []);
  assert.ok(build(['item:2140', 'item:2139']).warnings.some((w) => w.includes('one elixir')));
  assert.ok(build(['misc:nothing']).warnings.some((w) => w.includes('misc:nothing')));
});

test('A58: red buff burns immediately, then after 1 and 2 s, and slows for 3 s', () => {
  for (const [level, tick] of [[1, 5], [5, 5], [6, 6], [11, 11], [18, 18], [19, 19], [20, 20]]) {
    const sim = fight(['misc:red'], [{ do: 'AA' }], { level });
    const hits = dealt(sim, 'misc:red');
    assert.deepEqual(hits.map(d => d.raw), [tick, tick, tick]);
    hits.forEach((d, i) => near(d.t, sim.damages[0].t + i, 'burn tick'));
    const slow = sim.target.cc.find(c => c.type === 'slow')!;
    near(slow.until - slow.t, 3, 'red slow');
  }
});

test('A58: refreshing red buff preserves tick rhythm without another instant hit', () => {
  const sim = fight(['misc:red'], [{ do: 'AA' }, { do: 'AA' }, { do: 'AA' }]);
  const burns = dealt(sim, 'misc:red');
  const attacks = dealt(sim, 'champion:Garen:AA');
  assert.equal(burns.length, 1 + Math.floor(attacks[2].t - attacks[0].t + 2));
  burns.forEach((d, i) => near(d.t, attacks[0].t + i, 'burn tick'));
});

test('A58: a late refresh after the last scheduled tick resumes the original cadence', () => {
  const s = new Sim(data, cards, { champion: garen, level: 1, ranks: {}, misc: ['misc:red'] },
    emptyKit('Garen'), { hp: 10000 }, { distance: 100 });
  installProcs(s);
  for (const t of [0, 0.5, 2.4, 5.5]) {
    s.runUntil(t);
    s.fire({ point: 'hit', instance: s.newInstance(), effectiveness: 1, tags: ['BasicAttack'], target: s.target });
  }
  s.runUntil(8);
  assert.deepEqual(dealt(s, 'misc:red').map(d => d.t), [0, 1, 2, 3, 4, 5.5, 6.5, 7.5]);
});

test('Elder: burn by game minute (A59) and the execute below 20% HP that ends the fight', () => {
  const burn = (minute: number) => dealt(fight(['misc:elder'], [{ do: 'AA' }], { minute }), 'misc:elder').reduce((s, d) => s + d.raw, 0);
  near(burn(20), 75, 'before 25:00');
  near(burn(26.99), 75, 'just before first increase');
  near(burn(27), 90, '27:00');
  near(burn(30), 105, '30:00');
  near(burn(43), 210, '43:00');
  near(burn(45), 225, '45:00');
  near(burn(60), 225, 'capped');
  const single = fight(['misc:elder'], [{ do: 'AA' }]);
  const ticks = dealt(single, 'misc:elder');
  assert.equal(ticks.length, 3);
  ticks.forEach((d, i) => near(d.t, single.damages[0].t + 0.25 + i, 'Elder tick'));
  const s = fight(['misc:elder'], [{ do: 'AA' }, { do: 'AA' }, { do: 'AA' }, { do: 'AA' }], { hp: 300, minute: 20 });
  const exec = dealt(s, 'misc:elder').filter((d) => d.label.includes('execute'));
  assert.equal(exec.length, 1);
  assert.ok(s.over, 'the target died');
});

test('Elixir of Sorcery: 25 true damage at most once per 5 s per champion', () => {
  const s = fight(['item:2139'], [{ do: 'AA' }, { do: 'AA' }, { do: 'AA' }, { wait: 4 }, { do: 'AA' }]);
  const procs = dealt(s, 'item:2139');
  assert.equal(procs.length, 2);
  near(procs[0].raw, 25, 'true damage');
});

test('dragon souls: Infernal explodes on an attack (3 s cooldown), Hextech deals true damage (8 s)', () => {
  const s = fight(['misc:dragons'], [{ do: 'AA' }, { do: 'AA' }], { state: { 'misc:dragons': { infernalSoul: true, hextechSoul: true } } });
  const inf = dealt(s, 'misc:dragons').filter((d) => d.label.includes('Infernal'));
  const hex = dealt(s, 'misc:dragons').filter((d) => d.label.includes('Hextech'));
  assert.equal(inf.length, 1);
  assert.equal(hex.length, 1);
  near(hex[0].raw, 25 + (25 * 10) / 17, 'Hextech Soul at level 11');
  assert.equal(dealt(fight(['misc:dragons'], [{ do: 'AA' }]), 'misc:dragons').length, 0, 'no soul, no damage');
});

test('role quests: Mid +8% bonus AD and AP; level 19–20 only with Top; a 7th item only with Bot', () => {
  const items = [3071, 3053]; // Black Cleaver, Sterak's: bonus AD
  const plain = computeBuild(data, cards, { champion: garen, level: 11, items });
  const mid = computeBuild(data, cards, { champion: garen, level: 11, items, quest: 'mid' });
  near(fromSource(mid, 'misc:quest-mid', 'ad'), 0.08 * plain.stats.ad.bonus, 'Mid quest AD');
  assert.ok(computeBuild(data, cards, { champion: garen, level: 20 }).warnings.some((w) => w.includes('Top quest')));
  assert.deepEqual(computeBuild(data, cards, { champion: garen, level: 20, quest: 'top' }).warnings, []);
  const seven = [3071, 3053, 3078, 3742, 6333, 3065, 3047];
  assert.ok(computeBuild(data, cards, { champion: garen, level: 18, items: seven }).warnings.some((w) => w.includes('slots')));
  assert.deepEqual(computeBuild(data, cards, { champion: garen, level: 18, items: seven, quest: 'bot' }).warnings, []);
});

test('A61: Top quest extends stat growth and level scaling, Hextech Soul reaches 50 at 18 and 52.94 at 20', () => {
  const at = (level: number) => computeBuild(data, cards, { champion: garen, level, quest: 'top', misc: ['misc:dragons'], state: { 'misc:dragons': { hextechSoul: true } } });
  assert.ok(at(20).stats.hp.total > at(18).stats.hp.total, 'HP grows');
  for (const [level, damage] of [[18, 50], [19, 51.47], [20, 52.94]]) {
    const s = fight(['misc:dragons'], [{ do: 'AA' }], { level, state: { 'misc:dragons': { hextechSoul: true } } });
    assert.equal(Number(dealt(s, 'misc:dragons')[0].raw.toFixed(2)), damage);
  }
});

test('summoner spells: Ignite burns from its formula, Exhaust slows (CC); values from game data', () => {
  const ign = data.summoners!['14'];
  const opts = (summoners: number[]) => ({ champion: garen, level: 11, ranks: { Q: 1 }, summoners });
  const s = new Sim(data, cards, opts([14, 3]), emptyKit('Garen'), { hp: 1e6 }, { distance: 125, crit: 'never' });
  installProcs(s);
  runTimeline(s, [{ do: 'active', summoner: 14 }, { do: 'active', summoner: 3 }, { do: 'active', summoner: 14 }]);
  const burn = dealt(s, 'summoner:14');
  assert.equal(burn.length, 10, 'two Ignites, 5 ticks each');
  assert.ok(burn[5].t >= 180, 'the second one waits for the 180 s cooldown');
  near(burn.slice(0, 5).reduce((t, d) => t + d.raw, 0), 70 + 20 * 4 + 25 * 6, 'level 11: 70, +20 per level to 5, +25 from 6');
  assert.ok(s.targets[0].cc.some((c) => c.type === 'slow' && Math.abs(c.until - c.t - 3) < 1e-9), 'Exhaust: 3 s slow');
  assert.deepEqual(s.warnings, []);
  assert.equal(ign.cooldown[1], 180);
  const none = new Sim(data, cards, opts([]), emptyKit('Garen'), { hp: 1e6 }, { distance: 125, crit: 'never' });
  installProcs(none);
  runTimeline(none, [{ do: 'active', summoner: 14 }]);
  assert.ok(none.warnings.some((w) => w.includes('not in the build')));
});
