// Shared delivery for ordinary projectiles and delayed area spells. Damage classification and proc rules
// belong to Kit.hits and Sim.hit, independent of how a hit reaches its target.
import { ccMatches } from '../effects.ts';
import type { Action, Kit, Sim } from './sim.ts';

const windows = new WeakMap<Sim, Record<string, number>>();
/** Temporarily expose the static recast timer instead of the full cooldown. A new window supersedes the old expiry. */
export function recastWindow(s: Sim, slot: string, next: number, ready: number, expires: number, full: number) {
  if (!windows.has(s)) windows.set(s, {});
  const ids = windows.get(s)!;
  const id = ids[slot] = (ids[slot] ?? 0) + 1;
  s.nextStage[slot] = next || 1;
  s.cooldownUntil[slot] = next ? ready : full;
  if (!next) return;
  s.at(expires, () => {
    if (ids[slot] !== id) return;
    s.nextStage[slot] = 1;
    s.cooldownUntil[slot] = s.underlyingCooldown[slot] ?? full;
    delete s.underlyingCooldown[slot];
  }, 'expiry');
}

/** Shared by the sheet and the simulation, including fixed cooldowns and bonus haste for immobilizing hits. */
export function abilityHaste(kit: Kit | undefined, slot: string, stat: (name: string) => number) {
  if (kit?.rules?.[slot]?.fixedCooldown) return 0;
  const immobilizes = Object.entries(kit?.hits ?? {}).some(([id, hit]) =>
    id.split(':')[0] === slot && hit.cc && ccMatches(hit.cc, 'immobilize'));
  return stat(slot === 'R' && !kit?.rules?.[slot]?.basic ? 'ultimateAbilityHaste' : 'basicAbilityHaste') + (immobilizes ? stat('immobilizeHaste') : 0);
}

interface Cast {
  slot: string;
  label: string;
  range: number | ((sim: Sim) => number);
  /** Defaults to mCastTime, then spellCastTime. Dynamic times are sampled after waiting for range and CD. */
  castTime?: (sim: Sim) => number;
}

type Projectile = Cast & {
  /** Name of the missile subspell containing its speed. */
  missile: string;
  origin?: 'start' | 'release';
  /** Called only for a launched projectile expected to connect. The hit still belongs to the impact event. */
  onLaunch?: (sim: Sim, action: Action, impactAt: number) => void;
} & ({
  /** The root spell's damage calculation, evaluated on impact. */
  damage: string;
  ccDuration?: (sim: Sim, launchDistance: number) => number;
} | {
  impact: (sim: Sim, action: Action, launchDistance: number) => void;
});

/** Ordinary cast only. Instant casts preserve an overlapping action's existing lock. */
function cast(sim: Sim, spec: Cast, onRelease: (startDistance: number) => void) {
  const { slot, label } = spec;
  const range = typeof spec.range === 'number' ? spec.range : spec.range(sim);
  if (!Number.isFinite(range) || range < 0) throw new Error(`${label}: invalid range`);
  const start = sim.begin(label, slot, range);
  const startDistance = sim.distance;
  const spell = sim.spell(slot);
  const castTime = spec.castTime ? spec.castTime(sim) : spell?.mCastTime ?? spell?.spellCastTime;
  if (!Number.isFinite(castTime) || castTime < 0) throw new Error(`${label}: invalid cast time`);
  sim.spendMana(slot);
  const release = start + castTime;
  const finish = () => {
    sim.startCooldown(slot, release);
    sim.castDone(slot);
    onRelease(startDistance);
  };
  if (castTime === 0) return finish();
  sim.busyUntil = release;
  sim.at(release, finish);
}

/** A straight flight. Default to the primary target and a release-time origin. */
export function projectile(spec: Projectile) {
  const { slot, label } = spec;
  return (sim: Sim, action: Action = {}) => {
    if (!sim.learned(slot)) return;
    const speed = sim.spell(slot, spec.missile)?.missile?.speed;
    if (!Number.isFinite(speed) || speed <= 0) throw new Error(`${label}: invalid missile speed for ${spec.missile}`);
    cast(sim, spec, startDistance => {
      if (action.miss === true) {
        sim.note(`${label}: missed`);
        return;
      }
      const launchDistance = spec.origin === 'start' ? startDistance : sim.distance;
      const impactAt = sim.now + launchDistance / speed;
      spec.onLaunch?.(sim, action, impactAt);
      sim.at(impactAt, () => {
        if ('impact' in spec) return spec.impact(sim, action, launchDistance);
        sim.hit(slot, label, sim.calc(slot, spec.damage), {
          launchDistance, cc: spec.ccDuration?.(sim, launchDistance),
        });
      });
    });
  };
}

interface Area extends Cast {
  delay: (sim: Sim, action: Action) => number;
  damage: string | ((action: Action) => string);
  hitLabel?: (action: Action) => string;
  ccDuration?: (sim: Sim) => number;
}

/** One explosion after release. Each chosen target gets its own damage and CC in the same cast. */
export function delayedArea(spec: Area) {
  const { slot, label } = spec;
  return (sim: Sim, action: Action) => {
    if (!sim.learned(slot)) return;
    cast(sim, spec, () => {
      const delay = spec.delay(sim, action);
      if (!Number.isFinite(delay) || delay < 0) throw new Error(`${label}: invalid impact delay`);
      const calc = typeof spec.damage === 'string' ? spec.damage : spec.damage(action);
      sim.at(sim.now + delay, () => {
        for (const target of sim.targetsHit(action.targets)) {
          sim.hit(slot, spec.hitLabel?.(action) ?? label, sim.calc(slot, calc), {
            target, cc: spec.ccDuration?.(sim),
          });
        }
      });
    });
  };
}
