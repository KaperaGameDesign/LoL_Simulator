import type { Sim, Kit } from '../sim.ts';
import { projectile, recastWindow } from '../abilities.ts';
import { currentHp } from '../damage.ts';

const card = 'champion:Ahri';
const basis = 'PBE Ahri, League Wiki and mechanics/champions/Ahri.md';
const Q_RANGE = 970;
// AH1: approximate unfocused launch and single-target hit spacing, in seconds.
// The measured flight paths depend on orbit angle, which the distance model does not track.
const FOX_LAUNCH = 0.54;
const FOX_GAP = 1 / 6;
const FOX_SPEED = 1400; // AhriWDamageMissile
const states = new WeakMap<Sim, { until: number; ready: number; charges: number; speed: number; focus: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { until: 0, ready: 0, charges: 0, speed: 0, focus: 0 });
  return states.get(s)!;
}
function active(s: Sim) {
  const b = state(s);
  return b.until > s.now && b.charges > 0;
}
function updateR(s: Sim) {
  const b = state(s);
  const full = s.underlyingCooldown.R ?? s.cooldownUntil.R;
  if (b.charges) s.underlyingCooldown.R = full;
  else delete s.underlyingCooldown.R;
  recastWindow(s, 'R', b.charges ? s.dv('R', 'RMaxCasts') - b.charges + 1 : 0, b.ready, b.until, full);
}

// Piecewise constant acceleration with a speed cap. Raw PBE AhriQMissile / AhriQReturnMissile.
function travel(distance: number, v: number, a: number, cap: number) {
  const time = (cap - v) / a;
  const length = (v + cap) * time / 2;
  return distance > length ? time + (distance - length) / cap : (Math.sqrt(v * v + 2 * a * distance) - v) / a;
}
const outward = (distance: number) => travel(distance, 2500, -3200, 400);

export const Ahri: Kit = {
  alias: 'Ahri', priority: ['R', 'E', 'Q', 'W', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], basis },
    'Q:return': { damageType: 'true', tags: ['AOE'], basis },
    W: { damageType: 'magic', basis },
    E: { damageType: 'magic', cc: 'charm', basis },
    R: { damageType: 'magic', tags: ['AOE'], basis },
  },
  freeRecast: (s, slot) => slot === 'R' && active(s),
  onEvent(s, ev) {
    if (ev.point === 'damage' && ev.target === s.target && (ev.damage?.key === card + ':AA' || ev.damage?.key === card + ':E')) {
      state(s).focus = s.now + 3;
    }
    if (ev.point !== 'takedown') return;
    s.drain(card, 'Essence Theft', s.calc('P', 'ChampionHeal'));
    const b = state(s);
    if (s.now >= b.until) return;
    const extra = s.dv('R', 'PDurationExtension');
    b.until = Math.min(s.now + s.dv('R', 'RRecastWindow'), b.until + extra);
    b.charges = Math.min(s.dv('R', 'RMaxCasts'), b.charges + s.dv('R', 'RResetCasts'));
    updateR(s);
  },
  preview(slot) {
    if (slot === 'Q') return { range: Q_RANGE };
    if (slot === 'E') return { range: 975 };
    if (slot === 'W') return { range: [550, 725], cast: 0 };
    if (slot === 'R') return { range: 500, cast: 0 };
  },
  ui: {
    area: ['Q', 'W', 'R'], instant: ['W'],
    stages: { R: ['Ahri_R', 'Ahri_R', 'Ahri_R'] },
    params: {
      Q: [{ id: 'pass', label: 'Orb hits', type: 'select', hint: 'both passes', options: [
        { value: 'out', label: 'outbound only · magic' }, { value: 'back', label: 'return only · true' }] }],
      E: [{ id: 'miss', label: 'Miss Charm', type: 'toggle', default: false }],
      R: [{ id: 'dash', label: 'Dash distance', type: 'number', min: 0, max: 500, step: 10, hint: '500' },
        { id: 'away', label: 'Dash away', type: 'toggle', default: false }],
    },
    hints: { R: 'One click per dash. Only the first costs mana. A forward dash can pass through the target.',
      W: 'Three flames split across up to three targets. Subsequent flames on the same target deal reduced damage.' },
  },
  notModeled: ['No minion stacks. Q assumes a straight return. Fox-Fire approximates flame positions and speed decay. Dashes follow a single axis.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const start = s.begin('Q Orb of Deception', 'Q', Q_RANGE);
      s.spendMana('Q');
      const release = s.busyUntil = start + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const distance = Math.min(s.distance, Q_RANGE);
        const pass = (id: string, label: string) => {
          for (const target of s.targetsHit(a.targets)) s.hit(id, label, s.calc('Q', 'TotalDamage'), { target });
        };
        if (a.pass !== 'back') s.at(release + outward(distance), () => pass('Q', 'Q outward'));
        if (a.pass !== 'out') s.at(release + outward(Q_RANGE) + travel(Q_RANGE - distance, 60, 1900, 2600),
          () => pass('Q:return', 'Q return'));
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const b = state(s);
      const start = s.begin('W Fox-Fire', 'W');
      s.spendMana('W');
      s.startCooldown('W', start);
      s.castDone('W');
      const id = ++b.speed;
      s.setState(card, 'fox', 1);
      const duration = s.dv('W', 'MovementSpeedDuration');
      for (let i = 1; i <= 10; i++) s.at(start + duration * i / 10, () => {
        if (b.speed === id) s.setState(card, 'fox', 1 - i / 10);
      });
      const targets = s.targetsHit(Math.min(3, a.targets ?? 1));
      const ordinaryLaunch = start + FOX_LAUNCH;
      const seek = () => {
        const focused = b.focus > s.now;
        if (!focused && s.now < ordinaryLaunch - 1e-6) {
          // A pending Charm or attack can mark the target after W is pressed.
          s.at(Math.min(ordinaryLaunch, s.now + 0.05), seek);
          return;
        }
        const radius = s.dv('W', focused ? 'BonusAcquisitionRange' : 'AcquisitionRange');
        if (s.distance > radius && s.motion.mode !== 'legacy') {
          if (s.now + 0.05 <= start + s.dv('W', 'FlameDuration') + 1e-6) s.at(s.now + 0.05, seek);
          else s.warn('Fox-Fire expired out of range');
          return;
        }
        const flight = Math.max(0.02, (s.distance - s.dv('W', 'OrbitRadius')) / FOX_SPEED);
        const travelTime = focused ? s.distance / FOX_SPEED : flight;
        const gap = focused ? s.dv('W', 'SecondaryDelay') - s.dv('W', 'InitialDelay') : FOX_GAP;
        const lastGap = Math.min(0.14, Math.max(0.035, flight));
        for (let i = 0; i < 3; i++) {
          const target = targets[i % targets.length];
          const repeat = i >= targets.length;
          const delay = repeat ? gap + (i === 2 && targets.length === 1 ? lastGap : 0) : 0;
          s.at(s.now + travelTime + delay, () => {
            // A flame deals double damage to a minion it finds below 20% of its health.
            const low = target.minion && currentHp(target) < s.dv('W', 'MinionBonusDamageThreshold') * target.maxHp;
            s.hit('W', 'W flame ' + (i + 1), s.calc('W', repeat ? 'MultiFireDamage' : 'SingleFireDamage') * (low ? s.dv('W', 'MinionBonusDamageMultiplier') : 1), { target });
          });
        }
      };
      s.at(start + s.dv('W', 'InitialDelay'), seek);
    },
    E: projectile({ slot: 'E', label: 'E Charm', range: 975, missile: 'AhriEMissile', damage: 'TotalDamage',
      ccDuration: s => s.dv('E', 'CharmDuration') }),
    R(s, a) {
      if (!s.learned('R')) return;
      const max = s.dv('R', 'RDashDistance');
      const length = Math.max(0, Math.min(max, a.dash ?? max));
      const start = s.begin('R Spirit Rush', 'R');
      const b = state(s);
      if (!active(s)) {
        s.spendMana('R');
        s.startCooldown('R', start);
        b.until = start + s.dv('R', 'RRecastWindow');
        b.charges = s.dv('R', 'RMaxCasts');
      }
      const n = s.dv('R', 'RMaxCasts') - b.charges + 1;
      const span = s.spans.at(-1)!;
      span.stage = n;
      span.name = 'R' + n + ' Spirit Rush';
      b.charges--;
      b.ready = start + s.dv('R', 'RDashCooldown');
      updateR(s);
      s.castDone('R', 'R' + n + ' Spirit Rush');
      const delta = a.away ? -length : length;
      const end = s.busyUntil = start + Math.abs(delta) / (s.dv('R', 'RBaseDashSpeed') + s.stat('moveSpeed'));
      s.at(end, () => {
        s.moved('dash', card, delta, true, true);
        if (s.distance > s.dv('R', 'RAcquisitionRange') && s.motion.mode !== 'legacy') return s.warn('Spirit Rush ended outside bolt range');
        const travelTime = s.distance / s.spell('R', 'AhriRMissile').missile.speed;
        for (const target of s.targetsHit(Math.min(a.targets ?? 1, s.dv('R', 'RMaxTargetsPerCast')))) {
          s.at(s.now + travelTime, () => s.hit('R', 'R' + n + ' essence bolt', s.calc('R', 'RCalculatedDamage'), { target }));
        }
      });
    },
  },
};
