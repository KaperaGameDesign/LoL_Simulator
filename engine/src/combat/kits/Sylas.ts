// Sylas: Petricite Burst (attacks empowered by ability casts), Chain Lash, Kingslayer, Abscond and Abduct.
// Hijack has no action yet. Sources, assumptions and open questions: mechanics/champions/Sylas.md.
import type { Action, Sim, Kit } from '../sim.ts';
import { critMultiplier, currentHp, type Target } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Sylas';
const basis = 'PBE Sylas and League Wiki, mechanics/champions/Sylas.md';
// 📖 wiki: values the PBE data does not hold, or holds differently
const Q_RANGE = 775; // the data's cast range is 850
const W_RANGE = 400;
const ABSCOND = { range: 400, speed: 1450, recastAfter: 0.2, window: 3.5 };
const ABDUCT = { stun: 0.5, dashSpeed: 1800 };
/** An Unshackled attack crits for 175% (+ Infinity Edge's bonus) instead of 200%. */
const CRIT_PENALTY = 0.25;
/** With less than this left when an attack starts, Unshackled lasts REFRESH more seconds. */
const LATE = 0.5, REFRESH = 1;

const states = new WeakMap<Sim, { stacks: number; expires: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { stacks: 0, expires: 0 });
  return states.get(s)!;
}

function show(s: Sim) {
  const { stacks } = state(s);
  s.setState(card, 'unshackled', stacks);
  s.buff(card, 'Unshackled', stacks > 0);
}

/** All stacks share one timer. */
function lasts(s: Sim, seconds: number) {
  const b = state(s);
  const end = b.expires = s.now + seconds;
  s.at(end, () => {
    if (b.expires !== end || !b.stacks) return;
    b.stacks = 0;
    show(s);
  }, 'expiry');
}

/** A stack of Unshackled: granted at the end of an ability's cast time. */
function unshackle(s: Sim) {
  const b = state(s);
  b.stacks = Math.min(s.dv('P', 'PassiveCharges'), b.stacks + 1);
  lasts(s, s.dv('P', 'PassiveDuration'));
  show(s);
}

const monster = (s: Sim, target: Target) => target.epic ? s.dv('P', 'MonsterDamageMulti') : 1;

function abscond(s: Sim, a: Action) {
  const t = s.begin('E Abscond', 'E');
  const span = s.spans.at(-1)!;
  span.stage = 1;
  span.name = 'E1 Abscond';
  s.spendMana('E');
  // ✔ SL1: the cooldown starts with Abscond and runs behind the Abduct window.
  s.startCooldown('E', t);
  s.underlyingCooldown.E = s.cooldownUntil.E;
  recastWindow(s, 'E', 2, t + ABSCOND.recastAfter, t + ABSCOND.window, s.cooldownUntil.E);
  s.castDone('E', 'Abscond cast');
  unshackle(s);
  const length = Math.min(ABSCOND.range, Math.max(0, a.dash ?? ABSCOND.range));
  const delta = a.away ? -length : Math.min(length, s.distance);
  const end = s.busyUntil = t + Math.abs(delta) / ABSCOND.speed;
  s.at(end, () => s.moved('dash', card, delta, true));
}

function abduct(s: Sim, a: Action) {
  const chain = s.spell('E', 'SylasE2');
  const t = s.begin('E Abduct', 'E', chain.castRange[s.rank('E')]);
  const span = s.spans.at(-1)!;
  span.stage = 2;
  span.name = 'E2 Abduct';
  recastWindow(s, 'E', 0, 0, 0, s.underlyingCooldown.E ?? s.cooldownUntil.E);
  delete s.underlyingCooldown.E;
  const release = s.busyUntil = t + chain.spellCastTime;
  s.at(release, () => {
    s.castDone('E', 'Abduct cast');
    unshackle(s);
    if (a.miss === true) return s.note('Abduct: missed');
    const launchDistance = s.distance;
    const lands = s.now + launchDistance / chain.missileSpeed;
    // Sylas follows the chain to the target and cannot act until he arrives.
    const arrives = s.busyUntil = lands + launchDistance / ABDUCT.dashSpeed;
    s.at(lands, () => s.hit('E:abduct', 'Abduct', s.calc('E', 'Damage'), { cc: ABDUCT.stun, launchDistance }));
    s.at(arrives, () => {
      s.moved('dash', card, s.distance, true);
      s.applyCC('airborne', s.dv('E', 'KnockUpDuration'));
    });
  });
}

export const Sylas: Kit = {
  alias: 'Sylas', priority: ['E', 'Q', 'W', 'AA'],
  noAction: ['R'],
  hits: {
    P: { damageType: 'magic', tags: ['BasicAttack'], spell: false, basis, note: 'The Unshackled attack on its target: basic damage with on-hit, life steal and crits.' },
    'P:splash': { damageType: 'magic', tags: ['AOE'], spell: false, basis, note: 'Unshackled on the other enemies around Sylas: area damage, no on-hit, no crit.' },
    'P:execute': { damageType: 'true', tags: ['AOE'], spell: false, basis, note: 'Minions only: the splash kills one it leaves below 25 health.' },
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'Q:explosion': { damageType: 'magic', tags: ['AOE'], basis },
    W: { damageType: 'magic', basis },
    'E:abduct': { damageType: 'magic', cc: 'stun', basis, note: 'The second cast. Abscond, the first one, deals no damage.' },
  },
  freeRecast: (s, slot) => slot === 'E' && s.nextStage.E === 2,
  preview(slot) {
    if (slot === 'Q') return { range: Q_RANGE, cast: 0.4 };
    if (slot === 'W') return { range: W_RANGE, cast: 0.15 };
    if (slot === 'E') return { range: [ABSCOND.range, 850], cast: 0 };
  },
  ui: {
    area: ['Q'], stageLabels: { E: ['E Abscond', 'E Abduct'] },
    params: {
      Q: [{ id: 'detonate', label: 'Target stays in the intersection (explosion)', type: 'toggle', default: true }],
      E: [{ id: 'dash', stage: 1, label: 'Dash distance', type: 'number', min: 0, max: ABSCOND.range, step: 25, hint: '400' },
        { id: 'away', stage: 1, label: 'Dash away', type: 'toggle', default: false },
        { id: 'miss', stage: 2, label: 'Chains miss', type: 'toggle', default: false }],
    },
    hints: {
      Q: 'The chains strike when the 0.4 s cast ends. The explosion follows by 0.6 s and deals 40% damage to minions.',
      W: 'Heals only off a champion, up to twice as much at 40% health or less.',
      E: 'The first cast is the dash, the second throws the chains. Each cast gives a stack of Unshackled.',
    },
  },
  notModeled: [
    'Hijack (R) has no action.',
    'Kingslayer cannot be cast during Abscond\'s dash. Its strike lands 0.15 s after the cast whatever the distance.',
    'Chain Lash: the explosion always catches the targets of the lash unless switched off.',
  ],
  actions: {
    AA(s) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      if (!b.stacks) return s.basicAttack();
      let empowered = false, started = 0, speed = 0;
      s.basicAttack({
        label: 'AA (Unshackled)',
        beforeAttack() {
          empowered = b.stacks > 0;
          started = s.now;
          speed = s.stat('attackSpeed');
          if (empowered && b.expires - s.now < LATE) lasts(s, REFRESH);
        },
        onLaunch() {
          if (!empowered) return;
          b.stacks--;
          show(s);
          // ✔ SL3: with the last stack spent the attack speed is the normal one again. The windup ran at the
          // bonus speed, the rest of the attack timer runs at the normal one.
          if (!b.stacks) s.nextAttackAt = s.now + (1 - (s.now - started) * speed) / s.stat('attackSpeed');
        },
        replaceDamage(ad, launchDistance) {
          if (!empowered) {
            const raw = ad * critMultiplier(s.stat('critChance'), s.stat('critDamage'), s.crit);
            return void s.damage({ key: card + ':AA', label: 'AA', type: 'physical', raw, launchDistance, tags: ['BasicAttack'] });
          }
          const crit = critMultiplier(s.stat('critChance'), s.stat('critDamage') - CRIT_PENALTY, s.crit);
          s.damage({ key: card + ':P', slot: 'P', label: 'Petricite Burst', type: 'magic',
            raw: s.calc('P', 'PassiveDamage') * crit * monster(s, s.target), launchDistance, tags: ['BasicAttack'] });
        },
        onImpact() {
          if (!empowered) return;
          const primary = s.target;
          for (const target of s.targets.filter((x) => x !== primary)) {
            s.hit('P:splash', 'Petricite Burst · splash', s.calc('P', 'PassiveAoEDamage') * monster(s, target), { target });
            const left = target.minion ? currentHp(target) : 0;
            if (left > 0 && left < s.dv('P', 'CheatingThreshold')) s.hit('P:execute', 'Petricite Burst · execute', left + target.shield, { target });
          }
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const spell = s.spell('Q');
      const t = s.begin('Q Chain Lash', 'Q', Q_RANGE);
      s.spendMana('Q');
      const release = s.busyUntil = t + spell.mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        unshackle(s);
        // ✔ SL2: the chains do not travel. They strike when the cast time ends, at any distance.
        const targets = s.targetsHit(a.targets);
        for (const target of targets) s.hit('Q', 'Chain Lash', s.calc('Q', 'Damage'), { target, cc: s.dv('Q', 'SlowDuration') });
        if (a.detonate === false) return;
        s.at(s.now + s.dv('Q', 'DetonationDelay'), () => {
          // Minions take 40% of the explosion (MinionMod).
          for (const target of targets) s.hit('Q:explosion', 'Chain Lash · explosion', s.calc('Q', 'ExplosionDamage') * (target.minion ? s.dv('Q', 'MinionMod') : 1), { target });
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Kingslayer', 'W', W_RANGE);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      unshackle(s);
      const strike = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(strike, () => {
        s.moved('dash', card, s.distance, true);
        const target = s.target;
        s.hit('W', 'Kingslayer', s.calc('W', 'MinDamage'));
        if (!target.champion) return;
        // The heal grows with Sylas' missing health: twice as much at 40% health or less.
        const missing = Math.max(0, 1 - s.hp / s.stat('hp'));
        const share = Math.min(1, missing / (1 - s.dv('W', 'MaxExecuteThreshold')));
        s.heal(card, 'Kingslayer', s.calc('W', 'MinHealing') * (1 + share * (s.dv('W', 'MaxHealingPercentAmp') - 1)));
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      // the stage is read when the action starts: let the previous action finish first
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      return (s.nextStage.E ?? 1) === 2 ? abduct(s, a) : abscond(s, a);
    },
  },
};
