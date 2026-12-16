import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario, type Scenario } from '../src/combat/scenario.ts';
import type { Action } from '../src/combat/sim.ts';
import pbe from '../../verification/cases/combat/2026-12-13_bard_azir_gp.json' with { type: 'json' };

const deps = { data: loadGameData(), cards: loadEffectCards(), kits: KITS, loadChampion, loadBurst: loadBurstPresets };
type Steps = (string | Action)[];
function run(champion: string, steps: Steps, opts: Partial<Scenario> = {}) {
  return runScenario({ name: champion, champion, level: 8, ranks: { Q: 4, W: 1, E: 2, R: 1 },
    target: { hp: 30000 }, movement: 'approach', distance: 125, crit: 'never',
    timeline: steps.map(x => typeof x === 'string' ? { do: x } : x), ...opts }, deps);
}
const near = (x: number, y: number) => assert.ok(Math.abs(x-y) < 1e-5, x + ' vs ' + y);
const bard = (steps: Steps, chimes = 0, recent = 0) => run('Bard', steps, {
  items: [3170], state: { 'champion:Bard': { chimes, recent } },
});

test('Editor wait after the last charge matches the next cast in Custom', () => {
  for (const [champion, slot, count] of [['Bard','W',2], ['Azir','W',2], ['Gangplank','E',3]] as const) {
    const steps = Array<string>(count).fill(slot);
    const end = run(champion, steps).endState;
    assert.ok(end, champion);
    const next = run(champion, [...steps, slot]).spans.at(-1)!;
    assert.ok(next.start > end.at, champion);
    near(end.wait[slot], next.start - end.at);
  }
});

test('Bard Swiftmarch: fresh chimes boost the first Q or Meep only', () => {
  for (const [step, slot] of [['Q','Q'],['AA','P']]) {
    const raw = (recent: number) => bard([step,step], 30, recent).damages.filter(d => d.slot === slot).map(d => d.raw);
    const base = raw(0), fast = raw(5);
    assert.ok(fast[0] > base[0]);
    near(fast[1], base[1]);
  }
});

test('Bard capacity, sequential Meep recharge, damage checkpoints and splash', () => {
  for (const [chimes, capacity] of [[0,1],[9,1],[10,2],[30,3],[50,4],[65,5],[80,6],[90,7],[95,8],[100,9]]) {
    const r = bard(['AA'], chimes);
    assert.equal(r.counters.Meeps[0].v, capacity);
    assert.equal(r.counters.Meeps.at(-1)?.v, capacity - 1);
  }
  assert.equal(bard(['AA','AA'], 0).damages.filter(d => d.slot === 'P').length, 1);
  const r = bard(['AA','AA',{ wait: 12 }], 40);
  assert.deepEqual(r.counters.Meeps.map(p => p.v), [3,2,1,2,3]);
  near(r.counters.Meeps[3].t - r.counters.Meeps[1].t, 6);
  const splash = (n: number) => bard([{ do: 'AA', targets: 3 }], n).damages.filter(d => d.slot === 'P');
  assert.equal(splash(14).length, 1);
  assert.equal(splash(15).length, 3);
  near(splash(15)[0].raw - splash(14)[0].raw, 6);
});

test('Bard Q can stun on terrain or hit two, shrines recharge and R waits for stasis', () => {
  const q = run('Bard', [{do:'Q',stun:true,targets:3}]);
  assert.equal(q.damages.length, 2);
  const w = bard(['W','W','W']);
  near(w.spans[2].start, 18.25);
  assert.equal(w.counters['W charges'].at(-1)?.v, 0);
  const r = bard(['R','Q']);
  assert.ok(r.spans[1].start >= 3);
});

const azir = (steps: Steps, items: number[] = []) => run('Azir', steps, {
  level: pbe.Azir.level, ranks: { Q:1, W:3, E:1, R:1 }, runes: [5008,5008], items,
});
test('Azir PBE: normal AA and all eleven soldier measurements at level six', () => {
  assert.ok(pbe.Azir.normalAD.includes(Math.floor(azir(['AA']).damages[0].raw)));
  for (const {items,damage} of pbe.Azir.soldiers) {
    if (items.length) {
      const aa = azir(items[0] === 3100 ? ['R','AA'] : ['AA'], items);
      assert.equal(Math.floor(aa.damages.find(d => d.key === 'item:' + items[0])!.raw), items[0] === 3100 ? pbe.Azir.lich : pbe.Azir.nashor);
    }
    damage.forEach((value,i) => {
      const steps: Steps = ['W'];
      if (i >= 1) steps.push('W');
      if (i >= 2) steps.push('E','W');
      if (i >= 3) steps.push('W');
      const r = azir([...steps,'AA'], items);
      assert.deepEqual(r.warnings, []);
      const attack = r.damages.filter(d => d.activation === steps.length);
      assert.equal(attack.length, items.length + 1);
      assert.equal(Math.floor(attack.reduce((v,d) => v + d.raw,0)), value);
      assert.equal(r.counters.Soldiers.at(-1)?.v, i+1);
    });
  }
});

test('Azir W preserves attack timer, soldiers expire and Q only hits once', () => {
  near(azir(['AA','AA']).spans[1].start, azir(['AA','W','AA']).spans[2].start);
  assert.equal(azir(['W','W','Q']).damages.filter(d => d.slot === 'Q').length, 1);
  assert.equal(azir(['W',{ wait: 10.1 },'AA']).damages[0].type, 'physical');
  assert.match(azir(['Q','E']).warnings.join(), /Soldier/);
  const haste = azir(['W','W','W'],[3158]);
  near(haste.spans[2].start,9 * 100 / (100 + haste.stats.basicAbilityHaste));
});

test('Bard Meep counts as a separate Electrocute instance', () => {
  const r = run('Bard',['Q','AA'],{runes:[8112]});
  assert.equal(r.damages.filter(d => d.key === 'rune:8112').length,1);
});

test('Azir E shield in both modes, charge and damage only on collision', () => {
  const hit = azir(['W','E']), miss = azir(['W',{do:'E',hit:false}]);
  assert.equal(hit.damages.length,1);
  assert.equal(miss.damages.length,0);
  assert.equal(hit.counters['W charges'].at(-1)?.v,2);
  assert.equal(miss.counters['W charges'].at(-1)?.v,1);
  assert.equal(hit.shields.length,1);
  assert.equal(miss.shields.length,1);
});

const gp = (steps: Steps, opts: Partial<Scenario> = {}) => run('Gangplank',steps,{ runes: [5008,5008], ...opts });
test('Gangplank PBE: three linked kegs hit once for 294 and each explosion resets P', () => {
  const r = gp(['E','E','E','Q']);
  assert.equal(r.damages.length,pbe.Gangplank.hits);
  assert.equal(Math.floor(r.damages[0].raw),pbe.Gangplank.damage);
  assert.equal(r.counters.Kegs.at(-1)?.v,0);
  const multi = gp(['E','E','Q','AA','AA']);
  assert.equal(multi.damages.filter(d => d.slot === 'P').length,20);
  assert.equal(multi.damages.filter(d => d.slot === 'E').length,1);
});

test('Independent kegs detonate separately, direct Q leaves the keg and passive intact', () => {
  const r = gp(['E',{do:'E',link:false},'Q','AA']);
  assert.deepEqual(r.damages.map(d => d.slot),['E','E']);
  const direct = gp(['E',{do:'Q',aim:'champion'},{do:'AA',aim:'champion'}]);
  assert.equal(direct.counters.Kegs.at(-1)?.v,1);
  assert.equal(direct.damages.filter(d => d.slot === 'P').length,10);
  assert.equal(direct.damages[0].slot,'Q');
});

test('Keg chain reaches a distant enemy after propagation, and stock recharges sequentially', () => {
  const chain = gp(['E','E','Q'], {distance: 900});
  assert.equal(chain.damages.length,1);
  near(chain.damages[0].t,2.25 + 0.33);
  const stock = gp(['E','E','E','E','E']);
  near(stock.spans[3].start,16);
  near(stock.spans[4].start,32);
  const expired = gp(['E',{wait:26},'Q']);
  assert.equal(expired.damages[0].slot,'Q');
});

test('Spellblade stored by nonlethal keg hit is applied once, with no Recurve damage', () => {
  const items = [3057,1043];
  const stored = gp(['E',{do:'AA',aim:'prime'},'Q'], { items });
  const clean = gp(['E','Q'], { items });
  assert.equal(stored.damages.length,1);
  assert.match(stored.damages[0].label,/Spellblade/);
  near(stored.damages[0].raw,clean.damages[0].raw);
  assert.ok(stored.damages[0].t < clean.damages[0].t);
  const direct = gp(['Q'], { items });
  assert.ok(direct.damages.some(d => d.key === 'item:1043'));
  const lich = gp(['E','E','Q'], { items: [3100] });
  assert.equal(lich.damages.length,1);
  assert.equal(lich.damages[0].type,'physical');
  assert.match(lich.damages[0].label,/Spellblade/);
});

test('Keg crit only multiplies the attack, ignores 40% armor, and decays faster at 7 and 13', () => {
  const normal = gp(['E','Q'], { items:[3057] });
  const crit = gp(['E','Q'], { items:[3057],crit:'always',target:{hp:30000,armor:100} });
  near(crit.damages[0].raw - normal.damages[0].raw, gp(['Q']).damages[0].raw);
  near(crit.damages[0].final,crit.damages[0].raw / 1.6);
  for (const [level, delay] of [[6,4],[7,2],[13,1]]) {
    const r = gp(['E','Q'],{level,ranks:{Q:1,W:1,E:1,R:1}});
    near(r.damages[0].t,0.25 + delay);
  }
});

test('All three R upgrades can be active together', () => {
  assert.equal(gp(['R']).damages.length,12);
  const r = gp(['R'], { state:{'champion:Gangplank':{daughter:true,fire:true,morale:true}} });
  assert.equal(r.damages.filter(d => d.type === 'magic').length,18);
  assert.equal(r.damages.filter(d => d.type === 'true').length,1);
  assert.ok(r.statSamples.some(p => p.stats.moveSpeed > r.statSamples[0].stats.moveSpeed));
});

test('Azir: soldier stabs give no life steal, a normal attack does', async () => {
  const { Sim } = await import('../src/combat/sim.ts');
  const { installProcs } = await import('../src/combat/procs.ts');
  const steal = (steps: string[]) => {
    const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Azir'), level: 13, ranks: { Q: 5, W: 5, E: 1, R: 2 }, items: [3072] },
      KITS.Azir, [{ hp: 30000, champion: true }], { crit: 'never', movement: 'stand', distance: 400 });
    installProcs(s);
    s.deadline = 6; s.kit.start?.(s);
    for (const slot of steps) { s.currentAction = slot; s.kit.actions[slot](s, { do: slot }); s.runUntil(s.busyUntil); }
    s.runUntil(6); s.finish();
    return s.heals.filter(h => h.kind === 'lifeSteal').length;
  };
  assert.equal(steal(['W', 'AA', 'AA']), 0);
  assert.ok(steal(['AA']) > 0);
});

test('Azir: a cooldown refund shortens the W recharge, never the empty-charge lock', async () => {
  const { Sim } = await import('../src/combat/sim.ts');
  const s = new Sim(deps.data, deps.cards, { champion: loadChampion('Azir'), level: 13, ranks: { Q: 5, W: 5, E: 1, R: 2 } },
    KITS.Azir, [{ hp: 30000, champion: true }], { movement: 'stand', distance: 400 });
  s.deadline = 20; s.kit.start?.(s);
  for (const slot of ['W', 'W']) { s.currentAction = slot; s.kit.actions[slot](s, { do: slot }); s.runUntil(s.busyUntil); }
  s.runUntil(2);
  const left = s.cooldownUntil.W - s.now;
  assert.ok(left > 3, 'waiting for a charge');
  s.reduceCooldown('W', 0.2);
  near(s.cooldownUntil.W - s.now, left * 0.8);
  const ready = s.cooldownUntil.W;
  s.currentAction = 'W'; KITS.Azir.actions.W(s, { do: 'W' });
  near(s.busyUntil, ready + 0.25);
});
