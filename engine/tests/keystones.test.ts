// Keystones in combat and on the timeline: stack marks, buff bars, heals, empowered ticks, stats over time.
// These tests check timing and what the timeline gets, not the runes' numbers (those come from the PBE data).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, emptyKit, runTimeline, type Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { effectValues } from '../src/combat/display.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const xerath = loadChampion('Xerath');
const jinx = loadChampion('Jinx');

function fight(opts: { champion?: any; items?: number[]; runes: number[]; target?: any }, timeline: Action[]) {
  const champion = opts.champion ?? jinx;
  const s = new Sim(data, cards, { champion, level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 }, items: opts.items, runes: opts.runes },
    champion === xerath ? KITS.Xerath : emptyKit('Jinx'), opts.target ?? { hp: 1e6 }, { distance: 500 });
  installProcs(s);
  runTimeline(s, timeline);
  return s;
}
const AA = (n: number): Action[] => Array.from({ length: n }, () => ({ do: 'AA' }));
const marks = (s: Sim, source: string, kind: string) => s.log.filter((l) => l.kind === kind && l.source === source);

test('Grasp: a charge every second from the first damage, the hit after 4 uses them and the count starts again', () => {
  const s = fight({ runes: [8437] }, AA(16));
  const procs = s.damages.filter((d) => d.key === 'rune:8437');
  const start = s.combatStart!;
  assert.ok(procs.length >= 2, 'at least two procs in 16 attacks');
  assert.ok(procs[0].t >= start + 4 - 1e-6, 'first proc after 4 s of combat');
  assert.ok(procs[1].t >= procs[0].t + 4 - 1e-6, 'next one 4 s after the last');
  const charges = marks(s, 'rune:8437', 'stack');
  near(charges[0].t, start + 1, 'first charge 1 s after the first damage');
  assert.ok(charges.filter((c) => c.full).length >= procs.length, 'a big dot each time it is ready');
  assert.equal(marks(s, 'rune:8437', 'heal').length, procs.length, 'a heal with each proc');
  assert.equal(s.state['rune:8437'].stacks, procs.length, 'one permanent stack per proc');
  const hp = s.statSamples.map((x) => x.stats.hp);
  assert.ok(hp.at(-1)! > hp[0], 'max HP grows during the fight');
});

test('Electrocute: counted hits are small marks, the proc itself draws no dot (its damage does)', () => {
  const s = fight({ runes: [8112] }, AA(3));
  assert.deepEqual(marks(s, 'rune:8112', 'stack').map((l) => l.text), ['Electrocute: 1/3', 'Electrocute: 2/3']);
  assert.ok(marks(s, 'rune:8112', 'proc').every((l) => l.quiet), 'proc entry is quiet');
  assert.equal(s.damages.filter((d) => d.key === 'rune:8112').length, 1);
});

test('Conqueror: excess drain healing and omnivamp share the Lifebloom Crown pool', () => {
  const s = fight({ runes: [8010], items: [3150] }, AA(14));
  const drain = s.heals.filter(h => h.key === 'rune:8010');
  assert.ok(drain.length > 0 && drain.every(h => h.kind === 'drain'));
  const total = [...drain, ...s.heals.filter(h => h.kind === 'omnivamp')].reduce((sum, h) => sum + h.final, 0);
  assert.ok(total < 400);
  near(s.shieldTotal(), total, 'all overhealing reaches the shield at full HP');
});

test('Conqueror: stack marks, a big one at max, then heals from damage', () => {
  const s = fight({ runes: [8010] }, AA(14));
  const st = marks(s, 'rune:8010', 'stack');
  assert.ok(st.length >= 12, 'one mark per grant (ranged: 1 per attack)');
  assert.ok(st.some((l) => l.full), 'fully stacked');
  const heals = marks(s, 'rune:8010', 'heal');
  assert.ok(heals.length > 0 && heals.every((h) => h.t >= st.find((l) => l.full)!.t - 1e-9), 'heals only when fully stacked');
  const ad = s.statSamples.map((x) => x.stats.ad);
  assert.ok(Math.max(...ad) > ad[0], 'AD over time follows the stacks');
});

test('Hail of Blades and First Strike: buff bars from start to end', () => {
  const s = fight({ runes: [9923] }, AA(5));
  const hob = s.buffs.filter((b) => b.source === 'rune:9923');
  assert.equal(hob.length, 1, 'one window');
  const hits = s.damages.filter((d) => d.key === 'rune:9923');
  assert.equal(hits.length, 3);
  near(hob[0].end!, hits[2].t, 'ends with the third empowered attack');
  const f = fight({ runes: [8369] }, AA(6));
  const fs = f.buffs.filter((b) => b.source === 'rune:8369');
  assert.equal(fs.length, 1);
  near(fs[0].end! - fs[0].start, 3, 'First Strike lasts 3 s');
});

test('Aftershock: resists for 2.5 s after an immobilize, then the shockwave', () => {
  const s = fight({ champion: xerath, runes: [8439] }, [{ do: 'E' }, { wait: 3 }]);
  const buff = s.buffs.find((b) => b.source === 'rune:8439')!;
  assert.ok(buff, 'buff window');
  near(buff.end! - buff.start, 2.5, '2.5 s');
  near(s.damages.find((d) => d.key === 'rune:8439')!.t, buff.end!, 'shockwave when it ends');
  const armor = s.statSamples.map((x) => x.stats.armor);
  assert.ok(Math.max(...armor) > armor[0] && armor.at(-1) === armor[0], 'armor up during the buff, back after');
});

test('Deathfire Touch: ticks after 3 s of burning are marked strong', () => {
  const s = fight({ champion: xerath, runes: [8992] }, [{ do: 'E' }, { wait: 5 }]);
  const ticks = s.damages.filter((d) => d.key === 'rune:8992');
  assert.ok(ticks.length >= 7);
  const first = ticks[0].t - 0.1; // first tick 0.1 s after the burn starts
  for (const d of ticks) assert.equal(!!d.strong, d.t - first >= 3 - 1e-6, `tick at ${d.t}`);
  assert.ok(ticks.find((d) => d.strong)!.raw > ticks[0].raw, 'strong ticks hit harder');
});

test("Stormraider's Surge: 25% of max HP within 3 s starts the move speed buff", () => {
  const s = fight({ champion: xerath, items: [6655, 3089], runes: [8230], target: { hp: 1500 } }, [{ do: 'E' }, { do: 'W' }, { do: 'Q' }]);
  const b = s.buffs.filter((x) => x.source === 'rune:8230');
  assert.equal(b.length, 1);
  const dealt = s.damages.filter((d) => d.t <= b[0].start + 1e-9).reduce((a, d) => a + d.final, 0);
  assert.ok(dealt >= 0.25 * 1500 - 1e-6, 'threshold reached when it starts');
});

test('Titanborn: a stack every second, damage at max stacks then every 7 s', () => {
  const s = fight({ champion: loadChampion('Jinx'), runes: [8466] }, AA(25));
  const st = marks(s, 'rune:8466', 'stack');
  assert.equal(st.length, 7, 'seven stacks');
  const hits = s.damages.filter((d) => d.key === 'rune:8466');
  assert.ok(hits.length >= 1 && hits[0].t >= st.at(-1)!.t - 1e-9, 'damage from max stacks');
  if (hits[1]) assert.ok(hits[1].t - hits[0].t >= 7 - 1e-6, 'then every 7 s');
});

test('target armor and MR after reductions are on each damage event', () => {
  const s = fight({ runes: [], items: [3071] }, AA(4).concat([]));
  const t = new Sim(data, cards, { champion: jinx, level: 18, ranks: {}, items: [3071] }, emptyKit('Jinx'), { hp: 1e6, armor: 100, mr: 40 });
  installProcs(t);
  runTimeline(t, AA(4));
  assert.equal(t.damages[0].targetMr, 40);
  assert.ok(t.damages.at(-1)!.targetArmor! < t.damages[0].targetArmor!, "Black Cleaver's shred lowers the target's armor");
  assert.ok(s.damages.length > 0);
});

test('card values: units resolved, ranges, explicit lists replace proc values', () => {
  const s = new Sim(data, cards, { champion: jinx, level: 18, ranks: {}, items: [3031], runes: [8010, 8466, 8465] }, emptyKit('Jinx'));
  const v = effectValues(s);
  const conq = v.get('rune:8010')!;
  assert.equal(conq.find((x) => x.label === 'at max stacks')!.unit, 'AD', 'adaptive force as AD for an AD build');
  near(conq.find((x) => x.label === 'heal at max stacks')!.max, 5, 'ranged heal 5%');
  const tb = v.get('rune:8466')!.find((x) => x.label === 'armor')!;
  near(tb.max, tb.min * 7, '1–7 stacks');
  assert.ok(v.get('rune:8465')!.some((x) => x.unit === 'shield'), 'a card with only values is shown');
});
