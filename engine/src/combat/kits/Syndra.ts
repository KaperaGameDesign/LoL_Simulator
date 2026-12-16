// Syndra: Dark Spheres stay on the ground for 6 s and feed Force of Will, Scatter the Weak's stun and Unleashed
// Power. Splinters of Wrath upgrade each ability.
// Sources, assumptions and open questions: mechanics/champions/Syndra.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';
import { Stock } from '../charges.ts';

const card = 'champion:Syndra';
const basis = 'PBE Syndra and League Wiki Notes, mechanics/champions/Syndra.md';
/** 📖 wiki: Dark Sphere has a 1.25 s static cooldown between casts. PBE: the sphere lands after 0.6 s. */
const Q_LOCK = 1.25;
const Q_LAND = 0.6;
/** 🎮 SY1: Force of Will damages 0.55 s after the first click at any range (grab and throw back to back). */
const W_GRAB = 0.25;
const W_FLIGHT = 0.3;
/**
 * 🎮 SY2: when the spheres of Unleashed Power hit, from the start of the cast: measured with three and with six
 * spheres. Four and five take the first of the six; the seventh is assumed one more gap later.
 */
const R_THREE = [0.63, 0.8, 1];
const R_MORE = [0.667, 0.736, 0.965, 1.104, 1.299, 1.438, 1.58];

interface State { spheres: number[]; stock?: Stock }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { spheres: [] });
  return states.get(s)!;
}
const splinters = (s: Sim) => Math.max(0, Number(s.state[card]?.splinters ?? 0));
function live(s: Sim) {
  const b = state(s);
  b.spheres = b.spheres.filter(end => end > s.now + 1e-9);
  return b.spheres;
}
function show(s: Sim) { s.counter('Dark Spheres', live(s).length); }
function sphere(s: Sim, end: number) {
  state(s).spheres.push(end);
  show(s);
  s.at(end, () => show(s), 'expiry');
}
/** Dark Sphere gains 10 ability haste per rank of Unleashed Power. */
const qHaste = (s: Sim) => s.dv('R', 'QHastePerRank') * s.rank('R');

function execute(s: Sim, target: Target) {
  const hp = currentHp(target);
  if (splinters(s) < s.dv('P', 'RUpgradeThreshold') || !target.champion || hp <= 0) return;
  if (hp > s.dv('R', 'UpgradeExecuteThreshold') * target.maxHp + 1e-9) return;
  s.hit('R:execute', 'Unleashed Power · execute', hp + target.shield, { target });
}

export const Syndra: Kit = {
  alias: 'Syndra', priority: ['Q', 'E', 'W', 'R', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], basis },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'W:true': { damageType: 'true', tags: ['AOE'], basis, note: '60 Splinters: 12% (+2% per 100 AP) of the damage again as true damage.' },
    E: { damageType: 'magic', tags: ['AOE'], basis },
    'E:stun': { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis, note: 'A Dark Sphere is pushed into the enemy.' },
    R: { damageType: 'magic', basis, note: 'One hit per sphere: three conjured, plus up to four from the ground.' },
    'R:execute': { damageType: 'true', spell: false, basis, note: '100 Splinters: executes below 15% of maximum health.' },
  },
  cooldownBase(s, slot, base) {
    if (slot !== 'Q') return base;
    const haste = s.stat('basicAbilityHaste');
    return base * (100 + haste) / (100 + haste + qHaste(s));
  },
  preview(slot) {
    if (slot === 'Q') return { range: 800, cast: 0 };
    if (slot === 'W') return { range: 925, cast: W_GRAB };
    if (slot === 'E') return { range: 700, cast: 0.25 };
    if (slot === 'R') return { range: 675, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'W', 'E'], instant: ['Q'],
    params: {
      E: [{ id: 'stun', label: 'Pushes a Dark Sphere into the enemy (stun)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'The sphere damages after 0.6 s and stays for 6 s; W, E and R can use it from the cast. No cast time. At 40 Splinters it holds two charges.',
      W: 'Grabs a sphere (its 6 s start over) or a minion and throws it. At 60 Splinters it adds true damage.',
      E: 'Stuns for 1.25 s when a Dark Sphere is on the ground to be pushed into the enemy. At 80 Splinters it also slows.',
      R: 'Three spheres plus up to four from the ground. All of them stay by the target for 6 s. At 100 Splinters it executes below 15% health.',
    },
  },
  notModeled: ['Every Dark Sphere counts as close enough for Force of Will, Scatter the Weak and Unleashed Power. Splinters are set in the panel and do not grow in the fight; their mana restore is not modeled. Scatter the Weak\'s knockback does not move the target.'],
  start(s) {
    if (splinters(s) < s.dv('P', 'Q1UpgradeThreshold') || !s.rank('Q')) return;
    state(s).stock = new Stock(s, 'Q charges', s.dv('Q', 'Upgrade1MaxAmmo'),
      () => s.spell('Q').cooldown[s.rank('Q')] * 100 / (100 + s.stat('basicAbilityHaste') + qHaste(s)), 'Q');
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      const t = s.begin('Q Dark Sphere', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      if (b.stock) b.stock.spend(Q_LOCK);
      else s.startCooldown('Q', t);
      s.castDone('Q');
      // 📖 wiki Notes: a sphere conjured just before Unleashed Power is used by it, and a quick Q → E stuns: the
      // sphere counts from the cast, its damage comes when it lands.
      sphere(s, t + Q_LAND + s.dv('Q', 'SphereDuration'));
      s.at(t + Q_LAND, () => {
        for (const target of s.targetsHit(a.targets)) s.hit('Q', 'Dark Sphere', s.calc('Q', 'TotalDamage'), { target });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Force of Will', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      s.startCooldown('W', t);
      // 📖 wiki: grabbing a sphere starts its 6 s over. With none on the ground she grabs a minion.
      const spheres = live(s);
      if (spheres.length) {
        spheres.sort((x, y) => x - y);
        spheres[0] = t + s.dv('Q', 'SphereDuration');
        s.at(spheres[0], () => show(s), 'expiry');
      }
      const thrown = s.busyUntil = t + W_GRAB;
      s.at(thrown, () => {
        // 📖 wiki Notes: only the throw counts as an ability cast.
        s.castDone('W');
        s.at(thrown + W_FLIGHT, () => {
          const upgraded = splinters(s) >= s.dv('P', 'WUpgradeThreshold');
          for (const target of s.targetsHit(a.targets)) {
            s.hit('W', 'Force of Will', s.calc('W', 'ThrowDamage'), { target, cc: s.dv('W', 'SlowDuration') });
            if (upgraded) s.hit('W:true', 'Force of Will · Transcendent', s.calc('W', 'PassiveBonusDamage'), { target });
          }
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Scatter the Weak', 'E', 700);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').spellCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const stun = a.stun !== false && live(s).length > 0;
        const upgraded = splinters(s) >= s.dv('P', 'EUpgradeThreshold');
        for (const target of s.targetsHit(a.targets)) {
          if (stun) s.hit('E:stun', 'Scatter the Weak · stun', s.calc('E', 'TotalDamage'), { target, cc: s.dv('E', 'StunDuration') });
          else s.hit('E', 'Scatter the Weak', s.calc('E', 'TotalDamage'), { target });
          if (upgraded) s.at(s.now + (stun ? s.dv('E', 'StunDuration') : 0), () => s.applyCC('slow', s.dv('E', 'UpgradedSlowDuration'), target));
        }
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      const b = state(s);
      const t = s.begin('R Unleashed Power', 'R', s.spell('R').castRange[s.rank('R')]);
      s.spendMana('R');
      // 📖 wiki: the effect happens at the start of the cast.
      s.startCooldown('R', t);
      s.castDone('R');
      s.busyUntil = t + s.spell('R').mCastTime;
      const grabbed = Math.min(s.dv('R', 'MaxSpheresToUse') - s.dv('R', 'MinSpheresToUse'), live(s).length);
      const count = s.dv('R', 'MinSpheresToUse') + grabbed;
      // The grabbed spheres leave the ground; all of them land by the target and last 6 s from there.
      b.spheres.sort((x, y) => x - y).splice(0, grabbed);
      show(s);
      const target = s.target;
      for (let i = 0; i < count; i++) {
        s.at(t + (count === 3 ? R_THREE : R_MORE)[i], () => {
          s.hit('R', `Unleashed Power (${i + 1}/${count})`, s.calc('R', 'DamageCalc'), { target });
          execute(s, target);
          sphere(s, s.now + s.dv('Q', 'SphereDuration'));
        });
      }
    },
  },
};
