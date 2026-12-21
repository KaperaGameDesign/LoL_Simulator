// Xayah: Clean Cuts feathers from attacks, Double Daggers, Deadly Plumage's second strike, Bladecaller recalling
// every planted feather through the enemy, and Featherstorm.
// Sources, assumptions and open questions: mechanics/champions/Xayah.md.
import type { Sim, Kit } from '../sim.ts';

const card = 'champion:Xayah';
const basis = 'PBE Xayah and League Wiki Notes, mechanics/champions/Xayah.md';
/** Measured (XA1): from 525 units the daggers hit 0.35 s and 0.6 s after the cast ends; at the PBE speed of 3500 they leave 0.2 s and 0.45 s after it. */
const DAGGERS = { after: [0.2, 0.45], speed: 3500 };
/** 📖 wiki: Featherstorm fires five feathers 1 s after the cast; Xayah is back after 1.5 s. */
const STORM = { feathers: 5, busy: 1.5 };
/** Feathers fly on to about 1000 units from Xayah and come back at 4000 after Bladecaller's 0.25 s. */
const FEATHER = { reach: 1000, speed: 4000 };
/** 📖 wiki: the pierce deals 35 / 45 / 55% AD from levels 1 / 7 / 13 (the levels are assumed). */
const pierceRatio = (s: Sim) => s.dv('P', s.sheet.level >= 13 ? 'PDamageFalloffMax' : s.sheet.level >= 7 ? 'PDamageFalloffMid' : 'PDamageFalloffMin');

interface State { cuts: number; cutsEnd: number; feathers: number[]; firstDagger: number; plumage: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { cuts: 0, cutsEnd: 0, feathers: [], firstDagger: 0, plumage: 0 });
  return states.get(s)!;
}
/** Feathers still lying on the ground. */
function planted(s: Sim) {
  const b = state(s);
  b.feathers = b.feathers.filter(end => end > s.now + 1e-9);
  return b.feathers.length;
}
function plant(s: Sim, count = 1) {
  const b = state(s);
  for (let i = 0; i < count; i++) b.feathers.push(s.now + s.dv('P', 'PFeatherDuration'));
  s.counter('Feathers', planted(s));
}
/** Clean Cuts: an ability cast readies three feather attacks (five at most) for 8 s. */
function ready(s: Sim) {
  const b = state(s);
  b.cuts = Math.min(s.dv('P', 'PStackMax'), (b.cutsEnd > s.now ? b.cuts : 0) + s.dv('P', 'PStacksPerCast'));
  b.cutsEnd = s.now + s.dv('P', 'PEmpoweredDuration');
}

export const Xayah: Kit = {
  alias: 'Xayah', priority: ['W', 'Q', 'E', 'AA'],
  hits: {
    'P:pierce': { damageType: 'physical', tags: ['AOE'], basis, note: 'A feather attack passing through other enemies: 35 / 45 / 55% AD.' },
    Q: { damageType: 'physical', tags: ['AOE'], basis, note: 'Two daggers; enemies after the first take half.' },
    'W:feather': { damageType: 'physical', tags: ['Proc'], spell: false, basis, note: 'The second strike of an attack: 25% of its damage.' },
    E: { damageType: 'physical', tags: ['AOE'], cc: 'root', basis, note: 'Each feather after the first deals 5% less, down to 10%. Grows with crit chance.' },
    R: { damageType: 'physical', tags: ['AOE'], basis },
  },
  rules: { E: { needs: ['Q'] } },
  // Bladecaller waits for three feathers (the root); Featherstorm is kept for dodging.
  sustainedReady: (s, slot) => (slot === 'E' && planted(s) < s.dv('E', 'FeatherThreshold')) ? Infinity : 0,
  preview(slot, bonusAS, dv) {
    if (slot === 'Q') return { range: 1100, cast: Math.max(Number(dv('MinCastTime')), Number(dv('StartingCastTime')) - Number(dv('ASpeedCastTimeScalarPerHundrethSecond')) * bonusAS) };
    if (slot === 'W') return { cast: 0 };
    if (slot === 'E') return { cast: 0 };
    if (slot === 'R') return { range: 1100, cast: STORM.busy };
  },
  ui: {
    area: ['Q', 'E', 'R'], instant: ['W', 'E'],
    params: {
      E: [{ id: 'feathers', label: 'Feathers that hit', type: 'number', min: 1, max: 20, step: 1, hint: 'every feather on the ground' }],
    },
    hints: {
      AA: 'After an ability the next attacks (3 per cast, 5 at most) leave a feather behind the enemy for 6 s.',
      Q: 'Two daggers, each leaves a feather. The cast gets shorter with bonus attack speed.',
      W: 'Attack speed for 4 s; each attack strikes again for 25% of its damage. Resets the attack timer.',
      E: 'Recalls every feather on the ground through the enemy. Three or more root for 1.25 s.',
      R: 'Untargetable for 1.5 s; five feathers strike after 1 s and stay on the ground.',
    },
  },
  notModeled: ['Every feather on the ground is assumed to pass through the enemy on its way back. Deadly Plumage\'s movement speed and Rakan\'s share of it are not modeled.'],
  actions: {
    AA(s, a) {
      const b = state(s);
      s.basicAttack({
        onImpact(raw) {
          if (b.plumage > s.now) s.hit('W:feather', 'Deadly Plumage', raw * s.dv('W', 'BonusDamagePercent') / 100);
          if (!(b.cuts > 0 && b.cutsEnd > s.now)) return;
          b.cuts--;
          // The pierce copies the attack's crit: `raw` already holds it.
          for (const target of s.targetsHit(a.targets).slice(1)) s.hit('P:pierce', 'Clean Cuts', raw * pierceRatio(s), { target });
          plant(s);
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Double Daggers', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      const bonus = Math.max(0, s.stat('attackSpeed') / s.champion.stats.attackSpeed.base - 1) * 100;
      const cast = Math.max(s.dv('Q', 'MinCastTime'), s.dv('Q', 'StartingCastTime') - s.dv('Q', 'ASpeedCastTimeScalarPerHundrethSecond') / 100 * bonus);
      const release = s.busyUntil = t + cast;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        ready(s);
        const targets = s.targetsHit(a.targets);
        const d = s.distance;
        state(s).firstDagger = release + DAGGERS.after[0] + d / DAGGERS.speed;
        for (const after of DAGGERS.after) {
          s.at(release + after + d / DAGGERS.speed, () => {
            targets.forEach((target, i) => s.hit('Q', 'Double Daggers', s.calc('Q', i ? 'MultiHitDamage' : 'TotalDamage'), { target, launchDistance: d }));
            plant(s);
          });
        }
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const b = state(s);
      const t = s.begin('W Deadly Plumage', 'W');
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      ready(s);
      const end = b.plumage = t + s.dv('W', 'WAttackSpeedDuration');
      s.setState(card, 'as', s.dv('W', 'WAttackSpeedAmount') / 100);
      s.buff(card, 'Deadly Plumage', true);
      // Trait_AttackReset.
      s.nextAttackAt = Math.min(s.nextAttackAt, t);
      s.at(end, () => {
        if (b.plumage !== end) return;
        s.setState(card, 'as', 0);
        s.buff(card, 'Deadly Plumage', false);
      }, 'expiry');
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      // An immediate Q → E recalls as soon as the first dagger plants.
      if (!planted(s) && b.firstDagger > s.now) s.runUntil(Math.min(s.deadline, b.firstDagger));
      const t = s.begin('E Bladecaller', 'E', Infinity, () => planted(s) ? undefined : 'E: no feathers on the ground');
      const count = Math.min(planted(s), Math.max(1, Math.round(Number(a.feathers ?? Infinity))));
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      ready(s);
      b.feathers = [];
      s.counter('Feathers', 0);
      const targets = s.targetsHit(a.targets);
      const back = t + s.dv('E', 'FeatherReturnDelay') + Math.max(0, FEATHER.reach - s.distance) / FEATHER.speed;
      s.at(back, () => {
        for (const target of targets) {
          for (let i = 0; i < count; i++) {
            const share = Math.max(0.1, 1 - s.dv('E', 'FeatherFalloff') * i);
            const root = i === s.dv('E', 'FeatherThreshold') - 1 ? s.dv('E', 'RootDuration') : undefined;
            // Minions take half of each feather (MinionMultiplier).
            s.hit('E', 'Bladecaller', s.calc('E', 'FeatherDamage') * share * (target.minion ? s.dv('E', 'MinionMultiplier') : 1), { target, cc: root });
          }
        }
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Featherstorm', 'R', s.spell('R', 'XayahRMissile').castRange[s.rank('R')]);
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      ready(s);
      s.busyUntil = t + STORM.busy;
      s.nextAttackAt = Math.max(s.nextAttackAt, s.busyUntil);
      const targets = s.targetsHit(a.targets);
      const d = s.distance;
      s.at(t + s.dv('R', 'RAttackDelay') + d / FEATHER.speed, () => {
        for (const target of targets) s.hit('R', 'Featherstorm', s.calc('R', 'Damage'), { target, launchDistance: d });
        plant(s, STORM.feathers);
      });
    },
  },
};
