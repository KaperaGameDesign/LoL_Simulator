import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../../verification/cases/combat/2026-12-12_katarina_a74.json' with { type: 'json' };
import items from '../../verification/cases/combat/2026-12-13_items.json' with { type: 'json' };
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline } from '../src/combat/sim.ts';

const { champion, level, fps, observations: { attackSpeed, ravenous, titanic } } = session;
const data = loadGameData(), cards = loadEffectCards();
const aa = { do: 'AA' };

function replay(sample: typeof ravenous | typeof titanic) {
  const { item, second } = sample;
  const activation = 'click' in sample ? sample.click : sample.castStart;
  const sim = new Sim(data, cards, { champion: loadChampion(champion), level, ranks: {}, items: [item] },
    KITS[champion], { hp: 10000 }, { distance: 100, movement: 'stand' });
  installProcs(sim);
  assert.equal(sim.stat('attackSpeed'), attackSpeed);
  runTimeline(sim, [aa, aa, { wait: (activation - second.hit) / fps }, { do: 'active', item },
    aa, ...('click' in sample ? [aa] : [])]);
  assert.deepEqual(sim.warnings, []);
  return sim;
}

// The two control AA intervals differ from 1/AS by up to 3.2 frames.
function checkFrames(seconds: number, frames: number) {
  assert.ok(Math.abs(seconds * fps - frames) <= 4, `expected ~${frames} frames, got ${seconds * fps}`);
}

test('PBE A74: Ravenous deals separate damage during the ordinary AA interval', () => {
  const sim = replay(ravenous);
  const [first, second, next] = sim.spans.filter(s => s.row === 'AA');
  const active = sim.spans.find(s => s.row === 'item:3074')!;
  const hits = sim.damages.filter(d => d.key === active.row && d.target === 0);
  assert.equal(hits.length, 1);
  checkFrames(hits[0].t - active.start, ravenous.castEndAndDamage - ravenous.castStart);
  assert.ok(Math.abs(hits[0].t - active.busyEnd) < 1e-6);
  checkFrames(second.start - first.start, ravenous.second.start - ravenous.first.start);
  checkFrames(next.start - second.start, ravenous.next.start - ravenous.second.start);
  assert.equal(next.waited, 'attack timer');
});

test('A74: Tiamat, Profane and Stridebreaker preserve the AA interval at their own AS', () => {
  for (const item of items.observations.A74.sameAsRavenous) {
    const sim = new Sim(data, cards, { champion: loadChampion(champion), level, ranks: {}, items: [item] },
      KITS[champion], { hp: 10000 }, { distance: 100, movement: 'stand' });
    installProcs(sim);
    runTimeline(sim, [aa, aa, { do: 'active', item }, aa]);
    const [a, b, c] = sim.spans.filter(x => x.row === 'AA');
    assert.ok(sim.damages.some(d => d.key === `item:${item}` && d.target === 0 && d.t < c.start));
    assert.ok(Math.abs((b.start - a.start) - (c.start - b.start)) < 1e-5, String(item));
  }
});

test('PBE A74: Titanic permits an early empowered AA, then the normal hit interval resumes', () => {
  const sim = replay(titanic);
  const [first, second, empowered, next] = sim.damages.filter(d => d.key === 'champion:Katarina:AA');
  const active = sim.spans.find(s => s.row === 'item:3748')!;
  const hits = sim.damages.filter(d => d.key === active.row && d.target === 0);
  assert.equal(hits[2].t, empowered.t);
  assert.ok(hits[2].raw > hits[1].raw);
  checkFrames(second.t - first.t, titanic.second.hit - titanic.first.hit);
  // The click-to-hit time bounds the fastest possible AA. The swing start was not observed.
  const observedGap = (titanic.damageAndCooldown - titanic.second.hit) / fps;
  assert.ok(empowered.t > active.start && empowered.t - second.t <= observedGap + 4 / fps);
  checkFrames(next.t - empowered.t, titanic.next.hit - titanic.damageAndCooldown);
  const cd = data.items[3748].dataValues.Cooldown;
  assert.ok(Math.abs(sim.icd.readyTime('item:3748:crescent') - cd - empowered.t) < 1e-6);
});
