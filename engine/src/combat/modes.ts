// Fight modes (docs/UI_PLAN.md §4). Custom input and burst run a timeline (runTimeline); naive sustained picks the
// next action itself from a priority list.

import { ActionSkipped, FightOver, runTimeline, type Action, type Sim } from './sim.ts';

const EPS = 1e-9;
/** Default length of a sustained fight (s). */
export const SUSTAINED_SECONDS = 30;
/** Safety limit: actions in one sustained fight. */
const MAX_ACTIONS = 2000;
const NO_ACTIVES: ReadonlySet<string> = new Set();

/**
 * Mode 1, naive sustained: after each action, the first available entry of the list (literal priority, D6).
 * "AA" is always available (it at most waits for the attack timer), so it blocks every entry below it; an entry above
 * it that becomes ready while the attack waits for its timer goes first.
 * An ability is available when it is learned, off cooldown and affordable. With nothing available it waits for the
 * first ability to become available. Ends after `seconds` (no action starts later and damage after it is not
 * counted) or when the primary target dies.
 * With `autoActives` a ready item active in range goes before the list.
 */
export function runSustained(sim: Sim, priority: string[], seconds = SUSTAINED_SECONDS, attackMode?: string) {
  sim.deadline = seconds;
  sim.fire({ point: 'start', tags: [], effectiveness: 1, instance: 0 });
  sim.kit.start?.(sim);
  const unknown = priority.filter((p) => p !== 'AA' && !sim.kit.actions[p]);
  for (const p of unknown) sim.warn(`Sustained: no action "${p}" for ${sim.kit.alias}, skipped`);
  const skills = priority.filter((p) => p !== 'AA' && sim.kit.actions[p] && sim.rank(p) > 0);
  const list = priority.filter((p) => p === 'AA' || skills.includes(p));

  /** When an entry can start (Infinity: never in this fight). */
  const readyAt = (name: string, t: number): number => {
    if (name === 'AA') return Math.max(t, sim.nextAttackAt);
    const cd = Math.max(t, sim.cooldownUntil[name] ?? 0, sim.kit.sustainedReady?.(sim, name, list) ?? 0);
    const cost = sim.castManaCost(name);
    const missing = cost - sim.resourceLeft;
    if (missing <= EPS) return cd;
    const regen = sim.stat(sim.usesEnergy ? 'energyRegen' : 'manaRegen');
    return regen > 0 ? Math.max(cd, t + missing / regen) : Infinity;
  };

  const blocked = new Set<string>();
  let actions = 0;
  let iterations = 0;
  try {
    while (!sim.over && actions < MAX_ACTIONS) {
      if (++iterations > 50000) throw new Error('Sustained rotation stalled');
      const t = Math.max(sim.now, sim.busyUntil);
      if (t >= seconds - EPS) break;
      sim.runUntil(t);
      // automatic item actives count as actions of their own
      if (sim.useReadyActives(NO_ACTIVES, () => actions++)) {
        blocked.clear();
        continue;
      }
      // literal priority: the first entry ready now; AA counts as ready (it waits for its timer)
      const pick = list.find((p) => !blocked.has(p) && (p === 'AA' || readyAt(p, t) <= t + EPS));
      if (!pick) {
        const next = Math.min(sim.nextEvent(), ...list.filter(p => !blocked.has(p)).map((p) => readyAt(p, t)));
        if (!Number.isFinite(next) || next >= seconds - EPS) break;
        sim.runUntil(next);
        blocked.clear();
        continue;
      }
      if (pick === 'AA') {
        // the attack waits for its timer: an ability above AA that is ready before the attack starts goes first
        const aa = readyAt('AA', t);
        // A projectile still in flight can refund mana or cooldowns while we wait for this attack.
        // Only defer the decision in range, so an approach can still begin during the attack timer.
        if (list.indexOf('AA') > 0 && sim.distance <= sim.stat('attackRange') &&
            sim.nextEvent() < Math.min(aa, seconds) - EPS) {
          sim.runUntil(sim.nextEvent());
          blocked.clear();
          continue;
        }
        const sooner = list.slice(0, list.indexOf('AA')).filter(p => !blocked.has(p)).map((p) => readyAt(p, t)).filter((r) => r <= aa + EPS);
        if (sooner.length && Math.min(...sooner) < seconds - EPS) {
          sim.runUntil(Math.min(sim.nextEvent(), ...sooner));
          blocked.clear();
          continue;
        }
        if (aa >= seconds - EPS) break;
      }
      actions++;
      sim.activation = actions - 1;
      sim.currentAction = pick;
      try {
        (sim.kit.actions[pick] ?? ((s: Sim) => s.basicAttack()))(sim, { do: pick, attackMode });
        blocked.clear();
      } catch (e) {
        if (!(e instanceof ActionSkipped)) throw e;
        blocked.add(pick);
      }
    }
  } catch (e) {
    if (!(e instanceof FightOver)) throw e;
  }
  if (actions >= MAX_ACTIONS) sim.warn(`Sustained: stopped after ${MAX_ACTIONS} actions`);
  sim.activation = -1;
  if (!sim.over) sim.runUntil(seconds);
}

/** A burst combo: a named timeline for one champion (presets/burst/<Champion>.json). */
export interface BurstPreset {
  name: string;
  /** What the combo does, for the UI. */
  description?: string;
  timeline: Action[];
}

/** Mode 2, naive burst: the preset's timeline; its length comes from the combo itself. */
export function runBurst(sim: Sim, preset: BurstPreset) {
  runTimeline(sim, preset.timeline);
}
