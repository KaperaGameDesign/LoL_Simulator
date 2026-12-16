// Healing the champion does to itself: life steal, omnivamp, effects' heals, heal and shield power, totals per source.
// These tests check the rules (what counts, who gets the credit), not item numbers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, emptyKit, runTimeline, type Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario } from '../src/combat/scenario.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const jinx = loadChampion('Jinx');
const AA = (n: number): Action[] => Array.from({ length: n }, () => ({ do: 'AA' }));

function fight(items: number[], timeline: Action[], opts: { runes?: number[]; champion?: any; target?: any } = {}) {
  const champion = opts.champion ?? jinx;
  const s = new Sim(data, cards, { champion, level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 }, items, runes: opts.runes },
    KITS[champion.alias ?? 'Jinx'] ?? emptyKit('Jinx'), opts.target ?? { hp: 1e6 }, { distance: 500 });
  installProcs(s);
  runTimeline(s, timeline);
  return s;
}
const sum = (list: { final: number }[]) => list.reduce((a, h) => a + h.final, 0);

test('life steal: a % of basic and on-hit damage after resistances, split between the items that give it', () => {
  const s = fight([3153, 3072], AA(3), { target: { hp: 1e6, armor: 100 } });
  const ls = s.stat('lifeSteal');
  const basic = s.damages.filter((d) => d.tags.includes('BasicAttack') || d.tags.includes('OnHit'));
  const heals = s.heals.filter((h) => h.kind === 'lifeSteal');
  near(sum(heals), sum(basic) * ls, 'life steal heals', 1e-6);
  const by = (key: string) => heals.reduce((a, h) => a + (h.parts.find((p) => p.key === key)?.value ?? 0), 0);
  const botrk = data.items['3153'].stats.lifeSteal, bt = data.items['3072'].stats.lifeSteal;
  near(by('item:3153') / by('item:3072'), botrk / bt, 'credit in proportion to the life steal each gives', 1e-9);
});

test('omnivamp: all damage, not amplified by heal and shield power; effect heals are', () => {
  const s = fight([4633, 6616], AA(2));
  const ov = s.heals.filter((h) => h.kind === 'omnivamp');
  near(sum(ov), sum(s.damages) * s.stat('omnivamp'), 'omnivamp from every damage instance');
  assert.ok(ov.every((h) => h.parts.every((p) => !p.label.includes('heal and shield power'))), 'no heal power on omnivamp');
  const g = fight([6616], AA(12), { runes: [8437] });
  const grasp = g.heals.find((h) => h.key === 'rune:8437')!;
  const own = grasp.parts.find((p) => p.key === 'rune:8437')!.value;
  near(grasp.final, own * (1 + g.stat('healShieldPower')), 'Grasp heal × (1 + heal and shield power)');
  assert.ok(grasp.parts.some((p) => p.key === 'item:6616'), 'Staff of Flowing Water gets the extra');
});

test('drain: Unending Despair heals a multiple of the damage it deals', () => {
  const s = fight([2502], AA(14));
  const pulses = s.damages.filter((d) => d.key === 'item:2502');
  assert.ok(pulses.length >= 2, 'pulses every 4 s of combat');
  const heals = s.heals.filter((h) => h.key === 'item:2502');
  assert.ok(heals.every(h => h.kind === 'drain'));
  near(sum(heals.map((h) => ({ final: h.parts[0].value }))), sum(pulses) * data.items['2502'].dataValues.HealMultiplier, '250% of the damage');
});

test('scenario: total heal, HPS, heal by source, and healing lost without each source', () => {
  const r = runScenario({
    name: 'heal', champion: 'Jinx', level: 18, items: [3153, 4633], runes: [8437], priority: ['AA'], seconds: 8, marginal: true, target: { hp: 1e6 },
  } as any, { data, cards, kits: KITS, loadChampion });
  assert.ok(r.totalHeal > 0);
  near(r.hps, r.totalHeal / r.duration, 'HPS');
  near(r.healBySource.reduce((a, x) => a + x.heal, 0), r.totalHeal, 'by source adds up', 1e-6);
  const botrk = r.marginal!.find((m) => m.key === 'item:3153')!;
  assert.equal(botrk.heal.metric, 'hps');
  assert.ok(botrk.heal.delta > 0, 'healing lost without BotRK');
});
