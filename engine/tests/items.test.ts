// Item cards from the item review (mechanics/items_runes.md): what each passive does in a fight, by the wiki and PBE.
// Engine rules (triggers, stacks, cooldowns) are in procs.test.ts; here the cards that use them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, emptyKit, runTimeline, type Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { computeBuild } from '../src/build.ts';
import { effectValues } from '../src/combat/display.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const xerath = loadChampion('Xerath');
const jinx = loadChampion('Jinx');

function fight(opts: { champion?: any; items: number[]; state?: Record<string, Record<string, number | boolean>>; target?: any; misc?: string[] }, timeline: Action[]) {
  const champion = opts.champion ?? jinx;
  const s = new Sim(data, cards, { champion, level: 13, ranks: { Q: 5, W: 3, E: 3, R: 2 }, items: opts.items, state: opts.state, misc: opts.misc },
    champion === xerath ? KITS.Xerath : emptyKit('Jinx'), opts.target ?? { hp: 3000 }, { distance: 500 });
  installProcs(s);
  runTimeline(s, timeline);
  s.finish();
  return s;
}
const from = (s: Sim, key: string) => s.damages.filter((d) => d.key === key);
const AA = (n: number): Action[] => Array.from({ length: n }, () => ({ do: 'AA' }));

test('Guinsoo\'s Rageblade: a big timeline dot at 4 stacks, the Phantom hit on the 7th attack with a dot of its own', () => {
  const s = fight({ items: [3124] }, AA(10));
  const attacks = s.log.filter((e) => e.kind === 'proc' && e.text.endsWith('Seething Strike')).map((e) => e.t);
  const full = s.log.filter((e) => e.kind === 'stack' && e.full && e.text.startsWith('Seething Strike'));
  assert.equal(full.length, 1, 'max stacks reached once');
  near(full[0].t, attacks[3], 'at the 4th attack');
  const phantom = s.log.filter((e) => e.kind === 'proc' && e.text.endsWith('Phantom hit'));
  assert.deepEqual(phantom.map((e) => e.t), [attacks[6], attacks[9]], '7th and 10th attack');
  assert.ok(phantom.every((e) => !e.quiet), 'drawn on the timeline');
});

test('Heartsteel: not charged by default (first proc after 3 s), the proc adds 10% of its damage as max HP; the HP field adds to it', () => {
  const s = fight({ items: [3084] }, AA(4));
  const [proc] = from(s, 'item:3084');
  assert.ok(proc.t >= 3, `after 3 s near the target (${proc.t})`);
  const hp = (t: number) => s.statSamples.findLast((x) => x.t <= t + 1e-9)!.stats.hp;
  near(hp(proc.t) - hp(proc.t - 0.01), proc.raw * 0.1, '+10% of the damage as max HP (samples are rounded)', 0.1);
  const pre = fight({ items: [3084], state: { 'item:3084': { gained: 150 } } }, [{ wait: 0.1 }]);
  near(pre.statSamples[0].stats.hp - fight({ items: [3084] }, [{ wait: 0.1 }]).statSamples[0].stats.hp, 150, 'gained before the fight');
});

test('Hullbreaker: Skipper on the 5th hit, life steal heals from it', () => {
  const s = fight({ items: [3181, 3153] }, AA(5));
  const [skipper] = from(s, 'item:3181');
  assert.ok(skipper, 'Skipper on the 5th hit');
  const ls = s.heals.filter((h) => h.kind === 'lifeSteal' && Math.abs(h.t - skipper.t) < 1e-9);
  assert.ok(ls.some((h) => Math.abs(h.final - skipper.final * s.stat('lifeSteal')) < 1e-6), 'a life steal heal of its damage');
});

test('Lifebloom Crown: AP above 70% HP; omnivamp over max HP becomes a Spring Faeries shield, up to faeries × 100', () => {
  const s = fight({ champion: xerath, items: [3150] }, [{ do: 'Q' }, { do: 'W' }, { do: 'E' }, { do: 'Q' }, { do: 'W' }, { wait: 1 }]);
  const lvl13 = 10 + 5 * (13 - 8);
  near(s.statSamples[0].stats.ap - fight({ champion: xerath, items: [3150], state: { 'item:3150': { above: false } } }, [{ wait: 0.1 }]).statSamples[0].stats.ap, lvl13, 'Boundless Vitality at level 13');
  const shield = s.shields.find((x) => x.key === 'item:3150')!;
  const omnivamp = s.heals.filter((h) => h.kind === 'omnivamp').reduce((a, h) => a + h.final, 0);
  near(shield.amount, Math.min(omnivamp, 3 * 100), 'full HP: all omnivamp is overheal (3 faeries at level 13)');
  assert.ok(omnivamp > 0 && omnivamp < 300, 'below the cap here');
});

test('Serylda\'s Grudge: ability damage that leaves the target at 50% HP or less slows it', () => {
  const s = fight({ champion: xerath, items: [6694], target: { hp: 700 } }, [{ do: 'Q' }, { do: 'W' }, { do: 'E' }, { do: 'Q' }]);
  const slows = s.log.filter((e) => e.kind === 'proc' && e.text.endsWith('Bitter Cold')).map((e) => e.t);
  const below = s.damages.filter((d) => d.key.startsWith('champion:') && d.hpAfter <= 350).map((d) => d.t);
  assert.ok(below.length > 0 && below.length < s.damages.filter((d) => d.key.startsWith('champion:')).length, 'some hits above, some below 50%');
  assert.deepEqual(slows, below);
});

test('Voltaic Cyclosword: Galvanize lands before the ability hit that triggers it, with the lethality on its own damage', () => {
  const s = fight({ champion: xerath, items: [6699] }, [{ do: 'W' }, { wait: 0.5 }]);
  const i = s.damages.findIndex((d) => d.key === 'item:6699');
  const w = s.damages.findIndex((d) => d.key === 'champion:Xerath:W');
  assert.ok(i >= 0 && i < w, 'Firmament first');
  near(s.damages[i].t, s.damages[w].t, 'at the same moment');
  near(s.statSamples.findLast((x) => x.t <= s.damages[w].t + 1e-9)!.stats.lethality - s.statSamples[0].stats.lethality, 12, 'ranged +12 lethality from then');
});

test('A76: Wit\'s End scales with missing HP up to 70% missing', () => {
  const at = (missing: number) => {
    const s = fight({ items: [3091], state: { 'item:3091': { missing } } }, [{ do: 'AA' }, { wait: 0.5 }]);
    return { raw: from(s, 'item:3091')[0].raw, ms: Math.max(...s.statSamples.map((x) => x.stats.moveSpeed)) };
  };
  const [lo, mid, hi, over] = [at(0), at(35), at(70), at(90)];
  near(mid.raw, (lo.raw + hi.raw) / 2, 'halfway at 65% HP');
  near(over.raw, hi.raw, 'no more below 30% HP');
  near(hi.raw - lo.raw, 30, '15–45 up to 45–75: +30');
  near(mid.ms, (lo.ms + hi.ms) / 2, 'move speed halfway too', 1e-6);
});

test('Yun Tal Wildarrows: Flurry on the first attack (a buff bar), +30% AS for 6 s; hits shorten its 30 s cooldown', () => {
  const s = fight({ items: [3032] }, AA(30));
  const bars = s.buffs.filter((b) => b.source === 'item:3032');
  assert.ok(bars.length >= 2, 'Flurry twice in the fight');
  near(bars[0].end - bars[0].start, 6, 'for 6 s');
  assert.ok(bars[1].start - bars[0].start < 30 - 5, `again before 30 s (${bars[1].start - bars[0].start})`);
  const as = (t: number) => s.statSamples.findLast((x) => x.t <= t + 1e-9)!.stats.attackSpeed;
  assert.ok(as(bars[0].start + 0.01) > as(bars[0].start - 0.01), 'attack speed goes up');
});

test('Bloodletter\'s Curse: 7.5% MR less per stack, up to 4; the damage that applies a stack does not benefit from it', () => {
  const s = fight({ champion: xerath, items: [8010], target: { hp: 3000, mr: 60 } }, [{ do: 'Q' }, { do: 'E' }, { wait: 0.5 }, { do: 'Q' }, { wait: 0.5 }, { do: 'W' }, { wait: 1 }, { do: 'Q' }, { wait: 1 }, { do: 'E' }]);
  const hits = s.damages.filter((d) => d.key.startsWith('champion:'));
  near(hits[0].targetMr, 60, 'the first hit at full MR');
  near(hits[1].targetMr, 60 * (1 - 0.075), 'the second after one stack');
  near(Math.min(...hits.map((d) => d.targetMr)), 60 * (1 - 0.3), 'at most 4 stacks');
});

test('Dead Man\'s Plate: full Momentum at the start (+20 move speed, Shipwrecker on the first hit), then gone', () => {
  const s = fight({ items: [3742] }, AA(3));
  const [ship, ...more] = from(s, 'item:3742');
  assert.ok(ship && more.length === 0, 'one Shipwrecker');
  const ms = (t: number) => s.statSamples.findLast((x) => x.t <= t + 1e-9)!.stats.moveSpeed;
  const off = fight({ items: [3742], state: { 'item:3742': { charged: false } } }, [{ wait: 0.1 }]).statSamples[0].stats.moveSpeed;
  near(ms(0) - off, 20 * (1 + s.stat('moveSpeedPercent')), '+20 flat move speed (times the % bonus, under the soft caps)', 1e-6);
  near(ms(ship.t), off, 'spent by the hit');
});

test('Iceborn Gauntlet: the Spellblade hit leaves a frost field that slows the target for 2 s', () => {
  const s = fight({ champion: xerath, items: [6662] }, [{ do: 'W' }, { do: 'AA' }]);
  const [blade] = from(s, 'item:6662');
  // Xerath's W slows too: the frost field's slow is the one with the Spellblade hit
  const slow = s.target.cc.find((c) => c.type === 'slow' && Math.abs(c.t - blade.t) < 1e-9);
  assert.ok(slow, 'slowed with the hit');
  near(slow!.until - slow!.t, 2, 'for 2 s');
});

test('Blackfire Torch: 4% AP per burning target (the fight\'s target and the other burning targets set), added to Infernal drakes', () => {
  const ap = (state: any, misc?: string[]) => computeBuild(data, cards, { champion: xerath, level: 13, items: [2503], state, misc }).stats.ap.total;
  const raw = ap({}); // no burning target, no other % AP
  near(ap({ 'item:2503': { others: 2 } }), raw * 1.08, 'two other burning targets');
  near(ap({ 'item:2503': { others: 2, burning: 1 } }), raw * 1.12, 'and the fight\'s target');
  near(ap({ 'item:2503': { others: 2 }, 'misc:dragons': { infernal: 2 } }, ['misc:dragons']), raw * (1 + 0.08 + 0.06), 'one multiplier with Infernal drakes', 1e-6);
});

test('Muramana: Shock on basic attacks and abilities; an ability hit with on-hit and spell effects gets only the ability Shock', () => {
  const s = fight({ champion: xerath, items: [3042] }, [{ do: 'AA' }, { do: 'W' }]);
  const shocks = s.damages.filter((d) => d.key === 'item:3042');
  assert.equal(shocks.length, 2, 'attack and ability');
  const card = cards.get('item:3042')!;
  assert.deepEqual(card.procs![0].when, [{ notTag: 'ActiveSpell' }], 'attack Shock: not from ability spell effects');
});

test('Force of Nature: a stack a second while taking magic damage; 8 stacks give +70 MR', () => {
  const s = new Sim(data, cards, { champion: jinx, level: 13, ranks: { Q: 5, W: 3, E: 3, R: 2 }, items: [4401] }, emptyKit('Jinx'), { hp: 3000 },
    { distance: 500, incoming: { type: 'magic', dps: 50, until: 10 } });
  installProcs(s);
  runTimeline(s, [{ wait: 10 }]);
  s.finish();
  const mr = (t: number) => s.statSamples.findLast((x) => x.t <= t + 1e-9)!.stats.mr;
  const start = mr(0);
  const full = s.statSamples.find((x) => x.stats.mr > start + 1)!;
  near(full.stats.mr - start, 70, '+70 MR');
  assert.ok(full.t >= 7 && full.t <= 7.5, `8 stacks a second apart (${full.t})`);
});

test('Transforming items: Archangel\'s Staff, Manamune, Winter\'s Approach and Whispering Circlet start at 0 charged mana and name their full form', () => {
  for (const [id, into] of [[3003, 3040], [3004, 3042], [3119, 3121], [2526, 2530]]) {
    const card = cards.get(`item:${id}`)!;
    assert.deepEqual(card.transform, { into, control: 'charged' }, `item ${id}`);
    assert.equal(card.controls!.find((c) => c.id === 'charged')!.uiDefault, 0, `item ${id} starts uncharged on the page`);
    assert.ok(data.items[into] && cards.has(`item:${into}`), `item ${into} has a card`);
  }
});

const statAt = (s: Sim, stat: string, t: number) => s.statSamples.findLast((x) => x.t <= t + 1e-9)!.stats[stat];

test('Hexoptics C44: the Arcane Aim checkbox gives +100 attack range for the first 8 s', () => {
  const s = fight({ items: [2523], state: { 'item:2523': { aim: true } } }, [{ wait: 9 }]);
  const off = fight({ items: [2523] }, [{ wait: 0.1 }]);
  near(statAt(s, 'attackRange', 0) - statAt(off, 'attackRange', 0), 100, 'at the start');
  near(statAt(s, 'attackRange', 8.01), statAt(off, 'attackRange', 0), 'gone after 8 s');
});

test('Umbral Glaive: unseen before the fight, the first attack within 4 s deals Nightstalker\'s true damage, once', () => {
  const s = fight({ items: [3179], state: { 'item:3179': { unseen: true } } }, AA(3));
  const night = from(s, 'item:3179');
  assert.equal(night.length, 1, 'once');
  assert.equal(night[0].type, 'true');
  near(night[0].raw, 50 + 1.5 * s.stat('lethality'), '50 + 1.5 per lethality');
  assert.equal(from(fight({ items: [3179], state: { 'item:3179': { unseen: true } } }, [{ wait: 4.5 }, { do: 'AA' }]), 'item:3179').length, 0, 'not after 4 s');
  assert.equal(from(fight({ items: [3179] }, AA(2)), 'item:3179').length, 0, 'not without the checkbox');
});

test('Youmuu\'s Ghostblade: Wraith Step gives 15% move speed (ranged) for 4 s, without a cast time', () => {
  const s = fight({ items: [3142] }, [{ do: 'active', item: 3142 }, { wait: 5 }]);
  const off = fight({ items: [3142] }, [{ wait: 0.1 }]);
  assert.ok(statAt(s, 'moveSpeed', 0) > statAt(off, 'moveSpeed', 0), 'faster at once');
  near(statAt(s, 'moveSpeed', 4.01), statAt(off, 'moveSpeed', 0), 'back after 4 s');
});

test('Randuin\'s Omen: Humility slows the target for 2 s, without a cast time', () => {
  const s = fight({ items: [3143] }, [{ do: 'active', item: 3143 }]);
  const slow = s.target.cc.find((c) => c.type === 'slow')!;
  near(slow.t, 0, 'at once');
  near(slow.until - slow.t, 2, 'for 2 s');
});

test('Fiendhunter Bolts: an attack in flight when R is cast is not empowered; the next 3 attacks are (A77)', () => {
  const s = fight({ champion: xerath, items: [2512] }, [{ do: 'AA' }, { do: 'R' }, { wait: 3 }]);
  const aa = s.damages.find((d) => d.key === 'champion:Xerath:AA')!;
  const cast = s.log.find((e) => e.kind === 'proc' && e.text.endsWith('Opening Barrage'))!;
  assert.ok(aa.t > cast.t, 'the attack lands after the R cast');
  assert.equal(from(s, 'item:2512').length, 0, 'but was launched before it');
  const j = fight({ champion: xerath, items: [2512] }, [{ do: 'R' }, ...AA(5)]);
  assert.equal(new Set(from(j, 'item:2512').map((d) => d.t)).size, 3, 'three empowered attacks');
  const late = fight({ champion: xerath, items: [2512] }, [{ do: 'R' }, { wait: 2 }, ...AA(1), { wait: 6.5 }, ...AA(1)]);
  assert.equal(new Set(from(late, 'item:2512').map(d => d.t)).size, 1, 'using a charge does not restart the 8 s window');
});

test('Spirit Visage: +25% healing received, multiplied with other healing received (Immortal Path below 50% HP)', () => {
  const heal = (items: number[], state?: any) => computeBuild(data, cards, { champion: jinx, level: 13, items, state }).stats.healingReceived?.total ?? 0;
  near(heal([3065]), 0.25, 'alone');
  const ip = heal([3168], { 'item:3168': {} });
  near(heal([3065, 3168]), 1.25 * (1 + ip) - 1, 'with Immortal Path');
});

test('Axiom Arc: Effect values show the ultimate refund in % and in seconds', () => {
  const s = new Sim(data, cards, { champion: xerath, level: 13, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: [6696] }, emptyKit('Xerath'), { hp: 3000 });
  const [pct, sec] = effectValues(s).get('item:6696')!;
  near(pct.max, 10 + 0.25 * s.stat('lethality'), '10% + 0.25% per lethality (shown in %)', 1e-9);
  near(sec.max, (pct.max / 100) * s.cooldownOf('R'), 'of the ultimate\'s cooldown', 1e-9);
});

test('Stormsurge: the Squall application is a timeline mark of its own, the damage 2 s later', () => {
  const s = fight({ champion: xerath, items: [4646], target: { hp: 2000 } }, [{ do: 'Q' }, { do: 'W' }, { do: 'E' }, { do: 'R' }]);
  const applied = s.log.find((e) => e.kind === 'proc' && e.source === 'item:4646' && !e.quiet)!;
  const [squall] = from(s, 'item:4646');
  near(squall.t - applied.t, 2, 'DelayDuration');
});

test('Rapid Firecannon: an Energized attack reaches 35% farther, at most 150', () => {
  const at = (items: number[], distance: number) => {
    const s = new Sim(data, cards, { champion: jinx, level: 13, items }, emptyKit('Jinx'), { hp: 3000 }, { distance });
    installProcs(s);
    runTimeline(s, AA(1));
    return s.warnings.some((w) => w.includes('out of range'));
  };
  assert.ok(at([], 600), 'out of range without it');
  assert.ok(!at([3094], 600), 'the charged first attack reaches');
  assert.ok(at([3094], 525 + 151), 'not beyond +150');
});

test('Rylai\'s Crystal Scepter: ability damage slows for 1 s; Bandlepipes: a slow gives Fanfare (AS, MS)', () => {
  const s = fight({ champion: xerath, items: [3116, 2524] }, [{ do: 'Q' }]);
  const q = s.damages.find((d) => d.slot === 'Q')!;
  assert.ok(s.target.cc.some((c) => c.type === 'slow' && Math.abs(c.t - q.t) < 1e-9 && Math.abs(c.until - c.t - 1) < 1e-9), 'slowed by Q');
  assert.ok(s.buffs.some((b) => b.source === 'item:2524' && Math.abs(b.start - q.t) < 1e-9 && Math.abs(b.end! - b.start - 4) < 1e-6), 'Fanfare 4 s (ranged)');
});

test('Fimbulwinter: immobilizing gives a shield of 100 + 4.5% current mana, +80% with more enemies', () => {
  const one = fight({ champion: xerath, items: [3121] }, [{ do: 'E' }, { wait: 1 }]);
  const two = fight({ champion: xerath, items: [3121], state: { 'item:3121': { crowd: true } } }, [{ do: 'E' }, { wait: 1 }]);
  const [a] = one.shields.filter((s) => s.key === 'item:3121');
  const [b] = two.shields.filter((s) => s.key === 'item:3121');
  assert.ok(a && a.amount > 100, `shield ${a?.amount}`);
  near(b.amount / a.amount, 1.8, '+80%', 1e-9);
});

test('Imperial Mandate: 20 more ability haste for abilities that immobilize (Xerath E), not for the others', () => {
  const s = fight({ champion: xerath, items: [4005] }, [{ wait: 0.1 }]);
  near(s.haste('E') - s.haste('Q'), 20, 'E stuns');
});

test('Gravescourge: the Mistwraiths slow the target after the distance at 600 move speed, longer the longer they chase (A78)', () => {
  const s = fight({ champion: xerath, items: [3151] }, [{ do: 'active', item: 3151 }, { wait: 3 }]);
  const slow = s.target.cc.find((c) => c.type === 'slow')!;
  near(slow.t, 500 / 600, 'distance / 600', 1e-5);
  near(slow.until - slow.t, 1 + 3 * (500 / 600) / 5, '1 s + up to 3 s over 5 s of chase', 1e-5);
});

test('Rod of Ages: a level at 10 stacks; Eternity heals 25% of the mana spent, at most 20', () => {
  const b = (stacks: number) => computeBuild(data, cards, { champion: xerath, level: 13, items: [6657], state: { 'item:6657': { stacks } } });
  assert.equal(b(9).sheet.level, 13);
  assert.equal(b(10).sheet.level, 14);
  assert.deepEqual(b(10).levelUps.map((u) => u.source), ['item:6657']);
  assert.equal(computeBuild(data, cards, { champion: xerath, level: 18, items: [6657], state: { 'item:6657': { stacks: 10 } } }).sheet.level, 18, 'the cap stays');
  const s = fight({ champion: xerath, items: [6657] }, [{ do: 'Q' }]);
  const heal = s.heals.find((h) => h.key === 'item:6657')!;
  near(heal.final, Math.min(20, 0.25 * s.manaCost('Q')), '25% of the cost, at most 20');
});

test('Runaan\'s Hurricane: each attack fires a bolt at a second target (60% AD, on-hit effects there), apart from the primary target', () => {
  const s = fight({ items: [3085, 3153] }, AA(3));
  const second = s.secondary!;
  const bolts = s.damages.filter((d) => d.target === second.id && d.key === 'item:3085');
  assert.equal(bolts.length, 3);
  assert.ok(s.damages.some((d) => d.target === second.id && d.key === 'item:3153'), 'BotRK on-hit on the second target');
  assert.ok(s.damages.filter((d) => d.target === 0).every((d) => d.key !== 'item:3085'), 'no bolt at the primary target');
  assert.deepEqual(s.targetsHit(5).map((t) => t.id), [0], 'abilities do not hit it');
});

test('a target shield takes damage after resistances before HP; Serpent\'s Fang deals 35% (ranged) more to it and heals the extra', () => {
  const plain = fight({ items: [], target: { hp: 3000, shield: 50 } }, AA(1));
  const [hit] = plain.damages;
  near(hit.shielded!, 50, 'the shield took its 50');
  near(3000 - hit.hpAfter, hit.final - 50, 'the rest from HP');
  const sf = fight({ items: [6695], target: { hp: 3000, shield: 1000 } }, AA(1));
  const [h] = sf.damages;
  near(h.shieldExtra!, h.shielded! - h.shielded! / 1.35, '35% more');
  assert.ok(sf.heals.some((x) => x.key === 'item:6695' && Math.abs(x.final - h.shieldExtra!) < 1e-9), 'heals for it');
});

function fightWith(opts: { items: number[]; state?: any; abilitiesHealAlly?: boolean; distance?: number }, timeline: Action[]) {
  const s = new Sim(data, cards, { champion: xerath, level: 13, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items: opts.items, state: opts.state }, KITS.Xerath, { hp: 3000 }, { distance: opts.distance ?? 500, abilitiesHealAlly: opts.abilitiesHealAlly });
  installProcs(s);
  runTimeline(s, timeline);
  s.finish();
  return s;
}
const allyHeals = (s: Sim, key: string) => s.heals.filter((h) => h.ally && h.key === key);

test('Diadem of Songs: Consonance heals the ally 0.8% of max mana (+ heal and shield power) at most once a second in combat (A81)', () => {
  const s = fightWith({ items: [2530] }, [{ do: 'Q' }, { do: 'W' }, { do: 'E' }]);
  const h = allyHeals(s, 'item:2530');
  assert.ok(h.length >= 1);
  near(h[0].final, 0.008 * s.stat('mana') * (1 + s.stat('healShieldPower')), '0.8% max mana', 1e-6);
  for (let i = 1; i < h.length; i++) assert.ok(h[i].t - h[i - 1].t >= 1 - 1e-9, 'once a second');
});

test('Staff of Flowing Water, Ardent Censer: a heal on the ally gives 6 s of AP and haste / attack speed and on-hit, also to the ally', () => {
  const s = fightWith({ items: [3190, 6616, 3504] }, [{ do: 'active', item: 3190 }, { wait: 7 }]);
  const off = fightWith({ items: [3190, 6616, 3504] }, [{ wait: 0.1 }]);
  const ap = (t: number) => s.statSamples.findLast((x) => x.t <= t + 1e-9)!.stats.ap;
  near(ap(0) - off.statSamples[0].stats.ap, 40, 'Rapids from Locket\'s ally shield (A80)', 1e-6);
  near(ap(6.01), off.statSamples[0].stats.ap, 'for 6 s');
  assert.ok(s.buffs.some((b) => b.source === 'item:3504' && b.label === 'Sanctify'));
  const fx = s.log.filter((e) => e.kind === 'proc' && e.ally).map((e) => e.source);
  assert.ok(fx.includes('item:6616') && fx.includes('item:3504'), 'the ally gets them too');
});

test('the abilities-heal-an-ally checkbox: each ability cast counts; Echoes of Helia heals the ally with all its charges', () => {
  const s = fightWith({ items: [6620], state: { 'item:6620': { full: true } }, abilitiesHealAlly: true }, [{ do: 'Q' }, { do: 'W' }]);
  const h = allyHeals(s, 'item:6620');
  assert.ok(h.length >= 1, 'the first cast uses the full charges');
  near(h[0].parts[0].value, 50 + 10 * 13 > 250 ? 250 : 80 + 10 * 12, 'full charges at level 13 (80 + 10 per level)', 1e-6);
  assert.equal(allyHeals(fightWith({ items: [6620], state: { 'item:6620': { full: true } } }, [{ do: 'Q' }]), 'item:6620').length, 0, 'not without the checkbox');
});

test('Echoes of Helia: Soul Charges are 30% of the damage to champions before resistances', () => {
  const s = fightWith({ items: [6620, 3190] }, [{ do: 'W' }, { wait: 1.5 }, { do: 'active', item: 3190 }]);
  const raw = s.damages.filter((d) => d.t <= s.heals.find((h) => h.key === 'item:6620')!.t).reduce((a, d) => a + d.raw, 0);
  near(allyHeals(s, 'item:6620')[0].parts[0].value, 0.3 * raw, '30%', 1e-6);
});

test('Moonstone Renewer: a heal or shield on the ally chains 30% / 35% of it, without heal and shield power again', () => {
  const s = fightWith({ items: [3190, 6617] }, [{ do: 'active', item: 3190 }]);
  const locket = s.shields.find((x) => x.ally && x.key === 'item:3190')!;
  const chain = s.shields.find((x) => x.ally && x.key === 'item:6617')!;
  near(chain.amount, 0.35 * locket.amount, '35% of the shield', 1e-9);
  assert.equal(s.shields.filter((x) => x.key === 'item:6617').length, 1, 'the chain does not chain');
});

test('Zeke\'s Convergence: the storm slows for its 5 s; Shurelya\'s Battlesong: 30% move speed for 4 s', () => {
  const z = fightWith({ items: [3050], distance: 300 }, [{ do: 'R' }, { wait: 6 }]);
  const slow = z.target.cc.find((c) => c.type === 'slow' && c.until - c.t > 4.9)!;
  assert.ok(slow, 'a 5 s slow');
  assert.ok(z.buffs.some((b) => b.label === 'Frostfire Tempest' && Math.abs(b.end! - b.start - 5) < 1e-6));
  const s = fightWith({ items: [2065] }, [{ do: 'active', item: 2065 }, { wait: 5 }]);
  assert.ok(s.buffs.some((b) => b.source === 'item:2065' && Math.abs(b.end! - b.start - 4) < 1e-6));
});

test('Solstice Sleigh: a slow gives bonus HP for 2.5 s and decaying move speed', () => {
  const s = fightWith({ items: [3876] }, [{ do: 'W' }, { wait: 3 }]);
  const hp = s.statSamples.map((x) => x.stats.hp);
  near(Math.max(...hp) - hp[0], 50 + 7 * 15, '50 + 15 per level from 7 (level 13)');
  const ms = s.statSamples.map((x) => x.stats.moveSpeed);
  assert.ok(ms.some((v, i) => i > 1 && v < ms[i - 1]), 'decays');
});

test('Gluttonous Greaves, Immortal Path: Slay 0.6% (melee) / 0.4% (ranged) omnivamp per takedown, up to 6%', () => {
  const ov = (champion: any, n: number) => computeBuild(data, cards, { champion, level: 13, items: [3008], state: { 'item:3008': { takedowns: n } } }).stats.omnivamp.total;
  near(ov(jinx, 15) - ov(jinx, 0), 0.06, 'ranged: 15 takedowns', 1e-9);
  near(ov(jinx, 10) - ov(jinx, 0), 0.04, 'ranged: 0.4% each', 1e-9);
  near(ov(loadChampion('Katarina'), 10) - ov(loadChampion('Katarina'), 0), 0.06, 'melee: 10 takedowns', 1e-9);
  const low = (on: boolean) => computeBuild(data, cards, { champion: jinx, level: 13, items: [3168], state: { 'item:3168': { low: on } } }).stats.healingReceived?.total ?? 0;
  near(low(true), 0.12, 'below half HP: +12% healing');
  near(low(false), 0, 'at full HP: no bonus');
});

test('Swiftmarch: 5% of total move speed as adaptive force, following Phage\'s move speed in the fight', () => {
  const b = computeBuild(data, cards, { champion: jinx, level: 13, items: [3170] });
  near(b.stats.ad.total - computeBuild(data, cards, { champion: jinx, level: 13, items: [] }).stats.ad.total, 0.6 * 0.05 * b.stats.moveSpeed.total, 'AD = 0.6 × adaptive', 1e-6);
  const s = new Sim(data, cards, { champion: jinx, level: 13, items: [3044, 3170] }, KITS.Jinx, { hp: 3000 }, {});
  installProcs(s);
  runTimeline(s, [{ do: 'AA' }, { wait: 1 }]);
  s.finish();
  const ms = s.statSamples.map((x) => x.stats.moveSpeed);
  near(Math.max(...ms) - ms[0], 10, 'Phage: 10 move speed (ranged)');
  near(Math.max(...s.statSamples.map((x) => x.stats.ad)) - s.statSamples[0].stats.ad, 0.6 * 0.05 * 10, 'Swiftmarch follows it', 1e-6);
});

test('Tiamat: Cleave and Crescent hit the second target', () => {
  const s = new Sim(data, cards, { champion: jinx, level: 13, items: [3077] }, KITS.Jinx, { hp: 3000 }, {});
  installProcs(s);
  runTimeline(s, [{ do: 'AA' }, { do: 'active', item: 3077 }]);
  s.finish();
  const second = s.targets.indexOf(s.secondary!);
  const labels = s.damages.filter((d) => d.target === second).map((d) => d.label);
  assert.ok(labels.includes('Tiamat: Cleave') && labels.includes('Tiamat: Crescent'));
  assert.ok(s.damages.some((d) => d.label === 'Tiamat: Crescent' && d.target !== second), 'Crescent hits the target too');
});

test('Hydras and Stridebreaker: Cleave and the active hit the second target; Hextech Gunblade and Fatetaker slow', () => {
  const run = (items: number[], timeline: Action[], champion = jinx) => {
    const s = new Sim(data, cards, { champion, level: 13, items }, KITS[champion === jinx ? 'Jinx' : 'Xerath'], { hp: 3000 }, {});
    installProcs(s);
    runTimeline(s, timeline);
    s.finish();
    return s;
  };
  for (const id of [3074, 6698, 6631]) {
    const s = run([id], [{ do: 'AA' }, { do: 'active', item: id }]);
    const second = s.targets.indexOf(s.secondary!);
    const on = s.damages.filter((d) => d.key === `item:${id}` && d.target === second);
    assert.equal(on.length, 2, `item ${id}: Cleave and the active`);
  }
  const g = run([3146], [{ do: 'active', item: 3146 }]);
  assert.ok(g.target.cc.some((c) => c.type === 'slow' && Math.abs(c.until - c.t - 1.5) < 1e-6), 'Gunblade: 1.5 s');
  const f = run([9503], [{ do: 'AA' }, { do: 'AA' }, { do: 'AA' }]);
  assert.ok(f.target.cc.some((c) => c.type === 'slow'), 'Fatetaker: on the 3rd on-hit');
});

test('Smite on a champion only when upgraded (Unleashed, or Primal with the Jungle quest); Scorchclaw and Mosstomper fully grown', () => {
  const run = (input: any, timeline: Action[]) => {
    const s = new Sim(data, cards, { champion: jinx, level: 13, ...input }, KITS.Jinx, { hp: 3000 }, {});
    installProcs(s);
    runTimeline(s, timeline);
    s.finish();
    return s;
  };
  const smite = (input: any) => run({ summoners: [11, 4], ...input }, [{ do: 'active', summoner: 11 }]).damages.filter((d) => d.key === 'summoner:11');
  assert.equal(smite({}).length, 0, 'plain Smite');
  assert.equal(smite({ state: { 'summoner:11': { unleashed: true } } })[0]?.raw, 40, 'Unleashed: 40 true');
  assert.equal(smite({ quest: 'jungle' })[0]?.raw, 40, 'Primal');
  const sc = run({ items: [1101], quest: 'jungle' }, [{ do: 'AA' }, { wait: 5 }]);
  const burn = sc.damages.filter((d) => d.key === 'item:1101');
  near(burn.reduce((a, d) => a + d.raw, 0), 0.07 * 3000, '7% max HP over 4 s');
  assert.equal(run({ items: [1101] }, [{ do: 'AA' }, { wait: 5 }]).damages.filter((d) => d.key === 'item:1101').length, 0, 'not without the quest');
  for (const [level, shield] of [[10, 240], [11, 267.5], [13, 322.5], [18, 460]]) {
    const ms = run({ items: [1103], quest: 'jungle', level }, [{ wait: 0.1 }]);
    near(ms.shields.find((x) => x.key === 'item:1103')!.amount, shield, `Mosstomper at level ${level}`);
  }
});
