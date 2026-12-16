// Proc scripts: effects too specific for the card vocabulary (effects/README.md -> "script").
// A script gets the proc context (sim, source, trigger, expression environment) and its action's parameters.

import type { ProcContext } from '../procs.ts';
import { aery } from './aery.ts';
import { energize } from './energize.ts';
import { perSecond } from './per-second.ts';
import { reduceAbilityCooldowns } from './reduce-ability-cooldowns.ts';
import { repeatOnHit } from './repeat-on-hit.ts';
import { runaan } from './runaan.ts';
import { soulSiphon } from './soul-siphon.ts';
import { stormsurge } from './stormsurge.ts';

export type ProcScript = (pc: ProcContext, params: Record<string, unknown>) => void;

export const SCRIPTS: Record<string, ProcScript> = { aery, energize, perSecond, reduceAbilityCooldowns, repeatOnHit, runaan, soulSiphon, stormsurge };
