// PBE formulas, timing and assumptions: mechanics/champions/Ezreal.md.
import { projectile } from '../abilities.ts';
import { currentHp, type Target } from '../damage.ts';
import type { Action, Kit, Sim } from '../sim.ts';

const CARD = 'champion:Ezreal';
const PASSIVE = 'Rising Spell Force';
const BLINK = 475; // Wiki. Root castRange is a targeting sentinel (25000).
const live = (s: Sim, t: Target) => !s.endOnKill || currentHp(t) > 0;
const reach = (slot: string) => (s: Sim) => s.spell(slot).castRange[s.rank(slot)];

function stack(s: Sim, amount = 1) {
  const max = s.dv('P', 'MaxStacks');
  s.addStacks(CARD, amount, max, s.dv('P', 'StackDuration'), 'refresh', n => {
    s.setState(CARD, 'stacks', n);
    s.buff(CARD, PASSIVE, n > 0);
    if (n) s.entry('stack', `${PASSIVE} · ${n}/${max}`, CARD, { full: n === max });
  });
}

// Each target owns its mark. Keep the W cast context for attribution and once-per-cast effects.
type Trigger = 'AA' | 'Q' | 'E' | 'R';
const marks = new WeakMap<Target, (trigger: Trigger) => void>();
// An orb in flight is not a mark yet: no passive stack, homing priority or damage until it lands.
const incomingFlux = new WeakMap<Target, number>();
function fluxTarget(s: Sim, a: Action) {
  const id = a.targetIndex ?? 1;
  const target = s.targetsHit(id)[id - 1];
  if (!target) throw new Error(`Essence Flux: no combo target #${id}`);
  return target;
}

function attach(s: Sim, target: Target, launchDistance: number) {
  incomingFlux.delete(target);
  if (!live(s, target) || !(target.champion || target.epic)) return;
  const label = `Essence Flux · ${target.name}`;
  s.hit('W:mark', 'W Essence Flux (mark)', 0, { target, launchDistance });
  stack(s);
  if (!live(s, target)) return;
  const pop = s.bindCast((trigger: Trigger) => {
    marks.delete(target);
    s.buff('W', label, false);
    if (trigger !== 'AA') {
      const before = s.mana;
      s.restoreMana(s.dv('W', 'ManaReturn') + s.manaCost(trigger));
      s.entry('note', `Essence Flux · ${trigger} restored ${(s.mana - before).toFixed(1)} mana`, CARD);
    }
    s.hit('W', `W Essence Flux (via ${trigger})`, s.calc('W', 'Damage'), { target });
  });
  marks.set(target, pop);
  s.buff('W', label, true);
  s.at(s.now + s.dv('W', 'DetonationTimeout'), () => {
    if (marks.get(target) !== pop) return;
    marks.delete(target);
    s.buff('W', label, false);
    s.note(`${label} expired`);
  }, 'expiry');
}

function shift(s: Sim, a: Action) {
  if (!s.learned('E')) return;
  const amount = a.blink ?? BLINK;
  if (!Number.isFinite(amount) || amount < 0 || amount > BLINK) throw new Error('Arcane Shift: choose 0–475 units');
  const speed = s.spell('E', 'EzrealEMissile')?.missile?.speed;
  if (!Number.isFinite(speed) || speed <= 0) throw new Error('Arcane Shift: missing missile speed');
  const start = s.begin('E Arcane Shift', 'E');
  s.spendMana('E');
  const end = start + s.spell('E').spellCastTime;
  s.busyUntil = end;
  s.at(end, () => {
    s.startCooldown('E', s.now);
    s.castDone('E');
    s.moved('blink', CARD, a.away ? -amount : amount, true);
    const distance = s.distance;
    const enemies = s.targets.filter(t => !t.secondary && live(s, t));
    const target = enemies.find(t => marks.has(t)) ?? enemies[0];
    if (!target || distance > s.dv('E', 'MissileRange') + 1e-6) {
      s.note('E Arcane Shift: no target in bolt range after blink');
      return;
    }
    // EZ4: point-to-point travel alone can invert W → E. Preserve the observed order on
    // this target only. At equal timestamps the earlier W event runs first (queue FIFO).
    const boltAt = s.now + distance / speed;
    s.at(Math.max(boltAt, incomingFlux.get(target) ?? 0), () => {
      if (!live(s, target)) return;
      s.hit('E', 'E Arcane Shift', s.calc('E', 'Damage'), { target, launchDistance: distance });
      stack(s);
      marks.get(target)?.('E');
    });
  });
}

const miss = { id: 'miss', label: 'Miss the shot', type: 'toggle' as const, default: false };
export const Ezreal: Kit = {
  alias: 'Ezreal',
  priority: ['R', 'Q', 'W', 'E', 'AA'],
  hits: {
    Q: { damageType: 'physical', tags: ['BasicAttack'], onAttack: true, onHit: 1,
      basis: 'Basic and spell damage. Wiki Mystic Shot, PBE EZ1 and EZ2.' },
    'W:mark': { damageType: 'magic', tags: ['Proc'], spell: false, basis: 'Wiki Essence Flux: 0 proc damage on attachment.' },
    W: { damageType: 'magic', basis: 'Essence Flux detonation, single target spell.' },
    E: { damageType: 'magic', basis: 'Arcane Shift fires one homing bolt after blinking.' },
    R: { damageType: 'magic', tags: ['AOE'], basis: 'Trueshot Barrage, PBE Trait_AoE.' },
  },
  start(s) {
    const n = Number(s.state[CARD]?.stacks ?? 0);
    if (n > 0) stack(s, n);
  },
  preview(slot) {
    if (slot === 'E') return { range: BLINK };
  },
  ui: {
    area: ['R'],
    hints: {
      Q: 'A hit applies on-hit effects and removes 1.5 s from all four remaining cooldowns.',
      W: 'Target 1 is the primary target. Detonate within 4 s with AA, Q, E or R. Only spells refund mana.',
      E: 'Blinks toward the target by default. The bolt checks within 750 units of landing. W → E can detonate the mark without a pause.',
      R: 'Each enemy hit grants a passive stack. Damage does not fall off with target count.',
    },
    params: {
      Q: [miss],
      W: [{ id: 'targetIndex', label: 'Mark target #', type: 'number', min: 1, max: 5, step: 1, hint: '1' }, miss],
      E: [{ id: 'blink', label: 'Blink distance', type: 'number', min: 0, max: BLINK, step: 1, hint: '475' },
        { id: 'away', label: 'Blink away from target', type: 'toggle', default: false }],
      R: [miss],
    },
  },
  notModeled: [
    'E assumes grouped enemies at the same distance. A marked enemy takes priority, then target order. No terrain, vision or intervening units.',
  ],
  actions: {
    AA(s) {
      s.basicAttack({ onImpact: () => marks.get(s.target)?.('AA') });
    },
    Q: projectile({
      slot: 'Q', label: 'Q Mystic Shot', range: reach('Q'), missile: 'EzrealQ',
      impact(s, _a, launchDistance) {
        if (!live(s, s.target)) return;
        s.hit('Q', 'Q Mystic Shot', s.calc('Q', 'Damage'), { launchDistance });
        const refund = s.dv('Q', 'CDRefund');
        for (const k of 'QWER') {
          if (s.cooldownUntil[k] > s.now) s.cooldownUntil[k] = Math.max(s.now, s.cooldownUntil[k] - refund);
        }
        stack(s);
        marks.get(s.target)?.('Q');
      },
    }),
    W: projectile({
      slot: 'W', label: 'W Essence Flux', range: reach('W'), missile: 'EzrealW',
      onLaunch(s, a, impactAt) {
        const target = fluxTarget(s, a);
        if (target.champion || target.epic) incomingFlux.set(target, impactAt);
      },
      impact(s, a, launchDistance) {
        attach(s, fluxTarget(s, a), launchDistance);
      },
    }),
    E: shift,
    R: projectile({
      slot: 'R', label: 'R Trueshot Barrage', range: reach('R'), missile: 'EzrealR', origin: 'start',
      impact(s, a, launchDistance) {
        const victims = s.targetsHit(a.targets).filter(t => live(s, t));
        for (const target of victims) {
          const calc = target.champion || target.epic ? 'Damage' : 'DamageMinionMonster';
          s.hit('R', 'R Trueshot Barrage', s.calc('R', calc), { target, launchDistance });
          stack(s);
        }
        for (const target of victims) marks.get(target)?.('R');
      },
    }),
  },
};
