// Viego: Blade of the Ruined King's on-hit damage, marks and second strike, the charged Spectral Maw, Harrowed
// Path's attack speed and Heartbreaker's missing-health strike. Possession is not modeled.
// Sources, assumptions and open questions: mechanics/champions/Viego.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { critMultiplier, currentHp } from '../damage.ts';
import { attackTiming } from '../../stats.ts';

const card = 'champion:Viego';
const basis = 'PBE Viego and League Wiki Notes, mechanics/champions/Viego.md';
/** 📖 wiki: the stab's cast time is 140% of the attack windup (0.35 s at base attack speed). */
const STAB_WINDUP = 1.4;
/** 📖 wiki: range and stun of Spectral Maw grow over the first second of the charge. */
const MAW_CHARGE = 1;
const HEARTBREAKER_CAST = 0.5;

interface State { marks: Map<Target, number>; second: boolean; mist: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { marks: new Map(), second: false, mist: 0 });
  return states.get(s)!;
}
/** Viego's damaging abilities mark champions for 4 s. */
function mark(s: Sim, target: Target) {
  state(s).marks.set(target, s.now + s.dv('Q', 'MarkDuration'));
  if (target === s.targets[0]) s.buff(card, 'Blade mark on the target', true);
}

export const Viego: Kit = {
  alias: 'Viego', priority: ['E', 'W', 'Q', 'R', 'AA'],
  hits: {
    Q: { damageType: 'physical', tags: ['AOE'], basis, note: 'Grows by up to 60% of the crit bonus with crit chance.' },
    'Q:onhit': { damageType: 'physical', tags: ['Proc', 'OnHit'], spell: false, basis, note: 'Passive: a share of the target\'s current health on-hit.' },
    'Q:second': { damageType: 'physical', tags: ['BasicAttack'], spell: false, onHit: 1, basis, note: 'The second strike on a marked target: applies on-hit effects and heals.' },
    W: { damageType: 'magic', cc: 'stun', basis },
    R: { damageType: 'physical', tags: ['AOE'], onHit: 1, cc: 'slow', basis, note: 'Missing-health damage on the main target; applies on-hit effects.' },
    'R:area': { damageType: 'physical', tags: ['AOE'], basis },
  },
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.target || !s.learned('Q')) return;
    const b = state(s);
    const target = ev.target;
    // Passive: current health on-hit, with a minimum; a crit raises it by 70% of the crit bonus.
    const crit = 1 + s.critChance() * s.dv('Q', 'HealthCritMod') * (s.stat('critDamage') - 1);
    const share = s.dv('Q', 'PercentHealthOnHit') / 100 * crit;
    const hp = ev.targetHp ?? currentHp(target);
    s.hit('Q:onhit', 'Blade of the Ruined King', Math.max(s.dv('Q', 'MinDamageOnHit'), hp * share) * ev.effectiveness, { target });
    if (b.second || !((b.marks.get(target) ?? 0) > s.now)) return;
    b.marks.delete(target);
    if (target === s.targets[0]) s.buff(card, 'Blade mark on the target', false);
    b.second = true;
    const strike = s.hit('Q:second', 'Second strike', s.calc('Q', 'SecondAttackDamage') * critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit), { target });
    b.second = false;
    const mod = target.champion ? 'HealModVsChamps' : target.epic ? 'HealModVsMonsters' : 'HealModVsMinions';
    s.heal(card, 'Second strike', strike.final * s.dv('Q', mod));
  },
  preview(slot, bonusAS) {
    if (slot === 'Q') return { range: 600, cast: 0.35 / (1 + bonusAS) };
    if (slot === 'W') return { range: 500, cast: 0.3 };
    if (slot === 'E') return { range: 775, cast: 0 };
    if (slot === 'R') return { range: 500, cast: HEARTBREAKER_CAST };
  },
  ui: {
    area: ['Q', 'R'], instant: ['E'],
    params: {
      W: [{ id: 'charge', label: 'Charge time (s)', type: 'number', min: 0, max: MAW_CHARGE, step: 0.05, hint: '0 (tap: 0.25 s stun)' }],
    },
    hints: {
      Q: 'The stab marks the enemy: the next attack strikes twice and heals. Every attack also deals a share of current health.',
      W: 'A longer charge reaches farther and stuns longer: 0.25 s on a tap, 1.25 s after 1 s. Resets the attack timer.',
      E: 'Attack speed for 8 s: Viego is assumed to stay in the Mist.',
      R: 'A 0.5 s blink. Missing-health damage that applies on-hit effects and uses up a Blade mark.',
    },
  },
  notModeled: ['Possession (Sovereign\'s Domination), the camouflage and movement speed of Harrowed Path and Heartbreaker\'s knockback are not modeled. The second strike uses the normal crit damage.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Blade of the Ruined King', 'Q', s.dv('Q', 'RectangleRange'));
      const end = s.busyUntil = t + STAB_WINDUP * attackTiming(s.champion, s.stat('attackSpeed')).windupTime;
      s.at(end, () => {
        s.startCooldown('Q', end);
        s.castDone('Q');
        for (const target of s.targetsHit(a.targets)) {
          s.hit('Q', 'Blade of the Ruined King (stab)', s.calc('Q', 'TotalDamage'), { target });
          mark(s, target);
        }
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const charge = Math.max(0, Math.min(MAW_CHARGE, Number(a.charge ?? 0)));
      const share = charge / MAW_CHARGE;
      const t = s.begin('W Spectral Maw', 'W', s.dv('W', 'MinMissileRange') + s.dv('W', 'MaxBonusMissileRange') * share);
      const release = t + charge;
      const dashed = s.busyUntil = release + s.dv('W', 'DashDistance') / s.dv('W', 'DashSpeed');
      // Trait_AttackReset: the next attack may start as the dash ends.
      s.nextAttackAt = dashed;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const target = s.target;
        const d = s.distance;
        const stun = s.dv('W', 'StunDuration') + (s.dv('W', 'MaxStunTT') - s.dv('W', 'StunDuration')) * share;
        s.at(release + d / s.spell('W', 'ViegoWMis').missile.speed, () => {
          s.hit('W', 'Spectral Maw', s.calc('W', 'TotalDamage'), { target, cc: stun, launchDistance: d });
          mark(s, target);
        });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const b = state(s);
      const t = s.begin('E Harrowed Path', 'E');
      s.startCooldown('E', t);
      s.castDone('E');
      const end = b.mist = t + s.dv('E', 'MistDuration');
      s.setState(card, 'as', s.dv('E', 'AttackSpeed'));
      s.buff(card, 'Harrowed Path', true);
      s.at(end, () => {
        if (b.mist !== end) return;
        s.setState(card, 'as', 0);
        s.buff(card, 'Harrowed Path', false);
      }, 'expiry');
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Heartbreaker', 'R', 500);
      const end = s.busyUntil = t + HEARTBREAKER_CAST;
      s.at(end, () => {
        s.startCooldown('R', end);
        s.castDone('R');
        s.targetsHit(a.targets).forEach((target, i) => {
          if (i) return void s.hit('R:area', 'Heartbreaker', s.calc('R', 'TotalDamage'), { target });
          const missing = Math.max(0, target.maxHp - currentHp(target));
          s.hit('R', 'Heartbreaker', s.calc('R', 'TotalDamage') + s.calc('R', 'TotalPercentHealth') / 100 * missing, { target, cc: s.dv('R', 'SlowDuration') });
        });
      });
    },
  },
};
