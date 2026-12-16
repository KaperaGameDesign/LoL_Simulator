// Lowers the remaining cooldowns of the champion's abilities: by a fraction of what is left (Navori Flickerblade) or by
// seconds (Katarina's Voracity). Params: fraction or seconds (expression), slots (default Q, W, E).

import { evalExpr, type Expr } from '../../effects.ts';
import type { ProcScript } from './index.ts';

export const reduceAbilityCooldowns: ProcScript = (pc, params) => {
  const { sim } = pc;
  const env = pc.env();
  const fraction = params.fraction === undefined ? 0 : evalExpr(params.fraction as Expr, env);
  const seconds = params.seconds === undefined ? 0 : evalExpr(params.seconds as Expr, env);
  for (const slot of (params.slots as string[] | undefined) ?? ['Q', 'W', 'E']) {
    const until = sim.cooldownUntil[slot];
    if (until === undefined || until <= sim.now) continue;
    sim.cooldownUntil[slot] = Math.max(sim.now, until - (until - sim.now) * fraction - seconds);
  }
};
