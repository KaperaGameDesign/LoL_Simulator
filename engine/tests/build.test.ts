// Build stat sheet: phase order, breakdown and derived values (MS, regeneration, tenacity).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { computeBuild, moveSpeed } from '../src/build.ts';
import { championSheet, total } from '../src/stats.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const xerath = loadChampion('Xerath');
const jinx = loadChampion('Jinx');
const kat = loadChampion('Katarina');

test('without items the sheet = champion stats from level', () => {
  const r = computeBuild(data, cards, { champion: xerath, level: 9 });
  const sh = championSheet(xerath, 9);
  for (const s of ['hp', 'ad', 'armor', 'mr', 'mana', 'attackSpeed']) near(r.stats[s].total, total(sh, s), s);
  assert.deepEqual(r.warnings, []);
});

test('breakdown sums to the bonus', () => {
  const r = computeBuild(data, cards, { champion: xerath, level: 11, items: [3040, 3089, 4633], runes: [5008, 5008, 5001] });
  for (const s of ['ap', 'hp', 'mana']) {
    const sum = r.stats[s].parts.filter((p) => p.mode !== 'base').reduce((a, p) => a + p.value, 0);
    near(sum, r.stats[s].bonus, `${s}: sum of contributions`);
  }
});

test('Seraph: AP from bonus mana; Rabadon amplifies AP including the conversion', () => {
  const r = computeBuild(data, cards, { champion: xerath, level: 18, items: [3040, 3089] });
  const bonusMana = r.stats.mana.bonus;
  near(bonusMana, 1000, 'bonus mana from Seraph');
  const flatAP = 70 + 130 + 0.02 * bonusMana; // item stats + conversion
  near(r.stats.ap.total, flatAP * 1.3, 'AP after Rabadon');
});

test('adaptive: type from bonus AD vs AP, tie by champion', () => {
  // no items: tie -> Katarina and Xerath AP, Jinx AD
  assert.equal(computeBuild(data, cards, { champion: kat, level: 1, runes: [5008] }).adaptive, 'ap');
  assert.equal(computeBuild(data, cards, { champion: jinx, level: 1, runes: [5008] }).adaptive, 'ad');
  const r = computeBuild(data, cards, { champion: jinx, level: 1, runes: [5008, 5008] });
  near(r.stats.ad.bonus, 2 * 5.4, 'Jinx 2× Adaptive Force = 10.8 AD');
  // Katarina with B. F. Sword (40 AD) -> AD
  const k = computeBuild(data, cards, { champion: kat, level: 1, items: [1038], runes: [5008] });
  assert.equal(k.adaptive, 'ad');
});

test('Jinx: Get Excited! multiplies total AS and raises the cap (T1)', () => {
  const items = [3006, 3046, 3031, 3072, 3036, 6676];
  const off = computeBuild(data, cards, { champion: jinx, level: 18, items });
  const on = computeBuild(data, cards, { champion: jinx, level: 18, items, state: { 'champion:Jinx': { excited: 1 } } });
  near(on.stats.attackSpeed.total, off.stats.attackSpeed.total * 1.25, 'AS × 1.25');
  near(on.stats.attackSpeed.bonus, off.stats.attackSpeed.bonus, 'bonus AS unchanged');
  assert.equal(on.sheet.attackSpeedCap, 90);
});

test('Jinx: rockets remove 10% of bonus AS', () => {
  const items = [3006, 3046];
  const mini = computeBuild(data, cards, { champion: jinx, level: 9, items, ranks: { Q: 3 } });
  const rock = computeBuild(data, cards, { champion: jinx, level: 9, items, ranks: { Q: 3 }, state: { 'champion:Jinx': { rockets: true } } });
  near(rock.stats.attackSpeed.bonus, mini.stats.attackSpeed.bonus * 0.9, 'bonus AS × 0.9');
  near(rock.stats.attackRange.total, mini.stats.attackRange.total + 150, 'range +150 at Q rank 3 (100–200)');
});

test('controls: default values and clamping to max', () => {
  const r = computeBuild(data, cards, { champion: jinx, level: 9, items: [3124], state: { 'item:3124': { stacks: 99 } } });
  const c = r.controls.find((x) => x.source === 'item:3124')!;
  assert.equal(c.value, 4);
  const r0 = computeBuild(data, cards, { champion: jinx, level: 9, items: [3124] });
  assert.equal(r0.controls.find((x) => x.source === 'item:3124')!.value, 0, '0 stacks by default');
  near(r.stats.attackSpeed.bonus - r0.stats.attackSpeed.bonus, 4 * 0.08, 'AS: 4 stacks of 8%');
});

test('MS: soft caps continuous at the thresholds', () => {
  near(moveSpeed(415, 0, 0), 415, '415');
  near(moveSpeed(490, 0, 0), 475, '490 -> 475');
  near(moveSpeed(220, 0, 0), 220, '220');
  near(moveSpeed(330, 45, 0.1), (330 + 45) * 1.1, 'boots + 10%');
});

test('tenacity from several sources stacks multiplicatively', () => {
  // Mercury's Treads (30%) + shard (15%): 1 − 0.7 × 0.85 = 40.5%
  const merc = Object.values<any>(data.items).find((i) => i.name === "Mercury's Treads");
  const r = computeBuild(data, cards, { champion: kat, level: 9, items: [merc.id], runes: [5013] });
  near(r.stats.tenacity.total, 1 - (1 - merc.stats.tenacity) * 0.85, 'tenacity');
});

test('game minute: Gathering Storm grows every 10 min (8, 24, 48 AP; AD 60%), Conditioning from 12 min', () => {
  const gs = (minute: number, champion = xerath) => {
    const r = computeBuild(data, cards, { champion, level: 11, runes: [8236], minute });
    return r.parts.filter((p) => p.source === 'rune:8236').reduce((s, p) => s + p.value, 0);
  };
  near(gs(9.9), 0, 'before 10 min');
  near(gs(10), 8, '10 min');
  near(gs(25), 24, '20 min');
  near(gs(30), 48, '30 min');
  near(gs(20, jinx), 14.4, 'AD for an AD champion (tooltip: 14)');
  const armor = (minute: number) => computeBuild(data, cards, { champion: xerath, level: 11, runes: [8429], minute }).stats.armor.total;
  const base = computeBuild(data, cards, { champion: xerath, level: 11 }).stats.armor.total;
  near(armor(11.9), base, 'nothing before 12 min');
  near(armor(12), (base + 8) * 1.03, '+8, then +3% of the total');
});

test('Tear, Dark Seal, Rod of Ages: stats from their stacks', () => {
  const r = computeBuild(data, cards, {
    champion: xerath, level: 11, items: [3070, 1082, 6657],
    state: { 'item:3070': { charged: 360 }, 'item:1082': { glory: 10 }, 'item:6657': { stacks: 10 } },
  });
  const from = (src: string, stat: string) => r.parts.filter((p) => p.source === src && p.stat === stat && p.mode !== 'item').reduce((s, p) => s + p.value, 0);
  near(from('item:3070', 'mana'), 360, 'Tear charged mana');
  near(from('item:1082', 'ap'), 40, 'Dark Seal: 10 Glory × 4 AP');
  near(from('item:6657', 'ap'), 40, 'Rod of Ages: 10 × 4 AP');
  near(from('item:6657', 'hp'), 100, 'Rod of Ages: 10 × 10 HP');
});
