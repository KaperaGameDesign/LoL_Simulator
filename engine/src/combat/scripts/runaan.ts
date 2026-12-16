// Runaan's Hurricane, Wind's Fury: each basic attack also fires a bolt at another enemy near the target (📖 wiki: the
// closest enemies that are not the target; never the target itself). The bolt is basic damage (life steal applies),
// crits when the attack does (the average crit by default, like the attack), applies on-hit effects, and does not
// trigger on-attack effects. The item formula limits the number of different nearby enemies hit.

import { evalExpr, type Expr } from '../../effects.ts';
import { currentHp } from '../damage.ts';
import type { ProcScript } from './index.ts';

const BOLT_SPEED = 2000;

export const runaan: ProcScript = (pc, a) => {
  const { sim, trigger, src } = pc;
  if (trigger.point !== 'attack' || trigger.attack !== undefined) return;
  const env = pc.env();
  const raw = evalExpr(a.bolt as Expr, env) * (trigger.bolt?.damageMult ?? 1);
  const limit = evalExpr(a.targets as Expr, env);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Invalid bolt count for Runaan');
  const launchDistance = sim.distance;
  for (const target of sim.nearbyEnemies().slice(0, limit)) {
    const splash = trigger.bolt?.splashTargets(target) ?? [];
    sim.at(sim.now + launchDistance / BOLT_SPEED, () => {
      const targetHp = currentHp(target);
      if (sim.endOnKill && targetHp <= 0) return;
      const instance = sim.freshInstance();
      sim.damage({ key: src.key, label: `${src.name}: Wind's Fury bolt`, type: 'physical', raw, launchDistance, tags: ['BasicAttack', 'AOE'], target, instance });
      sim.fire({ point: 'hit', tags: ['BasicAttack'], effectiveness: 1, instance, targetHp, target });
      // Resolve secondary explosions after simultaneous direct hits, once per victim
      // per bolt. A splash cannot apply on-hit effects or fire more bolts.
      if (splash.length) sim.at(sim.now, () => {
        for (const victim of splash) {
          sim.damage({ key: src.key, label: `${src.name}: rocket splash`, type: 'physical', raw, launchDistance,
            tags: ['Proc', 'AOE'], target: victim, instance });
        }
      });
    });
  }
};
