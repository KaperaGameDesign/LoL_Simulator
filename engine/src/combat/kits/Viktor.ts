// Viktor: Siphon Power with its shield and Discharge attack, Gravity Field's delayed stun, Hextech Ray with the
// Aftershock augment and Arcane Storm's ticks. Augments are chosen on the card.
// Sources, assumptions and open questions: mechanics/champions/Viktor.md.
import type { Sim, Kit } from '../sim.ts';

const card = 'champion:Viktor';
const basis = 'PBE Viktor and League Wiki Notes, mechanics/champions/Viktor.md';
/** 📖 wiki: Discharge lasts 4 s (PBE BuffDuration 2.5 s is taken as the shield's). */
const DISCHARGE = 4;
/**
 * 📖 wiki: the field arms 0.75 s after the cast and adds a stack every 0.25 s; the fifth stuns. Assumed (VT1): the
 * first stack comes as the field arms. The PBE numbers (6 stacks, 0.5 s apart) are marked as replaced in the data.
 */
const FIELD = { arm: 0.75, cadence: 0.25, stacks: 5 };
/**
 * 🎮 VT3: the ray can start on an enemy up to 550 units away and then hits at once (about 0.02 s); from its start it
 * burns about 500 units in 0.4 s. The ray is assumed to start as close to the enemy as it can.
 */
const RAY = { start: 0.02, reach: 550, burn: 1250 };

interface State { discharge: number; storm: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { discharge: 0, storm: 0 });
  return states.get(s)!;
}
const augment = (s: Sim, slot: string) => !!s.state[card]?.['aug' + slot];

export const Viktor: Kit = {
  alias: 'Viktor', priority: ['Q', 'E', 'R', 'AA'],
  hits: {
    Q: { damageType: 'magic', basis },
    E: { damageType: 'magic', tags: ['AOE'], basis },
    'E:aftershock': { damageType: 'magic', tags: ['AOE'], basis, note: 'Augment: the ray\'s path explodes 1 s later.' },
    R: { damageType: 'magic', tags: ['AOE'], basis, note: 'The storm\'s first burst.' },
    'R:tick': { damageType: 'magic', tags: ['AOE', 'Periodic'], basis, note: 'A bolt every second.' },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 600, cast: 0.25 };
    if (slot === 'W') return { range: 800, cast: 0.25 };
    if (slot === 'E') return { range: RAY.reach + 700, cast: 0 };
    if (slot === 'R') return { range: 700, cast: 0.25 };
  },
  ui: {
    area: ['W', 'E', 'R'], instant: ['E'],
    params: {
      W: [{ id: 'stun', label: 'The enemy stays in the field (stun)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'Damages, shields Viktor and charges the next basic attack within 4 s: magic damage, no crit.',
      W: 'No damage. An enemy that stays inside is stunned 2 s after the cast starts.',
      E: 'No cast time. The ray starts on the enemy when they are within 550 units and hits at once. With the augment the path explodes again 1 s later.',
      R: 'A burst, then a bolt every second for 6 s. The storm is assumed to stay on the target.',
    },
  },
  notModeled: ['Hex Fragments are not gained in the fight: augments are set on the card. Movement speed from the Q augment, the slows from the W augment and the growth of an augmented storm on takedowns are not modeled. The storm always follows the target.'],
  actions: {
    AA(s) {
      const b = state(s);
      if (!(b.discharge > Math.max(s.now, s.busyUntil, s.nextAttackAt))) return s.basicAttack();
      s.basicAttack({
        label: 'AA (Discharge)', missileSpeed: 0,
        replaceDamage(ad, launchDistance) {
          if (!(b.discharge > 0)) return void s.damage({ key: 'champion:Viktor:AA', label: 'AA', type: 'physical', raw: ad, launchDistance, tags: ['BasicAttack'] });
          b.discharge = 0;
          s.buff(card, 'Discharge', false);
          // 📖 wiki: the whole attack becomes magic damage and cannot crit.
          s.damage({ key: card + ':Q', slot: 'Q', label: 'Discharge', type: 'magic', raw: s.calc('Q', 'AttackTotalDMG'), launchDistance, tags: ['BasicAttack'] });
        },
      });
    },
    Q(s) {
      if (!s.learned('Q')) return;
      const b = state(s);
      const t = s.begin('Q Siphon Power', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        s.shield(card, 'Siphon Power', s.calc('Q', augment(s, 'Q') ? 'TotalAugmentedShieldValue' : 'ShieldLevelScaling'), { duration: s.dv('Q', 'BuffDuration') });
        const end = b.discharge = release + DISCHARGE;
        s.buff(card, 'Discharge', true);
        s.at(end, () => { if (b.discharge === end) { b.discharge = 0; s.buff(card, 'Discharge', false); } }, 'expiry');
        const target = s.target;
        const d = s.distance;
        s.at(release + d / s.spell('Q').missile.speed, () => s.hit('Q', 'Siphon Power', s.calc('Q', 'TotalMissileDamage'), { target, launchDistance: d }));
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Gravity Field', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const armed = release + FIELD.arm;
        s.at(armed, () => { for (const target of s.targetsHit(a.targets)) s.applyCC('slow', s.dv('W', 'FieldDuration'), target); });
        if (a.stun === false) return;
        s.at(armed + (FIELD.stacks - 1) * FIELD.cadence, () => {
          for (const target of s.targetsHit(a.targets)) s.applyCC('stun', s.dv('W', 'StunDuration'), target);
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Hextech Ray', 'E', RAY.reach + s.dv('E', 'LaserRange'));
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      const d = s.distance;
      const at = t + RAY.start + Math.max(0, d - RAY.reach) / RAY.burn;
      const targets = s.targetsHit(a.targets);
      s.at(at, () => { for (const target of targets) s.hit('E', 'Hextech Ray', s.calc('E', 'LaserDamage'), { target }); });
      if (!augment(s, 'E')) return;
      // PBE: the aftershock deals half damage to minions (AftershockMinionMulti; the wiki has no such rule).
      s.at(at + s.dv('E', 'Delay'), () => {
        for (const target of targets) s.hit('E:aftershock', 'Aftershock', s.calc('E', 'AftershockDamage') * (target.minion ? s.dv('E', 'AftershockMinionMulti') : 1), { target });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const b = state(s);
      const t = s.begin('R Arcane Storm', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        const id = b.storm = release;
        const targets = s.targetsHit(a.targets);
        for (const target of targets) s.hit('R', 'Arcane Storm', s.calc('R', 'InitialBurstDamage'), { target });
        for (let i = 1; i <= s.dv('R', 'MaxTicks'); i++) {
          s.at(release + i * s.dv('R', 'TickCadence'), () => {
            if (b.storm !== id) return;
            for (const target of targets) s.hit('R:tick', 'Arcane Storm (bolt)', s.calc('R', 'SubsequentBurstDamage'), { target });
          });
        }
      });
    },
  },
};
