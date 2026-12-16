// Proc system: trigger points, conditions, internal cooldowns, stacks, DoTs, debuffs, amplifiers.
// These tests check the engine's rules (order, timing, sharing), not champion or item numbers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { inDamageClass } from '../src/effects.ts';
import { MAX_CHAIN, Sim, emptyKit, runTimeline, type Action, type Kit } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);
const xerath = loadChampion('Xerath');
const jinx = loadChampion('Jinx');
const NO_KIT = emptyKit('Jinx');

function sim(opts: { champion?: any; items?: number[]; runes?: number[]; target?: any; distance?: number; level?: number; endOnKill?: boolean }) {
  const champion = opts.champion ?? xerath;
  const s = new Sim(data, cards, { champion, level: opts.level ?? 18, ranks: { Q: 5, W: 5, E: 5, R: 3 }, items: opts.items, runes: opts.runes },
    champion === xerath ? KITS.Xerath : NO_KIT, opts.target ?? { hp: 3000 }, { distance: opts.distance ?? 500, endOnKill: opts.endOnKill });
  installProcs(s);
  return s;
}
function run(s: Sim, timeline: Action[]) {
  runTimeline(s, timeline);
  return s;
}
const from = (s: Sim, key: string) => s.damages.filter((d) => d.key === key);
const AA = (n: number): Action[] => Array.from({ length: n }, () => ({ do: 'AA' }));

test('Luden\'s Echo: procs on ability damage, then waits for its internal cooldown', () => {
  const s = run(sim({ items: [6655] }), [{ do: 'E' }, { do: 'W' }]);
  const echo = from(s, 'item:6655');
  assert.equal(echo.length, 6, 'one Echo from E only (internal cooldown): first + 5 repeats');
  const e = from(s, 'champion:Xerath:E')[0];
  near(echo[0].t, e.t, 'first Echo lands with the ability hit');
  near(echo.slice(1).reduce((a, d) => a + d.raw, 0), echo[0].raw, 'repeats: 5 × 20% = one more Echo');
  echo.slice(1).forEach((d, i) => near(d.t, e.t + 0.2 * (i + 1), `repeat ${i + 1} every 0.2 s`));
  assert.ok(echo[0].tags.includes('Proc'));
});

test('a proc does not react to its own damage, and procs do not trigger ability procs', () => {
  // Luden's damage is tagged proc, so Liandry (ability damage only) burns once, from E
  const s = run(sim({ items: [6655, 6653] }), [{ do: 'E' }]);
  const burns = from(s, 'item:6653');
  assert.equal(burns.length, 6, '3 s burn, a tick every 0.5 s');
  const e = from(s, 'champion:Xerath:E')[0];
  near(burns[0].t, e.t + 0.1, 'first tick 0.1 s after the hit (measured)');
  near(burns.reduce((a, d) => a + d.raw, 0), 0.02 * 3000 * 3, 'total raw = 2% max HP × 3 s');
});

test('DoT reapplied: extends the burn, the tick timer goes on', () => {
  const s = run(sim({ items: [6653] }), [{ do: 'E' }, { do: 'W' }]);
  const e = from(s, 'champion:Xerath:E')[0].t;
  const w = from(s, 'champion:Xerath:W')[0].t;
  const ticks = from(s, 'item:6653').map((d) => d.t);
  ticks.forEach((t, i) => near(t, e + 0.1 + 0.5 * i, `tick ${i + 1} on the first burn's 0.5 s grid`));
  assert.ok(ticks.at(-1)! <= w + 3 + 1e-9 && ticks.at(-1)! > w + 2.5, 'ends 3 s after the second application');
});

test('Blackfire: the burn drives the "burning" control, which amplifies AP while it lasts', () => {
  const s = sim({ items: [2503] });
  const ap0 = s.stat('ap');
  run(s, [{ do: 'E' }]);
  assert.equal(s.state['item:2503'].burning, 0, 'burn ended');
  const ticks = from(s, 'item:2503');
  assert.equal(ticks.length, 6);
  // stats are read when the burn is applied, before its own AP bonus (✔ Practice Tool): all ticks = (20 + 2% AP) × 0.5
  for (const d of ticks) near(d.raw, (20 + 0.02 * ap0) * 0.5, 'tick with the AP at application', 1e-6);
});

test('Spellblade: ability arms the next attack; one shared empowerment for several Spellblade items', () => {
  const one = run(sim({ items: [3057] }), [{ do: 'E' }, { do: 'AA' }, { do: 'AA' }]);
  assert.equal(from(one, 'item:3057').length, 1, 'second attack is not empowered');
  const two = run(sim({ items: [3057, 3100] }), [{ do: 'E' }, { do: 'AA' }, { wait: 2 }, { do: 'W' }, { do: 'AA' }]);
  assert.equal(from(two, 'item:3057').length, 2, 'the first Spellblade item in build order procs (in game only one fits a build)');
  assert.equal(from(two, 'item:3100').length, 0);
});

test('Spellblade internal cooldown: a cast during the cooldown does not arm', () => {
  // E, AA (proc at t1), W cast ends < 1.5 s later -> not armed -> next AA plain
  const s = run(sim({ items: [3057] }), [{ do: 'E' }, { do: 'AA' }, { do: 'W' }, { do: 'AA' }]);
  const procs = from(s, 'item:3057');
  const wCast = s.log.find((l) => l.kind === 'cast' && l.text.startsWith('W'))!.t;
  assert.ok(wCast - procs[0].t < 1.5);
  assert.equal(procs.length, 1);
});

test('Electrocute: 3 separate hits within 3 s of the first; lands 0.25 s after the third', () => {
  const s = run(sim({ runes: [8112] }), [{ do: 'E' }, { do: 'W' }, { do: 'Q' }]);
  const el = from(s, 'rune:8112');
  assert.equal(el.length, 1);
  const third = s.damages.filter((d) => d.tags.includes('ActiveSpell'))[2];
  near(el[0].t, third.t + 0.25, 'after the third hit');
  // R shots are separate hits (A13): one Electrocute after the third shot
  const r = run(sim({ runes: [8112] }), [{ do: 'R', shots: 3 }]);
  assert.equal(from(r, 'rune:8112').length, 1);
  near(from(r, 'rune:8112')[0].t, from(r, 'champion:Xerath:R')[2].t + 0.25, 'third R shot');
  // the window counts from the first hit: E, then W and Q more than 3 s after E only make 2
  const late = run(sim({ runes: [8112] }), [{ do: 'E' }, { wait: 2.5 }, { do: 'W' }, { wait: 0.5 }, { do: 'Q', charge: 0.2 }]);
  const hits = late.damages.filter((d) => d.tags.includes('ActiveSpell')).map((d) => d.t);
  assert.ok(hits[2] - hits[0] > 3 && hits[2] - hits[1] < 3, `hits at ${hits.map((x) => x.toFixed(2))}`);
  assert.equal(from(late, 'rune:8112').length, 0, 'no Electrocute: the first hit is older than 3 s');
});

test('Arcane Comet: lands 0.825 s after the hit; ability hits do not refund its cooldown (26.09)', () => {
  const s = run(sim({ runes: [8229] }), [{ do: 'E' }, { do: 'W' }, { do: 'Q' }]);
  const comets = from(s, 'rune:8229');
  assert.equal(comets.length, 1);
  const e = from(s, 'champion:Xerath:E')[0].t;
  near(comets[0].t, e + 0.825, 'lands 0.825 s after the hit (wiki)');
  const plain = run(sim({ runes: [8229] }), [{ do: 'E' }]);
  near(s.icd.readyTime('rune:8229'), plain.icd.readyTime('rune:8229'), 'same cooldown end');
});

test('Terminus: Light first, then alternating; back to Light after stacks expire', () => {
  const s = run(sim({ champion: jinx, items: [3302] }), [...AA(4), { wait: 6 }, { do: 'AA' }]);
  const types = from(s, 'item:3302').map((d) => d.type);
  assert.deepEqual(types, ['physical', 'magic', 'physical', 'magic', 'physical']);
});

test('Rageblade: stacks on attack sync the control (attack speed), expire together after 4 s', () => {
  const s = sim({ champion: jinx, items: [3124] });
  const as0 = s.stat('attackSpeed');
  run(s, AA(4));
  assert.equal(s.state['item:3124'].stacks, 0, 'expired after the fight');
  // mid-fight: two attacks, stopped right after the second windup
  const s2 = sim({ champion: jinx, items: [3124] });
  s2.basicAttack();
  s2.basicAttack();
  s2.runUntil(s2.busyUntil);
  assert.equal(s2.state['item:3124'].stacks, 2);
  assert.ok(s2.stat('attackSpeed') > as0);
});

test('Rageblade phantom hit: 7th, 10th… attack, 0.15 s after the attack is launched', () => {
  const s = run(sim({ champion: jinx, items: [3124, 3115] }), AA(10));
  const wrath = from(s, 'item:3124');
  assert.equal(wrath.length, from(s, 'item:3115').length, 'all on-hit effects repeat (A21)');
  assert.equal(wrath.length, 12, '10 attacks + repeats on the 7th and 10th');
  const repeats = wrath.filter((d, i) => i > 0 && Math.abs(d.t - wrath[i - 1].t) > 1e-9 && !s.damages.some((x) => x.key === 'champion:Jinx:AA' && Math.abs(x.t - d.t) < 1e-9));
  assert.equal(repeats.length, 2);
  // the attack hits at launch (windup end) + travel time
  const launch7 = from(s, 'champion:Jinx:AA')[6].t - s.distance / s.attackMissileSpeed();
  near(repeats[0].t, launch7 + 0.15, '7th attack: launch + 0.15 s', 1e-6);
});

test('Spellblade: Q arms it when charging starts, R shots (recasts) do not', () => {
  const r = run(sim({ items: [3057] }), [{ do: 'R', shots: 3 }, { wait: 2 }, { do: 'AA' }]);
  assert.equal(from(r, 'item:3057').length, 1, 'the R activation arms it once');
  const casts = r.log.filter((l) => l.kind === 'cast').map((l) => l.text);
  assert.ok(casts.includes('R shot 2 fired'), 'shots are logged');
  const q = sim({ items: [3057] });
  q.at(0, () => undefined);
  runTimeline(q, [{ do: 'Q', charge: 1 }]);
  assert.ok(q.log.some((l) => l.kind === 'cast' && l.text === 'Q charge started'));
});

test('HP checks use the HP before the hit: Dark Harvest needs one more hit after crossing 50%', () => {
  // E takes the target from 100% to below 50%; Dark Harvest waits for W
  const probe = run(sim({ target: { hp: 1e6 } }), [{ do: 'E' }]);
  const e = from(probe, 'champion:Xerath:E')[0].final;
  // W may kill: the harvest is still dealt with it (the fight goes on, endOnKill: false)
  const s = run(sim({ runes: [8128], target: { hp: e / 0.6 }, endOnKill: false }), [{ do: 'E' }, { do: 'W' }]);
  const dh = from(s, 'rune:8128');
  assert.equal(dh.length, 1);
  near(dh[0].t, from(s, 'champion:Xerath:W')[0].t, 'on W, not on E');
});

test('Horizon Focus: the ability hit that triggers Hypershot is amplified too', () => {
  const s = run(sim({ items: [4628], distance: 1000 }), [{ do: 'E' }]);
  near(from(s, 'champion:Xerath:E')[0].dealtMult, 1.1, 'E from 1000 units');
});

test('Kraken Slayer: up to +75%, linear with missing HP (✔ 148/204/209)', () => {
  const s = run(sim({ champion: jinx, items: [6672], target: { hp: 3000 } }), AA(3));
  const k = from(s, 'item:6672')[0];
  const missing = 1 - (3000 - from(s, 'champion:Jinx:AA').slice(0, 2).reduce((a, d) => a + d.final, 0)) / 3000;
  near(k.raw / from(run(sim({ champion: jinx, items: [6672], target: { hp: 1e9 } }), AA(3)), 'item:6672')[0].raw, 1 + 0.75 * missing, 'linear', 1e-6);
});

test('target debuff: Bloodletter\'s stacks raise magic damage taken (percent MR reduction)', () => {
  const s = run(sim({ items: [8010], target: { hp: 5000, mr: 100 } }), [{ do: 'E' }, { do: 'W' }]);
  const [e, w] = [from(s, 'champion:Xerath:E')[0], from(s, 'champion:Xerath:W')[0]];
  assert.ok(w.resistMult > e.resistMult, 'W after a stack from E');
});

test('additive amplifiers add up, multiplicative ones multiply on top (attribution by source)', () => {
  // Cut Down (above 60% HP) + Abyssal Mask (magic, multiplicative)
  const s = run(sim({ items: [8020], runes: [8017], target: { hp: 5000 } }), [{ do: 'E' }]);
  const e = from(s, 'champion:Xerath:E')[0];
  near(e.dealtMult, 1.08, 'Cut Down');
  near(e.receivedMult, 1.12, 'Abyssal');
  near(e.final, e.raw * 1.08 * 1.12 * e.resistMult, 'final');
  const part = (k: string) => e.parts.find((p) => p.key === k)!.value;
  near(part('rune:8017'), e.raw * 0.08 * e.resistMult, 'Cut Down part');
  near(part('item:8020'), e.raw * 1.08 * 0.12 * e.resistMult, 'Abyssal part (on top of everything before it)');
});

test('Cheap Shot: damage after an immobilize procs it, the stunning hit itself does not', () => {
  const s = run(sim({ runes: [8126] }), [{ do: 'E' }, { do: 'W' }]);
  const cs = from(s, 'rune:8126');
  assert.equal(cs.length, 1);
  near(cs[0].t, from(s, 'champion:Xerath:W')[0].t, 'on W, not on E');
  // W's slow counts too (impair group), but not for W's own hit
  const w = run(sim({ runes: [8126] }), [{ do: 'W' }, { do: 'E' }]);
  assert.equal(from(w, 'rune:8126').length, 1);
  near(from(w, 'rune:8126')[0].t, from(w, 'champion:Xerath:E')[0].t, 'on E (target slowed by W)');
});

test('CC types: a slow is not immobilizing (Mandate, Aftershock), a stun is', () => {
  const s = run(sim({ items: [4005], runes: [8439], target: { hp: 1e6 } }), [{ do: 'W' }]);
  assert.equal(from(s, 'champion:Xerath:W')[0].receivedMult, 1, 'W: no Vulnerable');
  assert.equal(from(s, 'rune:8439').length, 0, 'no Aftershock');
  assert.ok(s.target.cc.some((c) => c.type === 'slow'));
  const e = run(sim({ items: [4005], runes: [8439], target: { hp: 1e6 } }), [{ do: 'E' }, { wait: 3 }]);
  assert.equal(from(e, 'rune:8439').length, 1, 'Aftershock from the stun');
});

test('item active: deals its damage, a second use waits for the cooldown', () => {
  const s = run(sim({ items: [3146] }), [{ do: 'active', item: 3146 }, { do: 'active', item: 3146 }]);
  const bolts = from(s, 'item:3146');
  assert.equal(bolts.length, 2);
  near(bolts[0].t, 0, 'instant (A29)');
  near(bolts[1].t, 60, 'Cooldown 60 s');
  const missing = run(sim({}), [{ do: 'active', item: 3146 }]);
  assert.ok(missing.warnings.some((w) => w.includes('not in the build')));
});

test('Energized: the first attack is charged; all Energized items react to the same attack', () => {
  const s = run(sim({ champion: jinx, items: [3087, 3094] }), AA(9));
  const statikk = from(s, 'item:3087');
  const rfc = from(s, 'item:3094');
  assert.equal(statikk.length, 2, 'first attack + recharged by attacks (6 + 9 Electroshock per attack, A30)');
  assert.deepEqual(statikk.map((d) => d.t), rfc.map((d) => d.t));
  near(statikk[0].t, from(s, 'champion:Jinx:AA')[0].t, 'first attack');
  // 100 / (6 + 9) -> the 7th counted attack charges it, the 8th attack (index 8, after the charged 1st) is Energized
  near(statikk[1].t, from(s, 'champion:Jinx:AA')[8].t, 'ninth attack');
});

test('Voltaic Cyclosword: an ability hit uses up Energized, every Energized item reacts', () => {
  const s = run(sim({ items: [6699, 3087] }), [{ do: 'E' }, { wait: 1 }, { do: 'AA' }]);
  const e = from(s, 'champion:Xerath:E')[0].t;
  const firm = from(s, 'item:6699');
  assert.equal(firm.length, 1);
  near(firm[0].t, e, 'on the ability hit, not the attack');
  assert.ok(s.log.some((l) => l.text.includes('Galvanize')));
  const statikk = from(s, 'item:3087');
  assert.equal(statikk.length, 1, 'Statikk reacts to the same ability hit');
  near(statikk[0].t, e, 'with it');
});

test('Sundered Sky: the attack crits for 80% of crit damage, even at 100% crit chance', () => {
  for (const crit of ['never', 'always'] as const) {
    const s = new Sim(data, cards, { champion: jinx, level: 18, items: [6610] }, NO_KIT, { hp: 1e6 }, { distance: 500, crit });
    installProcs(s);
    runTimeline(s, AA(2));
    const [first, second] = from(s, 'champion:Jinx:AA');
    near(first.final / second.final, (0.8 * s.stat('critDamage')) / (crit === 'never' ? 1 : s.stat('critDamage')), `${crit}: first vs second attack`);
  }
});

test('Rocketbelt: 0.2 s cast, then the rockets fly to the target', () => {
  const s = run(sim({ items: [3152], distance: 1050 }), [{ do: 'active', item: 3152 }, { do: 'E' }]);
  const r = from(s, 'item:3152')[0];
  near(r.t, 0.2 + 1050 / 2333, 'cast + flight', 1e-3);
  assert.ok(s.log.find((l) => l.kind === 'action' && l.text.startsWith('E'))!.t >= 0.2 - 1e-9, 'E waits for the cast');
});

test('The Collector executes below 5% HP with the remaining HP as true damage', () => {
  // target HP chosen so that E + W leave 3%
  const combo: Action[] = [{ do: 'E' }, { do: 'W', center: true }, { do: 'R', shots: 1 }];
  const probe = run(sim({ items: [6676], target: { hp: 1e6 } }), combo.slice(0, 2));
  const dealt = probe.damages.reduce((a, d) => a + d.final, 0);
  const s = run(sim({ items: [6676], target: { hp: dealt / 0.97 } }), combo);
  const ex = from(s, 'item:6676');
  assert.equal(ex.length, 1);
  assert.equal(ex[0].type, 'true');
  near(ex[0].hpAfter, 0, 'target dead');
  near(ex[0].t, from(s, 'champion:Xerath:W')[0].t, 'on the hit that leaves 3%');
});

test('addToControl: Yun Tal crit grows with attacks and stays', () => {
  const s = run(sim({ champion: jinx, items: [3032] }), AA(5));
  near(s.state['item:3032'].crit as number, 5 * 0.4 * 0.5, 'ranged: 0.2% per attack');
});

test('Navori: attacks cut the remaining ability cooldowns by 15%', () => {
  const s = sim({ items: [6675] });
  run(s, [{ do: 'W' }]);
  const plain = sim({});
  run(plain, [{ do: 'W' }]);
  const s2 = run(sim({ items: [6675] }), [{ do: 'W' }, { do: 'AA' }]);
  assert.ok(s2.cooldownUntil.W < plain.cooldownUntil.W - 0.01, 'W ready earlier after an attack');
  near(s.cooldownUntil.W, plain.cooldownUntil.W, 'no attack: no change');
});

test('Presence of Mind restores mana on damage, then waits 8 s', () => {
  const s = run(sim({ runes: [8009], level: 1 }), [{ do: 'E' }]);
  const plain = run(sim({ level: 1 }), [{ do: 'E' }]);
  near(s.mana - plain.mana, 6 * 0.8, 'lvl 1: 6 mana, 80% for ranged', 1e-6);
});

test('Deathfire Touch: single-target burn lasts 4 s and is +75% after 3 s of burning', () => {
  const s = run(sim({ runes: [8992] }), [{ do: 'E' }]);
  const ticks = from(s, 'rune:8992');
  assert.equal(ticks.length, 8, '4 s, 2 ticks per second');
  near(ticks[7].raw / ticks[0].raw, 1.75, 'ramp after 3 s');
  near(ticks[4].raw / ticks[0].raw, 1, 'before 3 s');
});

test('First Strike: 9% of the damage as true damage 0.4 s later, the starting hit included', () => {
  const s = run(sim({ runes: [8369] }), [{ do: 'E' }]);
  const e = from(s, 'champion:Xerath:E')[0];
  const fs = from(s, 'rune:8369');
  assert.equal(fs.length, 1);
  near(fs[0].t, e.t + 0.4, '0.4 s after the hit');
  near(fs[0].raw, 0.09 * e.final, '9% of the damage dealt');
  assert.equal(fs[0].type, 'true');
});

test('Titanic Hydra: the active replaces the next Cleave, resets the attack, cooldown after that attack', () => {
  const s = run(sim({ champion: jinx, items: [3748], target: { hp: 1e6 } }), [{ do: 'AA' }, { wait: 1 }, { do: 'active', item: 3748 }, { do: 'AA' }]);
  const t = from(s, 'item:3748').filter((d) => d.target === 0);
  assert.equal(t.length, 2, 'normal Cleave, then the empowered one only');
  near(t[1].raw / t[0].raw, 4, '4% instead of 1% max HP');
  const behind = from(s, 'item:3748').filter((d) => d.target !== 0);
  near(behind[1].raw / behind[0].raw, 3, 'behind the target (second target): 9% instead of 3% max HP');
  assert.ok(s.icd.readyTime('item:3748:crescent') > t[1].t + 9.99, 'cooldown counted from the empowered hit');
});

test("Zeke's Convergence: the storm only reaches a target within 350 units", () => {
  const near350 = run(sim({ items: [3050], distance: 300 }), [{ do: 'R', shots: 1 }]);
  const far = run(sim({ items: [3050], distance: 800 }), [{ do: 'R', shots: 1 }]);
  assert.ok(from(near350, 'item:3050').length > 0);
  assert.equal(from(far, 'item:3050').length, 0);
});

test('Lich Bane: +50% attack speed while Spellblade is empowered', () => {
  const s = sim({ items: [3100] });
  const as0 = s.stat('attackSpeed');
  KITS.Xerath.actions.E(s, { do: 'E' });
  s.runUntil(s.busyUntil + 0.01);
  assert.ok(s.stat('attackSpeed') > as0 * 1.2, 'faster after the cast');
});

test('Summon Aery: 0.45 s to the target, then away until she is back (1.63 s + return flight)', async () => {
  const { aeryReturnTime } = await import('../src/combat/scripts/aery.ts');
  near(aeryReturnTime(1450, 3), 4.15, 'lvl 3 from 1450 (measured 4.0 s)', 0.01);
  near(aeryReturnTime(525, 3), 1.5, 'lvl 3 from 525 (measured 1.57 s)', 0.01);
  const s = run(sim({ runes: [8214], level: 3, distance: 525 }), [...AA(6)]);
  const aery = from(s, 'rune:8214');
  const aa = from(s, 'champion:Xerath:AA');
  near(aery[0].t, aa[0].t + 0.45, 'pounce 0.45 s');
  const back = aery[0].t + 1.63 + aeryReturnTime(525, 3);
  const next = aa.find((d) => d.t >= back - 1e-9)!;
  near(aery[1].t, next.t + 0.45, 'sent again by the first attack after she is back');
});

test('Imperial Mandate: the immobilizing hit is amplified too, multiplying with other amplifiers', () => {
  const s = run(sim({ items: [4005], target: { hp: 1e6 } }), [{ do: 'E' }]);
  near(from(s, 'champion:Xerath:E')[0].receivedMult, 1.07, 'E (stun) × 1.07');
});

test('Item damage that counts as ability damage: actives, Aftershock; not Titanic, Sunfire, Luden\'s Echo', () => {
  // Gunblade's active starts Liandry's and Blackfire, and is one of Electrocute's 3 hits (✔ Practice Tool)
  const g = run(sim({ items: [3146, 6653, 2503], runes: [8112] }), [{ do: 'active', item: 3146 }, { do: 'E' }, { do: 'W' }]);
  const bolt = from(g, 'item:3146')[0];
  assert.ok(bolt.tags.includes('ActiveSpell') && bolt.tags.includes('Item'));
  assert.ok(from(g, 'item:6653').some((d) => d.t < from(g, 'champion:Xerath:E')[0].t), 'Liandry burns before E lands');
  assert.ok(from(g, 'item:2503').some((d) => d.t < from(g, 'champion:Xerath:E')[0].t), 'Blackfire burns before E lands');
  near(from(g, 'rune:8112')[0].t, from(g, 'champion:Xerath:W')[0].t + 0.25, 'Electrocute: active, E, W');
  // Aftershock (2.5 s after the stun) refreshes Liandry's burn
  const a = run(sim({ items: [6653], runes: [8439] }), [{ do: 'E' }, { wait: 5 }]);
  const e = from(a, 'champion:Xerath:E')[0].t;
  assert.ok(Math.max(...from(a, 'item:6653').map((d) => d.t)) > e + 4, 'burn goes on after Aftershock');
  // Titanic's empowered attack and Sunfire's burn are not ability damage
  const t = run(sim({ champion: jinx, items: [3748, 6653, 3068], distance: 300 }), [{ do: 'active', item: 3748 }, ...AA(3)]);
  assert.ok(from(t, 'item:3748').length > 0 && from(t, 'item:3068').length > 0);
  assert.equal(from(t, 'item:6653').length, 0, 'no Liandry burn');
  // Luden's Echo stays item damage: E with Luden's starts no second Liandry application
  const l = run(sim({ items: [6655] }), [{ do: 'E' }]);
  assert.ok(from(l, 'item:6655').every((d) => !d.tags.includes('ActiveSpell')));
});

test('Riftmaker: reacts to DoT ticks; amplifiers apply to its true damage too', () => {
  const s = run(sim({ items: [4633, 6653], runes: [8017], target: { hp: 30000 } }), [{ wait: 2 }, { do: 'E' }, { wait: 3 }]);
  const rift = from(s, 'item:4633');
  const e = from(s, 'champion:Xerath:E')[0].t;
  const ticks = from(s, 'item:6653').filter((d) => d.t >= e + 1); // 0 true damage in the first second of combat
  assert.ok(ticks.length >= 4 && ticks.every((d) => rift.some((r) => Math.abs(r.t - d.t) < 1e-9)), 'one Riftmaker hit with every Liandry tick');
  assert.ok(rift.every((r) => Math.abs(r.dealtMult - 1.08) < 1e-9), 'Cut Down amplifies the true damage (780 × 14% × 1.08 = 117)');
});

test('First Strike + Riftmaker: no endless loop; Riftmaker takes its % from First Strike, not the other way round', () => {
  const s = run(sim({ champion: jinx, items: [4633], runes: [8369] }), [{ do: 'AA' }, { wait: 1.2 }, { do: 'AA' }, { wait: 1 }]);
  const fs = from(s, 'rune:8369'), rift = from(s, 'item:4633');
  assert.equal(fs.length, 2, 'one First Strike per attack');
  assert.ok(rift.length <= 4, `Riftmaker: attack + First Strike, per attack (${rift.length})`);
  // every damage knows its cause chain
  assert.ok(fs.every((d) => d.cause.join() === 'rune:8369'), 'First Strike: its own effect, started by the attack');
  assert.ok(rift.some((d) => d.cause.join() === 'item:4633'), 'Riftmaker from the attack');
  assert.ok(rift.some((d) => d.cause.join() === 'rune:8369,item:4633'), 'Riftmaker from First Strike');
  assert.ok(from(s, 'champion:Jinx:AA').every((d) => d.cause.length === 0));
});

test('cause chain: a chain longer than MAX_CHAIN is a bug and stops the simulation', () => {
  const s = sim({ champion: jinx });
  s.cause = Array.from({ length: MAX_CHAIN + 1 }, (_, i) => `item:${i}`);
  assert.throws(() => s.damage({ key: 'item:99', label: 'x', type: 'true', raw: 1 }), /effect chain too long/);
});

test('Rageblade\'s extra on-hit with Kraken, Terminus (Ahri lvl 1, ✔ I7–I8)', () => {
  const ahri = loadChampion('Ahri');
  const go = (items: number[]) => {
    const s = new Sim(data, cards, { champion: ahri, level: 1, ranks: {}, items }, emptyKit('Ahri'), { hp: 1e6 }, { distance: 500 });
    installProcs(s);
    return run(s, AA(13));
  };
  // which attack (1-based) each proc belongs to: a repeat lands before its own attack's hit
  const attackOf = (s: Sim, t: number) => s.damages.filter((d) => d.label === 'AA').findIndex((d) => d.t >= t - 1e-9) + 1;
  const k = go([6672, 3124]);
  assert.deepEqual(from(k, 'item:6672').map((d) => `${attackOf(k, d.t)}${d.label.includes('extra') ? 'r' : ''}`), ['3', '6', '8', '10r', '13']);
  const t = go([3302, 3124]);
  const forms = from(t, 'item:3302').map((d) => (d.type === 'physical' ? 'L' : 'D'));
  assert.equal(forms.slice(0, 9).join(''), 'LDLDLDLDL', 'the repeat on the 7th attack is Light, the attack Dark');
  assert.equal(from(t, 'item:3302').filter((d) => attackOf(t, d.t) === 7).length, 2);
});

test('Gunblade\'s active: Luden\'s and comet react, Shojin does not (✔ I1b)', () => {
  const s = run(sim({ items: [3146, 6655, 3161], runes: [8229] }), [{ do: 'active', item: 3146 }, { do: 'E' }, { do: 'W' }]);
  const bolt = from(s, 'item:3146')[0].t;
  near(from(s, 'item:6655')[0].t, bolt, 'Luden\'s Echo with the bolt');
  near(from(s, 'rune:8229')[0].t, bolt + 0.825, 'comet from the bolt');
  near(from(s, 'champion:Xerath:E')[0].dealtMult, 1, 'no Shojin stack from the active, so E is not amplified');
  assert.ok(from(s, 'champion:Xerath:W')[0].dealtMult > 1, 'the stack from E amplifies W');
});

test('Fatetaker with Rageblade: counts on-hits as they land, the extra on-hit included (✔ unlike Kraken)', () => {
  const ahri = loadChampion('Ahri');
  const s = new Sim(data, cards, { champion: ahri, level: 1, ranks: {}, items: [9503, 3124] }, emptyKit('Ahri'), { hp: 1e6 }, { distance: 500 });
  installProcs(s);
  run(s, AA(19));
  const aa = from(s, 'champion:Ahri:AA');
  const rage = from(s, 'item:3124');
  const procs = from(s, 'item:9503').map((d) => {
    const n = aa.findIndex((a) => a.t >= d.t - 1e-9) + 1;
    return `${n}${Math.abs(aa[n - 1].t - d.t) > 1e-9 ? 'r' : ''}`;
  });
  assert.ok(rage.length > 19, 'some attacks repeat');
  assert.deepEqual(procs, ['3', '6', '8', '10', '13r', '15', '17', '19']);
});

test('Energized with Rageblade: the charged attack\'s extra on-hit takes it; extra on-hits add charges (✔ I10)', () => {
  const ahri = loadChampion('Ahri');
  const s = new Sim(data, cards, { champion: ahri, level: 1, ranks: {}, items: [3087, 3124] }, emptyKit('Ahri'), { hp: 1e7 }, { distance: 500 });
  installProcs(s);
  run(s, AA(19));
  const aa = from(s, 'champion:Ahri:AA');
  const procs = from(s, 'item:3087').map((d) => {
    const n = aa.findIndex((a) => a.t >= d.t - 1e-9) + 1;
    return `${n}${Math.abs(aa[n - 1].t - d.t) > 1e-9 ? 'r' : ''}`;
  });
  assert.deepEqual(procs, ['1', '9', '16r']);
});

test('damage classes: an item active is ability damage, not champion ability damage (Muramana, Shojin skip it)', () => {
  assert.ok(inDamageClass(['ActiveSpell', 'Item'], 'ability') && !inDamageClass(['ActiveSpell', 'Item'], 'championAbility'));
  assert.ok(inDamageClass(['ActiveSpell', 'AOE'], 'championAbility') && !inDamageClass(['Proc', 'ActiveSpell'], 'championAbility'));
  assert.ok(inDamageClass(['ActiveSpell', 'Item'], 'nonProc') && !inDamageClass(['Proc', 'OnHit'], 'nonProc'));
  assert.ok(inDamageClass(['BasicAttack'], 'attackOrAbility') && !inDamageClass(['Proc', 'Item'], 'attackOrAbility'));
  const s = run(sim({ items: [3146, 3042], target: { hp: 1e6 } }), [{ do: 'active', item: 3146 }, { wait: 1 }, { do: 'E' }]);
  const shocks = from(s, 'item:3042');
  assert.equal(shocks.length, 1, 'one Shock, from E only');
  near(shocks[0].t, from(s, 'champion:Xerath:E')[0].t, 'Shock with E');
});

test('several targets: an area ability hits each; burns, debuffs and CC are per target', () => {
  const targets = [{ hp: 1e5, mr: 100 }, { hp: 1e5, mr: 100, name: 'second' }];
  const s = run(sim({ items: [6653, 8010], target: targets }), [{ do: 'W', targets: 2 }, { do: 'E' }, { do: 'Q', targets: 2 }, { wait: 3 }]);
  const on = (key: string, id: number) => from(s, key).filter((d) => d.target === id);
  assert.equal(on('champion:Xerath:W', 0).length, 1);
  assert.equal(on('champion:Xerath:W', 1).length, 1, 'W hits both');
  assert.equal(on('champion:Xerath:E', 1).length, 0, 'E: primary only');
  assert.ok(on('item:6653', 0).length > 0 && on('item:6653', 1).length > 0, 'a Liandry burn on each');
  assert.ok(s.targets[1].cc.some((c) => c.type === 'slow'), 'W slows the second target too');
  // Bloodletter's stacks (−MR): 3 hits on the primary target, 2 on the second, so Q hits the primary one harder
  const q0 = on('champion:Xerath:Q', 0)[0], q1 = on('champion:Xerath:Q', 1)[0];
  assert.ok(q0.resistMult > q1.resistMult, `${q0.resistMult} > ${q1.resistMult}`);
});

test('several targets: one target by default; basic attacks and single-target procs hit the primary one', () => {
  const s = run(sim({ champion: jinx, items: [3153], target: [{ hp: 3000 }, { hp: 3000 }] }), AA(3));
  assert.equal(s.targets.length, 2);
  assert.ok(s.damages.every((d) => d.target === 0));
  assert.equal(sim({}).targets.length, 1);
});

test('several targets: counters and cooldowns per target when the card says so', () => {
  // test card in place of Liandry's: every 2nd ability hit on the same target, and a 10 s cooldown per target
  const test = new Map(cards);
  test.set('item:6653', { source: 'item:6653', procs: [
    { name: 'second hit', on: 'damage', when: [{ damageClass: 'ability' }, { every: 2, id: 'hits', perTarget: true }], do: [{ damage: 1, damageType: 'true', label: 'count' }], basis: 'test' },
    { name: 'per target', on: 'damage', when: [{ damageClass: 'championAbility' }], cooldown: 10, cooldownPerTarget: true, do: [{ damage: 2, damageType: 'true', label: 'cd' }], basis: 'test' },
  ] });
  const s = new Sim(data, test, { champion: xerath, level: 18, ranks: { Q: 5, W: 5, E: 5, R: 3 }, items: [6653] }, KITS.Xerath, [{ hp: 1e5 }, { hp: 1e5 }], { distance: 500 });
  installProcs(s);
  run(s, [{ do: 'W', targets: 2 }, { do: 'E' }]);
  const of = (label: string) => from(s, 'item:6653').filter((d) => d.label.endsWith(label)).map((d) => d.target);
  assert.deepEqual(of('count'), [0], 'W counts 1 on each target; E makes 2 on the primary one');
  assert.deepEqual(of('cd'), [0, 1], 'W: once on each target; E: primary target still on cooldown');
});

test('Gunblade\'s active is non-proc damage: Cheap Shot (after CC) and Dark Harvest react (✔ Practice Tool)', () => {
  const c = run(sim({ items: [3146], runes: [8126], target: { hp: 1e6 } }), [{ do: 'E' }, { wait: 0.6 }, { do: 'active', item: 3146 }]);
  assert.equal(from(c, 'rune:8126').length, 1);
  near(from(c, 'rune:8126')[0].t, from(c, 'item:3146')[0].t, 'Cheap Shot with the active');
  // E takes the target to 1/3 of its HP; the active is the first hit below 50%
  const e = from(run(sim({ items: [3146], target: { hp: 1e6 } }), [{ do: 'E' }]), 'champion:Xerath:E')[0].final;
  const d = run(sim({ items: [3146], runes: [8128], target: { hp: e * 1.5 }, endOnKill: false }), [{ do: 'E' }, { wait: 0.6 }, { do: 'active', item: 3146 }]);
  const harvest = from(d, 'rune:8128');
  assert.ok(harvest.length === 1 && Math.abs(harvest[0].t - from(d, 'item:3146')[0].t) < 1e-9, 'harvest on the active');
});

test('kit hits: an ability that deals basic damage, tagged as a spell, with on-attack and on-hit (Volibear W style)', () => {
  const kit: Kit = {
    alias: 'Jinx',
    hits: {
      W: { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, onAttack: true, basis: 'test' },
      E: { damageType: 'physical', tags: ['BasicAttack'], basis: 'test' },
    },
    actions: {
      W: (s) => { s.begin('W'); s.hit('W', 'W', 100); },
      E: (s) => { s.begin('E'); s.hit('E', 'E', 100); },
      X: (s) => { s.begin('X'); s.hit('X', 'X', 100); },
    },
  };
  const make = (items: number[]) => {
    const s = new Sim(data, cards, { champion: jinx, level: 18, ranks: {}, items }, kit, { hp: 1e6 }, { distance: 500 });
    installProcs(s);
    return s;
  };
  const s = run(make([3153, 6653, 6672]), [{ do: 'W' }, { wait: 1 }, { do: 'W' }, { wait: 1 }, { do: 'W' }]);
  const w = from(s, 'champion:Jinx:W');
  assert.deepEqual(w[0].tags, ['ActiveSpell', 'BasicAttack']);
  assert.equal(from(s, 'item:3153').length, 3, 'BotRK on-hit on every W');
  assert.ok(from(s, 'item:6653').length > 0, 'spell damage: Liandry burns');
  const kraken = from(s, 'item:6672');
  assert.ok(kraken.length === 1 && Math.abs(kraken[0].t - w[2].t) < 1e-9, 'Kraken counts W as attacks: the 3rd one');
  // without onHit/onAttack: no on-hit effects
  const e = run(make([3153]), [{ do: 'E' }]);
  assert.equal(from(e, 'item:3153').length, 0);
  assert.throws(() => run(make([]), [{ do: 'X' }]), /not declared/);
});

test('Katarina-style hits: R knife scales the effects the wiki lists to 25% (✔ K7), runes stay full (✔ K10), passive dagger is amplified by Shojin but gives no stack (✔ K5)', () => {
  const kit: Kit = {
    alias: 'Jinx',
    hits: {
      Q: { damageType: 'magic', tags: ['AOE'], basis: 'test' },
      P: { damageType: 'magic', tags: ['AOE'], onHit: 1, basis: 'test: dagger' },
      R: { damageType: 'magic', tags: ['AOE', 'Periodic'], onHit: 0.25, onAttack: true, procScale: 0.25, basis: 'test: knife' },
    },
    actions: {
      Q: (s) => { s.begin('Q'); s.castDone('Q'); s.hit('Q', 'Q', 100); },
      P: (s) => { s.begin('P'); s.hit('P', 'dagger', 100); },
      R: (s) => { s.begin('R'); s.hit('R', 'knife', 100); },
    },
  };
  const make = (items: number[], runes: number[] = []) => {
    const s = new Sim(data, cards, { champion: jinx, level: 18, ranks: {}, items, runes }, kit, { hp: 1e6 }, { distance: 300 });
    installProcs(s);
    return s;
  };
  // runes take full damage from a knife (✔ K10: Electrocute, Arcane Comet)
  for (const rune of [8112, 8229]) {
    const viaQ = from(run(make([], [rune]), [{ do: 'Q' }, { do: 'Q' }, { do: 'Q' }, { wait: 2 }]), `rune:${rune}`)[0].raw;
    const viaR = from(run(make([], [rune]), [{ do: 'R' }, { do: 'R' }, { do: 'R' }, { wait: 2 }]), `rune:${rune}`)[0].raw;
    near(viaR, viaQ, `rune ${rune}: full damage from a knife`);
  }
  const q = run(make([6655, 6653, 3153]), [{ do: 'Q' }, { wait: 1.5 }]);
  const r = run(make([6655, 6653, 3153]), [{ do: 'R' }, { wait: 1.5 }]);
  near(from(r, 'item:6655')[0].raw, from(q, 'item:6655')[0].raw * 0.25, "Luden's from a knife: 25%");
  near(from(r, 'item:6653')[0].raw, from(q, 'item:6653')[0].raw * 0.25, 'Liandry tick from a knife: 25%');
  assert.equal(from(q, 'item:3153').length, 0, 'Q applies no on-hit');
  const botrk = from(r, 'item:3153')[0].raw, full = from(run(make([3153]), [{ do: 'P' }]), 'item:3153')[0].raw;
  near(botrk, full * 0.25, 'BotRK from a knife: 25% once, not 25% × 25%', 1e-3);
  // Shojin: Q gives a stack and the dagger is amplified by it; the dagger alone gives no stack
  const sh = run(make([3161]), [{ do: 'P' }, { do: 'P' }, { do: 'Q' }, { do: 'P' }]);
  const daggers = from(sh, 'champion:Jinx:P');
  assert.equal(daggers[1].dealtMult, 1, 'no stack from the first dagger');
  assert.ok(daggers[2].dealtMult > 1, 'the dagger after Q is amplified');
});

test('decaying buff: Breaking Shockwave\'s move speed falls in even steps to 0 over 3 s; its slow is CC (Approach Velocity)', () => {
  const s = run(sim({ champion: jinx, items: [6631], runes: [8410] }), [{ do: 'active', item: 6631 }, { wait: 3.5 }]);
  const windup = s.damages.find((d) => d.key === 'item:6631')!.t;
  const ms = s.statSamples.filter((x) => x.t >= windup - 1e-9 && x.t < windup + 3 - 1e-9).map((x) => x.stats.moveSpeed);
  assert.equal(ms.length, 12, 'a step every 0.25 s');
  ms.slice(1).forEach((v, i) => assert.ok(v < ms[i], `step ${i + 1} is lower`));
  assert.ok(s.buffs.some((b) => b.label.startsWith('Approach Velocity') && Math.abs(b.start - windup) < 1e-6), 'the slow lands with the damage and counts as CC');
  near(s.statSamples.at(-1)!.stats.moveSpeed, s.statSamples[0].stats.moveSpeed, 'back to the start after 3 s');
});

test('stacks over time: Voidborn Resilience gains a stack each second and gives the resists at the 5th', () => {
  const s = run(sim({ champion: jinx, items: [6665] }), [{ wait: 6 }]);
  const armor = s.statSamples.map((x) => [x.t, x.stats.armor]);
  assert.deepEqual(armor.map(([t]) => t), [0, 5], 'armor changes once, at 5 s');
  assert.equal(s.stacks.count('item:6665:stacks'), 5);
});

test('multiplicative move speed: Quicksilver multiplies the other bonuses', () => {
  const s = run(sim({ champion: jinx, items: [3139, 3078] }), [{ do: 'AA' }, { do: 'active', item: 3139 }, { wait: 1 }]);
  const top = Math.max(...s.statSamples.map((x) => x.stats.moveSpeed));
  const raw = (s.statSamples[0].stats.moveSpeed + 20) * 1.5;
  near(top, raw > 490 ? raw * 0.5 + 230 : raw > 415 ? raw * 0.8 + 83 : raw, '(base + Quicken) × 1.5, then the soft cap');
});

test('a heal over time: Defy heals in 8 ticks, 0.25 s apart, after a takedown', () => {
  const s = run(sim({ champion: jinx, items: [6333], target: { hp: 200 }, endOnKill: false }), [...AA(4), { wait: 3 }]);
  const defy = s.heals.filter((h) => h.key === 'item:6333');
  assert.equal(defy.length, 8);
  defy.slice(1).forEach((h, i) => near(h.t - defy[i].t, 0.25, `tick ${i + 2}`));
});

test('a champion\'s own on-hit (a "hit" proc on its card) is applied again by Dusk and Dawn and Rageblade, unless it says repeat: false', () => {
  const withOnHit = new Map(cards);
  const card = structuredClone(cards.get('champion:Jinx')!);
  card.procs = [...(card.procs ?? []),
    { name: 'Test on-hit', on: 'hit', do: [{ damage: 10, damageType: 'magic', onHit: true }], basis: 'test' },
    { name: 'Test once', on: 'hit', when: [{ repeat: false }], do: [{ damage: 5, damageType: 'magic', onHit: true }], basis: 'test' }];
  withOnHit.set('champion:Jinx', card);
  const s = new Sim(data, withOnHit, { champion: jinx, level: 13, ranks: { Q: 5, W: 5, E: 5, R: 3 }, items: [2510] }, KITS.Jinx, { hp: 3000 });
  installProcs(s);
  runTimeline(s, [{ do: 'W' }, { do: 'AA' }]);
  const onHit = s.damages.filter((d) => d.label.endsWith('Test on-hit'));
  assert.equal(onHit.length, 2, 'the attack and the repeat 0.2 s later');
  near(onHit[1].t - onHit[0].t, 0.2, 'repeat delay');
  assert.equal(s.damages.filter((d) => d.label.endsWith('Test once')).length, 1);
});
