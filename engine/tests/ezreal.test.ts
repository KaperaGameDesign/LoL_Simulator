import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBurstPresets, loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { installProcs } from '../src/combat/procs.ts';
import { runScenario } from '../src/combat/scenario.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { runSustained } from '../src/combat/modes.ts';

const data = loadGameData(), cards = loadEffectCards(), champion = loadChampion('Ezreal');
const deps = { data, cards, kits: KITS, loadChampion, loadBurst: loadBurstPresets };
const ranks = { Q: 5, W: 5, E: 5, R: 3 };
const passive = 'champion:Ezreal';
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5, `${a} vs ${b}`);
const dummy = { hp: 100000 };
function make(distance = 550, items: number[] = [], runes: number[] = [], stacks = 0, count = 1) {
  const sim = new Sim(data, cards, { champion, level: 18, ranks, items, runes, summoners: [4],
    state: { [passive]: { stacks } } }, KITS.Ezreal, Array(count).fill(dummy), { distance, movement: 'stand', crit: 'never' });
  installProcs(sim);
  return sim;
}
function play(s: Sim, ...steps: (Action | string)[]) {
  runTimeline(s, steps.map(a => typeof a === 'string' ? { do: a } : a));
  return s;
}
const pops = (s: Sim) => s.damages.filter(d => d.slot === 'W' && d.raw > 0);

test('Ezreal P: R stacks per enemy up to five. A fresh hit refreshes all stacks, then all expire together', () => {
  const s = make(400, [], [], 2, 5);
  const base = make().stat('attackSpeed');
  near(s.stat('attackSpeed') - base, 0.2 * champion.stats.attackSpeed.ratio);
  s.kit.start!(s);
  s.kit.actions.R(s, { do: 'R', targets: 5 });
  s.runUntil(1.3);
  assert.equal(s.damages.length, 5);
  assert.equal(s.state[passive].stacks, 5);
  near(s.stat('attackSpeed') - base, 0.5 * champion.stats.attackSpeed.ratio);
  s.runUntil(6);
  s.kit.actions.Q(s, { do: 'Q' });
  s.runUntil(12.44);
  assert.equal(s.state[passive].stacks, 5);
  s.runUntil(12.46);
  assert.equal(s.state[passive].stacks, 0);
  near(s.stat('attackSpeed'), base);
});

test('Ezreal: mixed build uses PBE ratios and level 18 base versus bonus AD', () => {
  const s = play(make(550, [1038, 1058]), 'W', 'Q', 'E', 'R');
  const ad = s.stat('ad'), bonus = ad - make().stat('ad'), ap = s.stat('ap');
  const raw = (slot: string) => s.damages.find(d => d.slot === slot && d.raw > 0)!.raw;
  near(raw('Q'), 120 + 1.3 * ad + 0.4 * ap);
  near(raw('W'), 300 + 1.15 * bonus + ap);
  near(raw('E'), 280 + 0.6 * bonus + 0.75 * ap);
  near(raw('R'), 850 + 1.1 * bonus + 1.2 * ap);
});

test('Ezreal Q: subtract 1.5 s after haste on impact, including Q itself, without reviving expired cooldowns', () => {
  const s = make(1000, [3158]);
  Object.assign(s.cooldownUntil, { W: 1, E: 10, R: 60, unrelated: 5 });
  s.kit.actions.Q(s, { do: 'Q' });
  s.runUntil(0.74);
  const ready = 0.25 + 4.5 / (1 + s.haste('Q') / 100);
  near(s.cooldownUntil.Q, ready);
  near(s.cooldownUntil.W, 1);
  s.runUntil(0.76);
  near(s.cooldownUntil.Q, ready - 1.5);
  assert.deepEqual([s.cooldownUntil.W, s.cooldownUntil.E, s.cooldownUntil.R, s.cooldownUntil.unrelated], [0.75, 8.5, 58.5, 5]);
  const repeated = play(make(), 'Q', 'Q');
  near(repeated.spans[1].start, 3.25);
});

test('Ezreal: misses spend mana, arm Spellblade and start CD without any hit, mark or passive', () => {
  for (const slot of 'QWR') {
    const s = play(make(1200, [3057]), { do: slot, miss: true });
    near(s.manaSpent, s.manaCost(slot));
    near(s.cooldownUntil[slot], s.cooldownOf(slot) + (slot === 'R' ? 1 : 0.25));
    assert.ok(s.log.some(l => l.source === 'item:3057'));
    assert.equal(s.damages.length, 0);
    assert.equal(s.state[passive].stacks, 0);
  }
  for (const slot of 'QW') {
    const s = play(make(1201), slot);
    assert.equal(s.manaSpent, 0);
    assert.match(s.warnings.join(' '), /out of range/);
  }
});

test('Ezreal Q: one Spellblade, one ability Shock, life steal on Q, spell procs, PTA and Conqueror', () => {
  const s = play(make(550, [3057, 3042, 1053, 6655], [8010]), 'Q');
  const q = s.damages.find(d => d.slot === 'Q')!;
  assert.deepEqual(q.tags, ['ActiveSpell', 'BasicAttack']);
  assert.equal(s.damages.filter(d => d.key === 'item:3057').length, 1);
  const shock = s.damages.filter(d => d.key === 'item:3042');
  assert.equal(shock.length, 1);
  assert.match(shock[0].label, /ability/);
  assert.ok(s.damages.some(d => d.key === 'item:6655'));
  near(s.heals.find(h => h.kind === 'lifeSteal')!.final, q.final * s.stat('lifeSteal'));
  assert.equal(s.log.filter(e => e.kind === 'stack' && e.source === 'rune:8010').length, 1);
  const pta = play(make(550, [], [8005]), 'AA', 'Q', 'AA');
  assert.equal(pta.damages.filter(d => d.key === 'rune:8005').length, 1);
});

test('Ezreal Q: Runaan applies on-hit to the other target without granting extra Conqueror stacks', () => {
  const s = play(make(500, [3085, 1043], [8010], 0, 2), 'Q');
  assert.deepEqual(s.damages.filter(d => d.key === 'item:1043').map(d => d.target), [0, 1]);
  assert.equal(s.log.filter(e => e.kind === 'stack' && e.source === 'rune:8010').length, 1);
  assert.equal(s.log.filter(e => e.kind === 'stack' && e.source === passive).length, 1);
});

test('Ezreal W and Q count as separate spells for Muramana and Electrocute. No extra hit for attachment', () => {
  const s = play(make(500, [3042], [8112]), 'W', 'Q', 'AA');
  assert.deepEqual(s.damages.filter(d => d.key === 'item:3042').map(d => d.activation), [1, 0, 2]);
  const lightning = s.damages.filter(d => d.key === 'rune:8112');
  assert.equal(lightning.length, 1);
  assert.equal(lightning[0].activation, 2);
});

test('Ezreal Q: Navori reduces remaining basic cooldowns before the flat refund, never R', () => {
  const s = make(500, [6675]);
  Object.assign(s.cooldownUntil, { W: 5, R: 10 });
  play(s, 'Q');
  const t = 0.5;
  near(s.cooldownUntil.W, t + (5 - t) * (1 - data.items[6675].dataValues.CDRAmount) - 1.5);
  near(s.cooldownUntil.R, 8.5);
});

test('Ezreal W: attachment is zero proc damage, does not fire Luden or Muramana, can proc Elixir', () => {
  const s = play(make(550, [6655, 3042, 2139]), 'W');
  assert.deepEqual(s.damages.map(d => [d.key, d.raw]), [['champion:Ezreal:W', 0], ['item:2139', 25]]);
  near(s.combatStart!, 0.25 + 550 / 1700);
  assert.equal(s.log.filter(l => l.kind === 'stack' && l.source === passive).length, 1);
});

test('Ezreal W: AA, Q, E and R consume one mark. Ability returns cost plus 60, AA returns nothing', () => {
  for (const trigger of ['AA', 'Q', 'E', 'R']) {
    const s = make();
    s.mana = 300;
    play(s, 'W', { wait: 0.6 }, trigger, 'AA');
    const [pop] = pops(s);
    assert.equal(pops(s).length, 1);
    assert.equal(pop.activation, 0);
    assert.equal(pop.instance, s.damages[0].instance);
    assert.notEqual(pop.instance, s.damages.find(d => d.activation === 2)!.instance);
    near(s.manaAtEnd!, 300 - 50 + (trigger === 'AA' ? 0 : 60) + s.damages.at(-1)!.t * s.stat('manaRegen'));
    near(s.buffs.find(b => b.source === 'W')!.end!, pop.t);
  }
  const capped = play(make(), 'W', 'Q');
  near(capped.manaAtEnd!, capped.startMana);
});

test('Ezreal W: a shorter blink can detonate the mark, expired marks and unrelated damage cannot', () => {
  assert.equal(pops(play(make(), 'W', { do: 'E', blink: 200 })).length, 1);
  assert.equal(pops(play(make(), 'W', { wait: 4 }, 'Q')).length, 0);
  assert.equal(pops(play(make(), 'W', { wait: 3.6 }, 'Q')).length, 1);
  const s = make();
  s.kit.actions.W(s, { do: 'W' });
  s.runUntil(1);
  s.damage({ key: 'item:test', label: 'item', type: 'magic', raw: 50 });
  assert.equal(pops(s).length, 0);
  s.kit.actions.AA(s, { do: 'AA' });
  s.runUntil(2);
  assert.equal(pops(s).length, 1);
});

test('Ezreal W: missed or differently targeted orbs do not delay E or grant it mark priority', () => {
  for (const w of [{ do: 'W', miss: true }, { do: 'W', targetIndex: 2 }]) {
    const s = play(make(1200, [], [], 0, 2), w, 'E');
    const bolt = s.damages.find(d => d.slot === 'E')!;
    near(bolt.t, 0.5 + (1200 - 475) / 2000);
    assert.equal(bolt.target, 0);
    assert.equal(pops(s).length, 0);
  }
});

test('Ezreal E: blink first, check bolt range at landing, trigger Sudden Impact, count movement in either direction', () => {
  const s = play(make(1225, [], [8143]), 'E');
  near(s.distance, 750);
  near(s.damages[0].t, 0.25 + 750 / 2000);
  assert.ok(s.damages.some(d => d.key === 'rune:8143'));
  const far = play(make(1226), 'E');
  near(far.distance, 751);
  assert.equal(far.damages.length, 0);
  assert.equal(far.manaSpent, 70);
  assert.equal(far.state[passive].stacks, 0);
  const away = play(make(500, [3094]), 'AA', { do: 'E', away: true });
  near(away.distance, 975);
  assert.equal(away.charge.stacks, 19);
  near(away.charge.remainder, 19);
  assert.equal(away.damages.some(d => d.slot === 'E'), false);
});

test('Ezreal E: marked second target wins. AA and Q on primary leave that mark alone', () => {
  const r = runScenario({ name: 'mark', champion: 'Ezreal', level: 18, ranks, target: dummy, primaryOnly: true,
    timeline: [{ do: 'W', targetIndex: 2 }, { do: 'AA' }, { do: 'Q' }, { do: 'E' }] }, deps);
  assert.equal(r.targets.length, 2);
  assert.ok(r.targets[1].damage > 0);
  const hits = r.log.flatMap(l => l.damage ? [l.damage] : []);
  assert.deepEqual(hits.map(d => d.target), [1, 0, 0, 1, 1]);
  assert.match(hits.at(-1)!.label, /via E/);
  near(r.totalDamage, r.targets[0].damage);
});

test('Ezreal R: cast origin before Flash, full damage through champions, reduced on minions only', () => {
  const s = new Sim(data, cards, { champion, level: 18, ranks, summoners: [4] }, KITS.Ezreal,
    [dummy, { ...dummy, champion: false }, dummy, { ...dummy, epic: true }], { movement: 'stand', distance: 1400 });
  installProcs(s);
  play(s, { do: 'R', targets: 4 }, { do: 'active', summoner: 4, concurrent: true });
  near(s.distance, 1000);
  assert.deepEqual(s.damages.map(d => d.raw), [850, 300, 850, 850]);
  assert.ok(s.damages.every(d => d.t === 1.7 && d.launchDistance === 1400));
});

test('Ezreal sustained: reconsider priority when Q refunds a spell before the next AA', () => {
  const s = make(550);
  s.nextAttackAt = 1;
  s.cooldownUntil.W = 1.75;
  runSustained(s, ['W', 'Q', 'AA'], 1.2);
  assert.deepEqual(s.spans.map(a => a.row), ['Q', 'W', 'AA']);
  near(s.spans[1].start, 0.525);
});
