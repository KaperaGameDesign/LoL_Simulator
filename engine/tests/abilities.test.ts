// Contract for a standard projectile. Individual kits keep their own tests for exceptions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline, type HitClass } from '../src/combat/sim.ts';

const data = loadGameData(), cards = loadEffectCards();
function make(rank = 1, items: number[] = [], overrides: Partial<HitClass> = {}) {
  const base = KITS.Xerath;
  const kit = { ...base, hits: { ...base.hits, E: { ...base.hits.E, ...overrides } } };
  const sim = new Sim(data, cards, { champion: loadChampion('Xerath'), level: 11,
    ranks: { E: rank }, items, summoners: [4] }, kit, { hp: 10000 }, { movement: 'stand', distance: 700 });
  installProcs(sim);
  return sim;
}

test('standard projectile charges mana once, starts hasted cooldown at release and retains its launch distance', () => {
  for (const rank of [1, 2, 3, 4, 5]) {
    const sim = make(rank, [3158]);
    const cd = sim.spell('E').cooldown[rank] * 100 / (100 + sim.haste('E'));
    assert.ok(sim.haste('E') > 0);
    runTimeline(sim, [{ do: 'E' }, { do: 'active', summoner: 4 }]);
    assert.equal(sim.manaSpent, sim.spell('E').cost[rank]);
    assert.ok(Math.abs(sim.cooldownUntil.E - 0.25 - cd) < 1e-6);
    const [hit] = sim.damages;
    assert.equal(hit.t, 0.75);
    assert.equal(hit.launchDistance, 700);
    assert.equal(hit.distance, 300);
    assert.equal(hit.raw, sim.calc('E', 'TooltipTotalDamage'));
    const [cc] = sim.target.cc;
    assert.equal(cc.type, 'stun');
    assert.ok(Math.abs(cc.until - hit.t - 1.75) < 1e-6);
  }
});

test('a skipped projectile neither launches nor starts a cooldown', () => {
  for (const rank of [0, 1]) {
    const sim = make(rank);
    sim.mana = 0;
    runTimeline(sim, [{ do: 'E' }]);
    assert.equal(sim.damages.length, 0);
    assert.equal(sim.manaSpent, 0);
    assert.equal(sim.cooldownUntil.E, undefined);
    assert.match(sim.warnings.join(' '), rank ? /not enough mana/ : /not learned/);
  }
});

test('delivery is independent of on-hit and on-attack flags (synthetic hit classifications)', () => {
  for (const onAttack of [false, true]) for (const onHit of [undefined, 1]) {
    const sim = make(1, [1043, 3124], { onAttack, onHit });
    sim.kit.actions.E(sim, { do: 'E' });
    sim.runUntil(0.74);
    assert.equal(sim.damages.length, 0);
    assert.equal(sim.state['item:3124']?.stacks ?? 0, 0);
    sim.runUntil(0.76);
    assert.equal(sim.damages.filter(d => d.key === 'item:1043').length, onHit ?? 0);
    assert.equal(sim.state['item:3124']?.stacks ?? 0, Number(onAttack));
  }
});

test('a missing missile definition fails explicitly', () => {
  const sim = make();
  const champion = sim.input.champion = structuredClone(sim.input.champion);
  delete champion.spells.E.spells.XerathMageSpearMissile;
  assert.throws(() => runTimeline(sim, [{ do: 'E' }]), /invalid missile speed.*XerathMageSpearMissile/);
});

test('a standard cast rejects a truncated mana or cooldown table', () => {
  for (const field of ['cost', 'cooldown']) {
    const sim = make(5);
    sim.input.champion = structuredClone(sim.input.champion);
    sim.spell('E')[field].length = 5;
    assert.throws(() => runTimeline(sim, [{ do: 'E' }]), new RegExp('Xerath E rank 5: invalid .*' + field));
  }
});

test('delayed area: one cost and cast, three center hits and slows, range checked before spending', () => {
  const champion = loadChampion('Xerath');
  const ability = champion.spells.W;
  const range = ability.spells[ability.root].castRange[1];
  for (const distance of [range, range + 1]) {
    const sim = new Sim(data, cards, { champion, level: 11, ranks: { W: 1 } }, KITS.Xerath,
      [{}, {}, {}], { movement: 'stand', distance, assumeNearby: false });
    installProcs(sim);
    runTimeline(sim, [{ do: 'W', center: true, targets: 3 }]);
    if (distance > range) {
      assert.equal(sim.manaSpent, 0);
      assert.equal(sim.cooldownUntil.W, undefined);
      assert.equal(sim.damages.length, 0);
      continue;
    }
    assert.equal(sim.manaSpent, sim.manaCost('W'));
    assert.equal(sim.log.filter(l => l.kind === 'cast').length, 1);
    assert.deepEqual(sim.damages.map(d => d.target), [0, 1, 2]);
    for (const hit of sim.damages) {
      assert.equal(hit.t, 0.75);
      assert.equal(hit.raw, sim.calc('W', 'SweetSpotTotalDamage'));
      assert.equal(sim.targets[hit.target].cc[0].type, 'slow');
    }
  }
});

test('instant area cast during Jinx W preserves the cast lock and accepts a custom delay', () => {
  const sim = new Sim(data, cards, { champion: loadChampion('Jinx'), level: 11, ranks: { W: 1, E: 1 } },
    KITS.Jinx, { hp: 10000 }, { distance: 100 });
  installProcs(sim);
  runTimeline(sim, [{ do: 'W' }, { do: 'E', concurrent: true, delay: 0.3 }, { do: 'AA' }]);
  const [w, e, aa] = sim.spans;
  assert.equal(e.start, w.start);
  assert.equal(e.busyEnd, e.start);
  assert.ok(w.busyEnd > 0);
  assert.equal(aa.start, w.busyEnd);
  assert.equal(sim.damages.find(d => d.slot === 'E')!.t, 0.3);
});
