// Fight start: pre-stacked combat state (docs/UI_LISTS.md §1.5) and charges before the fight (Energized, Heartsteel,
// Dead Man's Plate). These tests check engine rules, not item numbers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadChampion, loadEffectCards, loadGameData } from '../src/load-node.ts';
import { installProcs } from '../src/combat/procs.ts';
import { Sim, emptyKit, runTimeline, type Action } from '../src/combat/sim.ts';
import { KITS } from '../src/combat/kits/index.ts';

const data = loadGameData('pbe');
const cards = loadEffectCards();
const jinx = loadChampion('Jinx');
const garen = loadChampion('Garen');

type State = Record<string, Record<string, number | boolean>>;
interface Opts { champion?: any; items?: number[]; runes?: number[]; state?: State; kit?: boolean }
function make(opts: Opts) {
  const champion = opts.champion ?? garen;
  const kit = opts.kit ? KITS[champion.alias] : emptyKit(champion.alias);
  const s = new Sim(data, cards, { champion, level: 11, ranks: { Q: 1 }, items: opts.items, runes: opts.runes, state: opts.state }, kit, { hp: 1e6 }, { distance: 125, crit: 'never' });
  installProcs(s);
  return s;
}
function fight(opts: Opts, timeline: Action[]) {
  const s = make(opts);
  runTimeline(s, timeline);
  return s;
}
/** The fight up to time t only, so stacks can be read before they expire (runTimeline runs every event to the end). */
function upTo(opts: Opts, t: number, act?: (s: Sim) => void) {
  const s = make(opts);
  s.fire({ point: 'start', tags: [], effectiveness: 1, instance: 0 });
  s.kit.start?.(s);
  act?.(s);
  s.runUntil(t);
  return s;
}
const from = (s: Sim, key: string) => s.damages.filter((d) => d.key === key);
const control = (s: Sim, source: string, id: string) => s.build.controls.find((c) => c.source === source && c.control.id === id)?.value;

test('combat-state controls are marked: the setup shows game state, the fight builds combat state', () => {
  const combat = [...cards.values()].flatMap((c) => (c.controls ?? []).filter((x) => x.combat).map((x) => `${c.source}:${x.id}`));
  for (const k of ['rune:8010:stacks', 'rune:8008:stacks', 'item:3124:stacks', 'champion:Jinx:revd', 'item:3087:charged']) assert.ok(combat.includes(k), k);
  for (const k of ['item:3003:charged', 'item:3041:glory', 'rune:8128:souls']) assert.ok(!combat.includes(k), `${k} is game state`);
});

test('pre-stacked Conqueror: full stacks at 0 s, they last BuffDuration from the start and then drop', () => {
  const pre = { runes: [8010], state: { 'rune:8010': { stacks: 12 } } };
  assert.equal(control(upTo(pre, 4.9), 'rune:8010', 'stacks'), 12, 'still stacked at 4.9 s');
  const late = upTo(pre, 5.1);
  assert.equal(control(late, 'rune:8010', 'stacks'), 0, 'gone after BuffDuration (5 s) without hits');
});

test('pre-stacked Rageblade: an attack keeps the stacks at max (the first hit does not restart them at 1)', () => {
  const s = upTo({ items: [3124], state: { 'item:3124': { stacks: 4 } } }, 1, (x) => x.basicAttack());
  assert.ok(from(s, 'champion:Garen:AA').length === 1, 'the attack landed');
  assert.equal(control(s, 'item:3124', 'stacks'), 4);
  const fresh = upTo({ items: [3124] }, 1, (x) => x.basicAttack());
  assert.equal(control(fresh, 'item:3124', 'stacks'), 1);
});

test('Energized and Dead Man\'s Plate start charged, Heartsteel not (3 s near the target first); the combat-start option changes them', () => {
  const first = (s: Sim, key: string) => from(s, key).filter((d) => d.t < 2).length;
  assert.equal(first(fight({ items: [3087] }, [{ do: 'AA' }]), 'item:3087'), 1, 'Statikk: Energized first attack');
  assert.equal(first(fight({ items: [3087], state: { 'item:3087': { charged: false } } }, [{ do: 'AA' }]), 'item:3087'), 0, 'Statikk: not charged');
  assert.equal(from(fight({ items: [3742] }, [{ do: 'AA' }]), 'item:3742').length, 1, 'DMP: Shipwrecker');
  assert.equal(from(fight({ items: [3742], state: { 'item:3742': { charged: false } } }, [{ do: 'AA' }]), 'item:3742').length, 0, 'DMP: no Momentum');
  assert.equal(from(fight({ items: [3084], state: { 'item:3084': { charged: true } } }, [{ do: 'AA' }]), 'item:3084').length, 1, 'Heartsteel: charged');
  // not charged (default): the target has to be nearby for 3 s, so an attack at 0 s does nothing and one after 3 s procs
  const hs = fight({ items: [3084] }, [{ do: 'AA' }, { wait: 3 }, { do: 'AA' }]);
  const procs = from(hs, 'item:3084');
  assert.equal(procs.length, 1);
  assert.ok(procs[0].t >= 3, `Heartsteel after 3 s (${procs[0].t})`);
});

test('Jinx with pre-stacked Rev\'d up: the stacks decay on their timer from 0 s', () => {
  const pre = { champion: jinx, kit: true, state: { 'champion:Jinx': { revd: 3 } } };
  assert.equal(control(upTo(pre, 2.4), 'champion:Jinx', 'revd'), 3);
  assert.equal(control(upTo(pre, 2.6), 'champion:Jinx', 'revd'), 2, 'one stack gone after MinigunAttackSpeedDuration (2.5 s, ✔ A53)');
});
