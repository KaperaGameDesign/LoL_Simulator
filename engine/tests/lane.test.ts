// Lane view: waves, minion stats, gold and levels of a solo laner, purchases, skill order, rotations on minions,
// and which item and rune effects reach a lane minion.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario, type Deps } from '../src/combat/scenario.ts';
import { buyItem, defaultSkillOrder, laneTimeline, levelFor, maxRank, minionAt, minionTarget, ranksAt, upgradeIndex, waves, TRAVEL_SIDE } from '../src/lane.ts';

const deps: Deps = { data: loadGameData('pbe'), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);

test('waves: every 30 s from 0:30, a cannon in every third wave, then every second and every wave', () => {
  const all = waves();
  assert.deepEqual(all.slice(0, 4).map((w) => [w.spawn, w.arrive, w.count.siege]), [[30, 53, 0], [60, 83, 0], [90, 113, 1], [120, 143, 0]]);
  const before14 = all.filter((w) => w.spawn < 840);
  assert.equal(before14.length, 27);
  assert.equal(before14.filter((w) => w.count.siege).length, 9);
  const mid = all.filter((w) => w.spawn >= 840 && w.spawn < 1500);
  assert.deepEqual(mid.slice(0, 3).map((w) => w.spawn), [840, 865, 890], 'every 25 s from 14:00');
  assert.deepEqual(mid.slice(0, 4).map((w) => w.count.siege), [0, 1, 0, 1]);
  assert.ok(mid.filter((w) => w.count.siege).every((w) => w.count.melee === 2), 'a cannon replaces a melee minion from 14:00');
  assert.ok(all.filter((w) => w.spawn >= 1500).every((w) => w.count.siege === 1));
  assert.equal(waves(900, TRAVEL_SIDE)[0].arrive, 63);
  assert.ok(all.every((w) => w.spawn <= 1800));
});

test('minions: HP, gold and XP by upgrade', () => {
  assert.equal(upgradeIndex(30), 1);
  assert.equal(upgradeIndex(119), 1);
  assert.equal(upgradeIndex(120), 2);
  assert.deepEqual(minionAt('caster', 30), { hp: 284, armor: 0, mr: 0, gold: 14, xp: 31 });
  assert.deepEqual(minionAt('melee', 30), { hp: 465, armor: 0, mr: 0, gold: 20, xp: 62 });
  assert.deepEqual(minionAt('siege', 90), { hp: 835, armor: 0, mr: 0, gold: 50, xp: 75 });
  assert.equal(minionAt('siege', 120).gold, 51);
  assert.equal(minionAt('caster', 510).hp, 275 + 9 * 6, 'level 9 arrives at 8:53: the wave spawned at 8:30');
  assert.ok(minionAt('melee', 1800).armor > 0 && minionAt('melee', 1800).armor <= 20);
  const first = waves()[0];
  assert.equal(first.gold, 3 * 20 + 3 * 14);
  assert.equal(first.xp, 3 * 62 + 3 * 31);
});

test('levels: XP of every minion, alone in lane', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(279), 1);
  assert.equal(levelFor(280), 2);
  assert.equal(levelFor(18360), 18);
  assert.equal(levelFor(99999), 18);
  const rows = laneTimeline({ champion: 'Ahri', until: 900 }, deps);
  const at = (level: number) => rows.find((r) => r.level >= level)!.arrive;
  // the second wave gives level 2, so the third one is met at level 2
  assert.equal(at(2), 113);
  assert.equal(at(5), 233);
  assert.equal(at(6), 323);
  assert.equal(at(9), 563);
  assert.equal(rows[0].wave, 0);
  assert.equal(rows[0].level, 1);
});

test('gold: 500, passive income from 1:05, minions of earlier waves', () => {
  const rows = laneTimeline({ champion: 'Ahri', until: 300 }, deps);
  assert.equal(rows[0].gold.available, 500);
  assert.equal(rows[1].gold.available, 500, 'the first wave arrives at 0:53: no income yet');
  near(rows[2].gold.available, 500 + 2.04 * (83 - 65) + 102, 'second wave: passive gold and the first wave');
  near(rows[4].gold.available, 500 + 2.04 * (143 - 65) + 102 + 102 + 152, 'fourth wave: three waves, one with a cannon');
});

test('purchases: recipes use up owned components, gold can run short, six slots', () => {
  const items = deps.data.items as any;
  const chapter = buyItem(items, [1056], 3802);
  assert.equal(chapter.cost, items[3802].price.total);
  const ludens = buyItem(items, chapter.inventory, 6655);
  assert.equal(ludens.cost, items[6655].price.total - items[3802].price.total);
  assert.deepEqual(ludens.inventory, [1056, 6655]);
  // a component of a component: Amplifying Tome is part of Lost Chapter
  const tome = buyItem(items, [1052], 3802);
  assert.equal(tome.cost, items[3802].price.total - items[1052].price.total);
  assert.deepEqual(tome.inventory, [3802]);

  const rows = laneTimeline({ champion: 'Ahri', until: 300, buys: [{ wave: 0, item: 1056 }, { wave: 2, item: 3802 }] }, deps);
  assert.deepEqual(rows[0].bought, [{ item: 1056, cost: 400, index: 0 }]);
  assert.equal(rows[0].gold.available, 100);
  assert.equal(rows[1].stats.ap, 18, "Doran's Ring");
  assert.ok(rows[2].gold.available < 0);
  assert.match(rows[2].problems.join(' '), /gold short/);
  assert.deepEqual(rows[3].items, [1056, 3802]);

  const full = laneTimeline({ champion: 'Ahri', until: 60, buys: Array.from({ length: 7 }, () => ({ wave: 0, item: 1052 })) }, deps);
  assert.equal(full[0].items.length, 6);
  assert.equal(full[0].bought[6].failed, true);
  assert.match(full[0].problems.join(' '), /No free slot/);
});

test('skill order: the usual order, rank caps and wrong points', () => {
  assert.equal(defaultSkillOrder(KITS.Ahri).join(''), 'QWEQQRQWQWRWWEEREE');
  assert.equal(maxRank(KITS.Ahri, 'Q', 4), 2);
  assert.equal(maxRank(KITS.Ahri, 'R', 5), 0);
  assert.deepEqual(ranksAt(defaultSkillOrder(KITS.Ahri), 9, KITS.Ahri), { ranks: { Q: 5, W: 2, E: 1, R: 1 }, problems: [] });
  const wrong = ranksAt(['Q', 'Q', 'R'], 3, KITS.Ahri);
  assert.deepEqual(wrong.ranks, { Q: 1, W: 0, E: 0, R: 0 });
  assert.equal(wrong.problems.length, 2);
  // every kit's default order spends 18 legal points
  for (const [alias, kit] of Object.entries(KITS)) {
    const order = defaultSkillOrder(kit);
    assert.deepEqual(ranksAt(order, 18, kit).problems, [], alias);
    // Aphelios puts points into stats: his abilities rank up by themselves
    if (!kit.rankCap) assert.equal(order.filter(Boolean).length, 18, `${alias}: a point at every level`);
  }
  assert.equal(ranksAt(defaultSkillOrder(KITS.Karma), 1, KITS.Karma).ranks.R, 1, "Karma's Mantra at level 1");
});

test('rotation on minions: one of each type, from full HP, with the ranks of that moment', () => {
  const rows = laneTimeline({ champion: 'Ahri', until: 600, rotation: [{ do: 'Q' }, { do: 'W' }] }, deps);
  assert.match(rows[1].problems.join(' '), /W is not learned at level 1/);
  assert.deepEqual(rows[1].minions, {});
  const third = rows[3];
  assert.deepEqual(Object.keys(third.minions).sort(), ['caster', 'melee', 'siege']);
  const { caster, melee, siege } = third.minions;
  assert.equal(caster!.hp, 284);
  near(caster!.damage, melee!.damage, 'no resistances: the same damage to each type');
  near(siege!.left, 835 - caster!.damage, 'cannon HP left');
  assert.ok(third.mana!.spent > 0);
  assert.equal(rows[4].minions.siege, undefined, 'no cannon in the fourth wave');
  // more ranks and levels: the rotation's damage never goes down
  const damage = rows.slice(3).map((r) => r.minions.melee!.damage);
  assert.ok(damage.every((d, i) => i === 0 || d >= damage[i - 1] - 1e-9));
  // an item bought before a wave raises the damage from that wave on
  const withItem = laneTimeline({ champion: 'Ahri', until: 600, rotation: [{ do: 'Q' }, { do: 'W' }], buys: [{ wave: 5, item: 1052 }] }, deps);
  near(withItem[4].minions.melee!.damage, rows[4].minions.melee!.damage, 'before the purchase');
  assert.ok(withItem[5].minions.melee!.damage > rows[5].minions.melee!.damage);
});

test('effects on minions: runes and champion-only items stay off, minion bonuses switch on', () => {
  const fight = (o: { items?: number[]; runes?: number[]; timeline: any[]; minion?: boolean; champion?: string }) => runScenario({
    name: 't', champion: o.champion ?? 'Ahri', level: 9, ranks: { Q: 5, W: 2, E: 1, R: 1 }, items: o.items ?? [], runes: o.runes ?? [],
    targets: [o.minion === false ? { name: 'Dummy', hp: 5000, armor: 0, mr: 0 } : { ...minionTarget('siege', 1500), hp: 5000 }],
    crit: 'never', movement: 'approach', primaryOnly: true, assumeNearby: false, timeline: o.timeline,
  }, deps);
  const dealt = (r: ReturnType<typeof fight>) => r.targetHp.max - r.targetHp.left;
  const combo = [{ do: 'Q' }, { do: 'W' }, { do: 'AA' }];
  const plain = dealt(fight({ timeline: combo }));
  // Electrocute (three hits), Arcane Comet and Scorch need a champion
  for (const rune of [8112, 8229, 8237]) near(dealt(fight({ timeline: combo, runes: [rune] })), plain, `rune ${rune} on a minion`, 1e-6);
  assert.ok(dealt(fight({ timeline: combo, runes: [8112], minion: false })) > dealt(fight({ timeline: combo, minion: false })) + 1, 'Electrocute on the dummy');
  // Hextech Alternator: the stats count, Revved does not
  const onMinion = dealt(fight({ timeline: [{ do: 'Q' }], items: [3145] }));
  const onDummy = dealt(fight({ timeline: [{ do: 'Q' }], items: [3145], minion: false }));
  assert.ok(onDummy > onMinion + 1, 'Revved hits the dummy only');
  assert.ok(onMinion > dealt(fight({ timeline: [{ do: 'Q' }] })) + 1, "the Alternator's AP still counts");
  // Doran's Ring, Doran's Shield and Tear: 5 bonus physical damage per attack, to minions only
  const attack = [{ do: 'AA' }];
  for (const item of [1056, 1054, 3070]) {
    const base = deps.data.items[String(item)];
    const stats = dealt(fight({ timeline: attack, items: [item], minion: false }));
    near(dealt(fight({ timeline: attack, items: [item] })), stats + 5, `${base.name}: +5 on a minion`, 1e-6);
  }
  // Statikk Shiv: 90 instead of 60 against minions
  const shivMinion = dealt(fight({ champion: 'Jinx', timeline: attack, items: [3087] }));
  const shivDummy = dealt(fight({ champion: 'Jinx', timeline: attack, items: [3087], minion: false }));
  near(shivMinion - shivDummy, 30, 'Electrospark: 90 to minions, 60 to champions', 1e-6);
});
