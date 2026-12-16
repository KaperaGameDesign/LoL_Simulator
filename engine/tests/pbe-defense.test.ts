import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../../verification/cases/combat/2026-12-13_briar_shen.json' with { type: 'json' };
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { effectSources, jackStatTypes } from '../src/build.ts';
import { installProcs, hastedCooldown } from '../src/combat/procs.ts';
import { Sim, emptyKit } from '../src/combat/sim.ts';
import { runScenario } from '../src/combat/scenario.ts';
import { KITS } from '../src/combat/kits/index.ts';

const { A68, A73 } = session.observations;
const data = loadGameData(), cards = loadEffectCards();
function setup(alias: string, level: number, runes: number[], items: number[] = []) {
  const s = new Sim(data, cards, { champion: loadChampion(alias), level, runes, items, ranks: { R: 1 },
    summoners: [4, 14] }, emptyKit(alias));
  installProcs(s);
  return s;
}

test('A68: Second Wind with Briar passive reproduces observed HP/s and isolated heals', () => {
  for (const [level, row] of [[1, A68.level1], [2, A68.level2]] as const) {
    for (const [hp, rate] of row.rates) {
      const s = setup(A68.champion, level, A68.runes);
      assert.ok(Math.abs(s.hp - row.maxHp) < 1);
      s.takeDamage('true', s.hp - hp);
      s.runUntil(0.5);
      assert.ok(Math.abs(s.heals[0].final * 2 - rate) < 0.1, `level ${level}, ${hp} HP`);
    }
  }
  let counter = 0;
  for (const hit of A68.level1.isolatedHits) {
    const s = setup(A68.champion, 1, A68.runes);
    s.takeDamage('true', s.hp - hit.after);
    s.runUntil(8);
    assert.ok(Math.abs(s.heals[0].final * 2 - hit.rate) < 0.1);
    assert.ok(Math.abs(s.hp - hit.end) < 1);
    counter += s.heals.flatMap(h => h.parts).filter(p => p.key === 'rune:8444').reduce((n, p) => n + p.value, 0);
    assert.ok(Math.abs(counter - hit.counter) < 1);
  }
});

test('A68: subsequent damage refreshes Second Wind and Doran without extra ticks or gaps', () => {
  const s = setup('Darius', 1, [8444], [1054]);
  s.takeDamage('true', 200);
  s.runUntil(2);
  s.takeDamage('true', 100);
  s.runUntil(12);
  for (const [key, duration] of [['rune:8444', 8], ['item:1054', 6]] as const) {
    const heals = s.heals.filter(h => h.key === key);
    assert.equal(heals.length, (duration + 2) * 2);
    heals.forEach((h, i) => assert.equal(h.t, (i + 1) / 2));
    assert.ok(heals[4].final > heals[3].final);
    assert.ok(heals.at(-1)!.final < heals[4].final);
  }
});

test('A68: post-fight regeneration is excluded from the final HP report', () => {
  const result = runScenario({ name: 'regen', champion: 'Briar', level: 1, runes: [8444, 5001],
    ranks: {}, timeline: [{ wait: 2 }], incoming: { type: 'true', dps: 100, until: 2 } },
    { loadChampion, data, cards, kits: KITS });
  assert.ok(result.self.endHp > 435 && result.self.endHp < 438);
});

test('A70: Nimbus uses hasted cooldown brackets and simultaneous bonuses never add', () => {
  const flash = (items: number[]) => {
    const s = setup('Shen', 6, [8275, 8347], items);
    s.useActive('summoner:4');
    return s;
  };
  // The control samples the midpoint of each 0.25 s step.
  const ms = (s: Sim) => Number(s.state['rune:8275'].ms);
  assert.equal(Math.round(ms(flash([])) / 0.9375), 45);
  const s = flash([3158]);
  assert.equal(Math.round(ms(s) / 0.9375), 35);
  const first = ms(s);
  s.useActive('summoner:14');
  assert.equal(ms(s), first);
  const pair = flash([]);
  pair.runUntil(0.1);
  pair.useActive('summoner:14');
  assert.equal(ms(pair), ms(flash([])));
  pair.runUntil(2.05);
  assert.ok(ms(pair) > 0 && ms(pair) < 5);
  pair.runUntil(2.11);
  assert.equal(ms(pair), 0);
});

test('A71: Cosmic Insight applies to item passives and actives, excluding static limits', () => {
  const s = setup('Shen', 6, [8347], [3057, 3146]);
  for (const key of ['item:3057', 'item:3146']) {
    const source = effectSources(data, cards, s.input).find(x => x.key === key)!;
    const proc = source.card!.procs!.find(p => p.cooldown !== undefined)!;
    assert.equal(hastedCooldown(s, source, proc, 11), 10);
    assert.equal(hastedCooldown(s, source, { ...proc, static: true }, 11), 11);
  }
});

test('A72: Jack counts HP and % base regen, not the flat regen from Doran', () => {
  assert.equal(jackStatTypes(data, [1054]), 1);
  assert.equal(jackStatTypes(data, [1054, 1006]), 2);
  assert.equal(jackStatTypes(data, [1054, 1006, 1004]), 3);
});

test('A73: the Shen counter matches 12% of the upper tooltip value, independent of HSP', () => {
  for (const items of [[], A73.thenItems]) {
    const s = setup(A73.champion, A73.level, [8224, 5008, 5008, 5001], items);
    const min = s.calc('R', 'Shield'), max = s.calc('R', 'MaxShield');
    assert.deepEqual([min, max].map(Math.round), A73.tooltip);
    const hsp = items.length ? 0.48 : 0;
    assert.ok(Math.abs(s.stat('healShieldPower') - hsp) < 1e-6);
    s.shield('champion:Shen:R', 'Stand United', min, { ally: true });
    s.shield('champion:Shen:R', 'Stand United', max, { ally: true });
    // The full-HP value is a model prediction. The counter alone does not measure it.
    assert.ok(Math.abs(s.shields[0].amount - min * (1 + hsp + 0.12)) < 1e-6);
    const bonus = s.shields[1].parts.find(p => p.key === 'rune:8224')!.value;
    A73.counter.forEach((value, i) => {
      if ((i >= A73.withoutItems) === !!items.length) assert.ok(Math.abs(bonus * (i + 1) - value) < 1);
    });
  }
});
