// Yone: the alternating swords of Way of the Hunter, Mortal Steel with its attack-speed cooldown and the third-cast
// dash, Spirit Cleave's shield, Soul Unbound's stored damage and Fate Sealed.
// Sources, assumptions and open questions: mechanics/champions/Yone.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { critMultiplier } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Yone';
const basis = 'PBE Yone and League Wiki Notes, mechanics/champions/Yone.md';
/** 📖 wiki: Fate Sealed blinks 0.05 s after the 0.75 s cast (stun 1 s) and the gust hits 0.3 s later. */
const SEALED = { blink: 0.05, gust: 0.3, stun: 1 };
/** 📖 wiki: the return dash takes a 0.225 s cast. */
const RETURN_CAST = 0.225;

interface State { attacks: number; storm: number; stormEnd: number; spirit: number; stored: Map<Target, number> }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { attacks: 0, storm: 0, stormEnd: 0, spirit: 0, stored: new Map() });
  return states.get(s)!;
}
const bonusAs = (s: Sim) => Math.max(0, s.stat('attackSpeed') / s.champion.stats.attackSpeed.base - 1);
/** PBE: cast time and cooldown of Q and W shrink with bonus attack speed up to a cap. */
const scaled = (s: Sim, slot: 'Q' | 'W', kind: 'CD' | 'CastReduction') =>
  1 - Math.min(s.dv(slot, `${slot}AttackSpeed${kind}Max`), s.dv(slot, `${slot}AttackSpeed${kind}Percent`) * bonusAs(s));
const crit = (s: Sim) => critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit);
/**
 * Spirit Cleave's minimum against minions (MinimumDamageMinions). Its first breakpoint has no level: the game counts
 * it from level 1 (📖 wiki: 40 at level 1, 410 at 18), while the shared formula reader skips such a breakpoint.
 */
function minionFloor(s: Sim) {
  const part = s.spell('W').calculations?.MinimumDamageMinions?.mFormulaParts?.[0];
  if (!Array.isArray(part?.mBreakpoints)) return s.calc('W', 'MinimumDamageMinions');
  let value = part.mLevel1Value ?? 0;
  let rate = 0;
  for (let level = 1; level <= s.sheet.level; level++) {
    for (const bp of part.mBreakpoints) if ((bp.mLevel ?? 1) === level) rate = bp.mBonusPerLevelAtAndAfter ?? 0;
    value += rate;
  }
  return value;
}

/** Soul Unbound ends: Yone returns and the stored damage strikes as true damage. */
function unbind(s: Sim) {
  const b = state(s);
  if (!b.spirit) return;
  b.spirit = 0;
  s.setState(card, 'ms', 0);
  s.buff(card, 'Soul Unbound', false);
  // Measured (YO1): the cooldown starts when the spirit form ends.
  recastWindow(s, 'E', 0, 0, 0, s.now);
  s.startCooldown('E', s.now);
  // Abilities and attacks used from here on belong to the body again.
  b.attacks = 0;
  for (const [target, amount] of b.stored) if (amount > 0) s.hit('E:mark', 'Soul Unbound', amount, { target });
  b.stored.clear();
}

export const Yone: Kit = {
  alias: 'Yone', priority: ['E', 'Q', 'W', 'R', 'AA'],
  rules: { Q: { fixedCooldown: true }, W: { fixedCooldown: true }, E: { cooldownDelay: 5 } },
  cooldownBase: (s, slot, base) => slot === 'Q' || slot === 'W' ? base * scaled(s, slot, 'CD') : base,
  freeRecast: (s, slot) => slot === 'E' && s.nextStage.E === 2,
  // The return comes by itself after 5 s.
  sustainedReady: (s, slot) => slot === 'E' && state(s).spirit > s.now ? Infinity : 0,
  hits: {
    Q: { damageType: 'physical', tags: ['BasicAttack'], onHit: 1, onAttack: true, cc: 'airborne', basis, note: 'The first enemy: applies on-hit and on-attack effects and can crit.' },
    'Q:area': { damageType: 'physical', tags: ['AOE'], cc: 'airborne', basis, note: 'Enemies behind the first.' },
    W: { damageType: 'physical', tags: ['AOE'], basis, note: 'Half of the damage.' },
    'W:magic': { damageType: 'magic', tags: ['AOE'], basis, note: 'The other half.' },
    'E:mark': { damageType: 'true', tags: ['Proc'], spell: false, basis, note: 'A share of the damage dealt to the champion in spirit form.' },
    R: { damageType: 'physical', tags: ['AOE'], cc: 'airborne', basis, note: 'Half of the damage.' },
    'R:magic': { damageType: 'magic', tags: ['AOE'], basis, note: 'The other half.' },
  },
  onEvent(s, ev) {
    // Soul Unbound stores a share of the damage Yone's attacks and abilities deal to champions after mitigation.
    const b = state(s);
    const dmg = ev.point === 'damage' ? ev.damage : undefined;
    if (!dmg || !(b.spirit > s.now) || dmg.type === 'true' || !dmg.key.startsWith(card + ':')) return;
    const target = s.targets[dmg.target];
    if (!target?.champion) return;
    b.stored.set(target, (b.stored.get(target) ?? 0) + dmg.final * s.dv('E', 'DeathmarkPercent'));
  },
  preview(slot, bonusAS, dv) {
    const cut = (kind: string) => 1 - Math.min(Number(dv(`${slot}AttackSpeedCastReductionMax`)), Number(dv(`${slot}AttackSpeedCastReductionPercent`)) * bonusAS);
    if (slot === 'Q') return { range: 450, cast: Number(dv('QBaseCastTime')) * cut('Q') };
    if (slot === 'W') return { range: 600, cast: Number(dv('WBaseCastTime')) * cut('W') };
    if (slot === 'E') return { cast: 0 };
    if (slot === 'R') return { range: 1000, cast: 0.75 };
  },
  ui: {
    area: ['Q', 'W', 'R'], instant: ['E'],
    stages: { E: ['YoneE', 'YoneE'] },
    stageLabels: { E: ['E', 'E return'] },
    hints: {
      AA: 'Every second attack deals half of its damage as magic damage.',
      Q: 'Cast time and cooldown shrink with bonus attack speed. The third cast within 6 s dashes and knocks up.',
      W: 'Half physical, half magic, with maximum health damage. Shields Yone when it hits.',
      E: 'Spirit form for 5 s: a share of the damage dealt to champions strikes again as true damage on return. Cast E again to return early.',
      R: 'Half physical, half magic. The gust hits about 1.1 s after the cast starts.',
    },
  },
  notModeled: ['The dashes of Mortal Steel and Soul Unbound move nobody in the model. The 5% lower crit damage and the doubled crit chance are in the sheet.'],
  actions: {
    AA(s) {
      const b = state(s);
      // 📖 wiki: the swords alternate; the Azakana sword deals half of the attack as magic damage.
      if (b.attacks++ % 2 === 0) return s.basicAttack();
      const split = s.dv('P', 'MagicDamageSplit');
      s.basicAttack({
        replaceDamage(ad, launchDistance) {
          const raw = ad * crit(s);
          s.damage({ key: card + ':AA', label: 'AA', type: 'physical', raw: raw * (1 - split), launchDistance, tags: ['BasicAttack'] });
          s.damage({ key: card + ':AA', label: 'AA (Azakana)', type: 'magic', raw: raw * split, launchDistance, tags: ['BasicAttack'] });
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const third = b.storm >= 2 && b.stormEnd > s.now;
      const t = s.begin(third ? 'Q Mortal Steel (dash)' : 'Q Mortal Steel', 'Q', third ? s.spell('Q', 'YoneQ3Missile').castRange[s.rank('Q')] : s.spell('Q').castRange[s.rank('Q')]);
      // The cooldown shown in game matches the cast start (YO2).
      s.startCooldown('Q', t);
      const release = s.busyUntil = t + s.dv('Q', 'QBaseCastTime') * scaled(s, 'Q', 'CastReduction');
      s.nextAttackAt = Math.max(s.nextAttackAt, release);
      s.at(release, () => {
        s.castDone('Q');
        const raw = s.dv('Q', 'BaseDamage') + s.dv('Q', 'ADRatio') * s.stat('ad') * crit(s);
        const cc = third ? s.dv('Q', 'Q3KnockupDuration') : undefined;
        s.targetsHit(a.targets).forEach((target, i) => s.hit(i ? 'Q:area' : 'Q', third ? 'Mortal Steel (dash)' : 'Mortal Steel', raw, { target, cc }));
        b.storm = third ? 0 : Math.min(2, (b.stormEnd > s.now ? b.storm : 0) + 1);
        b.stormEnd = s.now + s.dv('Q', 'BuffDuration');
        s.counter('Gathering Storm', b.storm);
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Spirit Cleave', 'W', 600);
      s.startCooldown('W', t);
      const release = s.busyUntil = t + s.dv('W', 'WBaseCastTime') * scaled(s, 'W', 'CastReduction');
      s.nextAttackAt = Math.max(s.nextAttackAt, release);
      s.at(release, () => {
        s.castDone('W');
        const targets = s.targetsHit(a.targets);
        for (const target of targets) {
          // Against minions the total has a minimum that grows with Yone's level (MinimumDamageMinions).
          const total = s.dv('W', 'BaseDamage') + s.dv('W', 'MaxHealthDamage') * target.maxHp;
          const half = (target.minion ? Math.max(total, minionFloor(s)) : total) / 2;
          s.hit('W', 'Spirit Cleave', half, { target });
          s.hit('W:magic', 'Spirit Cleave (magic)', half, { target });
        }
        const champions = targets.filter(x => x.champion).length;
        const mult = 1 + (champions ? s.dv('W', 'FirstChampShieldMultiplier') + s.dv('W', 'SecondChampShieldMultiplier') * (champions - 1) : 0);
        s.shield(card + ':W', 'Spirit Cleave', s.calc('W', 'WShield') * mult, { duration: s.dv('W', 'ShieldDuration') });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      if (b.spirit > s.now && s.nextStage.E === 2) {
        const t = s.begin('E Soul Unbound (return)', 'E');
        s.spans.at(-1)!.stage = 2;
        const back = s.busyUntil = t + RETURN_CAST;
        s.nextAttackAt = Math.max(s.nextAttackAt, back);
        s.castDone('E', 'Soul Unbound (return) cast');
        s.at(back, () => unbind(s));
        return;
      }
      const t = s.begin('E Soul Unbound', 'E');
      s.castDone('E');
      const end = b.spirit = t + s.dv('E', 'ReturnTimer');
      b.attacks = 0;
      b.stored.clear();
      s.buff(card, 'Soul Unbound', true);
      // The movement speed grows from 10% to 30% over the spirit form.
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        s.at(t + i * s.dv('E', 'ReturnTimer') / steps, () => {
          if (b.spirit === end) s.setState(card, 'ms', s.dv('E', 'StartingMS') + (s.dv('E', 'MovementSpeed') - s.dv('E', 'StartingMS')) * i / (steps - 1));
        });
      }
      recastWindow(s, 'E', 2, t + s.dv('E', 'RecastLockout'), end, end);
      s.at(end, () => { if (b.spirit === end) unbind(s); }, 'expiry');
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Fate Sealed', 'R', s.spell('R').castRange[s.rank('R')]);
      const release = t + s.spell('R').mCastTime;
      const gust = s.busyUntil = release + SEALED.blink + SEALED.gust;
      s.nextAttackAt = Math.max(s.nextAttackAt, gust);
      const targets = s.targetsHit(a.targets);
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
      });
      s.at(release + SEALED.blink, () => { for (const target of targets) s.applyCC('stun', SEALED.stun, target); });
      s.at(gust, () => {
        for (const target of targets) {
          const half = s.calc('R', 'Damage') / 2;
          s.hit('R', 'Fate Sealed', half, { target, cc: s.dv('R', 'RKnockupDuration') });
          s.hit('R:magic', 'Fate Sealed (magic)', half, { target });
        }
      });
    },
  },
};
