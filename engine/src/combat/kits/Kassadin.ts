// Kassadin: Nether Blade on-hit and its empowered attack, Force Pulse sped up by casts, stacking Riftwalk.
// Sources, assumptions and open questions: mechanics/champions/Kassadin.md.
import type { Sim, Kit } from '../sim.ts';

const card = 'champion:Kassadin';
const basis = 'PBE Kassadin and League Wiki Notes, mechanics/champions/Kassadin.md';
/** 📖 wiki: the empowered attack is ready for this long and has this much bonus range. */
const BLADE_WINDOW = 5;
const BLADE_RANGE = 50;
/** 📖 wiki: Force Pulse reaches 600 units, Riftwalk damages within 270 of the landing point. */
const PULSE_RANGE = 600;
const RIFT_RADIUS = 270;

interface State { blade: number; live: boolean; rift: number; riftEnd: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { blade: 0, live: false, rift: 0, riftEnd: 0 });
  return states.get(s)!;
}

function setRift(s: Sim, n: number) {
  const b = state(s);
  b.rift = n;
  s.counter('Riftwalk', n);
  if (!n) return;
  const end = b.riftEnd = s.now + s.dv('R', 'RStackDuration');
  s.at(end, () => { if (b.riftEnd === end) setRift(s, 0); }, 'expiry');
}

export const Kassadin: Kit = {
  alias: 'Kassadin', priority: ['R', 'E', 'Q', 'W', 'AA'],
  hits: {
    Q: { damageType: 'magic', basis },
    'W:passive': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    'W:active': { damageType: 'magic', basis, note: 'Spell damage carried by the empowered attack. It replaces the passive on-hit damage.' },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'magic', tags: ['AOE'], basis },
  },
  preview(slot, _bonusAS, dv) {
    if (slot === 'Q') return { range: 650, cast: 0.25 };
    if (slot === 'W') return { range: 0, cast: 0 };
    if (slot === 'E') return { range: PULSE_RANGE, cast: 0.25 };
    if (slot === 'R') return { range: dv('CastRange') + RIFT_RADIUS, cast: 0.25 };
  },
  ui: {
    area: ['E', 'R'], instant: ['W'],
    hints: {
      Q: 'Shields Kassadin against magic damage at the start of the cast.',
      W: 'Resets the attack timer. The next attack within 5 s deals the active damage and restores missing mana. Passive: on-hit magic damage.',
      E: 'Each Q, W or R cast takes 0.75 s off its cooldown.',
      R: 'Blinks up to 500 units toward the target. Each cast within 15 s doubles the mana cost and adds damage, up to 4 stacks.',
    },
  },
  notModeled: ['Void Stone\'s magic damage reduction and ability casts of other champions (they also shorten Force Pulse\'s cooldown) are not modeled.'],
  start(s) {
    const n = Math.min(s.dv('R', 'MaxStacks') || 4, Math.max(0, Number(s.state[card]?.riftwalk ?? 0)));
    if (n > 0 && s.rank('R')) setRift(s, n);
  },
  onEvent(s, ev) {
    const b = state(s);
    if (ev.point === 'cast' && ev.slot && ['Q', 'W', 'R'].includes(ev.slot) && s.rank('E') && s.cooldownUntil.E > s.now) {
      s.cooldownUntil.E = Math.max(s.now, s.cooldownUntil.E - s.dv('E', 'ReductionPerSpellCast'));
    }
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target || !s.rank('W')) return;
    const target = ev.target;
    if (!b.live || ev.attack !== undefined) {
      s.hit('W:passive', 'Nether Blade · passive', s.calc('W', 'OnHitDamage') * ev.effectiveness, { target });
      return;
    }
    b.live = false;
    s.hit('W:active', 'Nether Blade', s.calc('W', 'ActiveDamage'), { target });
    const share = s.dv('W', target.champion ? 'ChampionMissingManaRatio' : 'MissingManaRatio') / 100;
    s.restoreMana(share * (s.stat('mana') - s.mana));
  },
  actions: {
    AA(s) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      const armed = () => b.blade > s.now;
      let empowered = false;
      s.basicAttack({
        dynamicRange: () => s.stat('attackRange') + (armed() ? BLADE_RANGE : 0),
        beforeAttack() { empowered = armed(); },
        onLaunch() {
          if (!empowered) return;
          b.blade = 0;
          b.live = true;
          s.buff(card, 'Nether Blade', false);
        },
      });
    },
    Q(s) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Null Sphere', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      // 📖 wiki Notes: the shield comes at the start of the cast.
      s.shield(card, 'Null Sphere', s.calc('Q', 'TotalShield'), { against: 'magic', duration: s.dv('Q', 'ShieldDuration') });
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        const target = s.target;
        s.at(release + d / s.spell('Q').missile.speed, () => s.hit('Q', 'Null Sphere', s.calc('Q', 'TotalDamage'), { target, launchDistance: d }));
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Nether Blade', 'W');
      const b = state(s);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      s.nextAttackAt = Math.min(s.nextAttackAt, t);
      const end = b.blade = t + BLADE_WINDOW;
      s.buff(card, 'Nether Blade', true);
      s.at(end, () => {
        if (b.blade !== end) return;
        b.blade = 0;
        s.buff(card, 'Nether Blade', false);
      }, 'expiry');
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Force Pulse', 'E', PULSE_RANGE);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        for (const target of s.targetsHit(a.targets)) s.hit('E', 'Force Pulse', s.calc('E', 'TotalDamage'), { target, cc: s.dv('E', 'SlowDuration') });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const reach = s.dv('R', 'CastRange');
      const t = s.begin('R Riftwalk', 'R', reach + RIFT_RADIUS);
      const b = state(s);
      const stacks = b.riftEnd > t ? b.rift : 0;
      // 📖 wiki: 40 / 80 / 160 / 320 / 640 mana by stacks.
      s.spendMana('R', s.manaCost('R') * 2 ** stacks);
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        s.moved('blink', card, Math.min(reach, Math.max(0, s.distance - 100)), true);
        const raw = s.calc('R', 'BaseDamage') + s.calc('R', 'BonusDamage') * stacks;
        for (const target of s.targetsHit(a.targets)) s.hit('R', stacks ? `Riftwalk (${stacks} stacks)` : 'Riftwalk', raw, { target });
        setRift(s, Math.min(s.dv('R', 'MaxStacks'), stacks + 1));
      });
    },
  },
};
