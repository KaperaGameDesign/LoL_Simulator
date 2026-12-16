// Energized (Statikk Shiv, Rapid Firecannon, Stormrazor, Voltaic Cyclosword): attacks build Energize stacks
// (✔ 6 per attack, 100 needed: the 18th attack is Energized again); 1 more per 24 units of walking or Flash (✔ M2).
// At 100 the next attack is Energized: at its windup end the script marks it ({"marked": "energized"}), and when it
// hits the script announces an "energized" trigger once, so every Energized item reacts to the same attack.
// Rageblade's extra on-hit adds no stacks, but it is the attack's first on-hit: it takes a charge the attack carries,
// and also a charge the same attack has just completed, so that attack is Energized at once (✔ Practice Tool:
// Statikk, RFC).
// Voltaic's Galvanize (param galvanize, on "beforeDamage" of ability damage): an ability hit uses up the charge and
// announces "energized" too, so all Energized items react to it (✔ Statikk included), before the hit's own damage
// (📖 wiki: Firmament's lethality and damage come first, so the ability hit gets the lethality).
// One counter for all Energized items: each attack counts once, however many Energized items call this script.
//
// Card use: on "start", "attack", "hit" (and "beforeDamage" with galvanize). Params: extra (more stacks per attack, Statikk's Electroshock), galvanize.

import { evalExpr, inDamageClass, type Expr } from '../../effects.ts';
import type { Sim } from '../sim.ts';
import type { ProcScript } from './index.ts';

/** Stacks per attack and stacks needed (wiki: Energized; not in the data; ✔ Practice Tool). */
const PER_ATTACK = 6;
const MAX = 100;
const ARMED = 'arm:energized';

export interface EnergizeState {
  remainder: number;
  stacks: number;
  /** Last attack counted, and the extra stacks already added for it. */
  instance: number;
  extra: number;
  started: boolean;
}

export const newCharge = (): EnergizeState => ({ stacks: 0, remainder: 0, instance: -1, extra: 0, started: false });

const armed = (sim: Sim) => sim.stacks.count(ARMED) > 0;

const STEP = 24;
export function distanceToCharge(sim: Sim) {
  return !sim.hooks?.listens?.('energized') || armed(sim) ? Infinity : (MAX - sim.charge.stacks) * STEP - sim.charge.remainder;
}

/** Walking and verified displacements share the fractional distance. A blink has zero duration. */
export function travelCharge(sim: Sim, units: number, start = sim.now, end = sim.now) {
  if (!(units > 0)) return;
  if (distanceToCharge(sim) === Infinity) return;
  const s = sim.charge;
  const distance = s.remainder + units;
  const count = Math.floor((distance + 1e-7) / STEP);
  // A segment can span several stack thresholds. Place them where they were crossed.
  for (let n = 1; end > start && n <= Math.min(count, MAX - s.stacks); n++) {
    const t = start + (end - start) * Math.min(1, (n * STEP - s.remainder) / units);
    sim.motion.report.energy.push({ t, stacks: s.stacks + n });
  }
  s.remainder = Math.max(0, distance - count * STEP);
  s.stacks += count;
  if (s.stacks >= MAX) {
    sim.addStacks(ARMED, 1, 1, Infinity, 'refresh');
    s.stacks = s.remainder = 0;
  }
}

export function sampleCharge(sim: Sim) {
  if (!sim.hooks?.listens?.('energized')) return;
  const list = sim.motion.report.energy;
  const stacks = armed(sim) ? MAX : sim.charge.stacks;
  if (list.at(-1)?.stacks !== stacks) list.push({ t: sim.now, stacks });
}

export const energize: ProcScript = (pc, params) => {
  const { sim, trigger } = pc;
  const s = sim.charge;
  if (trigger.point === 'start') {
    if (!s.started) sim.addStacks(ARMED, 1, 1, Infinity, 'refresh');
    s.started = true;
    return;
  }
  const announce = (tags: string[]) => {
    if (pc.procs.memory.get('energized:announced') === trigger.instance) return;
    pc.procs.memory.set('energized:announced', trigger.instance);
    sim.fire({ ...trigger, point: 'energized', tags });
  };
  if (trigger.point === 'hit') {
    const mark = pc.procs.memory.get('mark:energized');
    if (mark !== undefined && (mark === trigger.instance || mark === trigger.attack)) {
      pc.procs.memory.delete('mark:energized'); // the first on-hit of the attack takes it, often Rageblade's extra one
      announce(['BasicAttack']);
    } else if (trigger.attack !== undefined && armed(sim)) {
      sim.stacks.clear(ARMED);
      announce(['BasicAttack']);
    }
    return;
  }
  if (trigger.point === 'beforeDamage') {
    if (params.galvanize && inDamageClass(trigger.tags, 'ability') && armed(sim)) {
      sim.stacks.clear(ARMED);
      announce(['ActiveSpell']);
    }
    return;
  }
  if (trigger.point !== 'attack') return;
  if (s.instance !== trigger.instance) {
    // first Energized item to see this attack: a charged attack is used up, otherwise the attack adds stacks
    s.instance = trigger.instance;
    s.extra = 0;
    if (armed(sim)) {
      sim.stacks.clear(ARMED);
      pc.procs.mark('energized', trigger.instance);
      s.extra = Infinity;
      return;
    }
    s.stacks += PER_ATTACK;
  }
  if (armed(sim)) return;
  // several items with extra stacks: the largest counts, they do not add up
  const extra = params.extra === undefined ? 0 : evalExpr(params.extra as Expr, pc.env());
  if (extra > s.extra) {
    s.stacks += extra - s.extra;
    s.extra = extra;
  }
  if (s.stacks >= MAX) {
    sim.addStacks(ARMED, 1, 1, Infinity, 'refresh');
    s.stacks = s.remainder = 0;
  }
};
