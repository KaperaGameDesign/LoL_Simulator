// Current effect values the page shows under "Effect values" (src/combat/display.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { Sim, emptyKit } from '../src/combat/sim.ts';
import { effectValues } from '../src/combat/display.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const values = (alias: string, items: number[], runes: number[], summoners: number[] = []) =>
  effectValues(new Sim(data, cards, { champion: loadChampion(alias), level: 11, ranks: { Q: 5, W: 3, E: 1, R: 2 }, items, runes, summoners },
    emptyKit(alias), { hp: 3000, armor: 80, mr: 60 }));

test('Arcane Comet: damage grows with distance up to 750, plus its cooldown', () => {
  const v = values('Xerath', [3089], [8229, 8226, 8210, 8237])!.get('rune:8229')!;
  const dmg = v.find((e) => e.unit === 'magic')!;
  assert.ok(dmg.max > dmg.min * 1.5, `${dmg.min}–${dmg.max}`);
  assert.match(dmg.note!, /max from 750/);
  assert.ok(v.some((e) => e.unit === 's' && /cooldown/.test(e.label)));
});

test('a %-missing-HP on-hit shows its range by target HP', () => {
  const v = values('Jinx', [3153], [8008])!.get('item:3153')!;
  const hit = v.find((e) => e.unit === 'physical')!;
  assert.ok(hit.max > hit.min * 5, `${hit.min}–${hit.max}`);
  assert.match(hit.note ?? '', /target HP/);
});

test('Ignite: true damage over its duration and the summoner cooldown', () => {
  const v = values('Xerath', [], [8229], [14])!.get('summoner:14')!;
  assert.ok(v.some((e) => e.unit === 'true' && e.max > 0));
  assert.ok(v.some((e) => e.unit === 's' && e.max >= 100));
});
