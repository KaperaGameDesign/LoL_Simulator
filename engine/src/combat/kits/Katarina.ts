// Katarina: timeline actions. Numbers come from the PBE data; timings missing from the data come from the wiki.
// Behaviour notes and sources: mechanics/champions/Katarina.md; in-game tests K1–K10: verification/CHAMPION_TESTS.md.
// Q daggers are approximated as near the target. W remembers the separation at cast time. A pickup hits up to n targets (param
// `targets`). The timeline says when Katarina picks a dagger up: with E ({ "do": "E" } goes to a dagger if there is one)
// or by walking over it ({ "do": "pickup" }). W lands at her feet unless she moves.

import type { Action, Kit, Sim } from '../sim.ts';

/** R: daggers per second while channelling (TicksPerSecond) and the channel's length (Duration) give 15 knives. */
const R_FULL_KNIVES = 15;

interface Dagger {
  from: 'Q' | 'W';
  availableAt: number;
  landAt: number;
  distance: number;
  /** Daggers disappear after DaggerDuration (4 s) on the ground. */
  goneAt: number;
  picked: boolean;
  onLanding?: () => void;
}

const states = new WeakMap<Sim, Dagger[]>();
const lotus = new WeakMap<Sim, { end: number; targets?: number }>();
function daggers(sim: Sim): Dagger[] {
  let d = states.get(sim);
  if (!d) states.set(sim, (d = []));
  return d;
}

function dropDagger(sim: Sim, from: Dagger['from'], landAt: number, availableAt = sim.now, targets?: number) {
  const d: Dagger = { from, availableAt, landAt, distance: from === 'W' ? sim.distance : 0, goneAt: landAt + sim.dv('P', 'DaggerDuration'), picked: false };
  daggers(sim).push(d);
  if (from === 'W') catchOnLanding(sim, d, targets);
  sim.at(landAt, () => d.onLanding?.());
}

// One landing per dagger. E can replace the original W position. Kiting can move us even at constant range.
function catchOnLanding(sim: Sim, d: Dagger, targets?: number) {
  if (d.landAt <= sim.now) return pickUp(sim, d, targets);
  const position = sim.motion.report.segments.length;
  d.onLanding = sim.bindCast(() => {
    if (sim.motion.report.segments.length !== position) {
      sim.note(`${d.from} dagger left on the ground after moving`);
      return;
    }
    const channel = lotus.get(sim);
    pickUp(sim, d, targets ?? (channel && d.landAt <= channel.end ? channel.targets : undefined));
  });
}

/** The next dagger Katarina can reach: landed or still in the air, not picked up, not gone. */
function nextDagger(sim: Sim, preferQ = false): Dagger | undefined {
  sim.runUntil(Math.max(sim.now, sim.busyUntil)); // daggers thrown by a cast that is still going
  const choices = daggers(sim).filter((d) => !d.picked && d.goneAt > sim.now).sort((a, b) => a.landAt - b.landAt);
  return (preferQ && choices.find(d => d.from === 'Q')) || choices[0];
}

/**
 * Picks a dagger up once it has landed: Sinister Steel hits the first n targets (a separate hit from E, ✔ K4; on-hit
 * in full, ✔ K1), then Shunpo's remaining cooldown drops by DaggerCooldownReduction.
 */
function pickUp(sim: Sim, d: Dagger, targets?: number) {
  if (d.picked) return;
  d.picked = true;
  sim.at(d.landAt, () => {
    sim.newInstance();
    sim.entry('cast', `dagger picked up (${d.from})`);
    if (sim.motion.mode === 'legacy' || d.distance <= sim.dv('P', 'DaggerRadius')) {
      // 📖 wiki: the slash applies on-hit effects to champions only, so a minion takes just the damage.
      for (const t of sim.targetsHit(targets)) sim.hit(t.minion ? 'P:minion' : 'P', 'Sinister Steel (dagger)', sim.calc('P', 'TotalDamage'), { target: t });
    } else sim.warn('W dagger picked up outside damage radius');
    const until = sim.cooldownUntil.E;
    if (until !== undefined && until > sim.now) sim.cooldownUntil.E = Math.max(sim.now, until - sim.calc('E', 'DaggerCooldownReduction'));
  });
}

export const Katarina: Kit = {
  alias: 'Katarina',
  priority: ['E', 'W', 'Q', 'R', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['AOE'], onHit: 1, basis: '📖 wiki: Area damage, magic, applies on-hit to champions; ✔ K1 (100%), K3 (not on-attack), K5 (no Shojin stack: slot P)' },
    'P:minion': { damageType: 'magic', tags: ['AOE'], basis: '📖 wiki: Area damage, magic, applies on-hit to champions only: none on a minion' },
    Q: { damageType: 'magic', tags: ['AOE'], basis: '📖 wiki: Area damage, magic; bounces to up to 2 more enemies' },
    E: { damageType: 'magic', onHit: 1, basis: '📖 wiki: Ability damage, magic, applies on-hit; ✔ K3 (not on-attack)' },
    R: {
      damageType: 'magic', tags: ['AOE', 'Periodic'], onHit: 0.25, onAttack: true, procScale: 0.25,
      basis: '📖 wiki: AOE DOT damage; on-hit and on-attack at OnHitRatio (the kit passes the rank\'s value); ✔ K2, K3, K6 (counters in full), K7 (the bug), K10',
    },
    'R:physical': {
      damageType: 'physical', tags: ['AOE', 'Periodic'], procScale: 0.25,
      basis: '📖 wiki: each dagger deals physical and magic damage; on-hit comes with the magic part once per knife; ✔ K9 (16 physical knives)',
    },
  },
  notModeled: [
    'Q dagger assumed near the target and selectable from first impact. Moving before landing cancels automatic pickup. Small steps and exact dagger positions are not simulated.',
    'the longer windup after a dagger pickup (~0.035 s, K8)',
    'W movement speed, R Grievous Wounds',
  ],
  preview(slot) {
    if (slot === 'E') return { range: [725, 800], cast: 0.15 };
  },
  ui: {
    area: ['Q', 'W', 'E', 'pickup', 'R'],
    instant: ['W'], // Preparation has no cast time (📖 wiki)
    params: {
      E: [
        { id: 'to', label: 'Blink to', type: 'select', options: [{ value: 'dagger', label: 'dagger pickup' }, { value: 'target', label: 'target only' }], hint: 'a dagger if there is one' },
        { id: 'hit', label: 'Shunpo hits the enemy', type: 'toggle', default: true },
      ],
      R: [{ id: 'knives', label: 'Knives (cut the channel)', type: 'number', min: 1, max: 15, step: 1, hint: '15', cut: 6 }],
    },
    hints: {
      W: 'Automatically picked up on landing if you stay in place, even during attacks or Death Lotus.',
      E: 'Auto prefers the Q dagger and hits the enemy. Kiting pauses until the dagger lands. Uncheck Shunpo for dagger damage alone. Target only skips the pickup. Add AA separately.',
      pickup: 'Wait for a loose dagger or walk back to one you missed. W and Q → E already handle pickup automatically.',
    },
    extra: [{ id: 'pickup', label: 'Walk to dagger' }],
  },
  actions: {
    /** Q Bouncing Blade: cast 0.25 s, missile 1600 units/s, then bounces 0.15 s apart; the dagger lands 1.0 s after the first hit. Param: targets (up to 3). */
    Q(sim: Sim, a: Action) {
      if (!sim.learned('Q')) return;
      const t0 = sim.begin('Q Bouncing Blade', 'Q', sim.spell('Q').castRange?.[sim.rank('Q')] ?? 625);
      const castEnd = t0 + (sim.spell('Q').mCastTime ?? 0.25);
      sim.busyUntil = castEnd;
      sim.at(castEnd, () => {
        sim.startCooldown('Q', castEnd);
        sim.castDone('Q');
        const first = castEnd + sim.distance / (sim.spell('Q').missile?.speed ?? 1600);
        const bounce = sim.spell('Q', 'KatarinaQMis')?.missile?.travelTime ?? 0.15;
        sim.targetsHit(Math.min(a.targets ?? 1, 1 + sim.dv('Q', 'MaxBounces'))).forEach((t, i) => {
          sim.at(first + i * bounce, () => sim.hit('Q', i ? `Q Bouncing Blade (bounce ${i})` : 'Q Bouncing Blade', sim.calc('Q', 'TotalDamage'), { target: t }));
        });
        dropDagger(sim, 'Q', first + (sim.spell('Q', 'KatarinaQDaggerArc')?.missile?.travelTime ?? 1), first);
      });
    },

    /** W Preparation: no cast time; the dagger lands at Katarina's feet after 1.25 s. */
    W(sim: Sim, a: Action) {
      if (!sim.learned('W')) return;
      const t0 = sim.begin('W Preparation', 'W');
      sim.startCooldown('W', t0);
      sim.castDone('W');
      dropDagger(sim, 'W', t0 + (sim.spell('W', 'KatarinaWDaggerArc')?.missile?.travelTime ?? 1.25), t0, a.targets);
    },

    /**
     * E Shunpo: blinks and strikes the nearest enemy (on-hit), effects before the 0.15 s cast time (📖 wiki); resets the
     * attack timer unless the strike killed the target (📖 wiki). Params: to ("dagger" | "target"; default: a dagger if
     * one is on the ground or in the air, picked up once it lands), targets (enemies near the dagger), hit (default true).
     */
    E(sim: Sim, a: Action) {
      if (!sim.learned('E')) return;
      const candidate = a.to === 'target' ? undefined : nextDagger(sim, true);
      // Q is still a projectile until first impact. A blink directly to the enemy need not wait.
      if (candidate && candidate.availableAt > sim.now) {
        sim.note('E waits for Q to hit before targeting its dagger');
        sim.runUntil(Math.min(candidate.availableAt, sim.deadline));
      }
      if (a.to === 'dagger' && !candidate && sim.motion.mode !== 'legacy') sim.skip('E: no dagger to blink to');
      const t0 = sim.begin('E Shunpo', 'E', candidate ? Infinity : sim.spell('E', 'KatarinaE')?.castRange?.[0] ?? 725);
      const dagger = a.to === 'target' ? undefined : nextDagger(sim, true);
      if (a.to === 'dagger' && !dagger) sim.warn(`E at ${t0.toFixed(3)} s: no dagger to blink to`);
      const onW = dagger?.from === 'W' && sim.motion.mode !== 'legacy';
      const strikeRadius = sim.spell('E', 'KatarinaEDagger')?.castRadius?.[0] ?? 225;
      const inReach = !onW || dagger.distance <= strikeRadius;
      if (onW && dagger.distance > sim.distance + 1e-6) sim.warn('W dagger behind you: return path is not modeled');
      if (!onW) sim.motion.relocate(t0, Math.min(sim.distance, sim.stat('attackRange')), 'blink');
      if (!inReach && a.hit !== false) sim.warn('E: W dagger outside strike radius');
      sim.startCooldown('E', t0); // effects before the cast time: the dagger's reduction applies to this cooldown
      sim.moved('blink');
      let killed = false;
      if (inReach && a.hit !== false) killed = sim.hit('E', 'E Shunpo', sim.calc('E', 'TotalDamage')).hpAfter <= 0;
      sim.castDone('E');
      if (!killed) sim.nextAttackAt = t0;
      sim.busyUntil = t0 + (sim.spell('E', 'KatarinaE')?.mCastTime ?? 0.15);
      if (dagger) {
        sim.motion.kiteAfter = dagger.landAt;
        catchOnLanding(sim, dagger, a.targets);
      }
    },

    /** Walks over the next dagger (waits for it to land). Param: targets. */
    pickup(sim: Sim, a: Action) {
      const d = nextDagger(sim);
      if (!d) {
        sim.warn(`pickup at ${sim.now.toFixed(3)} s: no dagger`);
        return;
      }
      d.onLanding = undefined; // manual pickup owns this landing and its target count
      sim.runUntil(Math.max(sim.now, sim.busyUntil, d.landAt));
      pickUp(sim, d, a.targets);
    },

    /**
     * R Death Lotus: channel up to 2.5 s, a knife every 1/6 s at up to 3 targets (15 per target). Each knife is a separate
     * hit: physical then magic, on-hit and on-attack at OnHitRatio; the first knife's physical part hits twice (✔ K9).
     * Params: knives (thrown before the channel is cut, default 15), targets. The cooldown starts when the channel ends.
     */
    R(sim: Sim, a: Action) {
      if (!sim.learned('R')) return;
      const knives = Math.max(1, Math.min(a.knives ?? R_FULL_KNIVES, R_FULL_KNIVES));
      const t0 = sim.begin(`R Death Lotus (${knives} knives)`, 'R', sim.spell('R').castRange?.[sim.rank('R')] ?? 550);
      sim.castDone('R');
      const rate = sim.dv('R', 'TicksPerSecond');
      const travel = sim.distance / (sim.spell('R', 'KatarinaRMis')?.missile?.speed ?? 2400);
      const ratio = sim.dv('R', 'OnHitRatio');
      for (let k = 0; k < knives; k++) {
        sim.at(t0 + k / rate, () => {
          sim.newInstance(); // each knife is a separate hit (📖 wiki: Conqueror, Electrocute); also for "once per cast" (✔ A56: a Shojin stack per knife)
          sim.at(sim.now + travel, () => {
            const physical = sim.calc('R', 'ADDamageCalc');
            for (const t of sim.targetsHit(Math.min(a.targets ?? 1, 3))) {
              // without bonus AD the physical part is 0: no damage instance
              for (let p = 0; physical > 0 && p < (k === 0 ? 2 : 1); p++) sim.hit('R:physical', `R knife ${k + 1} (physical)`, physical, { target: t, procScale: ratio });
              sim.hit('R', `R knife ${k + 1}`, sim.calc('R', 'DamageCalc'), { target: t, onHit: ratio, procScale: ratio });
            }
          });
        });
      }
      const end = t0 + (knives === R_FULL_KNIVES ? sim.dv('R', 'Duration') : knives / rate);
      lotus.set(sim, { end, targets: a.targets });
      sim.busyUntil = end;
      sim.at(end, () => sim.startCooldown('R', end));
    },
  },
};
