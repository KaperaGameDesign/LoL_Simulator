import { runDuel, runScenario } from '/src/combat/scenario.ts';
import { autoRanks, computeColumn, data, deps, itemIds, preload, questBoots, rankProblems, scenarioFor, targetFor } from './model.js';
import { stageFor } from '/src/target-presets.ts';
import { rankingStats, targetVariants, variedScore, equip, timeToKill, overallScore, presetScore } from './search.js';

let setup;
function evaluate(candidate, reject) {
  const { col, slots, state, metric } = setup;
  const { order, patch } = candidate;
  const { ids, perks, secondaryPerks, shards } = patch ?? candidate;
  const items = patch?.items ?? equip(col, slots, ids, data.items, reject);
  if (!items) return;
  const build = { ...col, items, perks, secondaryPerks, shards };
  questBoots(build);
  if (build.autoRanks) build.ranks = autoRanks(build);
  const problems = rankProblems(build);
  if (problems.length) return reject(problems[0]);
  const comp = computeColumn(build, state.target, { preview: false });
  const sc = scenarioFor(build, state, comp);
  if (!sc) throw Error('Select a burst preset.');
  const gold = itemIds(build).reduce((sum, id) => sum + (data.items[id]?.price.total ?? 0), 0);
  const stats = setup.columns.map(([key, factor]) => (comp.res.stats[key]?.total ?? 0) * factor);
  const common = { order, gold, stats, patch: { items: build.items, perks, secondaryPerks, shards } };
  const targets = setup.targets ?? [];
  if (!targets.length) return { ...common, ...measure(sc,metric) };
  if (patch) {
    const stage = stageFor(itemIds(build), data.items);
    const values = targets.map((preset,j)=>{
      const variants = targetVariants(targetFor(build,{preset}), build.level, stage);
      return variedScore(variants, target => target === variants[0].target ? candidate.values[j]
        : presetScore(measure({...sc,target},metric),metric,target));
    });
    return { ...candidate, values, score:overallScore(values) };
  }
  const runs = targets.map(preset=>{
    const target = targetFor(build,{preset});
    const result = measure({...sc,target},metric);
    return {result, value:presetScore(result,metric,target)};
  });
  if (runs.length===1) {
    const row = {...common,...runs[0].result};
    if (!setup.vary) return row;
    // Keep exact central stats for display, without the single-fight kill tie-break.
    const {ttk,killed,...rest} = row;
    return {...rest, valuesBase: row.score, centralKill: killed ?? (ttk !== undefined), values:[runs[0].value], score:runs[0].value};
  }
  const values = runs.map(r=>r.value);
  return {...common, evolvedSlots:runs[0].result.evolvedSlots, warning:runs.find(r=>r.result.warning)?.result.warning,
    values, score:overallScore(values)};
}

function measure(sc,metric) {
  if (metric === 'duel') return runDuel(sc, deps);
  const r = runScenario({ ...sc, marginal: false }, deps);
  if (r.pendingStart) throw Error('Add actions after Combat Start.');
  const {damage,dps} = rankingStats(r), protection = r.ally.heal + r.ally.shield;
  const score = { damage, dps, protection }[metric];
  if (!Number.isFinite(score)) throw Error('No finite result.');
  // Damage goal: kills rank first, by DPS up to the kill (search.js compare). DPS as a goal already orders them so.
  const ttk = metric === 'damage' ? timeToKill(r) : undefined;
  const magicBlocked = r.magicBlocked;
  return { evolvedSlots: r.evolvedSlots, magicBlocked, score, damage, dps, protection, ttk, duration: r.duration, warning: r.warnings?.[0] };
}

self.onmessage = async ({ data: message }) => {
  try {
    if (message.setup) {
      setup = message.setup;
      await preload(setup.col.champion);
      self.postMessage({ ready: true });
      return;
    }
    const results = [], reasons = {};
    const reject = reason => { reasons[reason] = (reasons[reason] ?? 0) + 1; };
    let errors = 0, error;
    for (const candidate of message.batch) {
      try {
        const result = evaluate(candidate, reject);
        if (result) results.push(result);
      } catch (e) { errors++; error ??= e.message; }
    }
    self.postMessage({ results, reasons, checked: message.batch.length, errors, error });
  } catch (e) { self.postMessage({ fatal: e.message }); }
};
// model.js awaits its data at module scope. Only accept setup after the handler is installed.
self.postMessage({ loaded: true });
