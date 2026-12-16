// Katarina kit: daggers, Shunpo, Death Lotus, Voracity (in-game tests K1–K10, verification/CHAMPION_TESTS.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, runTimeline, type Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';
import type { TargetSpec } from '../src/combat/damage.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const kat = loadChampion('Katarina');
const near = (a: number, b: number, msg: string, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b}`);

interface Opts { level?: number; ranks?: Record<string, number>; items?: number[]; runes?: number[]; targets?: TargetSpec[]; distance?: number }
function run(o: Opts, timeline: Action[]) {
  const s = new Sim(data, cards, { champion: kat, level: o.level ?? 6, ranks: o.ranks ?? { Q: 1, W: 1, E: 1, R: 1 }, items: o.items, runes: o.runes },
    KITS.Katarina, o.targets ?? [{ hp: 1e6 }], { distance: o.distance ?? 150, crit: 'never' });
  installProcs(s);
  runTimeline(s, timeline);
  return s;
}
const from = (s: Sim, key: string) => s.damages.filter((d) => d.key === key);
const sum = (s: Sim, key: string) => from(s, key).reduce((a, d) => a + d.final, 0);

test('dagger and E at lvl 6 without items match the game (✔ K1: dagger 95.65; E 48)', () => {
  const s = run({}, [{ do: 'W' }, { do: 'E' }]);
  near(from(s, 'champion:Katarina:P')[0].final, 95.65, 'dagger', 0.01);
  near(from(s, 'champion:Katarina:E')[0].final, 48, 'E', 0.5);
});

test('E: cooldown 11.11 s with 8 AH; a dagger pickup cuts 84% of it at lvl 6 (✔ K1)', () => {
  const s = run({ runes: [5007] }, [{ do: 'E', to: 'target' }]);
  near(s.cooldownUntil.E, 12 * 100 / 108, 'E cooldown with 8 AH', 1e-6);
  const w = run({}, [{ do: 'W' }, { do: 'E' }]);
  near(w.cooldownUntil.E, 12 - 0.84 * 12, 'E at 0 s, pickup at 1.25 s: 84% of the 12 s cooldown removed', 1e-6);
});

test('E to a dagger in the air: the strike now, the pickup when the dagger lands; two separate hits (✔ K4)', () => {
  const s = run({}, [{ do: 'W' }, { do: 'E' }]);
  const [e] = from(s, 'champion:Katarina:E');
  const [p] = from(s, 'champion:Katarina:P');
  near(e.t, 0, 'E at once');
  near(p.t, 1.25, 'dagger when it lands');
  assert.notEqual(e.instance, p.instance);
  const ec = run({ runes: [8112] }, [{ do: 'W' }, { do: 'E' }, { do: 'AA' }, { wait: 2 }]);
  assert.equal(from(ec, 'rune:8112').length, 1, 'E + dagger + AA: Electrocute');
});

test('E resets the attack timer; dagger and E apply on-hit but not on-attack (✔ K3)', () => {
  const s = run({}, [{ do: 'AA' }, { do: 'E', to: 'target' }, { do: 'AA' }]);
  const aa = from(s, 'champion:Katarina:AA');
  const e = from(s, 'champion:Katarina:E')[0];
  assert.ok(aa[1].t - e.t < 0.5, 'second attack right after E (reset), not after the full attack time');
  const rb = run({ items: [3124] }, [{ do: 'W' }, { do: 'E' }, { wait: 2 }]);
  assert.ok(from(rb, 'item:3124').length > 0, 'Rageblade on-hit damage from E and the dagger');
  assert.equal(rb.state['item:3124']?.stacks ?? 0, 0, 'no Rageblade stacks from E or the dagger');
});

test('Q: a blink to its dagger waits for impact, a blink to the target does not', () => {
  for (const to of ['dagger', 'target']) {
    const s = run({}, [{ do: 'Q' }, { do: 'E', to }]);
    const [e] = from(s, 'champion:Katarina:E');
    const [q] = from(s, 'champion:Katarina:Q');
    near(e.t, to === 'dagger' ? q.t : 0.25, to);
    if (to === 'dagger') near(from(s, 'champion:Katarina:P')[0].t, q.t + 1, 'no early pickup');
  }
});

test('Q: bounces 0.15 s apart, the dagger lands 1.0 s after the first hit', () => {
  const s = run({ targets: [{}, {}, {}, {}] }, [{ do: 'Q', targets: 4 }, { do: 'pickup' }]);
  const q = from(s, 'champion:Katarina:Q');
  assert.equal(q.length, 3, 'first target + 2 bounces');
  near(q[0].t, 0.25 + 150 / 1600, 'cast 0.25 s, missile 1600');
  near(q[2].t - q[0].t, 0.3, 'bounces');
  near(from(s, 'champion:Katarina:P')[0].t, q[0].t + 1, 'dagger lands 1.0 s after the first hit');
});

test('R rank 1 at lvl 6 with B. F. Sword: 15 × magic + 16 × physical = 512 (✔ K2b, K9)', () => {
  const s = run({ items: [1038] }, [{ do: 'R' }]);
  const magic = from(s, 'champion:Katarina:R').filter((d) => d.type === 'magic');
  const physical = from(s, 'champion:Katarina:R').filter((d) => d.type === 'physical');
  assert.equal(magic.length, 15);
  assert.equal(physical.length, 16);
  near(magic[0].final, 25, 'magic knife');
  near(physical[0].final, 8.56, 'physical knife: 16% × (1 + 3.125 × 10.82% bonus AS) × 40', 0.01);
  near(sum(s, 'champion:Katarina:R'), 512, 'total', 0.5);
  near(physical[1].t, physical[0].t, 'the extra physical knife comes with the first');
  near(s.busyUntil, 2.5, 'channel 2.5 s');
});

test('R knives: on-hit at 25%, on-attack in full counts (Rageblade stacks), Luden\'s at 25% (✔ K2, K3, K7)', () => {
  const s = run({ items: [3124] }, [{ do: 'R', knives: 4 }]);
  assert.equal(s.log.filter((e) => e.kind === 'proc' && e.text.includes('Seething Strike')).length, 4, 'a Rageblade stack from each knife');
  const wrath = from(s, 'item:3124');
  near(wrath[0].raw, 30 * 0.25, 'Rageblade on-hit at 25%');
  const l = run({ items: [6655] }, [{ do: 'R', knives: 1 }, { wait: 1 }]);
  const q = run({ items: [6655] }, [{ do: 'Q' }, { wait: 1 }]);
  near(from(l, 'item:6655')[0].raw, from(q, 'item:6655')[0].raw * 0.25, "Luden's from a knife");
});

test('Voracity: a champion takedown cuts every cooldown by 15 s, R too (✔ A55); a Shojin stack per knife (✔ A56)', () => {
  const s = run({ targets: [{ hp: 300 }] }, [{ do: 'Q' }, { do: 'W' }, { do: 'R', knives: 15 }]);
  assert.ok(s.log.some((e) => e.text === 'target HP reached 0'));
  assert.ok(s.log.some((e) => e.text.includes('Voracity')), 'Voracity triggered');
  const killT = s.log.find((e) => e.text === 'target HP reached 0')!.t;
  assert.ok(s.cooldownUntil.Q <= killT + 1e-9, 'Q ready (10 s cooldown − 15 s)');
  // R on cooldown (after its channel), then Q kills: R's cooldown drops by 15 s too
  const after = run({ targets: [{ hp: 120 }] }, [{ do: 'R', knives: 3 }, { do: 'Q' }]);
  const noKill = run({ targets: [{ hp: 1e6 }] }, [{ do: 'R', knives: 3 }, { do: 'Q' }]);
  near(noKill.cooldownUntil.R - after.cooldownUntil.R, 15, 'R 15 s shorter');
  const sh = run({ items: [3161] }, [{ do: 'R', knives: 3 }]);
  const knives = sh.damages.filter((d) => d.key === 'champion:Katarina:R' && d.type === 'magic');
  assert.ok(knives[2].dealtMult > knives[1].dealtMult && knives[1].dealtMult > knives[0].dealtMult, 'Shojin grows with each knife');
});
