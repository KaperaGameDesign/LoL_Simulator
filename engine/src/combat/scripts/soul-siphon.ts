// Echoes of Helia, Soul Siphon (📖 wiki): 30% of the damage dealt to champions before resistances becomes Soul Charges,
// up to a cap by level; healing or shielding an ally consumes them all to heal that ally for as much. Charges are
// fractional, so they are kept here (not as stacks). Params: `rate`, `max`, `min` (smallest heal), `full` (a control:
// the fight starts with full charges). The heal shows on the item's timeline row, its amount is what was stored.

import { evalExpr } from '../../effects.ts';
import type { ProcScript } from './index.ts';

export const soulSiphon: ProcScript = (pc, a) => {
  const { sim, trigger, src } = pc;
  const env = pc.env();
  const key = `soul:${src.key}`;
  const max = evalExpr(a.max as any, env);
  const now = Number(pc.procs.memory.get(key) ?? 0);
  if (trigger.point === 'start') {
    if (a.full && env.vars[a.full as string]) pc.procs.memory.set(key, max);
  } else if (trigger.point === 'damage' && trigger.damage && pc.target.champion) {
    pc.procs.memory.set(key, Math.min(max, now + evalExpr(a.rate as any, env) * trigger.damage.raw));
  } else if (trigger.point === 'allyHealed' && now >= evalExpr((a.min ?? 0) as any, env)) {
    pc.procs.memory.set(key, 0);
    sim.heal(src.key, `${src.name}: Soul Siphon (${Math.round(now)} charges)`, now, true);
  }
};
