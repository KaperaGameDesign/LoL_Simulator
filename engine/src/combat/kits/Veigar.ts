// Veigar: Phenomenal Evil stacks as ability power, Baleful Strike through two enemies, the delayed Dark Matter with
// its stack-based cooldown, Event Horizon's cage and Primordial Burst growing with missing health.
// Sources, assumptions and open questions: mechanics/champions/Veigar.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';

const card = 'champion:Veigar';
const basis = 'PBE Veigar and League Wiki Notes, mechanics/champions/Veigar.md';
/** 📖 wiki: Dark Matter lands 1.221 s after the cast starts (PBE ImpactDelay: 1.2 s). */
const MATTER_DELAY = 1.221;
/** 📖 wiki: Primordial Burst reaches its maximum when the target has lost two thirds of its health. */
const BURST_FULL_AT = 2 / 3;
/** 🎮 VG1: Primordial Burst flies about 0.5 s from 650 units; neither the PBE data nor the wiki has the speed. */
const BURST_SPEED = 1300;

const states = new WeakMap<Sim, { stacks: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { stacks: Math.max(0, Number(s.state[card]?.stacks ?? 0)) });
  return states.get(s)!;
}

/** Phenomenal Evil Power: a stack (1 AP) for every enemy champion an ability hits. */
function evil(s: Sim, target: Target) {
  if (!target.champion) return;
  s.setState(card, 'stacks', state(s).stacks += s.dv('P', 'dAbilityStacks'));
}

export const Veigar: Kit = {
  alias: 'Veigar', priority: ['Q', 'W', 'R', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], basis, note: 'Hits the first two enemies.' },
    W: { damageType: 'magic', tags: ['AOE'], basis, note: 'Lands 1.221 s after the cast starts.' },
    R: { damageType: 'magic', basis, note: 'Up to double damage by the target\'s missing health.' },
  },
  // PBE: Dark Matter's 8 s cooldown falls by 10% for every 50 stacks of Phenomenal Evil.
  cooldownBase(s, slot, base) {
    if (slot !== 'W') return base;
    const steps = Math.floor(state(s).stacks / s.dv('P', 'PStacksPerDarkMatterCDR'));
    return s.dv('W', 'BaseCooldown') * Math.max(0, 1 - s.dv('P', 'DarkMatterCDRIncrement') * steps);
  },
  preview(slot) {
    if (slot === 'Q') return { range: 990, cast: 0.25 };
    if (slot === 'W') return { range: 950, cast: 0.25 };
    if (slot === 'E') return { range: 725, cast: 0.25 };
    if (slot === 'R') return { range: 650, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'W', 'E'],
    params: {
      E: [{ id: 'stun', label: 'The enemy touches the cage (stun)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'Hits the first two enemies. Each champion hit by an ability gives a stack of Phenomenal Evil (1 AP).',
      W: 'Lands 1.221 s after the cast starts. Its cooldown falls by 10% for every 50 stacks.',
      E: 'The cage forms 0.5 s after the cast and stuns an enemy that touches its edge.',
      R: 'Damage grows with the target\'s missing health: double when it has lost two thirds.',
    },
  },
  notModeled: ['Stacks from kills and takedowns are not gained in the fight. Event Horizon stuns when the cage forms: the model assumes the enemy stands on its edge.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Baleful Strike', 'Q', 990);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        s.at(release + d / 2200, () => {
          for (const target of s.targetsHit(Math.min(2, a.targets ?? 1))) {
            s.hit('Q', 'Baleful Strike', s.calc('Q', 'TotalDamage'), { target, launchDistance: d });
            evil(s, target);
          }
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Dark Matter', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').spellCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
      });
      s.at(t + MATTER_DELAY, () => {
        for (const target of s.targetsHit(a.targets)) {
          s.hit('W', 'Dark Matter', s.calc('W', 'TotalDamage'), { target });
          evil(s, target);
        }
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Event Horizon', 'E', 725);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').spellCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        if (a.stun === false) return;
        s.at(release + s.dv('E', 'CageDelay'), () => {
          for (const target of s.targetsHit(a.targets)) {
            s.applyCC('stun', s.dv('E', 'StunDuration'), target);
            evil(s, target);
          }
        });
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R Primordial Burst', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        const target = s.target;
        const d = s.distance;
        s.at(release + d / BURST_SPEED, () => {
          const missing = Math.min(1, Math.max(0, target.damageTaken / target.maxHp));
          const scale = 1 + (s.dv('R', 'MaxExecuteMult') - 1) * Math.min(1, missing / BURST_FULL_AT);
          s.hit('R', 'Primordial Burst', s.calc('R', 'MinDamage') * scale, { target, launchDistance: d });
          evil(s, target);
        });
      });
    },
  },
};
