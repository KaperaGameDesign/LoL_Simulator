// Run from engine with node --experimental-strip-types --no-warnings tools/audit.ts
// Read-only diagnostic probes. No changes to the game data, reports or default test suite.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir, ROOT, loadChampion, loadEffectCards, loadGameData, loadBurstPresets } from '../src/load-node.ts';
import { KITS } from '../src/combat/kits/index.ts';
import { runScenario, type Scenario } from '../src/combat/scenario.ts';
import { Sim, type Action } from '../src/combat/sim.ts';
import { effectValues } from '../src/combat/display.ts';
import { survival, survivalWindow } from '../src/combat/survival.ts';

const deps = { loadChampion, loadBurst: loadBurstPresets, cards: loadEffectCards(), data: loadGameData(), kits: KITS };
function run(champion: string, moves: (string | Action)[], opts: Partial<Scenario> = {}) {
  const kit = KITS[champion];
  const ranks = Object.fromEntries(Object.entries({ Q: 5, W: 5, E: 5, R: 3 }).map(([slot, usual]) =>
    [slot, (kit?.rankCap?.(slot, 18) ?? usual) + (kit?.freeRanks?.[slot] ?? 0)]));
  const timeline = moves.map(x => typeof x === 'string' ? { do: x } : x);
  return runScenario({
    name: 'audit', champion, level: 18, ranks,
    target: { hp: 50000 }, distance: 100, ...(opts.burst || opts.priority ? {} : { timeline }), ...opts,
  }, deps);
}

console.log(deps.data.meta.version, deps.cards.size, 'cards');
let n = 0;
const issues: string[][] = [];
function check(r: ReturnType<typeof run>, key: string) {
  n++;
  const values = [r.duration, r.totalDamage, r.totalHeal, r.mana.left, ...r.damages.map(x => x.final)];
  if (!values.every(Number.isFinite)) issues.push([key, 'non-finite result']);
  if (Math.abs(r.bySource.reduce((a, b) => a + b.damage, 0) - r.totalDamage) > 1e-5) issues.push([key, 'sum']);
  for (const w of r.warnings) if (/unsupported|missing|unknown|no formula/i.test(w)) issues.push([key, w]);
}
for (const file of readdirSync(join(dataDir(), 'champions')).filter(f => f.endsWith('.json'))) {
  check(run(file.slice(0, -5), ['AA', 'AA']), file);
}
console.log(n, 'champions');
for (const [key, card] of deps.cards) {
  const [type, id] = key.split(':');
  if (type === 'champion') continue;
  const opts = type === 'misc' ? { misc: [key] } : { [type + 's']: [+id] };
  const active: Action[] = card.procs?.some(p => p.on === 'active') ? [{ do: 'active', [type]: +id }] : [];
  for (const c of Object.keys(KITS)) {
    try {
      check(run(c, ['AA', 'Q', 'W', 'E', ...active, 'AA', 'AA', 'R', 'AA'].filter(x => !KITS[c].noAction?.includes(x)), opts), c + ' ' + key);
    } catch (e) {
      issues.push([c, key, String(e)]);
    }
  }
}
for (const file of readdirSync(join(ROOT, 'scenarios')).filter(f => f.endsWith('.json'))) {
  const sc = JSON.parse(readFileSync(join(ROOT, 'scenarios', file), 'utf8'));
  check(runScenario(sc, deps), file);
}
console.log(n, 'smoke runs, issues:', issues.length, issues.slice(0, 12));
if (issues.length) process.exitCode = 1;

// Observations for docs/AUDIT_2026-12-12.md. These do not assert the buggy output as correct.
const log = (label: string, ...values: unknown[]) => console.log(label, ...values);
function rejection(label: string, fn: () => unknown) {
  try { fn(); log(label, 'unexpectedly accepted'); process.exitCode = 1; }
  catch (e) { log(label, String(e)); }
}
rejection('Zero HP', () => run('Jinx', ['AA', 'AA', 'AA'], { items: [6672], target: { hp: 0 } }));
for (const gap of [0, 1.2]) {
  const r = run('Katarina', ['W', 'E', ...(gap ? [{wait:gap}] : []), 'E']);
  log('Katarina gap, E2 start, damage', gap, r.spans.at(-1)?.start, r.totalDamage);
}
for (const runes of [[], [8008]]) {
  const r = run('Jinx', ['AA'], {runes});
  log('Jinx runes, duration, last heal, full HPS', runes, r.duration, r.heals.at(-1)?.t, r.hps);
}
const bolts = run('Jinx', ['Q', 'AA', 'AA', 'AA'], {items: [3085], distance: 600});
log('Runaan main, secondary, raw log sum', bolts.totalDamage, bolts.secondTarget?.damage, bolts.damages.reduce((s, d)=>s+d.final, 0));
const bork = run('Jinx', ['AA'], {items: [3085, 3153], target: {hp: 3000}});
log('BotRK by target', bork.damages.filter(d=>d.key==='item:3153').map(d=>[d.target, d.raw]));
const burst = run('Jinx', [], {burst: 'W E rockets R'});
log('Jinx preset target count', burst.targets.length);
const sc: Scenario = { name: 'end marker', champion: 'Xerath', level: 11, ranks: { Q: 5 }, timeline: [{ do: 'Q' }], combatStart: 1 };
const marker = runScenario(sc, deps);
let calls = 0;
try {
  survival(sc, { ...deps, loadChampion: (alias) => {
    if (++calls > 100) throw new Error('Stopped by audit after 100 reruns');
    return loadChampion(alias);
  } }, marker);
} catch (error) {
  console.log('Survival with end marker', String(error));
}
log('End marker start, duration', marker.combatStartAt, marker.duration);
const late = run('Xerath', ['Q', {wait: 2}, 'E'], {distance: 1050, combatStart: 2});
log('Last impact, survival window', late.damages.at(-1)?.t, survivalWindow(late));
const short = run('Jinx', ['AA'], {incoming: {type: 'physical', dps: 100, until: 0.1, attacks: {attackSpeed: 1, critChance: 0}}});
log('Strikes by 0.1 at 1 attack/s', short.self.struck);
const low = run('Jinx', [], {movement: 'kite', priority: ['AA'], seconds: 30, state: {'champion:Jinx': {rockets:true}}, items: [3006, 3094, 3085, 3124, 3091], runes: [8008], level: 11, ranks: {Q: 5, W: 3, E: 1, R: 2}});
log('Rocket mana, first warning', low.mana, low.warnings[0]);
const double = run('Jinx', [{do: 'active', summoner: 7}, {do: 'active', summoner: 7}], {summoners: [7], runes: [8275]});
log('Heal starts, heals, warnings', double.spans.map(s=>s.start), double.heals.filter(h=>h.key==='summoner:7'), double.warnings);
const s = new Sim(deps.data, deps.cards, {champion:loadChampion('Jinx'), level: 1, items: [3084]}, KITS.Jinx, {hp: 50000});
const heart = run('Jinx', [{wait: 3}, 'AA'], {level: 1, ranks: {Q: 1}, items: [3084]});
log('Heartsteel preview, actual HP gain', effectValues(s).get('item:3084')?.at(-1)?.min, heart.statSamples.at(-1)!.stats.hp-heart.statSamples[0].stats.hp);
s.addStacks('test', 1, 1, 1.0000004, 'refresh');
s.runUntil(5);
log('Expired stacks still present', s.stacks.count('test'));
const ch = loadChampion('Xerath');
delete ch.spells.Q.spells[ch.spells.Q.root].dataValues.BaseDamage;
rejection('Missing BaseDamage', () => runScenario({name: 'missing', champion: 'Xerath', level: 18, ranks: {Q: 5}, distance: 100, timeline: [{do: 'Q'}]}, {...deps, loadChampion:()=>ch}));
