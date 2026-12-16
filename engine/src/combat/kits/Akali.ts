import { FightOver, type Sim, type Kit } from '../sim.ts';
import { currentHp } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Akali';
const basis = 'PBE Akali, League Wiki and mechanics/champions/Akali.md';
// AK2: approximate the small step from the tip of Q on the simulator's distance axis.
const qRange = (s: Sim) => s.spell('Q').castRange[Math.max(1, s.rank('Q'))];
const exitDistance = (s: Sim) => qRange(s) + 25;
const states = new WeakMap<Sim, { ring: number; kama: number; shroud: number; limit: number; haste: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { ring: 0, kama: 0, shroud: 0, limit: 0, haste: 0 });
  return states.get(s)!;
}
function haste(s: Sim, enabled: boolean, until = s.now + 2) {
  const b = state(s);
  const id = ++b.haste;
  const bonus = s.dv('P', 'Level1MS') + Math.min(3, Math.floor((s.sheet.level - 1) / 5)) * s.dv('P', 'MSAdditionalBonusAtThreshold');
  s.setState(card, 'haste', enabled ? bonus : 0);
  if (enabled) s.at(until, () => { if (id === b.haste) haste(s, false); });
}
function consume(s: Sim) {
  state(s).kama = 0;
  s.setState(card, 'kama', false);
  s.buff(card, 'Swinging Kama', false);
  haste(s, false);
}
function empower(s: Sim) {
  const b = state(s);
  if (!b.ring || b.kama) return;
  b.ring = 0;
  s.buff(card, "Assassin's Mark", false);
  const end = b.kama = s.now + 4;
  s.setState(card, 'kama', true);
  s.buff(card, 'Swinging Kama', true);
  haste(s, true);
  s.at(end, () => { if (b.kama === end) consume(s); }, 'expiry');
}
function mark(s: Sim, crosses = false) {
  const b = state(s);
  if (!s.target.champion || b.kama) return;
  if (!b.ring) s.buff(card, "Assassin's Mark", true);
  const end = b.ring = s.now + 4;
  s.at(end, () => {
    if (b.ring !== end) return;
    b.ring = 0;
    s.buff(card, "Assassin's Mark", false);
  }, 'expiry');
  if (crosses) empower(s);
}
function free(s: Sim) {
  s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
}
function exit(s: Sim) {
  const b = state(s);
  if (!b.ring || s.motion.mode === 'stand' || s.motion.mode === 'legacy') return;
  const boundary = exitDistance(s);
  const remaining = () => boundary - s.distance;
  if (Math.max(s.now, s.motion.resume) + remaining() / s.stat('moveSpeed') >= b.ring) return;
  if (s.now < b.ring - 2) haste(s, true, b.ring - 2);
  s.motion.retreatTo = boundary;
  try {
    while (b.ring && remaining() > 1e-5) {
      if (s.over || s.now >= s.deadline) throw new FightOver();
      const arrival = Math.max(s.now, s.motion.resume) + remaining() / s.stat('moveSpeed');
      s.runUntil(Math.min(s.nextEvent(), arrival, s.deadline));
    }
    empower(s);
  } finally {
    s.motion.retreatTo = undefined;
    if (!b.kama) haste(s, false);
  }
}
function extend(s: Sim) {
  const b = state(s);
  if (b.shroud > s.now) b.shroud = Math.min(b.limit, b.shroud + 0.5);
}
function stage(s: Sim, slot: 'E' | 'R', start: number, ready: number, expires: number, name: string, miss = false) {
  const second = s.nextStage[slot] === 2;
  const span = s.spans.at(-1)!;
  span.stage = second ? 2 : 1;
  span.name = slot + span.stage + ' ' + name;
  s.spendEnergy(slot);
  extend(s);
  if (second) {
    // R shows its full cooldown after R2. E already ticks down during the mark.
    if (slot === 'R') s.underlyingCooldown.R = start + s.cooldownOf('R');
    recastWindow(s, slot, 0, 0, 0, s.underlyingCooldown[slot]);
    delete s.underlyingCooldown[slot];
  } else {
    s.startCooldown(slot, start);
    if (miss) return false;
    const full = s.underlyingCooldown[slot] = s.cooldownUntil[slot] + (slot === 'R' ? expires - start : 0);
    recastWindow(s, slot, 2, ready, expires, full);
  }
  return second;
}

export const Akali: Kit = {
  alias: 'Akali', priority: ['R', 'Q', 'E', 'W', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    E: { damageType: 'magic', basis },
    'E:return': { damageType: 'magic', basis },
    R: { damageType: 'magic', tags: ['AOE'], basis },
    'R:execute': { damageType: 'magic', tags: ['AOE'], basis },
  },
  freeRecast: (s, slot) => s.nextStage[slot] === 2,
  preview(slot) {
    if (slot === 'E') return { range: 825 };
    if (slot === 'R') return { range: [675, 800] };
  },
  ui: {
    area: ['Q', 'R'],
    stages: { E: ['Akali_E', 'Akali_E2'], R: ['Akali_R', 'Akali_R2'] },
    extra: [{ id: 'exitRing', label: 'Exit ring' }],
    params: {
      E: [{ id: 'miss', label: 'Miss E1 (flip only)', type: 'toggle', default: false }],
      AA: [{ id: 'attackMode', label: 'Attack', type: 'select', hint: 'Auto', options: [
        { value: 'fast', label: 'Fastest AA' }, { value: 'only', label: 'Empowered only' }] }],
    },
    hints: {
      AA: 'Auto walks out and back for a mark. Fastest skips the detour. Empowered only skips attacks without Kama.',
      exitRing: 'Leave an active ring without attacking. Requires movement.',
      Q: 'Only the outer edge slows. A long-range Q leaves a short walk out.',
      W: 'Restores energy over 0.4 s and temporarily increases the cap.',
      E: 'Flip away, then recast to return to the marked target. The two hits share one unspent Kama.',
      R: 'Dash through the target. Recast after 2.5 s for damage based on missing HP.',
    },
  },
  notModeled: ['Straight-line dashes and approximate ring exits. W assumes combat in shroud, without stealth avoidance or E to smoke.'],
  actions: {
    exitRing(s) {
      s.begin('Exit ring');
      exit(s);
      s.busyUntil = s.now;
      if (!state(s).kama) s.skip('Exit ring: no reachable ring');
    },
    AA(s, a) {
      free(s);
      const b = state(s);
      if (a.attackMode !== 'fast') exit(s);
      const requireKama = () => {
        if (a.attackMode === 'only' && !b.kama) s.skip('AA: no empowered attack available');
      };
      requireKama();
      let empowered = false;
      s.basicAttack({
        beforeAttack() { requireKama(); empowered = !!b.kama; extend(s); },
        onLaunch() { if (empowered && b.kama) consume(s); },
        onImpact() { if (empowered) s.hit('P', 'Swinging Kama', s.calc('P', 'Damage')); },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Five Point Strike', 'Q', qRange(s));
      s.spendEnergy('Q');
      extend(s);
      const end = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(end, () => {
        s.castDone('Q');
        s.startCooldown('Q', end);
        const cc = s.distance >= 475 ? s.dv('Q', 'SlowDuration') : 0;
        for (const target of s.targetsHit(a.targets)) s.hit('Q', 'Five Point Strike', s.calc('Q', 'Damage'), { target, cc });
        mark(s);
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Twilight Shroud', 'W');
      s.spendEnergy('W');
      const end = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(end, () => {
        s.castDone('W');
        s.startCooldown('W', end);
        const b = state(s);
        b.shroud = end + s.dv('W', 'BaseDuration');
        b.limit = end + s.dv('W', 'MaxDuration');
        s.setState(card, 'shroud', true);
        s.buff(card, 'Twilight Shroud', true);
        const expire = (): void => {
          if (b.shroud > s.now + 1e-6) return s.at(b.shroud, expire);
          s.setState(card, 'shroud', false);
          s.restoreEnergy(0);
          s.buff(card, 'Twilight Shroud', false);
        };
        s.at(b.shroud, expire);
        const energy = s.dv('W', 'EnergyRestore');
        for (let i = 1; i <= 4; i++) s.at(end + i / 10, () => s.restoreEnergy(energy / 4));
        for (let i = 0; i <= 10; i++) s.at(end + s.dv('W', 'MovementSpeedDuration') * i / 10,
          () => s.setState(card, 'speed', s.dv('W', 'MovementSpeed') / 100 * (1 - i / 10)));
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      free(s);
      const t = s.begin('E Shuriken Flip', 'E', s.nextStage.E === 2 ? Infinity : 825);
      const release = t + s.spell('E').mCastTime;
      const land = t + 0.15 + s.dv('E', 'SelfKnockbackRange') / 1800;
      const hit = release + (s.distance + 180) / s.spell('E', 'AkaliEMis').missile.speed;
      if (stage(s, 'E', t, Math.max(land, hit), hit + 3, 'Shuriken Flip', a.miss)) {
        const launch = t + s.spell('E', 'AkaliEb').mCastTime;
        const end = s.busyUntil = launch + s.distance / 1500;
        s.at(launch, () => s.castDone('E', 'E2 Shuriken Flip'));
        s.at(end, () => {
          s.moved('dash', card, s.distance, true);
          s.hit('E:return', 'E2 Shuriken Flip', s.calc('E', 'E2DamageCalc'));
          mark(s);
        });
      } else {
        s.busyUntil = land;
        s.at(release, () => s.castDone('E', 'E1 Shuriken Flip'));
        s.at(land, () => {
          s.moved('dash', card, -s.dv('E', 'SelfKnockbackRange'), true);
          if (!a.miss || s.distance >= exitDistance(s)) empower(s);
        });
        if (a.miss) return;
        s.at(hit, () => {
          s.hit('E', 'E1 Shuriken Flip', s.calc('E', 'E1Damage'));
          mark(s, true);
        });
      }
    },
    R(s, a) {
      if (!s.learned('R')) return;
      free(s);
      const t = s.begin('R Perfect Execution', 'R', s.nextStage.R === 2 ? 800 : 675);
      const second = stage(s, 'R', t, t + s.dv('R', 'CooldownBetweenCasts'), t + 10, 'Perfect Execution');
      const launch = t + (second ? 0 : s.spell('R').mCastTime);
      const length = second ? 800 : Math.max(s.distance + 150, s.dv('R', 'DashDistance'));
      const end = s.busyUntil = launch + length / (second ? 3000 : 1500);
      s.at(launch, () => s.castDone('R', second ? 'R2 Perfect Execution' : 'R1 Perfect Execution'));
      s.at(end, () => s.moved('dash', card, length, true, true));
      s.at(launch + s.distance / (second ? 3000 : 1500), () => {
        for (const target of s.targetsHit(a.targets)) {
          if (!second) s.hit('R', 'R1 Perfect Execution', s.calc('R', 'Cast1Damage'), { target });
          else {
            const min = s.calc('R', 'Cast2DamageMin');
            const missing = 1 - currentHp(target) / target.maxHp;
            const ratio = Math.min(1, missing / (1 - s.dv('R', 'MaxExecuteThreshold')));
            s.hit('R:execute', 'R2 Perfect Execution', min + ratio * (s.calc('R', 'Cast2DamageMax') - min), { target });
          }
        }
        mark(s, true);
      });
    },
  },
};
