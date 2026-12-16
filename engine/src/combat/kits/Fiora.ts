// Fiora: Vitals on a timer, Lunge with on-hit effects, the two Bladework attacks and Grand Challenge's four Vitals.
// Sources, assumptions and open questions: mechanics/champions/Fiora.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { critMultiplier } from '../damage.ts';

const card = 'champion:Fiora';
const basis = 'PBE Fiora and League Wiki Notes, mechanics/champions/Fiora.md';
/** 📖 wiki: a new Vital takes this long to become targetable. */
const VITAL_DELAY = 1.75;
/** 📖 wiki: Grand Challenge highlights its Vitals this long after the cast. */
const DUEL_DELAY = 0.5;
/** 📖 wiki: Lunge dashes up to 400 units at 1100 speed plus 350% of bonus movement speed, at most 1600. */
const LUNGE = 400;
/** Assumed reach of the stab from where the dash ends. */
const STAB = 150;
/** 📖 wiki: bonus range of the Bladework attacks. */
const BLADE_RANGE = 25;
/** 📖 wiki: Riposte's blade leaves after this part of the stance and reaches 900 units. */
const RIPOSTE_STAB = 0.5;
const RIPOSTE_RANGE = 900;

interface State { vitalAt: number; duel: number; duelFrom: number; duelVitals: number; blade: number; bladeEnd: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { vitalAt: 0, duel: 0, duelFrom: 0, duelVitals: 0, blade: 0, bladeEnd: 0 });
  return states.get(s)!;
}

function endDuel(s: Sim) {
  const b = state(s);
  b.duel = 0;
  b.duelVitals = 0;
  b.vitalAt = s.now + VITAL_DELAY;
  s.buff(card, 'Grand Challenge', false);
  s.counter('Vitals', 0);
}

/** A hit from the Vital's side: true damage by maximum health and a heal. One Vital per hit. */
function vital(s: Sim, target: Target, wanted: unknown) {
  if (wanted === false || target !== s.target) return;
  const b = state(s);
  const duel = b.duel > s.now && b.duelVitals > 0;
  if (duel ? s.now < b.duelFrom - 1e-9 : b.vitalAt > s.now + 1e-9) return;
  s.hit('P', duel ? 'Vital (Grand Challenge)' : 'Vital', s.calc('P', 'PassiveDamageTotal') * target.maxHp, { target });
  s.heal(card, "Duelist's Dance", s.calc('P', 'PassiveHealAmount'));
  if (!duel) {
    b.vitalAt = s.now + VITAL_DELAY;
    return;
  }
  s.counter('Vitals', --b.duelVitals);
  if (b.duelVitals) return;
  endDuel(s);
  s.refreshRegen(card + ':R', 'Grand Challenge', s.dv('R', 'HealDuration'), () => s.calc('R', 'HealPerSecondCalc'));
}

function endBladework(s: Sim) {
  const b = state(s);
  if (!b.blade && !b.bladeEnd) return;
  b.blade = 0;
  b.bladeEnd = 0;
  s.setState(card, 'bladework', false);
  s.buff(card, 'Bladework', false);
  // 📖 wiki (V6.4): the cooldown starts once both attacks are spent or the buff runs out.
  s.cooldownUntil.E = s.now + s.cooldownOf('E');
}

export const Fiora: Kit = {
  alias: 'Fiora', priority: ['R', 'E', 'Q', 'AA'],
  hits: {
    P: { damageType: 'true', tags: ['Proc'], spell: false, basis },
    Q: { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, basis, note: 'Basic damage that also counts as spell damage. Applies on-hit effects but no on-attack effects.' },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'W:stun': { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: LUNGE + STAB, cast: 0.25 };
    if (slot === 'W') return { range: RIPOSTE_RANGE, cast: 0.75 };
    if (slot === 'E') return { range: 0, cast: 0 };
    if (slot === 'R') return { range: 500, cast: 0 };
  },
  ui: {
    instant: ['E', 'R'],
    params: {
      AA: [{ id: 'vital', label: 'Hits a Vital when one is exposed', type: 'toggle', default: true }],
      Q: [{ id: 'vital', label: 'Hits a Vital when one is exposed', type: 'toggle', default: true }],
      W: [{ id: 'parry', label: 'Parries an immobilizing effect (stun instead of slow)', type: 'toggle', default: false },
        { id: 'vital', label: 'Hits a Vital when one is exposed', type: 'toggle', default: false }],
    },
    hints: {
      AA: 'A Vital is exposed at the start. After it is hit the next one takes 1.75 s to appear.',
      Q: 'Applies on-hit effects. Hitting an enemy returns half of the cooldown.',
      W: 'Fiora cannot act for 0.75 s. The blade leaves after 0.5 s.',
      E: 'Resets the attack timer. Two attacks with bonus attack speed: the first cannot crit and slows, the second always crits.',
      R: 'Exposes four Vitals after 0.5 s for 8 s. Hitting all four heals Fiora for 5 s.',
    },
  },
  notModeled: ['Vitals need the right side of the target: each hit option decides it. Vital movement speed, the damage blocked by Riposte and the Grand Challenge heal after a kill with fewer than four Vitals are not modeled. Bladework\'s cooldown is assumed to start when its attacks are spent.'],
  actions: {
    AA(s, a) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      const armed = () => b.bladeEnd > s.now && b.blade > 0;
      let attack = 0;
      s.basicAttack({
        dynamicRange: () => s.stat('attackRange') + (armed() ? BLADE_RANGE : 0),
        beforeAttack() { attack = armed() ? 3 - b.blade : 0; },
        onLaunch() {
          if (!attack) return;
          if (--b.blade === 0) endBladework(s);
        },
        replaceDamage(ad, launchDistance) {
          const second = s.dv('E', 'AttackTwoPercentTAD') + s.stat('critDamage') - s.champion.stats.critDamageMultiplier;
          const mult = attack === 1 ? s.dv('E', 'AttackOnePercentTAD') : attack === 2 ? second
            : critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit);
          if (attack === 1) s.applyCC('slow', s.dv('E', 'SlowDuration'));
          s.damage({ key: card + ':AA', label: attack === 1 ? 'AA (Bladework)' : attack === 2 ? 'AA (Bladework crit)' : 'AA',
            type: 'physical', raw: ad * mult, launchDistance, tags: ['BasicAttack'] });
        },
        onImpact() { vital(s, s.target, a.vital); },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Lunge', 'Q', LUNGE + STAB);
      s.spendMana('Q');
      s.startCooldown('Q', t);
      s.castDone('Q');
      const length = Math.min(LUNGE, Math.max(0, s.distance - 100));
      const bonus = Math.max(0, s.stat('moveSpeed') - s.champion.stats.moveSpeed);
      const land = s.busyUntil = t + length / Math.min(1600, 1100 + 3.5 * bonus);
      s.at(land, () => {
        s.moved('dash', card, length, true);
        const target = s.target;
        s.hit('Q', 'Lunge', s.calc('Q', 'TotalDamage'), { target });
        if (s.cooldownUntil.Q > s.now) s.cooldownUntil.Q = Math.max(s.now, s.cooldownUntil.Q - s.cooldownOf('Q') * s.dv('Q', 'CDRefundPercent'));
        vital(s, target, a.vital);
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Riposte', 'W', RIPOSTE_RANGE);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      s.busyUntil = t + s.dv('W', 'ParryDuration');
      s.at(t + RIPOSTE_STAB, () => {
        const d = s.distance;
        s.at(s.now + d / s.spell('W', 'FioraWMissile').missile.speed, () => {
          const target = s.target;
          s.hit(a.parry ? 'W:stun' : 'W', a.parry ? 'Riposte · stun' : 'Riposte', s.calc('W', 'StabDamage'), { target, cc: s.dv('W', 'CCDuration'), launchDistance: d });
          vital(s, target, a.vital ?? false);
        });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Bladework', 'E');
      const b = state(s);
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      s.nextAttackAt = Math.min(s.nextAttackAt, t);
      b.blade = 2;
      const end = b.bladeEnd = t + s.dv('E', 'BuffDuration');
      s.setState(card, 'bladework', true);
      s.buff(card, 'Bladework', true);
      s.at(end, () => { if (b.bladeEnd === end) endBladework(s); }, 'expiry');
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R Grand Challenge', 'R', s.spell('R').castRange[s.rank('R')]);
      const b = state(s);
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      const end = b.duel = t + s.dv('R', 'MarkDuration');
      b.duelFrom = t + DUEL_DELAY;
      b.duelVitals = 4;
      s.buff(card, 'Grand Challenge', true);
      s.counter('Vitals', 4);
      s.at(end, () => { if (b.duel === end) endDuel(s); }, 'expiry');
    },
  },
};
