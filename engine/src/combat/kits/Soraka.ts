// Soraka: Starcall lands later the farther it is cast and returns Rejuvenation, Astral Infusion pays health to heal
// an ally and passes Rejuvenation on, Equinox hits twice, Wish heals more at low health.
// Sources, assumptions and open questions: mechanics/champions/Soraka.md.
import type { Sim, Kit } from '../sim.ts';

const card = 'champion:Soraka';
const basis = 'PBE Soraka and League Wiki Notes, mechanics/champions/Soraka.md';
/** 📖 wiki table: the star lands 0.25 s after the cast, plus 0.05 s for every 50 units of range past 50, up to 1 s at 800. */
const starTime = (distance: number) => 0.25 + 0.001 * (Math.min(800, Math.max(50, distance)) - 50);
/** 📖 wiki Notes: Rejuvenation heals every 0.2 s: four ticks of 15%, four of 5.5%, four of 4.5%. */
const REJUVENATION = [15, 15, 15, 15, 5.5, 5.5, 5.5, 5.5, 4.5, 4.5, 4.5, 4.5];
const REJUVENATION_TICK = 0.2;

const states = new WeakMap<Sim, { rejuvenation: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { rejuvenation: 0 });
  return states.get(s)!;
}
const rejuvenated = (s: Sim) => state(s).rejuvenation > s.now + 1e-9;

function rejuvenate(s: Sim, ally: boolean) {
  const total = s.calc('Q', 'TotalHot');
  REJUVENATION.forEach((share, i) =>
    s.at(s.now + REJUVENATION_TICK * (i + 1), () => s.heal(card, ally ? 'Rejuvenation (ally)' : 'Rejuvenation', total * share / 100, ally)));
  if (ally) return;
  const end = state(s).rejuvenation = s.now + s.dv('Q', 'HotDuration');
  s.buff(card, 'Rejuvenation', true);
  s.at(end, () => { if (state(s).rejuvenation === end) s.buff(card, 'Rejuvenation', false); }, 'expiry');
}

export const Soraka: Kit = {
  alias: 'Soraka', priority: ['Q', 'E', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    E: { damageType: 'magic', tags: ['AOE'], basis, note: 'On cast, to champions in the zone.' },
    'E:root': { damageType: 'magic', tags: ['AOE'], cc: 'root', basis, note: 'The zone erupts 1.5 s later.' },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 800, cast: 0.25 };
    if (slot === 'W') return { range: 0, cast: 0.25 };
    if (slot === 'E') return { range: 925, cast: 0.25 };
    if (slot === 'R') return { range: 0, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'E'],
    params: {
      R: [{ id: 'low', label: 'The ally is below 40% health (+50% heal)', type: 'toggle', default: false }],
    },
    hints: {
      Q: 'Lands 0.25 – 1 s after the cast, later at longer range. Hitting a champion returns Rejuvenation: a heal over 2.5 s.',
      W: 'Heals a nearby ally for 10% of Soraka\'s maximum health. With Rejuvenation the cost is far lower and the ally gets Rejuvenation too.',
      E: 'Damages champions on cast, then again 1.5 s later with a root.',
      R: 'Heals Soraka and the ally at once. Soraka\'s own heal grows by 50% when she is below 40% health.',
    },
  },
  notModeled: ['One ally stands next to Soraka for Astral Infusion and Wish. Salvation\'s movement speed, Rejuvenation\'s movement speed and Equinox\'s silence are not modeled.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const reach = s.spell('Q').castRange[s.rank('Q')];
      const t = s.begin('Q Starcall', 'Q', reach);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        s.at(release + starTime(d), () => {
          const hit = s.targetsHit(a.targets);
          for (const target of hit) s.hit('Q', 'Starcall', s.calc('Q', 'TotalDamage'), { target, cc: s.dv('Q', 'SlowDuration') });
          // 📖 wiki Notes: Rejuvenation starts when the returning star reaches Soraka.
          if (hit.some(x => x.champion)) s.at(s.now + d / s.spell('Q', 'SorakaQReturnMissile').missile.speed, () => rejuvenate(s, false));
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Astral Infusion', 'W');
      s.spendMana('W');
      // 📖 wiki Notes: the effects occur before the cast time.
      s.startCooldown('W', t);
      s.castDone('W');
      s.busyUntil = t + s.spell('W').mCastTime;
      const share = s.dv('W', 'PercentHealthCost') * (rejuvenated(s) ? 1 - s.dv('W', 'PercentHealthCostRefund') : 1);
      const cost = Math.min(share * s.stat('hp'), Math.max(0, s.hp - 1));
      if (cost > 0) s.takeDamage('true', cost);
      s.heal(card, 'Astral Infusion', s.calc('W', 'TotalHeal'), true);
      if (rejuvenated(s)) rejuvenate(s, true);
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Equinox', 'E', 925);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const hit = s.targetsHit(a.targets);
        for (const target of hit) if (target.champion) s.hit('E', 'Equinox', s.calc('E', 'TotalDamage'), { target });
        s.at(release + s.dv('E', 'RootDelay'), () => {
          for (const target of hit) s.hit('E:root', 'Equinox · eruption', s.calc('E', 'TotalDamage'), { target, cc: s.dv('E', 'RootDuration') });
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Wish', 'R');
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      s.busyUntil = t + s.spell('R').mCastTime;
      const amp = 1 + s.dv('R', 'HealingAmpForLowHealthAllies');
      const low = s.hp < s.dv('P', 'HealthThreshold') * s.stat('hp');
      s.heal(card, 'Wish', s.calc('R', 'HealingCalc') * (low ? amp : 1));
      // Keyed as the ultimate so that its amplifiers apply (Axiom Arcanist; 📖 wiki: not to Soraka's own heal).
      s.heal(card + ':R', 'Wish (ally)', s.calc('R', 'HealingCalc') * (a.low ? amp : 1), true);
    },
  },
};
