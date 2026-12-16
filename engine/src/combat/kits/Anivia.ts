import type { Kit, Sim } from '../sim.ts';
import type { Target } from '../damage.ts';
import { projectile } from '../abilities.ts';

const card = 'champion:Anivia';
const basis = 'PBE Anivia and League Wiki, mechanics/champions/Anivia.md';
const iced = new WeakMap<Target, number>();
const pendingQ = new WeakMap<Sim, number>();
const storms = new WeakMap<Sim, { stop: (reason: string) => void }>();

function ice(s: Sim, target: Target) {
  const end = s.now + s.dv('Q', 'SlowDuration');
  if (target === s.target && !iced.has(target)) s.buff(card, 'Iced', true);
  iced.set(target, end);
  s.at(end, () => {
    if (iced.get(target) !== end) return;
    iced.delete(target);
    if (target === s.target) s.buff(card, 'Iced', false);
  }, 'expiry');
}

function storm(s: Sim, targets: Target[]) {
  const start = s.now;
  const interval = s.dv('R', 'TickRate');
  // 🎮 AN1: the first damage tick lands on the activation frame. Upkeep and damage then come together every 0.5 s.
  const paymentInterval = interval;
  const upkeep = s.dv('R', 'ManaCostPerSecond') * paymentInterval;
  const growth = s.dv('R', 'GrowthTime');
  const tick = () => {
    const full = s.now >= start + growth - 1e-6;
    const raw = s.calc('R', 'TotalDamagePerSecond') * interval * (full ? s.dv('R', 'BonusMultiplier') / 100 : 1);
    const cc = s.dv('R', 'ChillDuration') * (full ? s.dv('R', 'SlowDurationAtMaxMultiplier') : 1);
    for (const target of targets) {
      if (full) ice(s, target);
      s.hit('R', full ? 'Glacial Storm (full)' : 'Glacial Storm', raw, { target, cc });
    }
  };
  const active = { stop(reason: string) {
    storms.delete(s);
    s.nextStage.R = 1;
    s.startCooldown('R', s.now);
    s.buff(card, 'Glacial Storm', false);
    s.note(reason);
    if (s.distance <= s.dv('R', 'LeashBreak')) tick();
  } };
  storms.set(s, active);
  s.nextStage.R = 2;
  s.cooldownUntil.R = start + s.dv('R', 'MinCooldown');
  s.buff(card, 'Glacial Storm', true);
  const pulse = () => {
    // Cleanup after the editor cursor must never extend the storm indefinitely.
    if (storms.get(s) !== active || s.now > (s.timelineEnd ?? Infinity) + 1e-6) return;
    if (s.distance > s.dv('R', 'LeashBreak')) return active.stop('Storm out of leash range');
    if (s.mana + 1e-6 < upkeep) return active.stop('Storm ended · insufficient mana');
    s.spendMana('R', upkeep);
    tick();
    s.at(s.now + paymentInterval, pulse);
  };
  tick();
  s.at(start + paymentInterval, pulse);
}

export const Anivia: Kit = {
  alias: 'Anivia', priority: ['R', 'Q', 'E', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'Q:burst': { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis },
    E: { damageType: 'magic', basis },
    R: { damageType: 'magic', tags: ['Periodic', 'AOE'], cc: 'slow', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 1100 };
    if (slot === 'R') return { range: 750, cast: 0 };
  },
  freeRecast: (s, slot) => slot === 'R' && storms.has(s),
  sustainedReady(s, slot) {
    if (slot === 'R' && storms.has(s)) return Infinity;
    if (slot === 'E' && pendingQ.has(s) && !iced.has(s.target)) {
      return pendingQ.get(s)! - s.spell('E').spellCastTime - Math.min(600, s.distance) / s.spell('E').missile.speed;
    }
    return 0;
  },
  ui: {
    area: ['Q', 'R'], firstStageTargets: ['R'], stages: { R: ['Anivia_R', 'Anivia_R'] },
    stageLabels: { R: ['R on', 'R off'] },
    params: {
      Q: [{ id: 'passOnly', type: 'toggle', label: 'Pass through only', default: false }],
      W: [{ id: 'push', type: 'toggle', label: 'Displace target', default: true }],
    },
    hints: {
      Q: 'Detonates on the target by default. Both hits apply Iced.',
      E: 'Deals double damage if the target is Iced when the projectile lands.',
      R: 'R1 starts the storm. R2 stops it with a final tick. Add Wait to keep it running at the end of a combo.',
    },
  },
  notModeled: ['No Rebirth. W models displacement CC without terrain. '],
  actions: {
    Q: projectile({ slot: 'Q', label: 'Q Flash Frost', range: 1100, missile: 'FlashFrostSpell',
      onLaunch(s, _a, at) { pendingQ.set(s, at); },
      impact(s, a) {
        pendingQ.delete(s);
        for (const target of s.targetsHit(a.targets)) {
          ice(s, target);
          s.hit('Q', 'Flash Frost · pass', s.calc('Q', 'TotalPassthroughDamage'), { target, cc: s.dv('Q', 'SlowDuration') });
          if (!a.passOnly) s.hit('Q:burst', 'Flash Frost · detonation', s.calc('Q', 'TotalExplosionDamage'), { target, cc: s.dv('Q', 'StunDuration') });
        }
      } }),
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Crystallize', 'W', 1000);
      s.spendMana('W');
      const end = s.busyUntil = t + s.spell('W').spellCastTime;
      s.at(end, () => {
        s.startCooldown('W', end);
        s.castDone('W');
        if (a.push !== false) s.applyCC('airborne', 0.1);
      });
    },
    E: projectile({ slot: 'E', label: 'E Frostbite', range: 600, missile: 'Frostbite',
      impact(s) {
        const double = iced.has(s.target);
        s.hit('E', double ? 'Frostbite · Iced' : 'Frostbite', s.calc('E', double ? 'EmpoweredDamage' : 'TotalDamage'));
      } }),
    R(s, a) {
      if (!s.learned('R')) return;
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const active = storms.get(s);
      if (active) {
        s.runUntil(Math.min(s.deadline, Math.max(s.now, s.cooldownUntil.R)));
        if (!storms.has(s)) return;
        s.begin('R2 End storm', 'R');
        s.spans.at(-1)!.stage = 2;
        active.stop('Storm toggled off');
        return;
      }
      const t = s.begin('R1 Glacial Storm', 'R', 750);
      s.spans.at(-1)!.stage = 1;
      s.spendMana('R');
      s.startCooldown('R', t);
      storm(s, s.targetsHit(a.targets));
    },
  },
};
