// Xerath: timeline actions. Numbers come from the PBE data; timings missing from the data come from the wiki.
// Behaviour notes and sources: mechanics/champions/Xerath.md.
// Area abilities (Q, W, R) take the param `targets`: how many of the fight's targets the area hits (default 1, the
// primary one). E hits the primary target only.

import { delayedArea, projectile } from '../abilities.ts';
import type { Action, Kit, Sim } from '../sim.ts';

/** Q range while charging: 750 -> 1450 over 1.5 s (approximation of the wiki's 0.25 s steps). */
const Q_MIN_RANGE = 750;
const Q_MAX_RANGE = 1450;
const Q_FULL_CHARGE = 1.5;
/** Release (XerathArcanopulse2): the beam lands 0.5 s after release; Xerath cannot act meanwhile. */
const Q_RELEASE_DELAY = 0.5;
/** R: first shot possible 0.5 s after activation (wiki; not in the data). */
const R_FIRST_SHOT = 0.5;
/** E: the stun reaches MaxStunDuration after this distance (wiki formula; the data only has Range 1125). */
const STUN_FULL_DISTANCE = 1050;

export const Xerath: Kit = {
  alias: 'Xerath',
  priority: ['W', 'Q', 'E', 'R', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], basis: '📖 wiki: Area damage, magic' },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis: '📖 wiki: Area damage, magic; slows everyone hit, the center more' },
    E: { damageType: 'magic', cc: 'stun', basis: '📖 wiki: Ability damage, magic; the first enemy hit' },
    R: { damageType: 'magic', tags: ['AOE'], basis: '📖 wiki: Area damage, magic' },
  },
  notModeled: [
    'Q charge range uses a linear approximation (wiki: steps every 0.25 s after a random 0–0.25 s delay)',
  ],
  preview(slot, _bonusAS, dv) {
    if (slot === 'Q') return { range: [Q_MIN_RANGE, Q_MAX_RANGE] };
    if (slot === 'E') return { range: dv('Range') };
  },
  ui: {
    area: ['Q', 'W', 'R'],
    params: {
      Q: [{ id: 'charge', label: 'Charge (s)', type: 'number', min: 0, max: 1.5, step: 0.05, hint: 'enough to reach the target' }],
      W: [{ id: 'center', label: 'Center hit', type: 'toggle', default: false }],
      R: [
        { id: 'shots', label: 'Shots', type: 'number', min: 1, max: 6, step: 1, hint: 'all', cut: 2 },
        { id: 'interval', label: 'Interval (s)', type: 'number', min: 0, step: 0.05, hint: 'fastest' },
      ],
    },
  },
  actions: {
    /**
     * Q Arcanopulse: charge, release, beam after 0.5 s.
     * Params: charge (s; default = time needed to reach the target distance), targets.
     * Mana is paid when charging starts (✔ Practice Tool); the cooldown starts on release (combat_formulas §4.1).
     */
    Q(sim: Sim, a: Action) {
      if (!sim.learned('Q')) return;
      const needed = Math.min(1, Math.max(0, (sim.distance - Q_MIN_RANGE) / (Q_MAX_RANGE - Q_MIN_RANGE))) * Q_FULL_CHARGE;
      const charge: number = a.charge ?? needed;
      const maxHold = sim.dv('Q', 'ChargeTime');
      if (charge > maxHold && sim.motion.mode !== 'legacy') sim.skip('Q: charge exceeds maximum hold time');
      if (charge > maxHold) sim.warn(`Q: charge ${charge} s exceeds the maximum hold time ${maxHold} s (the cast would fail)`);
      const range = Q_MIN_RANGE + (Q_MAX_RANGE - Q_MIN_RANGE) * Math.min(1, charge / Q_FULL_CHARGE);
      const t0 = sim.begin(`Q Arcanopulse (charge ${charge.toFixed(3)} s)`, 'Q', range);
      sim.spendMana('Q');
      sim.castDone('Q', 'Q charge started'); // ✔ Spellblade arms both when charging starts and on release
      const release = t0 + (sim.spell('Q').mCastTime ?? 0) + charge;
      const hit = release + Q_RELEASE_DELAY;
      sim.busyUntil = hit;
      sim.at(release, () => {
        sim.startCooldown('Q', release);
        sim.castDone('Q');
      });
      sim.at(hit, () => {
        for (const t of sim.targetsHit(a.targets)) sim.hit('Q', 'Q Arcanopulse', sim.calc('Q', 'TooltipTotalDamage'), { target: t });
      });
    },

    /** W Eye of Destruction: cast 0.25 s, blast after DamageDelay (0.5 s). Params: center (bool, default false), targets. */
    W: delayedArea({
      slot: 'W', label: 'W Eye of Destruction',
      range: sim => sim.spell('W').castRange?.[sim.rank('W')] ?? 1000,
      castTime: sim => sim.spell('W').mCastTime ?? 0.25,
      delay: sim => sim.dv('W', 'DamageDelay'),
      damage: a => a.center ? 'SweetSpotTotalDamage' : 'TotalDamage',
      hitLabel: a => a.center ? 'W Eye of Destruction (center)' : 'W Eye of Destruction',
      ccDuration: sim => sim.dv('W', 'SlowDuration'),
    }),

    /**
     * E Shocking Orb: cast 0.25 s, then a missile (XerathMageSpearMissile, 1400 units/s).
     * Stun MinStunDuration -> MaxStunDuration growing linearly with the distance travelled, capped at
     * STUN_FULL_DISTANCE (✔ wiki: 0.75 + 0.15 per 105 units, capped at 1050 units).
     */
    E: projectile({
      slot: 'E', label: 'E Shocking Orb', range: sim => sim.dv('E', 'Range'),
      missile: 'XerathMageSpearMissile', damage: 'TooltipTotalDamage',
      ccDuration(sim, distance) {
        const min = sim.dv('E', 'MinStunDuration'), max = sim.dv('E', 'MaxStunDuration');
        return min + (max - min) * Math.min(1, distance / STUN_FULL_DISTANCE);
      },
    }),

    /**
     * R Rite of the Arcane: channel with NumberOfShots shots, at least CDPerShot apart; each shot lands after 0.6 s
     * (XerathLocusPulse travelTime). Every shot that hit before adds RampDamageCalc (Arcane Perfection).
     * Only the activation is a cast ("after using an ability" effects, ✔ Spellblade); each shot is a separate hit (✔ Electrocute).
     * Params: shots (default all), interval (s, default CDPerShot), targets. The cooldown starts after the last recast (§4.1).
     */
    R(sim: Sim, a: Action) {
      if (!sim.learned('R')) return;
      const maxShots = sim.dv('R', 'NumberOfShots');
      const requested = Math.max(0, Math.min(Math.floor(a.shots ?? maxShots), maxShots));
      const minInterval = sim.dv('R', 'CDPerShot');
      const interval = Math.max(a.interval ?? minInterval, minInterval);
      const duration = sim.dv('R', 'Duration');
      const shots = Math.min(requested, 1 + Math.floor((duration - R_FIRST_SHOT) / interval));
      if (shots < requested) sim.warn(`R: only ${shots} shots fit in the ${duration} s channel`);
      const travel = sim.spell('R', 'XerathLocusPulse')?.missile?.travelTime ?? 0.6;
      const t0 = sim.begin(`R Rite of the Arcane (${shots} shots)`, 'R', sim.spell('R').castRange?.[sim.rank('R')] ?? 5000);
      sim.spendMana('R');
      sim.castDone('R');
      let landed = 0;
      for (let i = 0; i < shots; i++) {
        sim.at(t0 + R_FIRST_SHOT + i * interval, () => {
          sim.newInstance(); // each shot is its own hit (Electrocute), but not a new cast (✔ no Spellblade from recasts)
          sim.entry('cast', `R shot ${i + 1} fired`);
          sim.at(sim.now + travel, () => {
            // the ramp counts shots that landed before this one (✔ Practice Tool: 246, 274, 302, 331)
            const stacks = Math.min(landed, maxShots - 1);
            const raw = sim.calc('R', 'TooltipTotalDamage') + stacks * sim.calc('R', 'RampDamageCalc');
            let hitChampion = false;
            for (const t of sim.targetsHit(a.targets)) {
              const hit = sim.hit('R', `R shot ${i + 1}${stacks ? ` (+${stacks} stacks)` : ''}`, raw, { target: t });
              if (t.champion && hit.raw > 0) hitChampion = true;
            }
            if (hitChampion) landed++;
          });
        });
      }
      const end = shots < requested ? t0 + duration : shots ? t0 + R_FIRST_SHOT + (shots - 1) * interval : t0;
      sim.busyUntil = end;
      sim.at(end, () => sim.startCooldown('R', sim.now, shots ? 1 : sim.dv('R', 'FailCastRefund')));
    },
  },
};
