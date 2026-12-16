// Summon Aery (wiki + Practice Tool 2026-12-10): she pounces to the target in 0.45 s and deals her damage on arrival,
// lingers there (✔ measured 1.63 s; wiki: "slightly less than" 2 s), then flies back to the champion and cannot be
// sent again until she is back. The return starts slow and speeds up (wiki): 200 / 300 / 600 units/s at levels
// 1–5 / 6–10 / 11+, +10 per 51 units flown, and +2000 per 51 units once within 200 units of the champion.
// ✔ Xerath lvl 3: return 4.0 s from ~1450 units (formula 4.15 s), 1.57 s from 525 (formula 1.50 s).
// The champion does not move, so she flies back the full distance.
//
// Card use: on "damage". Params: amount (Expr), damageType.

import { evalExpr, type DamageKind, type Expr } from '../../effects.ts';
import type { ProcScript } from './index.ts';

const POUNCE = 0.45;
const LINGER = 1.63;
const NEAR = 200;
const ACCEL = 10 / 51;
const ACCEL_NEAR = (10 + 2000) / 51;

/** Time to fly back `distance` units: speed grows linearly with the distance flown, so t = ln(v_end / v_start) / k. */
export function aeryReturnTime(distance: number, level: number): number {
  const v0 = level >= 11 ? 600 : level >= 6 ? 300 : 200;
  const far = Math.max(0, distance - NEAR);
  const v1 = v0 + ACCEL * far;
  const v2 = v1 + ACCEL_NEAR * Math.min(distance, NEAR);
  return Math.log(v1 / v0) / ACCEL + Math.log(v2 / v1) / ACCEL_NEAR;
}

export const aery: ProcScript = (pc, p) => {
  const { sim, src, trigger, target } = pc;
  const key = `${src.key}:aery`;
  const back = pc.procs.memory.get(key) as number | undefined;
  if (back !== undefined && sim.now < back - 1e-9) return;
  const arrive = sim.now + POUNCE;
  sim.at(arrive, () =>
    sim.damage({ key: src.key, label: pc.label, type: p.damageType as DamageKind, raw: evalExpr(p.amount as Expr, pc.env()), tags: ['Proc'], instance: trigger.instance, target }));
  pc.procs.memory.set(key, arrive + LINGER + aeryReturnTime(sim.distance, sim.sheet.level));
};
