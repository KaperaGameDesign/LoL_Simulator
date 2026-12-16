import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from '../../verification/cases/combat/2026-12-13_items.json' with { type: 'json' };
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { effectValues } from '../src/combat/display.ts';
import { Sim, emptyKit, runTimeline } from '../src/combat/sim.ts';

const { A75, A76, A78, A79, A80, A81, A82, A83 } = session.observations;
const data = loadGameData(), cards = loadEffectCards();
const near = (x: number, y: number, tolerance = 1e-6) => assert.ok(Math.abs(x - y) < tolerance, `${x} vs ${y}`);
function make(items: number[], opts: { champion?: string; distance?: number; takedowns?: number; legend?: number; level?: number } = {}) {
  const alias = opts.champion ?? 'Jinx';
  const sim = new Sim(data, cards, { champion: loadChampion(alias), level: opts.level ?? 1, items, ranks: {},
    runes: opts.legend ? [9103] : [], state: { 'rune:9103': { legend: opts.legend ?? 0 },
      'item:3151': { takedowns: opts.takedowns ?? 0 } } }, emptyKit(alias), { hp: 10000, armor: 0 },
    { distance: opts.distance ?? 100, movement: 'stand', crit: 'never', assumeNearby: false });
  installProcs(sim);
  return sim;
}

test('A75: life steal and omnivamp fill the same Spring Faeries shield', () => {
  const base = make([3150, 1038, 1038, 1038, 1036], { champion: 'Kindred' });
  const ls = make([3150, 3074, 3139, 1053, 3172], { legend: 13 });
  near(base.stat('ad'), A75.baseline.approxAD);
  near(ls.stat('ad'), A75.withLifeSteal.ad);
  near(ls.stat('lifeSteal'), A75.withLifeSteal.lifeSteal, 0.002);
  for (const [sim, n] of [[base, A75.baseline.approxAttacksToCap], [ls, A75.withLifeSteal.almostCappedAfter]] as const) {
    near(sim.stat('omnivamp'), A75.omnivamp);
    runTimeline(sim, Array.from({ length: n }, () => ({ do: 'AA' })));
    near(sim.shieldTotal(), n * sim.stat('ad') * (A75.omnivamp + sim.stat('lifeSteal')));
    assert.ok(sim.shieldTotal() > 90 && sim.shieldTotal() < 100);
    sim.basicAttack();
    sim.runUntil(sim.now + 1);
    near(sim.shieldTotal(), 100);
  }
});

test('A75: only excess drain healing shields, normal heals and health regeneration do not', () => {
  const s = make([3150]);
  s.heal('test', 'ordinary', 100);
  s.runUntil(1);
  assert.equal(s.shieldTotal(), 0);
  s.takeDamage('true', 25);
  s.drain('test', 'drain', 40);
  near(s.shieldTotal(), 15);
  const hsp = make([3150, 3114]);
  hsp.drain('test', 'drain', 50);
  near(hsp.heals[0].final, 54);
});

test('A75: Spring Faeries persist without further attacks', () => {
  const s = make([3150]);
  runTimeline(s, [{ do: 'AA' }]);
  const shield = s.shieldTotal();
  assert.ok(shield > 0 && shield < 100);
  s.runUntil(s.now + 120);
  const faeries = s.shields.find(h => h.key === 'item:3150')!;
  assert.equal(Number.isFinite(faeries.end), A75.shieldHasTimer);
  near(s.shieldTotal(), shield);
});

function briar(champion: string, item: number) {
  const s = new Sim(data, cards, { champion: loadChampion(champion), level: 1, items: [item],
    runes: [5001], ranks: {} }, emptyKit(champion), { hp: 10000, mr: 0 }, { distance: 100, crit: 'never' });
  installProcs(s);
  return s;
}

test("A76: Wit's End reproduces each pair of magic damage and movement speed readings", () => {
  for (const { hp, magic, ms } of A76.hits) {
    const s = briar(A76.champion, 3091);
    near(s.hp, A76.maxHp);
    near(s.stat('moveSpeed'), A76.baseMS);
    s.takeDamage('true', s.hp - hp);
    const values = effectValues(s).get('item:3091')!;
    runTimeline(s, [{ do: 'AA' }]);
    const hit = s.damages.find(d => d.key === 'item:3091')!;
    assert.equal(Math.round(hit.final), magic);
    near(values.find(v => v.label === 'Pact of Mania')!.min, hit.final);
    assert.equal(Math.round(Math.max(...s.statSamples.map(x => x.stats.moveSpeed))), ms);
  }
});

test('A79: Lifeline reproduces the full Briar HP trace with changing heal amplification', () => {
  const s = briar(A79.champion, 2525);
  const maxBefore = s.stat('hp');
  const values = effectValues(s).get('item:2525')!;
  s.takeDamage('true', A79.maxHpDuringLifeline - A79.hp[0]);
  near(s.stat('hp'), A79.maxHpDuringLifeline);
  near(s.hp, A79.hp[0]);
  s.runUntil(6);
  const heals = s.heals.filter(h => h.key === 'item:2525');
  assert.equal(heals.length, A79.hp.length - 1);
  let hp = A79.hp[0];
  for (const [i, heal] of heals.entries()) {
    hp += heal.effective;
    near(hp, A79.hp[i + 1], 0.7);
  }
  near(values.find(v => v.unit === 'heal')!.min, heals.reduce((n, h) => n + h.parts[0].value, 0));
  assert.equal(Math.round(s.hp), A79.hp.at(-1));
  near(s.stat('hp'), maxBefore);
});

test('Fatetaker: drain grows from level 9 through 15', () => {
  for (const [level, ratio] of [[8, .2], [9, .2357], [14, .4142], [15, .4499], [18, .4499]]) {
    const s = make([9503], { level });
    runTimeline(s, [{ do: 'AA' }, { do: 'AA' }, { do: 'AA' }]);
    s.finish();
    const hit = s.damages.find(d => d.key === 'item:9503')!;
    near(s.heals.find(h => h.key === hit.key && h.kind === 'drain')!.final / hit.final, ratio);
  }
});

test('A78: instant activation, base speed, slow and finite chase lifetime', () => {
  const d = data.items[3151].dataValues;
  near(d.SpookyGhostMSBase, A78.baseSpeed);
  assert.equal(Math.round(A78.targetSpeed * (1 - d.SpookyGhostSlowAmount)), A78.slowedSpeed);
  const send = (distance: number, takedowns = 0) => {
    const s = make([3151], { distance, takedowns });
    runTimeline(s, [{ do: 'active', item: 3151 }]);
    s.finish();
    near(s.spans[0].busyEnd - s.spans[0].start, A78.castTime);
    return s.target.cc;
  };
  for (const { distance } of A78.estimates) {
    const [slow] = send(distance);
    near(slow.t, distance / A78.baseSpeed);
    assert.equal(slow.type, 'slow');
    const fraction = Math.min(1, distance / d.SpookyGhostDebuffMaxTravelDistance);
    near(slow.until - slow.t, d.SpookyGhostDebuffDurationMin +
      fraction * (d.SpookyGhostDebuffDurationMax - d.SpookyGhostDebuffDurationMin));
  }
  for (const takedowns of [0, 20]) {
    for (const [distance, duration] of [[1500, 2.5], [3000, 4], [3300, 4]]) {
      const [slow] = send(distance, takedowns);
      near(slow.t, distance / (600 + 5 * takedowns));
      near(slow.until - slow.t, duration);
    }
  }
  const far = A78.missAtFullFlashes * 400;
  assert.equal(send(far).length, 0);
  near(send(far, 1)[0].t, far / 605);
  for (const takedowns of [0, 1]) {
    const values = effectValues(make([3151], { takedowns })).get('item:3151')!;
    const limit = values.find(v => v.label === 'Mistwraith travel limit')!;
    near(limit.min, (A78.baseSpeed + 5 * takedowns) * d.SpookyGhostLifetime);
    near(limit.max, limit.min);
  }
});

test('A80: Locket and Redemption both give Rapids to caster and ally', () => {
  for (const item of A80.rapidsForBoth) {
    const s = make([item, 6616]);
    const ap = s.stat('ap');
    s.useActive(`item:${item}`);
    s.runUntil(3);
    near(s.stat('ap') - ap, data.items[6616].dataValues.APMod);
    assert.ok(s.log.some(e => e.ally && e.source === 'item:6616'));
  }
});

test('A81: even when injured, Diadem heals only the ally', () => {
  const s = make([2530]);
  s.takeDamage('true', 200);
  assert.ok(s.heals.some(h => h.key === 'item:2530' && h.ally));
  assert.equal(s.heals.some(h => h.key === 'item:2530' && !h.ally), A81.diademHealsHolder);
});

test('A82: HSP amplifies the ally heal from stored Helia charges', () => {
  const s = make([6620, 3114]);
  s.damage({ key: 'test', label: 'test', type: 'true', raw: 100 });
  s.allyHealed('shield', 100);
  const heal = s.heals.find(h => h.key === 'item:6620' && h.ally)!;
  assert.equal(heal.final > heal.parts[0].value, A82.heliaAmplifiedByHSP);
  near(heal.final, 30 * (1 + s.stat('healShieldPower')));
});

test('A83: a single Dream Maker grant consumes the pair, both return after 8 s', () => {
  const s = make([3870]);
  const grants = () => s.log.filter(e => e.ally && e.source === 'item:3870');
  s.allyHealed('shield', 100);
  assert.equal(grants().length, 1);
  s.runUntil(A83.rechargeSeconds - 0.01);
  s.allyHealed('heal', 100);
  assert.equal(grants().length, 1);
  s.runUntil(A83.rechargeSeconds);
  s.allyHealed('heal', 100);
  assert.equal(grants().length, 2);
  for (const grant of grants()) assert.match(grant.text, /blue.*purple/i);
});
