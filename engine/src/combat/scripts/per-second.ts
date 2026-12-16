// Stacks gained every second (Grasp of the Undying, Titanborn): from the moment the script runs, one stack every
// `interval` s (default 1) up to `max`, each one marked on the timeline. Running it again starts the count over
// (Grasp: the attack that uses the stacks). A card control (`control`) follows the count, and the count starts from
// the control's value (a fight that starts pre-stacked, docs/UI_LISTS.md §1.5).
//
// Card use: {"script": "perSecond", "counter": id, "max": expr, "control"?: id, "label"?: text, "interval"?: expr}.
// The stacks do not expire: the simulated fight is one continuous champion combat.

import { evalExpr, type Expr } from '../../effects.ts';
import { stackKey, stackMark } from '../procs.ts';
import type { ProcScript } from './index.ts';

export const perSecond: ProcScript = (pc, params) => {
  const { sim, src } = pc;
  const env = pc.env();
  const id = String(params.counter);
  const max = evalExpr(params.max as Expr, env);
  const interval = params.interval === undefined ? 1 : evalExpr(params.interval as Expr, env);
  const control = params.control === undefined ? undefined : String(params.control);
  const label = String(params.label ?? src.name);
  const key = stackKey(src, id, false);
  const run = `perSecond:${key}`;
  const generation = ((pc.procs.memory.get(run) as number | undefined) ?? 0) + 1;
  pc.procs.memory.set(run, generation);
  const set = (n: number) => control && sim.setState(src.key, control, n);
  const preset = control ? Number(sim.state[src.key]?.[control] ?? 0) : 0;
  if (sim.stacks.count(key) < preset) sim.addStacks(key, preset - sim.stacks.count(key), max, Infinity, 'refresh', set || undefined);
  const tick = (t: number) =>
    sim.at(t, () => {
      if (pc.procs.memory.get(run) !== generation || sim.over) return;
      const n = sim.stacks.count(key);
      if (n >= max) return;
      sim.addStacks(key, 1, max, Infinity, 'refresh', set || undefined);
      stackMark(sim, src, label, n + 1, max);
      if (n + 1 < max) tick(t + interval);
    });
  if (sim.stacks.count(key) < max) tick(sim.now + interval);
};
