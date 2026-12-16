// Taliyah: Threaded Volley's five rocks and the Worked Ground boulder, Seismic Shove throwing the enemy through the
// stones of Unraveled Earth, and Weaver's Wall as a plain cast.
// Sources, assumptions and open questions: mechanics/champions/Taliyah.md.
import type { Sim, Kit, Target } from '../sim.ts';

const basis = 'PBE Taliyah and League Wiki Notes, mechanics/champions/Taliyah.md';
/** 🎮 TA1: rocks hit 0.6 / 1.1 / 1.6 / 1.85 / 2.1 s after the cast starts from 1000 units and 0.05 s after the cast from point blank. */
const ROCK_AT = [0, 0.5, 1, 1.25, 1.5];
const ROCK = { launch: 0.05, speed: 1000 / 0.3 };
/**
 * 🎮 TA2: the ledge throws 0.55 s after the 0.25 s cast and the stun starts 1.35 s after it, when the throw ends.
 * Stones already lying there all go off 0.05 s into the throw; stones that erupt under a thrown enemy go off 0.1 s later
 * (two of them with 2/3 of the throw left: assumed to be the share of the four that is still ahead).
 */
const SHOVE = { delay: 0.55, throw: 0.8, stones: 0.05, late: 0.1 };
/** 🎮 TA2: Unraveled Earth damages 0.55 s after its 0.25 s cast. */
const EARTH = { reach: 800, erupt: 0.55 };

interface Throw { start: number; end: number; targets: Target[]; limit: number }
interface State { ground: number; stones: number; thrown?: Throw }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { ground: 0, stones: 0 });
  return states.get(s)!;
}
/** The thrown enemy sets stones off: 100 / 75 / 50 / 25%, and is stunned when the throw ends. */
function detonate(s: Sim, thrown: Throw, count: number) {
  for (const target of thrown.targets) {
    for (let i = 0; i < count; i++) s.hit('E:stone', 'Unraveled Earth (stone)', s.calc('E', 'DetonationDamage') * (1 - s.dv('E', 'MineDamageFalloff') * i), { target });
    if (count) s.at(Math.max(s.now, thrown.end), () => s.applyCC('stun', s.dv('E', 'StunDuration'), target));
  }
}
const onGround = (s: Sim, a: { ground?: unknown }) => a.ground !== false && state(s).ground > s.now;

export const Taliyah: Kit = {
  alias: 'Taliyah', priority: ['E', 'W', 'Q', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], basis, note: 'Rocks after the first deal 40%.' },
    'Q:boulder': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis, note: 'On Worked Ground: one boulder for 180%.' },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'E:stone': { damageType: 'magic', tags: ['AOE'], basis, note: 'A stone the thrown enemy sets off: 100 / 75 / 50 / 25%.' },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 1000, cast: 0.25 };
    if (slot === 'W') return { range: 900, cast: 0.25 };
    if (slot === 'E') return { range: EARTH.reach, cast: 0.25 };
    if (slot === 'R') return { range: 2500, cast: 1 };
  },
  ui: {
    area: ['Q', 'W', 'E'],
    params: {
      Q: [
        { id: 'rocks', label: 'Rocks that hit', type: 'number', min: 1, max: 5, step: 1, hint: 'all 5' },
        { id: 'ground', label: 'Use Worked Ground when standing on it (boulder)', type: 'toggle', default: true },
      ],
      W: [{ id: 'stones', label: 'Stones the enemy is thrown through', type: 'number', min: 0, max: 4, step: 1, hint: '4 (while Unraveled Earth lies there)' }],
    },
    hints: {
      Q: 'Five rocks over 1.5 s: Taliyah can move and cast, but not attack until the third. The cast leaves Worked Ground for 30 s: the next Q there is one boulder for 180% at 10 mana and half the cooldown.',
      W: 'Throws the enemy 0.8 s after the cast starts. Through Unraveled Earth the stones explode (up to 4) and the enemy is stunned when the throw ends. Unraveled Earth cast under a thrown enemy sets off the stones still ahead.',
      E: 'Stones erupt 0.55 s after the cast and stay for 4 s.',
      R: 'The wall: no damage, 1 s channel.',
    },
  },
  notModeled: ['Rock Surfing, the wall ride and its knock aside, and the bonus damage to monsters are not modeled. Taliyah is assumed to stay on her Worked Ground.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const boulder = onGround(s, a);
      const t = s.begin(boulder ? 'Q Threaded Volley (boulder)' : 'Q Threaded Volley', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q', boulder ? s.dv('Q', 'BigRockManaCost') : s.manaCost('Q'));
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        const full = s.cooldownOf('Q');
        s.startCooldown('Q', release, boulder ? Math.max(s.dv('Q', 'WorkedGroundCDR'), Math.min(1, s.dv('Q', 'MinimumWorkedGroundCD') / full)) : 1);
        s.castDone('Q');
        const targets = s.targetsHit(a.targets);
        if (boulder) {
          b.ground = 0;
          s.buff('champion:Taliyah', 'Worked Ground', false);
          const d = s.distance;
          s.at(release + d / s.spell('Q', 'TaliyahQMisBig').missile.speed, () => {
            targets.forEach((target, i) => s.hit('Q:boulder', 'Threaded Volley (boulder)', s.calc('Q', i ? 'RockDamage' : 'BigRockDamage'),
              { target, cc: s.dv('Q', 'SlowDuration'), launchDistance: d }));
          });
          return;
        }
        const end = b.ground = release + s.dv('Q', 'GroundExhaustDuration');
        s.buff('champion:Taliyah', 'Worked Ground', true);
        s.at(end, () => { if (b.ground === end) s.buff('champion:Taliyah', 'Worked Ground', false); }, 'expiry');
        const rocks = Math.max(1, Math.min(5, Math.round(Number(a.rocks ?? 5))));
        // 📖 wiki: no basic attacks until the third rock has left.
        s.nextAttackAt = Math.max(s.nextAttackAt, release + ROCK_AT[2]);
        const hitBefore = new Set<object>();
        for (let i = 0; i < rocks; i++) {
          s.at(release + ROCK_AT[i], () => {
            const d = s.distance;
            // The rock stops at the first enemy: the others are hit by its blast.
            s.at(s.now + ROCK.launch + d / ROCK.speed, () => {
              for (const target of targets) {
                const share = hitBefore.has(target) ? 1 - s.dv('Q', 'ExtraMissileReducedDamagePercent') / 100 : 1;
                hitBefore.add(target);
                s.hit('Q', share < 1 ? 'Threaded Volley (40%)' : 'Threaded Volley', s.calc('Q', 'RockDamage') * share, { target, launchDistance: d });
              }
            });
          });
        }
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const b = state(s);
      const t = s.begin('W Seismic Shove', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
      });
      s.at(release + SHOVE.delay, () => {
        const live = b.stones > s.now;
        const limit = Math.max(0, Math.min(4, Math.round(Number(a.stones ?? 4))));
        const thrown: Throw = b.thrown = { start: s.now, end: s.now + SHOVE.throw, targets: s.targetsHit(a.targets), limit };
        for (const target of thrown.targets) s.applyCC('airborne', SHOVE.throw, target);
        if (live && limit) {
          b.stones = 0;
          s.at(s.now + SHOVE.stones, () => detonate(s, thrown, limit));
        }
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const b = state(s);
      const t = s.begin('E Unraveled Earth', 'E', EARTH.reach);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const erupt = release + EARTH.erupt;
        s.at(erupt, () => {
          b.stones = erupt + s.dv('E', 'MineLifetime');
          for (const target of s.targetsHit(a.targets)) s.hit('E', 'Unraveled Earth', s.calc('E', 'ScatterDamage'), { target, cc: s.dv('E', 'MineLifetime') });
          // Erupting under an enemy in the middle of a throw: the stones still ahead of them go off.
          const thrown = b.thrown;
          if (!thrown || s.now >= thrown.end) return;
          const ahead = Math.min(thrown.limit, Math.floor(4 * (thrown.end - s.now) / SHOVE.throw));
          if (!ahead) return;
          b.stones = 0;
          s.at(s.now + SHOVE.late, () => detonate(s, thrown, ahead));
        });
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R Weaver\'s Wall', 'R');
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      s.busyUntil = t + 1;
    },
  },
};
