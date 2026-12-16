import type { Sim, Kit } from '../sim.ts';
import { currentHp } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Camille';
const basis = 'PBE Camille and League Wiki, mechanics/champions/Camille.md';
const states = new WeakMap<Sim, { shield: number; zone: number; charged: number; attack: number; conversion: number; speed: number; as: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { shield: 0, zone: 0, charged: 0, attack: -1, conversion: 0, speed: 0, as: 0 });
  return states.get(s)!;
}

function boost(s: Sim, id: 'speed' | 'as', value: number, duration: number) {
  const b = state(s);
  const end = b[id] = s.now + duration;
  s.setState(card, id, value);
  s.at(end, () => { if (b[id] === end) s.setState(card, id, 0); }, 'expiry');
}

export const Camille: Kit = {
  alias: 'Camille', priority: ['E', 'R', 'Q', 'W', 'AA'],
  hits: {
    Q: { damageType: 'physical', tags: ['BasicAttack'], basis },
    W: { damageType: 'physical', tags: ['AOE'], cc: 'slow', basis },
    E: { damageType: 'physical', tags: ['AOE'], cc: 'stun', basis },
    'R:onhit': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
  },
  freeRecast: (s, slot) => slot === 'Q' && s.nextStage.Q === 2,
  sustainedReady: (s, slot) => slot === 'Q' && s.nextStage.Q === 2 ? state(s).charged : 0,
  spellbladeConversion(s, instance) {
    const b = state(s);
    return instance === b.attack ? b.conversion : 0;
  },
  onEvent(s, ev) {
    const b = state(s);
    if (ev.point === 'dash' && b.zone > s.now && s.distance > s.dv('R', 'RCircleRadius')) {
      b.zone = 0;
      s.buff(card, 'Hextech Ultimatum', false);
    }
    if (ev.point === 'attack' && ev.tags.includes('BasicAttack') && s.target.champion && s.now >= b.shield) {
      b.shield = s.now + s.calc('P', 'PassiveCooldown');
      const against = s.incoming?.type === 'magic' ? 'magic' : 'physical';
      s.shield(card, 'Adaptive Defenses', s.calc('P', 'ShieldAmount'), { against, duration: s.dv('P', 'ShieldDuration') });
    }
    if (ev.point === 'hit' && b.zone > s.now && ev.target === s.target && ev.tags.includes('BasicAttack')) {
      const hp = ev.targetHp ?? currentHp(s.target);
      s.hit('R:onhit', 'Hextech Ultimatum', hp * s.dv('R', 'RPercentCurrentHPDamage') / 100);
    }
  },
  preview(slot) {
    if (slot === 'Q') return { range: 175, cast: 0 };
    if (slot === 'W') return { range: [325, 650], cast: 0 };
    if (slot === 'E') return { range: [800, 800], cast: 0 };
    if (slot === 'R') return { range: 475, cast: 0.5 };
  },
  ui: {
    area: ['W', 'E'], stages: { Q: ['Camille_Q', 'Camille_Q2'] },
    params: {
      Q: [{ id: 'fast', stage: 2, type: 'toggle', label: 'Use Q2 as soon as possible (0.25 s)', default: false }],
      W: [{ id: 'outer', type: 'toggle', label: 'Outer cone · slow and heal', default: true }],
      E: [{ id: 'wall', type: 'number', label: 'To wall', min: 0, max: 800, step: 25, hint: '400' },
        { id: 'enemy', type: 'number', label: 'Wall to enemy', min: 0, max: 2500, step: 25, hint: 'auto' }],
    },
    hints: {
      Q: 'Each Q includes an attack reset. Q2 waits 1.5 s by default. Fast Q2 still converts if the attack starts late enough.',
      W: 'Outer assumes positioning for the tip. Inner deals only the base damage.',
      E: 'Both dashes included. Auto assumes a wall to your side. Enter the second distance to override it.',
      R: 'Leap onto the target. Attacks deal extra magic damage based on current HP.',
    },
  },
  notModeled: ['No terrain, cast overlaps or R untargetability. W positioning is assumed. Passive shield follows incoming damage type.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const b = state(s);
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const free = s.now;
      if (s.nextStage.Q === 2 && !a.fast) s.runUntil(Math.min(s.deadline, Math.max(s.now, b.charged)));
      const range = s.stat('attackRange') + s.dv('Q', 'BonusAARange');
      const t = s.begin('Q Precision Protocol', 'Q', range);
      const second = s.nextStage.Q === 2;
      const charged = second && t >= b.charged - 1e-6;
      const label = charged ? 'Q2 Precision Protocol (empowered)' : second ? 'Q2 Precision Protocol' : 'Q1 Precision Protocol';
      const span = s.spans.at(-1)!;
      span.stage = second ? 2 : 1;
      if (charged) span.stageIcon = 'Camille_Q3';
      if (charged && free < b.charged - 1e-6) {
        span.free = free;
        span.waited = 'Q2 charge';
      }
      span.name = label;
      if (second) {
        recastWindow(s, 'Q', 0, 0, 0, s.underlyingCooldown.Q);
        delete s.underlyingCooldown.Q;
      } else {
        s.spendMana('Q');
      }
      s.castDone('Q', label);
      s.nextAttackAt = t;
      b.attack = s.instance;
      b.conversion = charged ? s.calc('Q', 'DamageConversionPercentage') : 0;
      s.basicAttack({
        withinCast: true, range, label,
        onLaunch() {
          boost(s, 'speed', s.dv('Q', 'MSBonus'), s.dv('Q', 'MSDuration'));
          if (second) return;
          b.charged = s.now + s.dv('Q', 'QRampUpTime');
          const end = s.now + s.dv('Q', 'QTotalRecastTime');
          // CA1: Q1 starts the normal cooldown behind the static Q2 window.
          s.startCooldown('Q', s.now);
          s.underlyingCooldown.Q = s.cooldownUntil.Q;
          recastWindow(s, 'Q', 2, s.now + 0.25, end, s.underlyingCooldown.Q);
        },
        replaceDamage(ad, launchDistance) {
          const raw = ad + s.calc('Q', charged ? 'EmpoweredBonusDamage' : 'BonusDamage');
          s.convertedDamage({ key: card + ':Q', slot: 'Q', label, type: 'physical', raw, launchDistance,
            tags: ['BasicAttack', 'ActiveSpell'] }, b.conversion);
        },
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const outer = a.outer !== false;
      const t = s.begin('W Tactical Sweep', 'W', s.dv('W', 'BlastLength') * (outer ? 1 : 0.5));
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      const end = s.busyUntil = t + 1.1;
      s.at(end, () => {
        for (const target of s.targetsHit(a.targets)) {
          const raw = s.calc('W', 'BaseDamageTotal');
          const bonus = outer ? target.maxHp * s.calc('W', 'OuterEdgeTooltip') : 0;
          const amount = target.champion ? bonus : Math.min(bonus, s.calc('W', 'MonsterDamageCap'));
          const hit = s.hit('W', outer ? 'Tactical Sweep · outer' : 'Tactical Sweep · inner', raw + amount,
            { target, cc: outer ? s.dv('W', 'SlowDuration') : 0 });
          if (outer && target.champion) s.heal(card, 'Tactical Sweep', hit.final * amount / (raw + amount) * s.dv('W', 'OuterConeHealingRatio') / 100);
        }
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const range = s.dv('E', 'E2LongDashRange');
      const wall = Math.min(range, Math.max(0, a.wall ?? 400));
      const t = s.begin('E Hookshot → Wall Dive', 'E', a.enemy == null ? Math.sqrt(range ** 2 - wall ** 2) : Infinity);
      const enemy = Math.max(0, a.enemy ?? Math.hypot(wall, s.distance));
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      const grapple = wall / s.spell('E', 'CamilleEMissile').missile.speed;
      const atWall = t + grapple + wall / (s.dv('E', 'DashSpeed') + s.stat('moveSpeed'));
      const travel = Math.min(enemy, enemy > 1400 ? s.dv('E', 'E2ShortDashRange') : range);
      const end = s.busyUntil = atWall + travel / (s.dv('E', 'DashSpeed') + s.stat('moveSpeed'));
      s.at(atWall, () => {
        s.moved('dash', card, s.distance - enemy, true, false, wall);
        s.at(end, () => {
          s.moved('dash', card, travel, true);
          boost(s, 'as', s.dv('E', 'ASBuff'), s.dv('E', 'ASDuration'));
          if (enemy - travel > s.dv('E', 'ECollisionRange')) return s.warn('Wall Dive missed · enemy outside landing radius');
          for (const target of s.targetsHit(a.targets)) s.hit('E', 'Wall Dive', s.calc('E', 'TotalDamage'),
            { target, cc: s.dv('E', 'KnockupDuration') });
        });
      });
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R The Hextech Ultimatum', 'R', 475);
      s.spendMana('R');
      s.startCooldown('R', t);
      s.castDone('R');
      const end = s.busyUntil = t + 0.5;
      s.at(end, () => {
        s.moved('dash', card, s.distance, true);
        const b = state(s);
        const until = b.zone = s.now + s.dv('R', 'RDuration');
        s.buff(card, 'Hextech Ultimatum', true);
        s.at(until, () => { if (b.zone === until) s.buff(card, 'Hextech Ultimatum', false); }, 'expiry');
      });
    },
  },
};
