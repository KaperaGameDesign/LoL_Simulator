// "Applies on-hit effects an additional time" (Guinsoo's Rageblade, Dusk and Dawn): the hit is announced again,
// as a separate hit (its own instance) whose `attack` field names the attack it repeats. All on-hit procs react, the source's own damage included
// (✔ Practice Tool: BotRK, Terminus, which alternates with it), and a Spellblade, Heartsteel or Grasp that is ready is
// used up by whichever comes first, often the repeat (✔). Procs that must not repeat check { "repeat": false }
// (✔ Lethal Tempo, Sundered Sky, Hullbreaker, Fiendhunter). Kraken counts it as an attack (✔).
// The repeat lands `delay` s after the trigger: from an "attack" proc, after the launch whatever the missile's travel
// time (✔ Rageblade: 0.15 s; with a slow missile it lands before the attack); from a "hit" proc, after the hit (Dusk and Dawn 0.2 s, wiki).

import { evalExpr } from '../../effects.ts';
import { currentHp } from '../damage.ts';
import type { ProcScript } from './index.ts';

export const repeatOnHit: ProcScript = (pc, a) => {
  const { sim, trigger } = pc;
  if (trigger.attack !== undefined || (trigger.point !== 'hit' && trigger.point !== 'attack')) return;
  const delay = a.delay === undefined ? 0 : evalExpr(a.delay as any, pc.env());
  const repeat = () => sim.fire({ ...trigger, point: 'hit', tags: ['BasicAttack'], instance: sim.freshInstance(), attack: trigger.instance, targetHp: currentHp(pc.target) });
  if (delay > 0) sim.at(sim.now + delay, repeat);
  else repeat();
};
