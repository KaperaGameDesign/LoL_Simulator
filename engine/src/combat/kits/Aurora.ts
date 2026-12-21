import type { Sim, Kit } from '../sim.ts';
import { currentHp, type Target } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Aurora';
const basis = 'PBE Aurora and League Wiki, mechanics/champions/Aurora.md';
const marks = new WeakMap<Target, { stacks: number; until: number }>();
const spirits = new WeakMap<Sim, { count: number; until: number }>();
const speed = new WeakMap<Sim, number>();
const curses = new WeakMap<Sim, { targets: Target[]; overlap: boolean }>();

function realm(s: Sim, duration: number) {
  const end = Math.max(speed.get(s) ?? 0, s.now + duration);
  speed.set(s, end);
  s.setState(card, 'realm', s.dv('W', 'MoveSpeedBonus') / 100);
  s.at(end, () => { if (speed.get(s) === end) s.setState(card, 'realm', 0); });
}

function stack(s: Sim, target: Target) {
  const mark = marks.get(target);
  const stacks = mark && mark.until >= s.now ? mark.stacks + 1 : 1;
  s.entry('stack', 'Spirit Abjuration ' + stacks + '/3', card);
  if (stacks < 3) {
    marks.set(target, { stacks, until: s.now + s.dv('P', 'DebuffDuration') });
    return;
  }
  marks.delete(target);
  const raw = s.calc('P', 'ProcDamage') * target.maxHp;
  s.hit('P', 'Spirit Abjuration', target.champion ? raw : Math.min(raw, s.calc('P', '{394d1781}')), { target });
  if (!target.champion) return;
  const until = s.now + s.dv('P', 'SpiritModeDuration');
  const current = spirits.get(s);
  if (current) {
    current.count = Math.min(4, current.count + 1);
    current.until = until;
  } else {
    const group = { count: 1, until };
    spirits.set(s, group);
    s.buff(card, 'Spirits', true);
    const tick = () => {
      if (s.now <= group.until + 1e-6) s.heal(card, 'Spirits', group.count * s.calc('P', 'HealCalc'));
      if (s.now < group.until - 1e-6) s.at(s.now + 1, tick);
    };
    s.at(s.now + 1, tick);
  }
  s.at(until, () => {
    if (spirits.get(s)?.until !== until) return;
    spirits.delete(s);
    s.buff(card, 'Spirits', false);
  }, 'expiry');
}

function recall(s: Sim, auto: boolean) {
  const curse = curses.get(s);
  if (!curse) return;
  curses.delete(s);
  recastWindow(s, 'Q', 0, 0, 0, s.underlyingCooldown.Q);
  delete s.underlyingCooldown.Q;
  s.buff(card, 'Twofold Hex', false);
  if (auto) s.newInstance();
  s.castDone('Q', auto ? 'Q2 automatic return' : 'Q2 Twofold Hex', { skipSpellblade: true });
  for (const target of curse.targets) {
    const missing = 1 - currentHp(target) / target.maxHp;
    // The returning bolts deal 40% damage to minions (Q2MinionMod).
    const raw = s.calc('Q', '{f7c018c7}') * (1 + missing * s.dv('Q', 'MissingHealthPercentMod')) * (target.minion ? s.dv('Q', 'Q2MinionMod') : 1);
    s.hit('Q:return', auto ? 'Q2 automatic return' : 'Q2 return', raw, { target });
    stack(s, target);
    if (curse.overlap) for (let i = 1; i < curse.targets.length; i++) {
      s.hit('Q:extra', 'Q2 crossing bolt', raw * s.dv('Q', 'DamageReduction'), { target });
    }
  }
}

export const Aurora: Kit = {
  alias: 'Aurora', priority: ['Q', 'E', 'R', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    Q: { damageType: 'magic', tags: ['AOE'], basis },
    'Q:return': { damageType: 'magic', tags: ['AOE'], basis },
    'Q:extra': { damageType: 'magic', tags: ['AOE'], basis },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
  },
  freeRecast: (s, slot) => slot === 'Q' && curses.has(s),
  onEvent(s, ev) {
    if (ev.point === 'takedown') s.cooldownUntil.W = s.now;
    if (ev.point === 'damage' && ev.damage?.key === card + ':AA' && ev.target) stack(s, ev.target);
  },
  preview(slot) {
    if (slot === 'W') return { range: 300, cast: 0 };
    if (slot === 'R') return { range: 700, cast: 0 };
  },
  ui: {
    area: ['Q', 'E', 'R'], firstStageTargets: ['Q'], stages: { Q: ['Aurora_Q', 'Aurora_Q2'] },
    params: {
      Q: [{ id: 'overlap', stage: 1, type: 'toggle', label: 'Q1 targets stacked on return', default: false }],
      W: [{ id: 'away', type: 'toggle', label: 'Hop away', default: false }],
    },
    hints: {
      Q: 'Q1 marks all selected targets. Q2 recalls the bolts, automatically after 3.5 s. Extra bolts deal 20% each.',
      W: 'Hop 300 units and gain Realm Hopper. A champion takedown resets W.',
      E: 'Deals damage, slows and pushes Aurora back 250 units.',
      R: 'Instant area damage and slow. No portal movement.',
    },
  },
  notModeled: ['No stealth avoidance, terrain or R border. Q2 hits marked targets in place. Crossing bolts require stacked targets.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const t = s.begin('Q Twofold Hex', 'Q', curses.has(s) ? Infinity : 900);
      const span = s.spans.at(-1)!;
      if (curses.has(s)) {
        span.stage = 2;
        span.name = 'Q2 Twofold Hex';
        recall(s, false);
        return;
      }
      span.stage = 1;
      span.name = 'Q1 Twofold Hex';
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.castDone('Q');
        s.startCooldown('Q', release);
        const hit = release + s.distance / s.spell('Q').missile.speed;
        const expires = hit + s.dv('Q', 'MarkDuration');
        const curse = { targets: s.targetsHit(a.targets), overlap: !!a.overlap };
        curses.set(s, curse);
        s.underlyingCooldown.Q = s.cooldownUntil.Q;
        recastWindow(s, 'Q', 2, hit + 0.1, expires, s.cooldownUntil.Q);
        s.at(hit, () => {
          s.buff(card, 'Twofold Hex', true);
          for (const target of curse.targets) {
            s.hit('Q', 'Q1 Twofold Hex', s.calc('Q', 'Damage'), { target });
            stack(s, target);
          }
        });
        s.at(expires, () => { if (curses.get(s) === curse) recall(s, true); });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Across the Veil', 'W');
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      const length = s.dv('W', 'JumpDistance');
      const end = s.busyUntil = t + length / (s.stat('moveSpeed') + s.dv('W', 'DashBonusSpeed'));
      s.at(end, () => {
        s.moved('dash', card, a.away ? -length : length, true, true);
        realm(s, 4);
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E The Weirding', 'E', s.dv('E', 'AoELength'));
      s.spendMana('E');
      const end = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(end, () => {
        s.startCooldown('E', end);
        s.castDone('E');
        for (const target of s.targetsHit(a.targets)) {
          s.hit('E', 'The Weirding', s.calc('E', 'DamageCalc'), { target, cc: s.dv('E', 'SlowDuration') });
          stack(s, target);
        }
        s.moved('dash', card, -s.dv('E', 'SelfKnockBackDistance'), true);
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Between Worlds', 'R', s.dv('R', 'AoESize'));
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      // Realm Hopper has its own duration, independent of the portal lifetime.
      realm(s, 3.25 + 0.5 * (s.rank('R') - 1));
      for (const target of s.targetsHit(a.targets)) {
        s.hit('R', 'Between Worlds', s.calc('R', 'DamageCalc'), { target, cc: 2 });
        stack(s, target);
      }
    },
  },
};
