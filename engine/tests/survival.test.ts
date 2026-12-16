// The champion's own HP: damage it takes, shields, overheal, Grievous Wounds, the ally, and the survivability search.
// These tests check the rules (what blocks what, what counts), not item numbers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { GRIEVOUS, Sim, emptyKit, resistMultiplier, runTimeline, type Action, type Incoming } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario } from '../src/combat/scenario.ts';
import { delayedLeft, survival } from '../src/combat/survival.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const deps = { data, cards, kits: KITS, loadChampion };
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const jinx = loadChampion('Jinx');

function sim(items: number[], timeline: Action[], opts: { incoming?: Incoming; grievous?: boolean; allyGrievous?: boolean; runes?: number[] } = {}) {
  const s = new Sim(data, cards, { champion: jinx, level: 13, items, runes: opts.runes }, emptyKit('Jinx'), { hp: 3000 }, opts);
  installProcs(s);
  runTimeline(s, timeline);
  s.finish();
  return s;
}

test('no physical DPS threshold before first hit, magic and true damage still count', () => {
  const sc = { name: 'quick', champion: 'Jinx', level: 13, timeline: [{ wait: 0.4 }] };
  const base = runScenario(sc, deps);
  const [phys, magic, pure] = survival(sc, deps, base, { attackSpeed: 1 }).rows;
  assert.ok(phys.noHits && !phys.capped);
  assert.equal(phys.max, null);
  assert.equal(phys.survived, null);
  assert.ok(magic.max! > 0 && pure.max! > 0);
  assert.ok(survival(sc, deps, base, { attackSpeed: 0 }).rows[0].max! > 0);
});

test('baseline and full physical DPS estimates both use discrete hits at fractional durations', () => {
  const sc = { name: 'one hit', champion: 'Jinx', level: 13, timeline: [{ wait: 1.4 }] };
  const base = runScenario(sc, deps);
  const [phys] = survival(sc, deps, base, { attackSpeed: 1 }).rows;
  assert.equal(phys.struck, 1);
  near(phys.bare, (base.statSamples[0].stats.hp - 1) / resistMultiplier(base.statSamples[0].stats.armor), 'one hit');
  assert.ok(Math.abs(phys.max! / phys.bare - 1) < 0.01);
});

test('damage taken: a constant stream, reduced by armor (physical) or MR (magic), true damage as it is', () => {
  for (const type of ['physical', 'magic', 'true'] as const) {
    const s = sim([], [{ wait: 10 }], { incoming: { type, dps: 100, until: 10 } });
    const m = type === 'true' ? 1 : resistMultiplier(type === 'physical' ? s.stat('armor') : s.stat('mr'));
    near(s.damageTaken, 1000 * m, `${type}: 10 s of 100 DPS`, 1e-6);
  }
});

test('heals stop at max HP (overheal); Grievous Wounds take 40% off, shields keep their value', () => {
  const full = sim([], [{ wait: 3 }]);
  full.heal('rune:8437', 'test heal', 100);
  assert.equal(full.heals.at(-1)!.effective, 0, 'at full HP a heal restores nothing');
  const hurt = sim([], [{ wait: 4 }], { incoming: { type: 'true', dps: 100, until: 4 }, grievous: true });
  hurt.heal('rune:8437', 'test heal', 100);
  const h = hurt.heals.at(-1)!;
  near(h.final, 100 * (1 - GRIEVOUS), 'Grievous Wounds');
  assert.ok(h.parts.some((p) => p.key === 'grievous' && p.value < 0), 'Grievous Wounds is a negative part');
  hurt.shield('item:3053', 'test shield', 100);
  near(hurt.shieldTotal(), 100, 'shields are not cut');
});

test('Lifeline: the shield protects the hit that would take HP below 30%, then goes on cooldown', () => {
  const s = sim([3053], [{ wait: 12 }], { incoming: { type: 'true', dps: 220, until: 12 } });
  const ll = s.shields.filter((x) => x.key === 'item:3053');
  assert.equal(ll.length, 1, 'one shield (90 s cooldown)');
  const at = s.hpSamples.find((x) => x.t >= ll[0].t - 1e-9)!;
  assert.ok(at.hp >= 0.3 * at.max, 'the triggering hit can be fully absorbed');
  assert.ok(ll[0].absorbed > 0, 'it blocks damage');
});

test('A66: Lifeline can save an otherwise lethal hit, including bonus HP and magic-only shields', () => {
  for (const id of [3053, 3040, 6673, 3155, 3156, 2525]) {
    const s = sim([id], []);
    const magic = id === 3155 || id === 3156;
    const raw = (s.hp + 1) / (magic ? resistMultiplier(s.stat('mr')) : 1);
    s.takeDamage(magic ? 'magic' : 'true', raw);
    assert.ok(s.hp > 0 && s.diedAt === null, String(id));
    if (id !== 2525) assert.ok(s.shields.some(x => x.key === `item:${id}` && x.absorbed > 0));
    s.takeDamage('true', 1e5);
    assert.notEqual(s.diedAt, null);
  }
});

test('A66: existing protection and the exact threshold do not spend Lifeline early', () => {
  const s = sim([6673], []);
  const max = s.hp;
  s.shield('test', 'existing', 150);
  s.takeDamage('true', max * 0.7 + 150);
  assert.equal(s.shields.length, 1);
  s.takeDamage('true', 20);
  assert.equal(s.shields[1].absorbed, 20);
  near(s.hp, max * 0.3, 'HP preserved');
});

test('A67: eligible shields expire soonest first except Adaptive Defenses and Black Shield', () => {
  for (const key of ['item:3156', 'champion:Camille:P', 'champion:Morgana:E']) {
    const s = sim([], []);
    s.shield(key, 'magic', 100, { against: 'magic', duration: 4 });
    s.shield('test', 'normal', 100, { duration: 2 });
    s.takeDamage('magic', 80 / resistMultiplier(s.stat('mr')));
    near(s.shields[0].absorbed, key === 'item:3156' ? 0 : 80, key);
    s.takeDamage('true', 100);
    near(s.shields[1].absorbed, 100, 'magic-only protection cannot absorb true damage');
  }
});

test('Maw blocks only magic damage; Spirit Visage makes heals and shields on you stronger', () => {
  const phys = sim([3156], [{ wait: 10 }], { incoming: { type: 'physical', dps: 250, until: 10 } });
  const magic = sim([3156], [{ wait: 10 }], { incoming: { type: 'magic', dps: 250, until: 10 } });
  assert.ok(phys.shields.every((x) => x.absorbed === 0), 'no physical damage blocked');
  assert.ok(magic.shields.some((x) => x.key === 'item:3156' && x.absorbed > 0), 'magic damage blocked');
  const sv = sim([3065], [{ wait: 1 }]);
  sv.shield('item:3053', 'test shield', 100);
  near(sv.shields.at(-1)!.amount, 100 * (1 + data.items['3065'].dataValues.ShieldIncrease), 'shield +25%');
});

test('ally: Locket shields you and the ally, Mikael\'s heals only the ally, heal and shield power counts on both', () => {
  const r = runScenario({ name: 'a', champion: 'Jinx', level: 13, items: [3190, 3222], timeline: [{ do: 'active', item: 3190 }, { do: 'active', item: 3222 }], target: { hp: 3000 } } as any, deps);
  assert.ok(r.ally.shield > 0 && r.self.shieldsGiven > 0, 'Locket: both');
  near(r.ally.shield, r.self.shieldsGiven, 'the same shield on both');
  assert.ok(r.ally.heal > 0 && !r.heals.some((h) => h.key === 'item:3222'), 'Mikael\'s: the ally only');
  near(r.self.multipliers.allyHeal, 1 + data.items['3222'].stats.healShieldPower, 'ally heals × (1 + heal and shield power)');
});

test('a survival window between two microseconds ends (the target\'s damage stream lands on the 1 µs grid)', () => {
  const s = sim([], [{ wait: 0.2 }], { incoming: { type: 'physical', dps: 100, until: 0.14676830118474912 } });
  near(s.damageTaken, 100 * 0.146768 * resistMultiplier(s.stat('armor')), 'damage up to the rounded end', 1e-3);
});

test('safety net: an event that keeps scheduling itself at the same moment stops the run with an error', () => {
  const s = new Sim(data, cards, { champion: jinx, level: 13 }, emptyKit('Jinx'), { hp: 3000 });
  const again = () => s.at(s.now, again);
  s.at(0.5, again);
  assert.throws(() => s.runUntil(1), /simulation stuck at 0\.500000 s/);
});

test('Axiom Arcanist: an ultimate\'s heal on an ally and its shield are stronger, a self-heal and other slots are not', () => {
  const run = (runes: number[]) => {
    const sim = new Sim(data, cards, { champion: jinx, level: 13, runes }, emptyKit('Jinx'), { hp: 3000 });
    installProcs(sim);
    sim.heal('champion:Jinx:R', 'R heal', 100, true);
    sim.heal('champion:Jinx:R', 'R self-heal', 100);
    sim.heal('champion:Jinx:Q', 'Q heal', 100, true);
    sim.shield('champion:Jinx:R', 'R shield', 100);
    return sim;
  };
  const amp = data.runes.perks['8224'].dataValues.DamageAmp as number;
  const [a, b] = [run([]), run([8224])];
  const parts = (s: Sim, label: string) => [...s.heals, ...s.shields].filter((h: any) => h.label === label).flatMap((h: any) => h.parts);
  const sum = (s: Sim, label: string) => parts(s, label).reduce((t: number, p: any) => t + p.value, 0);
  near(sum(b, 'R heal') - sum(a, 'R heal'), 100 * amp, 'ally heal + 12%');
  near(sum(b, 'R shield') - sum(a, 'R shield'), 100 * amp, 'shield + 12%');
  near(sum(b, 'R self-heal'), sum(a, 'R self-heal'), 'self-heal unchanged');
  near(sum(b, 'Q heal'), sum(a, 'Q heal'), 'not the ultimate');
});

test('survivability: eHP and the HP-only limit from the stats; the search finds the DPS the champion just survives', () => {
  const sc = { name: 's', champion: 'Jinx', level: 13, items: [3153, 3072], priority: ['AA'], seconds: 8, target: { hp: 3000 } } as any;
  const base = runScenario(sc, deps);
  const s = survival(sc, deps, base);
  const hp = base.statSamples[0].stats.hp;
  const phys = s.rows.find((r) => r.type === 'physical')!;
  assert.ok(phys.max !== null);
  near(phys.ehpStart, hp / resistMultiplier(base.statSamples[0].stats.armor), 'eHP = HP / damage multiplier', 1e-6);
  near(phys.bare, (hp - 1) / (s.window * resistMultiplier(base.statSamples[0].stats.armor)), 'HP only: (HP − 1) / (window × multiplier)', 1e-6);
  assert.ok(phys.max > phys.bare, 'life steal raises it');
  assert.ok(phys.run.self.diedAt === null && phys.run.self.minHp >= 1 - 1e-6, 'the run at the limit survives');
  const over = runScenario({ ...sc, incoming: { type: 'physical', dps: phys.max * 1.01, until: s.window } }, deps);
  assert.notEqual(over.self.diedAt, null, '1% more DPS kills');
});

test('Ignore Pain: damage taken evenly leaves 2 s of it stored after 3 s (a third a second), less in a shorter fight', () => {
  near(delayedLeft(0.5), 0.5, 'within the first second all of it');
  near(delayedLeft(1.5), 1 + 0.5 * (2 / 3), 'one and a half seconds');
  near(delayedLeft(10), 2, 'from 3 s on');
  const sc = { name: 'dd', champion: 'Jinx', level: 13, items: [6333], target: { hp: 3000 }, timeline: [{ do: 'AA' }, { wait: 4 }] } as any;
  const sv = survival(sc, deps, runScenario(sc, deps));
  const phys = sv.rows.find((r) => r.type === 'physical')!;
  assert.ok(phys.max !== null);
  near(phys.delayed, 0.1 * phys.max * (phys.run.self.damageTaken / (phys.max * sv.window)) * 2, 'ranged 10% of the damage after armor, 2 s of it', 1);
  assert.equal(sv.rows.find((r) => r.type === 'true')!.delayed, 0, 'true damage is not delayed');
});

test('damage profile: damage by type adds up to the total', () => {
  const r = runScenario({ name: 'p', champion: 'Jinx', level: 13, items: [3115], target: { hp: 3000 }, timeline: [{ do: 'AA' }, { do: 'AA' }] } as any, deps);
  near(r.byType.physical + r.byType.magic + r.byType.true, r.totalDamage, 'sum', 1e-6);
  assert.ok(r.byType.physical > 0 && r.byType.magic > 0, 'Nashor\'s Tooth: physical attacks, magic on-hit');
});

test('the target\'s attacks: evenly spread from half an interval, crits at 175% on average, the same DPS as a stream', () => {
  const s = sim([], [{ wait: 10 }], { incoming: { type: 'physical', dps: 100, until: 10, attacks: { attackSpeed: 1, critChance: 0.5 } } });
  assert.equal(s.struck, 10, 'at 0.5, 1.5 … 9.5 s');
  near(s.damageTaken, 1000 * resistMultiplier(s.stat('armor')), '10 attacks of 100 DPS in all', 1e-6);
});

test('Frozen Heart: the target attacks 20% slower; Randuin\'s Omen: its crits deal 30% less; Thornmail: magic damage back per attack', () => {
  const opts = { incoming: { type: 'physical' as const, dps: 100, until: 10, attacks: { attackSpeed: 1, critChance: 1 } } };
  const fh = sim([3110], [{ wait: 10 }], opts);
  assert.equal(fh.struck, 8, 'every 1.25 s');
  const r = sim([3143], [{ wait: 10 }], opts);
  near(r.damageTaken, 1000 * 0.7 * resistMultiplier(r.stat('armor')), 'every attack crits for 70%', 1e-6);
  const t = sim([3075], [{ wait: 10 }], opts);
  const thorns = t.damages.filter((d) => d.key === 'item:3075');
  assert.equal(thorns.length, 10, 'one per attack');
  near(thorns[0].raw, 20 + 0.1 * (t.sheet.bonus.armor ?? 0), '20 + 10% bonus armor');
  assert.ok(thorns.every((d) => d.type === 'magic' && d.tags.includes('Reactive')));
});

test('Knight\'s Vow on you: an ally takes 14% of physical and magic damage before resistances, none of true damage', () => {
  const kv = sim([], [{ wait: 10 }], { incoming: { type: 'magic', dps: 100, until: 10, redirect: 0.14 } });
  near(kv.redirected, 140, '14% of 1000');
  near(kv.damageTaken, 860 * resistMultiplier(kv.stat('mr')), 'the rest');
  assert.equal(sim([], [{ wait: 10 }], { incoming: { type: 'true', dps: 100, until: 10, redirect: 0.14 } }).redirected, 0);
});

test('Protoplasm Harness: below 30% HP, max HP for 5 s and a heal over it; Rod of Ages: mana from damage taken before resistances', () => {
  const s = sim([2525], [{ wait: 10 }], { incoming: { type: 'true', dps: 250, until: 10 } });
  const proc = s.log.find((e) => e.kind === 'proc' && e.text.endsWith('Lifeline'))!;
  const heals = s.heals.filter((h) => h.key === 'item:2525');
  assert.equal(heals.length, 19, 'A79 visible heals');
  heals.forEach((h, i) => near(h.t - proc.t, (i + 1) / 4, 'estimated quarter-second ticks'));
  const mana = (items: number[]) => {
    const r = new Sim(data, cards, { champion: jinx, level: 13, items }, emptyKit('Jinx'), { hp: 3000 }, { incoming: { type: 'physical', dps: 100, until: 2 } });
    installProcs(r);
    r.mana = 0;
    runTimeline(r, [{ wait: 2 }]);
    r.finish();
    return r.mana;
  };
  near(mana([6657]) - mana([]), 0.1 * 200, '10% of 200 damage before armor', 0.5);
});

test('A84: Blessed covers the first hit, does not refresh, and true damage bypasses reduction', () => {
  const s = sim([3869], [{ wait: 3 }], { incoming: { type: 'magic', dps: 100, until: 3 } });
  const blessed = s.buffs.find((b) => b.source === 'item:3869')!;
  near(blessed.end! - blessed.start, 2, '2 s');
  const tick = 25 * resistMultiplier(s.stat('mr'));
  near(s.hurts[0].amount, tick * 0.75, 'first hit');
  near(s.hurts.at(-1)!.amount, tick, 'expired despite subsequent hits');
  const pure = sim([3869], [{ wait: 3 }], { incoming: { type: 'true', dps: 100, until: 3 } });
  near(pure.damageTaken, 300, 'true damage');
});

test('Plated Steelcaps, Warden\'s Mail: attacks lowered after resistances (10%; 15 flat, at most 20% of the attack); Bramble Vest: 10 per attack', () => {
  const opts = (items: number[]) => sim(items, [{ wait: 10 }], { incoming: { type: 'physical', dps: 100, until: 10, attacks: { attackSpeed: 1, critChance: 0 } } });
  const per = (s: Sim) => 100 * resistMultiplier(s.stat('armor'));
  const caps = opts([3047]);
  near(caps.damageTaken, 10 * per(caps) * 0.9, 'Plating 10%', 1e-6);
  near(caps.attackReduced, 10 * per(caps) * 0.1, 'reported', 1e-6);
  const wm = opts([3082]);
  near(wm.damageTaken, 10 * (per(wm) - Math.min(15, 0.2 * per(wm))), 'Rock Solid', 1e-6);
  const weak = sim([3082], [{ wait: 2 }], { incoming: { type: 'physical', dps: 30, until: 2, attacks: { attackSpeed: 1, critChance: 0 } } });
  near(weak.damageTaken, 2 * 0.8 * 30 * resistMultiplier(weak.stat('armor')), 'at most 20% of a small attack', 1e-6);
  const bv = opts([3076]);
  assert.equal(bv.damages.filter((d) => d.key === 'item:3076').length, 10);
});

test('Doran\'s Ring: heals 0.45 a second instead of mana without mana (Katarina) or at full mana', () => {
  const s = new Sim(data, cards, { champion: loadChampion('Katarina'), level: 13, items: [1056] }, emptyKit('Katarina'), { hp: 3000 });
  installProcs(s);
  runTimeline(s, [{ wait: 4 }]);
  s.finish();
  near(s.heals.filter((h) => h.key === 'vamp:manaHealInstead').reduce((a, h) => a + h.final, 0), 4 * 0.45, '0.45 a second', 1e-6);
});
