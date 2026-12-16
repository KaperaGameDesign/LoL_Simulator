import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadGameData, loadEffectCards, loadBurstPresets } from '../src/load-node.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { installProcs } from '../src/combat/procs.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario } from '../src/combat/scenario.ts';
import session from '../../verification/cases/combat/2026-12-13_aatrox_ahri.json' with { type: 'json' };
const { AT1, AT2, AH1 } = session.observations;

const data = loadGameData(), cards = loadEffectCards();
const ranks = { Q: 5, E: 3, W: 1, R: 2 };
const deps = { data, cards, kits: KITS, loadChampion, loadBurst: loadBurstPresets };
function make(alias: string, opts: { items?: number[]; runes?: number[] } = {}) {
  const s = new Sim(data, cards, { champion: loadChampion(alias), level: 11, ranks, ...opts },
    KITS[alias], [{ hp: 30000 }, { hp: 10 }], { movement: 'approach', distance: 100 });
  installProcs(s);
  return s;
}
function play(s: Sim, ...steps: (string | Action)[]) {
  runTimeline(s, steps.map(x => typeof x === 'string' ? { do: x } : x));
  s.finish();
  return s;
}
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-5, x + ' vs ' + y);

test('Aatrox Burst overlaps Q1 with E, then completes two attacks and all three sweet spots', () => {
  const s = play(make('Aatrox'), ...loadBurstPresets('Aatrox')[0].timeline);
  assert.deepEqual(s.spans.map(x => x.row), ['R','Q','E','W','Q','AA','Q','AA']);
  const [,q,e,w] = s.spans;
  assert.equal(q.start,e.start);
  near(w.start, q.start + 0.6);
  assert.deepEqual(s.spans.filter(x => x.row === 'Q').map(x => x.stage), [1,2,3]);
  const hits = s.damages.filter(d => d.slot === 'Q');
  hits.forEach((d,i) => near(d.raw, (70 + 0.9 * s.stat('ad') * 1.3) * 1.75 * (1 + 0.25 * i)));
  assert.equal(s.damages.filter(d => d.slot === 'W').length, 2);
  assert.equal(s.damages.filter(d => d.slot === 'P').length, 1);
  near(s.heals.find(h => h.label === 'Umbral Dash')!.final, hits[0].final * 0.16 * 1.75);
  assert.deepEqual(KITS.Aatrox.priority, ['R','Q','E','W']);
});

test('Aatrox blade without sweet spot has no airborne, broken W only hits once', () => {
  const s = play(make('Aatrox'), { do: 'Q', sweet: false }, { do: 'W', pull: false });
  near(s.damages[0].raw, s.calc('Q','QDamage'));
  assert.deepEqual(s.target.cc.map(c => c.type), ['slow']);
  assert.equal(s.damages.length, 2);
});

test('Umbral Dash resets AA. Passive applies life steal and has its own cooldown', () => {
  const s = play(make('Aatrox', { items: [3072] }), 'AA','E','AA');
  near(s.spans[2].start, s.spans[0].busyEnd);
  assert.equal(s.damages.filter(d => d.slot === 'P').length, 1);
  assert.equal(s.heals.filter(h => h.kind === 'lifeSteal').length, 3);
});

test('Q stage at the editor cursor survives the deferred expiry. Waiting too long resets Q', () => {
  const base = { name: 'q', level: 11, champion: 'Aatrox', ranks, target: { hp: 100000 } };
  const q = { do: 'Q' };
  const r = runScenario({ ...base, timeline: [q, q] }, deps);
  assert.equal(r.endState?.stages?.Q, 3);
  near(r.endState!.wait.Q, 0.4);
  const old = runScenario({ ...base, timeline: [q, { wait: 4 }, q] }, deps);
  assert.equal(old.spans.at(-1)!.stage, 1);
  near(old.spans.at(-1)!.start, 6.6);
});

test('AT1: cooldown runs under Q1 and Q2, restarts even after a late Q3', () => {
  for (const [steps, left] of [
    [['Q', { wait: 4 }], AT1.afterQ1ExpiryApprox],
    [['Q', 'Q', { wait: 4 }], AT1.afterQ2ExpiryApprox],
    [['Q', 'Q', 'Q'], AT1.afterFastQ3],
    [['Q', { wait: 3.95 }, 'Q', { wait: 3.95 }, 'Q'], AT1.afterSpacedQ3],
  ] as [ActionOrKey[], number][]) {
    const s = play(make('Aatrox'), ...steps);
    assert.deepEqual(s.spans.map(x => x.stage), [1,2,3].slice(0, s.spans.length));
    near(s.inputEnd!.cooldowns.Q - s.timelineEnd!, left);
    assert.equal(s.inputEnd!.stages.Q, 1);
  }
  const hasted = play(make('Aatrox', { items: [3158] }), 'Q', { wait: 4 });
  near(hasted.cooldownUntil.Q - hasted.timelineEnd!, hasted.cooldownOf('Q') - 4);
});

test('AT2: each W hit shortens Deathbringer Stance separately', () => {
  for (const pull of [false, true]) {
    const s = make('Aatrox');
    const refund = Number(AT2.initialHitRefunds) + Number(pull && AT2.pullRefunds);
    const ready = s.calc('P','PCooldown') - refund * s.dv('P','PChargeRate');
    for (const offset of [-0.5, 0.5]) {
      const trial = play(make('Aatrox'), 'AA', { do: 'W', pull }, { wait: ready - 0.25 + offset }, 'AA');
      assert.equal(trial.damages.filter(d => d.slot === 'P').length, offset < 0 ? 1 : 2);
    }
  }
});

test('AH1: three separate Fox-Fire hits at close and longer range', () => {
  const frames = ([sec, frame]: number[]) => sec * AH1.fps + frame;
  for (const sample of [AH1.near, AH1.farther]) {
    const measured = sample.hits.map(hit => (frames(hit) - frames(sample.start)) / AH1.fps);
    // Illustrative ranges only. The second probe assumes 150 orbit radius + ~23 frames of flight.
    const distance = sample === AH1.near ? 100 : 375;
    const r = runScenario({ name: 'AH1', champion: 'Ahri', level: 11, ranks, distance,
      target: { hp: 30000 }, timeline: [{ do: 'W' }] }, deps);
    assert.equal(r.damages.length, 3);
    r.damages.forEach((d,i) => assert.ok(Math.abs(d.t - measured[i]) < 2 / AH1.fps));
  }
});
type ActionOrKey = Action | string;

test('Ahri Burst pays once for Spirit Rush and gets three separate activations', () => {
  const s = play(make('Ahri'), ...loadBurstPresets('Ahri')[0].timeline);
  assert.deepEqual(s.spans.map(x => x.row), ['R','E','Q','W','R','AA','R']);
  assert.deepEqual(s.spans.filter(x => x.row === 'R').map(x => x.stage), [1,2,3]);
  assert.equal(s.manaSpent, 285);
  assert.equal(s.cooldownUntil.R, 120);
  assert.deepEqual(s.motion.report.segments.filter(x => x.kind === 'dash').map(x => x.to), [400,100,400]);
  assert.deepEqual(KITS.Ahri.priority, ['R','E','Q','W','AA']);
  assert.equal(s.target.cc[0].type, 'charm');
  assert.deepEqual(s.damages.filter(d => d.slot === 'W').map(d => d.raw), [40,16,16]);
});

test('Ahri R recasts at zero mana, with a static lock even with haste', () => {
  const s = make('Ahri', { items: [3158] });
  s.mana = 100;
  play(s, 'R','R','R');
  assert.deepEqual(s.spans.map(x => x.start), [0,1,2]);
  assert.equal(s.manaSpent, 100);
  near(s.cooldownUntil.R, s.cooldownOf('R'));
  assert.deepEqual(s.warnings, []);
});

test('Ahri R expires without restarting its full cooldown', () => {
  const s = play(make('Ahri'), 'R', { wait: 16 }, 'R');
  assert.deepEqual(s.spans.map(x => x.stage), [1,1]);
  near(s.spans[1].start,120);
  assert.equal(s.manaSpent,200);
});

test('Ahri takedown extends the window, heals, gives a free fourth dash and refunds the underlying CD', () => {
  const s = play(make('Ahri', { runes: [8224] }), 'R', 'R', { wait: 10 }, { do: 'R', targets: 2 }, { wait: 5 }, 'R');
  assert.equal(s.manaSpent, 100);
  assert.equal(s.spans.length, 4);
  assert.ok(s.spans[3].start > 15 && s.spans[3].start < 20);
  assert.ok(s.cooldownUntil.R < 120 && s.cooldownUntil.R > 60);
  assert.equal(s.heals.filter(h => h.label === 'Essence Theft').length, 1);
});

test('Ahri Q hits either pass independently or both, one mana payment', () => {
  for (const pass of [undefined, 'out', 'back']) {
    const s = play(make('Ahri'), { do: 'Q', pass });
    assert.deepEqual(s.damages.map(d => d.type), pass === 'out' ? ['magic'] : pass === 'back' ? ['true'] : ['magic','true']);
    assert.equal(s.manaSpent,95);
    assert.ok(s.damages.every(d => d.raw === 135));
  }
});

test('Jinx checks the previous launch before choosing a second rocket', () => {
  const s = make('Jinx');
  s.mana = 24;
  play(s, 'Q', 'AA', 'AA');
  assert.deepEqual(s.spans.slice(1).map(a => a.name), ['AA (rockets)', 'AA (minigun)']);
  assert.equal(s.manaSpent,20);
});

test('Xerath cannot fire beyond 10 s. A kill reduces Mana Surge by 3.5 s', () => {
  const s = make('Xerath');
  s.setState('champion:Xerath', 'surgeUsed', true);
  play(s, { do: 'R', targets: 2, interval: 4 });
  assert.equal(s.damages.filter(d => d.target === 0).length, 3);
  near(s.spans[0].busyEnd, 10);
  near(s.icd.readyTime('champion:Xerath:Mana Surge'), 12.5);
});
