// Senna: Mist stacks on the sheet, the Relic Cannon on-hit, the two-hit Mist mark, Piercing Darkness cast at
// attack speed, Last Embrace and Dawning Shadow.
// Sources, assumptions and open questions: mechanics/champions/Senna.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';
import { attackTiming } from '../../stats.ts';

const card = 'champion:Senna';
const basis = 'PBE Senna and League Wiki Notes, mechanics/champions/Senna.md';
/** 📖 wiki: Piercing Darkness takes 80% of the attack windup. */
const Q_WINDUP_SHARE = 0.8;
/**
 * 📖 wiki, 🎮 SE2: the windup is 31.25% of the attack time at level 1 and 30% shorter at level 18 (the PBE data has
 * one value, 34.4%). Measured 0.5 s at level 1 and 0.36 s at level 13; this gives 0.5 and 0.358.
 */
const WINDUP = 0.3125;
const WINDUP_CUT = 0.3;
const windup = (level: number) => WINDUP * (1 - WINDUP_CUT * Math.min(17, Math.max(0, level - 1)) / 17);
const windupTime = (s: Sim) => attackTiming(s.champion, s.stat('attackSpeed'), windup(s.sheet.level)).windupTime;

interface Mist { mark: number; immune: number }
const states = new WeakMap<Sim, Map<Target, Mist>>();
const souls = (s: Sim) => Math.max(0, Number(s.state[card]?.souls ?? 0));

/** Absolution: the first hit on a champion marks, the second one within 4 s takes current health, then a pause. */
function mist(s: Sim, target: Target) {
  if (!target.champion) return;
  if (!states.has(s)) states.set(s, new Map());
  const all = states.get(s)!;
  const m = all.get(target) ?? { mark: 0, immune: 0 };
  all.set(target, m);
  if (m.immune > s.now + 1e-9) return;
  const show = (on: boolean) => { if (target === s.target) s.buff(card, 'Mist mark', on); };
  if (m.mark > s.now + 1e-9) {
    m.mark = 0;
    m.immune = s.now + s.calc('P', 'DebuffDuration');
    show(false);
    s.hit('P:mist', 'Absolution', s.calc('P', 'BonusCurentHealthDamage') / 100 * currentHp(target), { target });
    const count = souls(s) + 1;
    s.setState(card, 'souls', count);
    s.entry('note', `Mist +1 (${count}) · ${target.name}`, card);
    return;
  }
  const end = m.mark = s.now + s.dv('P', 'MarkDuration');
  show(true);
  s.at(end, () => { if (m.mark === end) { m.mark = 0; show(false); } }, 'expiry');
}

function refundQ(s: Sim) {
  if (s.rank('Q') && s.cooldownUntil.Q > s.now) s.cooldownUntil.Q = Math.max(s.now, s.cooldownUntil.Q - s.dv('Q', 'CDReductionOnHit'));
}

export const Senna: Kit = {
  alias: 'Senna', priority: ['Q', 'W', 'R', 'AA'],
  hits: {
    P: { damageType: 'physical', tags: ['Proc', 'OnHit'], spell: false, basis, note: 'Relic Cannon: 20% AD on-hit.' },
    'P:mist': { damageType: 'physical', tags: ['Proc'], spell: false, basis, note: 'The second hit on a champion: a share of current health.' },
    // 🎮 the primary hit counts as an attack for on-attack counters: Energized gains 6 stacks, as from an attack.
    Q: { damageType: 'physical', tags: ['AOE'], cc: 'slow', onAttack: true, basis, note: 'Applies on-hit effects to champions and counts as an attack for Energized.' },
    'Q:line': { damageType: 'physical', tags: ['AOE'], cc: 'slow', basis, note: 'Other enemies in the line.' },
    W: { damageType: 'physical', cc: 'root', basis },
    R: { damageType: 'physical', tags: ['AOE'], basis },
  },
  attackWindup: windup,
  preview(slot) {
    if (slot === 'Q') return { range: 600, cast: Q_WINDUP_SHARE * WINDUP / 0.625 };
    if (slot === 'W') return { range: 1300, cast: 0.25 };
    if (slot === 'E') return { range: 0, cast: 1 };
    if (slot === 'R') return { range: 25000, cast: 1 };
  },
  ui: {
    area: ['Q', 'W', 'R'],
    hints: {
      AA: 'The attack is a beam with a long windup that shortens with level. Every attack deals 20% AD more as on-hit damage and takes 1 s off Piercing Darkness. Two hits on a champion within 4 s take a share of current health.',
      Q: 'The cast takes 80% of the attack windup and does not wait for the attack timer. Applies on-hit effects to champions, Relic Cannon included, and heals Senna.',
      W: 'Roots the target and nearby enemies 1 s after the hit.',
      E: 'No damage: a 1 s cast for camouflage and movement speed.',
      R: 'Damages champions only and shields Senna. The shield grows with Mist.',
    },
  },
  notModeled: ['Loose Mist Wraiths, life steal from Absolution and Relic Cannon, movement speed from attacks and camouflage are not modeled. Piercing Darkness heals only Senna. Shiv bounces assume clustered enemies and apply Senna’s passive only among on-hit effects.'],
  onEvent(s, ev) {
    // SE3: the primary receives the regular on-hit. Only secondary sparks add a
    // Relic Cannon hit and a Mist application, independent of the Q line.
    if (ev.point === 'energized' && s.input.items?.includes(3087)) {
      // SE4: one refund for the charged Q. AA already refunds in the hit handler.
      if (ev.slot === 'Q') refundQ(s);
      const first = ev.target ?? s.target;
      const item = s.data.items[3087];
      const limit = 4 + [6, 10, 14, 20].filter(level => s.sheet.level >= level).length;
      const others = s.targets.filter(t => t !== first && (!s.endOnKill || currentHp(t) > 0));
      for (const target of others.slice(0, limit - 1)) {
        s.damage({ key: 'item:3087', label: 'Statikk Shiv: Electrospark', type: 'magic',
          raw: target.champion ? item.dataValues.ChainDamage : item.dataValues.NonChampChainDamage,
          tags: ['Proc', 'Item', 'AOE'], target, instance: ev.instance });
        s.hit('P', 'Relic Cannon', s.calc('P', 'BonusOnHitDamage'), { target });
        mist(s, target);
      }
      return;
    }
    if (ev.point !== 'hit' || !ev.target) return;
    // 🎮 SE1: Relic Cannon is on-hit damage, and Piercing Darkness carries it to champions as well.
    s.hit('P', 'Relic Cannon', s.calc('P', 'BonusOnHitDamage') * ev.effectiveness, { target: ev.target });
    if (!ev.tags.includes('BasicAttack') || ev.attack !== undefined) return;
    mist(s, ev.target);
    refundQ(s);
  },
  actions: {
    // 📖 wiki, 🎮 SE2: the attack is a beam, the damage lands when the windup ends.
    AA(s) { s.basicAttack({ missileSpeed: 0 }); },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Piercing Darkness', 'Q', Math.max(s.spell('Q').castRange[s.rank('Q')], Math.min(s.dv('Q', 'MaxTargetingRange'), s.stat('attackRange'))));
      s.spendMana('Q');
      const release = s.busyUntil = t + Q_WINDUP_SHARE * windupTime(s);
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        s.heal(card, 'Piercing Darkness', s.calc('Q', 'TotalHeal'));
        for (const target of s.targetsHit(a.targets)) {
          s.hit(target === s.target ? 'Q' : 'Q:line', 'Piercing Darkness', s.calc('Q', 'TotalDamage'), { target, cc: s.dv('Q', 'SlowDuration'), ...(target.champion ? { onHit: 1 } : {}) });
          mist(s, target);
        }
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Last Embrace', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
        const d = s.distance;
        const target = s.target;
        s.at(release + d / s.spell('W').missile.speed, () => {
          s.hit('W', 'Last Embrace', s.calc('W', 'Damage'), { target, launchDistance: d });
          mist(s, target);
          const rooted = new Set([target, ...s.targetsHit(a.targets)]);
          s.at(s.now + s.dv('W', 'DelayTime'), () => { for (const x of rooted) s.applyCC('root', s.dv('W', 'RootDuration'), x); });
        });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Curse of the Black Mist', 'E');
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Dawning Shadow', 'R');
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').spellCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        s.shield(card + ':R', 'Dawning Shadow', s.dv('R', 'Shield') + s.dv('R', 'ShieldAPRatio') * s.stat('ap') + 1.5 * souls(s), { duration: s.dv('R', 'ShieldDuration') });
        const d = s.distance;
        s.at(release + d / s.spell('R').missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) {
            if (!target.champion) continue;
            s.hit('R', 'Dawning Shadow', s.calc('R', 'TotalDamage'), { target, launchDistance: d });
            mist(s, target);
          }
        });
      });
    },
  },
};
