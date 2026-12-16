// Jinx: timeline actions. Numbers come from the PBE data; timings missing from the data come from the wiki.
// Behaviour notes and sources: mechanics/champions/Jinx.md; in-game tests J1–J6: verification/CHAMPION_TESTS.md.
// Attack speed effects (Rev'd up, rocket penalty, Get Excited!) are on the champion card (effects/champions/Jinx.json);
// the kit sets their state: `revd` (Rev'd up stacks) and `rockets` (rocket penalty, from the first rocket's launch).

import { delayedArea, projectile } from '../abilities.ts';
import { currentHp } from '../damage.ts';
import type { Action, Kit, Sim } from '../sim.ts';

const CARD = 'champion:Jinx';
const W_RANGE = 1500;
const E_RANGE = 925;
function zapCast(bonusAS: number, dv: (key: string) => number) {
  return Math.max(dv('JinxLowEndWCastTime'), 0.6 - dv('JinxWASpeedCastTimeScalarPerHundrethSecond') * bonusAS);
}
/** Rockets (JinxQAttack): mAttackCastTime / mAttackTotalTime = 0.27 / 1.6. */
const ROCKET_WINDUP = 0.27 / 1.6;
/** R: the rocket speeds up from 1700 to 2200 after 1350 units (📖 wiki). */
const R_SPEED_CHANGE_AT = 1350;
const R_LATE_SPEED = 2200;
/** R: base damage grows from DamageFloor to DamageMax with the distance travelled, full after 1500 units (📖 wiki). */
const R_FULL_DAMAGE_DISTANCE = 1500;
/** E: chompers land after 0.4 s and arm 0.5 s later (📖 wiki); default time from cast to explosion on a target standing there. */
const E_DEFAULT_DELAY = 0.4 + 0.5;

interface JinxState {
  weapon: 'minigun' | 'rockets';
  /** Rev'd up stacks (they keep decaying while rockets are equipped, but give no AS after the first rocket, ✔ J3, A54). */
  revd: number;
  /** Bumped to cancel a scheduled Rev'd up decay. */
  decay: number;
}

const states = new WeakMap<Sim, JinxState>();
function state(sim: Sim): JinxState {
  let s = states.get(sim);
  if (!s) states.set(sim, (s = { weapon: sim.state[CARD]?.rockets ? 'rockets' : 'minigun', revd: Number(sim.state[CARD]?.revd ?? 0), decay: 0 }));
  return s;
}

function setRevd(sim: Sim, s: JinxState, n: number) {
  s.revd = n;
  sim.setState(CARD, 'revd', n);
}

/** Rev'd up decay: one stack drops when the duration ends, then the next one after another duration (✔ A53), whatever the weapon (✔ A54). */
function scheduleDecay(sim: Sim, s: JinxState) {
  const id = ++s.decay;
  sim.at(sim.now + sim.dv('Q', 'MinigunAttackSpeedDuration'), () => {
    if (id !== s.decay || s.revd <= 0) return;
    setRevd(sim, s, s.revd - 1);
    if (s.revd > 0) scheduleDecay(sim, s);
  }, 'expiry');
}

/** R travel time to a distance: 1700 units/s, then 2200 after 1350 units (📖 wiki). */
function rocketTravel(sim: Sim, distance: number): number {
  const speed = sim.spell('R')?.missile?.speed ?? 1700;
  return distance <= R_SPEED_CHANGE_AT ? distance / speed : R_SPEED_CHANGE_AT / speed + (distance - R_SPEED_CHANGE_AT) / R_LATE_SPEED;
}

export const Jinx: Kit = {
  alias: 'Jinx',
  priority: ['AA'],
  rules: { Q: { costOnAttack: true, fixedCooldown: true } },
  hits: {
    'Q:splash': {
      damageType: 'physical', spell: false, tags: ['Proc', 'AOE'],
      basis: '📖 wiki Notes: Fishbones splash is proc damage (no life steal, no on-hit), equal to the pre-mitigation damage to the primary target (crit included)',
    },
    W: { damageType: 'physical', cc: 'slow', basis: '📖 wiki: Ability damage, physical; the first enemy hit' },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'root', basis: '📖 wiki: Area damage, magic; root 1.5 s (and knockdown)' },
    R: { damageType: 'physical', tags: ['AOE'], basis: '📖 wiki: Area damage, physical' },
  },
  notModeled: [
    'Get Excited! movement speed',
    'Q toggle while an attack winds up (the timeline switches between actions)',
  ],
  /** A fight that starts with Rev'd up stacks: they decay on their timer from 0. */
  start(sim: Sim) {
    const s = state(sim);
    sim.setForm(s.weapon);
    if (s.revd > 0) scheduleDecay(sim, s);
  },
  preview(slot, bonusAS, dv) {
    if (slot === 'W') return { range: W_RANGE, cast: zapCast(bonusAS, dv) };
    if (slot === 'E') return { range: E_RANGE, cast: 0 };
  },
  ui: {
    forms: { minigun: { label: 'Pow-Pow (minigun)', icon: 'Jinx_Q2' }, rockets: { label: 'Fishbones (rockets)', icon: 'Jinx_Q1' } },
    area: ['AA', 'E', 'R'],
    instant: ['Q', 'E'], // Switcheroo! and Flame Chompers! have no cast time (📖 wiki)
    params: {
      AA: [{
        id: 'rocketOverlap', label: 'Runaan rocket splash', type: 'select', hint: 'primary only',
        visible: (a, items) => items.includes(3085) && a.targets >= 3,
        options: [
          { value: 'packed', label: 'Tight group · all overlap' },
          { value: 'edge', label: 'Last target on the edge' },
        ],
      }],
      E: [{ id: 'delay', label: 'Delay to explosion (s)', type: 'number', min: 0, step: 0.05, hint: '0.9' }],
    },
  },
  actions: {
    /**
     * Basic attack with the current weapon. Param: targets (rockets: how many of the fight's targets the splash hits, default 1).
     * Minigun: a Rev'd up stack at launch (✔ J1). Rockets: 110% AD, 20 mana at launch, splash on the other targets;
     * the first rocket after switching keeps Rev'd up AS, its launch turns the penalty on (✔ J3).
     */
    AA(sim: Sim, a: Action) {
      // Resolve the previous launch (mana payment and form changes) before choosing a weapon.
      sim.runUntil(Math.min(sim.deadline, Math.max(sim.now, sim.busyUntil)));
      const s = state(sim);
      if (s.weapon === 'rockets' && (sim.rank('Q') === 0 || (sim.motion.mode !== 'legacy' && sim.mana < sim.manaCost('Q')))) {
        sim.warn('Fishbones unavailable · switched to minigun');
        s.weapon = 'minigun';
        sim.setForm('minigun');
        sim.setState(CARD, 'rockets', false);
      }
      if (s.weapon === 'minigun') {
        sim.basicAttack({
          label: 'AA (minigun)',
          onLaunch: () => {
            if (sim.rank('Q') === 0) return; // no Rev'd up before Q is learned (📖 wiki)
            setRevd(sim, s, Math.min(s.revd + 1, sim.dv('Q', 'MinigunAttackSpeedStacks')));
            scheduleDecay(sim, s);
          },
        });
        return;
      }
      const group = sim.targetsHit(a.targets);
      const damageMult = sim.dv('Q', 'RocketTAD');
      sim.basicAttack({
        label: 'AA (rockets)',
        manaSlot: 'Q',
        damageMult,
        // J7: every bolt is a smaller rocket. By default the other enemies flank
        // the primary. A separate item-only dummy is outside the main explosion.
        bolt: {
          damageMult,
          splashTargets(center) {
            if (!group.includes(center)) return [];
            if (a.rocketOverlap === 'packed') return group.filter(t => t !== center);
            if (a.rocketOverlap === 'edge') {
              // The last enemy shares only the first bolt's blast, outside the rest of the cluster.
              const edge = group.at(-1);
              if (center === edge) return [group[0], group[1]].filter(t => t !== center);
              return group.filter(t => t !== center && (t !== edge || center === group[1]));
            }
            return [group[0]];
          },
        },
        windupPercent: ROCKET_WINDUP,
        missileSpeed: sim.spell('Q', 'JinxQAttack')?.missile?.speed ?? 2000,
        range: sim.stat('attackRange') + (sim.state[CARD]?.rockets ? 0 : sim.dv('Q', 'RocketBonusRange')),
        onLaunch: () => {
          sim.spendMana('Q'); // 20 mana per rocket, on-attack (📖 wiki)
          sim.setState(CARD, 'rockets', true);
        },
        onImpact: (raw) => {
          for (const t of group.slice(1)) sim.hit('Q:splash', 'Fishbones splash', raw, { target: t });
        },
      });
    },

    /**
     * Q Switcheroo!: swaps weapons. A toggle, not a cast (no Spellblade, 📖 wiki), no cast time (📖 wiki), static 0.9 s
     * cooldown; the attack timer goes on unchanged (✔ J2).
     */
    Q(sim: Sim) {
      if (!sim.learned('Q')) return;
      const s = state(sim);
      const to = s.weapon === 'minigun' ? 'rockets' : 'minigun';
      sim.begin(`Q Switcheroo! (${to})`, 'Q');
      sim.startCooldown('Q', sim.now);
      s.weapon = to;
      sim.setForm(to);
      // switching does not touch the Rev'd up stacks: they keep decaying on their timer (✔ A54)
      if (to === 'minigun') sim.setState(CARD, 'rockets', false);
    },

    /** W Zap!: cast 0.6 → 0.4 s with bonus AS (📖 wiki, linear), then a missile (3300 units/s) to the first enemy hit. */
    W: projectile({
      slot: 'W', label: 'W Zap!', range: W_RANGE,
      castTime: sim => zapCast(sim.sheet.bonus.attackSpeed ?? 0, key => sim.dv('W', key)),
      missile: 'JinxWMissile', damage: 'TotalDamage',
      ccDuration: sim => sim.dv('W', 'SlowDuration'),
    }),

    /**
     * E Flame Chompers!: no cast time (📖 wiki); a chomper explodes on a champion standing on it once armed.
     * Params: delay (s from cast to explosion, default 0.9: land 0.4 + arm 0.5), targets.
     */
    E: delayedArea({
      slot: 'E', label: 'E Flame Chompers!', range: E_RANGE,
      castTime: () => 0, delay: (_, a) => a.delay ?? E_DEFAULT_DELAY,
      damage: 'TotalDamage', ccDuration: sim => sim.dv('E', 'RootDuration'),
    }),

    /**
     * R Super Mega Death Rocket!: cast 0.6 s, then the rocket flies the fight's distance. Base damage grows from DamageFloor
     * to DamageMax over the first 1500 units (📖 wiki); the missing-health part is always full and uses each target's own
     * missing health (📖 wiki). Other targets take 80% (AoEDamageMult). Param: targets.
     */
    R(sim: Sim, a: Action) {
      if (!sim.learned('R')) return;
      const t0 = sim.begin('R Super Mega Death Rocket!', 'R');
      sim.spendMana('R');
      const castEnd = t0 + (sim.spell('R')?.mCastTime ?? 0.6);
      sim.busyUntil = castEnd;
      sim.at(castEnd, () => {
        sim.startCooldown('R', castEnd);
        sim.castDone('R');
        const flight = sim.distance;
        sim.at(castEnd + rocketTravel(sim, flight), () => {
          const grow = Math.min(1, flight / R_FULL_DAMAGE_DISTANCE);
          const floor = sim.calc('R', 'DamageFloor');
          const base = floor + (sim.calc('R', 'DamageMax') - floor) * grow;
          sim.targetsHit(a.targets).forEach((t, i) => {
            const missing = t.maxHp - currentHp(t);
            const raw = (base + (sim.dv('R', 'PercentDamage') / 100) * missing) * (i === 0 ? 1 : sim.dv('R', 'AoEDamageMult'));
            sim.hit('R', i === 0 ? 'R Super Mega Death Rocket!' : 'R Super Mega Death Rocket! (area, 80%)', raw, { target: t });
          });
        });
      });
    },
  },
};
