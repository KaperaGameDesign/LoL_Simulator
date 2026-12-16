import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../../verification/cases/combat/2026-12-12_ezreal_ez1_ez2.json' with { type: 'json' };
import flux from '../../verification/cases/combat/2026-12-13_ezreal_ez3_ez4.json' with { type: 'json' };
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { Ezreal as kit } from '../src/combat/kits/Ezreal.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline } from '../src/combat/sim.ts';

const { EZ1, EZ2 } = session.observations;
const { EZ3, EZ4 } = flux.observations;
const data = loadGameData(), cards = loadEffectCards(), champion = loadChampion(session.champion);

function make(item: number, stacks = 0) {
  const sim = new Sim(data, cards, { champion, level: 11, ranks: { Q: 1 }, items: [item],
    state: { 'item:3124': { stacks } } }, kit, { hp: 10000 }, { distance: 400 });
  installProcs(sim);
  return sim;
}

test('A58, A64: Q spends one Kleptomancy charge and applies red, plain spell damage does neither', () => {
  const sim = new Sim(data, cards, { champion, level: 1, ranks: { Q: 1 }, runes: [8359], misc: ['misc:red'] },
    kit,
    { hp: 10000 }, { distance: 400 });
  installProcs(sim);
  sim.kit.actions.Q(sim, { do: 'Q' });
  const charges = () => sim.stacks.count('rune:8359:charges');
  sim.runUntil(0.3);
  assert.equal(charges(), 2);
  sim.runUntil(0.5);
  assert.equal(charges(), 1);
  sim.runUntil(3);
  sim.newInstance();
  sim.hit('E', 'plain spell', 10);
  sim.runUntil(6);
  assert.equal(charges(), 1);
  assert.deepEqual(sim.damages.filter(d => d.key === 'misc:red').map(d => d.raw), [5, 5, 5]);
  // Spending a charge at impact must not restart the 10 s window.
  sim.runUntil(10.3);
  assert.equal(charges(), 0);
});

test('PBE EZ1: a cast alone gives no Seething Strike, a landed Q gives one stack', () => {
  const miss = make(EZ1.item);
  runTimeline(miss, [{ do: 'Q', miss: true }]);
  assert.equal(miss.state['item:3124']?.stacks ?? 0, EZ1.miss.seethingStacksGained);
  assert.equal(miss.state['champion:Ezreal']?.stacks ?? 0, EZ1.miss.passiveStacksGained);
  assert.equal(miss.damages.length, 0);
  const sim = make(EZ1.item);
  sim.kit.actions.Q(sim, { do: 'Q' });
  sim.runUntil(2);
  assert.equal(sim.state['item:3124'].stacks, EZ1.hit.seethingStacksGained);
  assert.equal(sim.state['champion:Ezreal'].stacks, EZ1.hit.passiveStacksGained);
});

test('PBE EZ1: Q advances Phantom and can itself apply Wrath twice', () => {
  const first = make(EZ1.item, 4);
  runTimeline(first, [{ do: 'Q' }, { do: 'AA' }, { do: 'AA' }]);
  assert.equal(first.log.some(e => e.kind === 'proc' && e.text.endsWith('Phantom hit')), EZ1.atMaxSeething.advancesPhantom);

  const last = make(EZ1.item, 4);
  runTimeline(last, [{ do: 'AA' }, { do: 'AA' }, { do: 'Q' }]);
  const q = last.damages.find(d => d.key === 'champion:Ezreal:Q')!;
  const wrath = last.damages.filter(d => d.key === 'item:3124' && d.type === 'magic' && d.t >= q.t);
  assert.deepEqual(wrath.map(d => d.raw), EZ1.atMaxSeething.phantomProcMagicDamage);
});

test('PBE EZ2: one Q applies the full Recurve Bow on-hit once', () => {
  const sim = make(EZ2.item);
  runTimeline(sim, [{ do: 'Q' }]);
  assert.deepEqual(sim.damages.filter(d => d.key === 'item:1043').map(d => d.raw), [EZ2.extraDamageOnQ]);
});

function setupFlux(distance: number) {
  const s = new Sim(data, cards, { champion, level: 3, ranks: { Q: 1, W: 1, E: 1 } }, kit,
    { hp: 10000 }, { distance, movement: 'stand' });
  installProcs(s);
  return s;
}

test('PBE EZ3: W grants the stack on attachment, AA detonation grants no further stack', () => {
  const s = setupFlux(550);
  const stacks = () => s.stacks.count('champion:Ezreal');
  s.kit.actions.W(s, { do: 'W' });
  s.runUntil(0.5);
  assert.equal(stacks(), 0);
  s.runUntil(1);
  assert.equal(stacks(), EZ3.stacksOnAttach);
  s.kit.actions.AA(s, { do: 'AA' });
  s.runUntil(2);
  assert.equal(s.damages.filter(d => d.slot === 'W' && d.raw > 0).length, 1);
  assert.equal(stacks(), EZ3.stacksOnAttach + EZ3.extraStacksOnDetonation);
});

test('PBE EZ4: immediate W → E detonates once up to max W range and refunds mana', () => {
  const maxRange = setupFlux(0).spell('W').castRange[1];
  for (const distance of [100, 475, champion.stats.attackRange, 900, maxRange]) {
    const s = setupFlux(distance);
    s.mana = 200;
    runTimeline(s, [{ do: 'W' }, { do: 'E' }]);
    assert.equal(s.spans[1].start, s.spans[0].busyEnd);
    const [mark, bolt, pop] = s.damages;
    assert.equal(s.damages.length, 3);
    assert.equal(mark.slot, 'W');
    assert.equal(mark.raw, 0);
    assert.equal(bolt.slot, 'E');
    assert.equal(pop.slot === 'W' && pop.raw > 0, EZ4.immediateEAtMaxWRangeDetonates);
    assert.equal(pop.t, bolt.t);
    assert.equal(pop.activation, 0);
    assert.equal(s.log.filter(l => l.kind === 'stack' && l.source === 'champion:Ezreal').length, 2);
    assert.ok(Math.abs(s.manaAtEnd! - (200 - 50 + 60 + pop.t * s.stat('manaRegen'))) < 1e-5);
  }
});
