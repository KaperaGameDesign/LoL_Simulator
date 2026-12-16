// Jinx kit: weapons, Rev'd up, rocket penalty, abilities, Get Excited! (in-game tests J1–J6, verification/CHAMPION_TESTS.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import type { TargetSpec } from '../src/combat/damage.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const jinx = loadChampion('Jinx');
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);

interface Opts { level?: number; ranks?: Record<string, number>; items?: number[]; targets?: TargetSpec[]; distance?: number; state?: Record<string, number | boolean>; endOnKill?: boolean }
function make(o: Opts = {}) {
  const s = new Sim(data, cards, { champion: jinx, level: o.level ?? 1, ranks: o.ranks ?? { Q: 1 }, items: o.items, state: o.state ? { 'champion:Jinx': o.state } : undefined },
    KITS.Jinx, o.targets ?? [{ hp: 1e6 }], { distance: o.distance ?? 500, crit: 'never', endOnKill: o.endOnKill });
  installProcs(s);
  return s;
}
function run(s: Sim, timeline: Action[]) {
  runTimeline(s, timeline);
  return s;
}
const AA = (n: number): Action[] => Array.from({ length: n }, () => ({ do: 'AA' }));
const starts = (s: Sim, text: string) => s.log.filter((e) => e.kind === 'action' && e.text === text).map((e) => e.t);
const from = (s: Sim, key: string) => s.damages.filter((d) => d.key === key);
/** AS of a fresh simulation with this card state (what the panel shows). */
const asWith = (o: Opts) => make(o).stat('attackSpeed');

test('minigun: a Rev\'d up stack at each launch, the next attack uses the new AS (✔ J1: 0.625, 0.719, 0.766, 0.812)', () => {
  const s = run(make(), AA(5));
  const t = starts(s, 'AA (minigun)');
  const panel = [0, 1, 2, 3].map((revd) => asWith({ state: { revd } }));
  [0.625, 0.71875, 0.765625, 0.8125].forEach((v, i) => near(panel[i], v, `panel with ${i} stacks`));
  for (let i = 0; i < 4; i++) near(t[i + 1] - t[i], 1 / panel[Math.min(i, 3)], `attack ${i + 1} → ${i + 2}`);
  assert.equal(s.state['champion:Jinx'].revd, 0, 'after the fight the stacks are gone');
});

test('minigun: no Rev\'d up before Q is learned (📖 wiki)', () => {
  const s = run(make({ ranks: {} }), AA(3));
  const t = starts(s, 'AA (minigun)');
  near(t[2] - t[1], 1.6, 'AS stays 0.625');
});

/** Runs kit actions one by one without finishing the fight (runTimeline would also run every later event). */
function act(s: Sim, ...names: string[]) {
  for (const name of names) {
    KITS.Jinx.actions[name](s, { do: name });
    s.runUntil(s.busyUntil); // up to the windup's end: the launch
  }
}

test('rockets: AS unchanged after switching, penalty from the first rocket\'s launch, stacks back on the minigun (✔ J2, J3)', () => {
  const items = [6672, 3006]; // bonus AS, so the penalty shows
  const s = make({ items });
  act(s, 'AA', 'AA', 'AA', 'Q');
  const full = asWith({ items, state: { revd: 3 } });
  near(s.stat('attackSpeed'), full, 'after switching: Rev\'d up AS stays');
  const before = s.nextAttackAt;
  act(s, 'AA');
  near(starts(s, 'AA (rockets)')[0], before, 'the switch does not delay the attack timer');
  near(s.stat('attackSpeed'), asWith({ items, state: { revd: 3, rockets: true } }), 'after the first rocket: penalty, no Rev\'d up');
  assert.ok(s.stat('attackSpeed') < full, 'rockets are slower');
  act(s, 'Q');
  near(s.stat('attackSpeed'), full, 'back on the minigun within 2.5 s: the 3 stacks work again');
});

test('Rev\'d up decays one stack every 2.5 s, with rockets equipped too (✔ A53, A54)', () => {
  const s = make();
  act(s, 'AA', 'AA', 'AA', 'Q');
  const last = s.now; // the 3rd launch
  const revd = () => s.state['champion:Jinx'].revd;
  for (const [dt, n] of [[2.4, 3], [2.6, 2], [5.1, 1], [7.6, 0]] as const) {
    s.runUntil(last + dt);
    assert.equal(revd(), n, `${dt} s after the last minigun attack`);
  }
});

test('rockets: 110% AD, 20 mana, rocket windup and missile; splash on other targets is proc damage without on-hit', () => {
  const s = make({ items: [3153], targets: [{ hp: 1e6 }, { hp: 1e6 }] });
  run(s, [{ do: 'Q' }, { do: 'AA', targets: 2 }]);
  const [hit] = from(s, 'champion:Jinx:AA');
  near(hit.raw, s.stat('ad') * 1.1, 'rocket damage');
  const start = starts(s, 'AA (rockets)')[0];
  near(hit.t - start, (0.27 / 1.6) / asWith({ items: [3153] }) + 500 / 2000, 'windup 16.875% (AS at the start) and a 2000 units/s missile');
  near(s.manaSpent, 20, 'one rocket costs 20 mana');
  const [splash] = from(s, 'champion:Jinx:Q');
  near(splash.raw, hit.raw, 'splash = pre-mitigation damage to the primary target');
  assert.equal(splash.target, 1);
  assert.deepEqual(splash.tags, ['Proc', 'AOE']);
  assert.ok(from(s, 'item:3153').every((d) => d.target === 0), 'BotRK only on the primary target');
});

test('Q is a toggle, not a cast: no Spellblade from it; W arms it (📖 wiki)', () => {
  const s = run(make({ items: [3057], ranks: { Q: 1, W: 1 } }), [{ do: 'Q' }, { do: 'AA' }]);
  assert.equal(from(s, 'item:3057').length, 0, 'Q does not arm Sheen');
  const w = run(make({ items: [3057], ranks: { Q: 1, W: 1 } }), [{ do: 'W' }, { do: 'AA' }]);
  assert.equal(from(w, 'item:3057').length, 1, 'W arms Sheen');
});

test('W: cast 0.6 s without bonus AS, 0.4 s at 250% (📖 wiki), then the missile; slows', () => {
  const s = run(make({ ranks: { W: 1 } }), [{ do: 'W' }]);
  const [w] = from(s, 'champion:Jinx:W');
  near(w.t, 0.6 + 500 / 3300, 'no bonus AS: 0.6 s cast');
  assert.ok(s.hasCC(s.target, 'slow') || s.target.cc.some((c) => c.type === 'slow'), 'slow applied');
  const fast = make({ ranks: { W: 1 } });
  fast.build.sheet.bonus.attackSpeed = 3; // way over 250%
  run(fast, [{ do: 'W' }]);
  near(from(fast, 'champion:Jinx:W')[0].t, 0.4 + 500 / 3300, 'minimum 0.4 s');
});

test('E: no cast time, explodes after landing and arming, roots every target hit', () => {
  const s = run(make({ ranks: { E: 1 }, targets: [{}, {}] }), [{ do: 'E', targets: 2 }]);
  const e = from(s, 'champion:Jinx:E');
  assert.equal(e.length, 2);
  near(e[0].t, 0.9, 'land 0.4 + arm 0.5');
  assert.ok(s.targets.every((t) => t.cc.some((c) => c.type === 'root' && Math.abs(c.until - c.t - 1.5) < 1e-9)), 'root 1.5 s');
});

test('R: base damage grows over 1500 units, missing-health part is always full, other targets take 80% (📖 wiki)', () => {
  const far = make({ ranks: { R: 1 }, distance: 3000, targets: [{ hp: 2000 }, { hp: 2000 }] });
  far.targets.forEach((t) => (t.damageTaken = 1000));
  run(far, [{ do: 'R', targets: 2 }]);
  const [main, area] = from(far, 'champion:Jinx:R');
  const max = far.calc('R', 'DamageMax'), floor = far.calc('R', 'DamageFloor');
  near(main.raw, max + 0.25 * 1000, 'full base + 25% of 1000 missing HP');
  near(area.raw, main.raw * 0.8, 'area 80%');
  near(main.t, 0.6 + 1350 / 1700 + 1650 / 2200, 'cast 0.6 s, then 1700 → 2200 units/s');
  const close = run(make({ ranks: { R: 1 }, distance: 750 }), [{ do: 'R' }]);
  near(from(close, 'champion:Jinx:R')[0].raw, floor + (max - floor) * 0.5, 'half way to 1500 units');
});

test('Get Excited!: a champion takedown adds a stack (AS × 1.25); a non-champion does not', () => {
  near(asWith({ state: { excited: 1 } }), 0.625 * 1.25, '× 1.25');
  // the attack timer uses the AS at an attack's start: attack 2 (after the kill) sets the gap to attack 3
  // the fight goes on after the kill (endOnKill: false), as against a respawning dummy
  const kill = run(make({ targets: [{ hp: 50 }], endOnKill: false }), AA(3));
  const t = starts(kill, 'AA (minigun)');
  near(t[2] - t[1], 1 / asWith({ state: { revd: 1, excited: 1 } }), 'the 2nd attack has the stack (the 1st killed the target)');
  assert.ok(kill.log.some((e) => e.text === 'target HP reached 0'));
  const minion = run(make({ targets: [{ hp: 50, champion: false }], endOnKill: false }), AA(3));
  const m = starts(minion, 'AA (minigun)');
  near(m[2] - m[1], 1 / asWith({ state: { revd: 1 } }), 'no stack from a non-champion');
});

test('weapon form on the timeline: minigun from the start, Q switches (the end state names the form after the last step)', () => {
  const s = run(make(), [{ do: 'AA' }, { do: 'Q' }, { do: 'AA' }, { wait: 1 }, { do: 'Q' }, { do: 'AA' }]);
  assert.deepEqual(s.forms.map((f) => f.form), ['minigun', 'rockets', 'minigun']);
  assert.equal(s.forms[0].start, 0);
  const switches = starts(s, 'Q Switcheroo! (rockets)').concat(starts(s, 'Q Switcheroo! (minigun)'));
  near(s.forms[1].start, switches[0], 'the rocket form starts at the first Q');
  near(s.forms[0].end!, s.forms[1].start, 'no gap');
  const r = run(make({ state: { rockets: true } }), [{ do: 'AA' }]);
  assert.equal(r.forms[0].form, 'rockets', 'a fight that starts with rockets');
});
