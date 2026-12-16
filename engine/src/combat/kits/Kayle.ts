// Kayle: Divine Ascent forms by level, Zeal stacks, fire waves and the Starfire Spellblade attack.
// Sources, assumptions and open questions: mechanics/champions/Kayle.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { currentHp } from '../damage.ts';
import { attackTiming } from '../../stats.ts';

const card = 'champion:Kayle';
const basis = 'PBE Kayle and League Wiki Notes, mechanics/champions/Kayle.md';
/** 📖 wiki Notes: the portal launches the sword this long after the cast starts, whatever the cast time. */
const Q_LAUNCH = 0.264;
/** 📖 wiki: before Arisen the empowered attack is ranged beyond this distance. */
const E_MELEE = 200;
const MELEE = 175;

interface State { zeal: number; zealEnd: number; spellblade: number; live: boolean }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { zeal: 0, zealEnd: 0, spellblade: 0, live: false });
  return states.get(s)!;
}
const level = (s: Sim, form: number) => s.sheet.level >= s.dv('P', 'LevelForPassiveRank' + form);
const maxZeal = (s: Sim) => s.dv('P', 'EnrageMaxStacks');
/** Transcendent keeps full Zeal for good. */
const exalted = (s: Sim) => level(s, 3) || state(s).zeal >= maxZeal(s);

function setZeal(s: Sim, n: number) {
  const b = state(s);
  if (b.zeal !== n) {
    b.zeal = n;
    s.setState(card, 'zeal', n);
    s.buff(card, 'Exalted', n >= maxZeal(s));
  }
  if (!n) return;
  const end = b.zealEnd = s.now + s.dv('P', 'EnrageDuration');
  s.at(end, () => { if (b.zealEnd === end) setZeal(s, 0); }, 'expiry');
}

/** Aflame: a wave that can crit, launched with the attack. */
function wave(s: Sim, target: Target) {
  const d = s.distance;
  s.at(s.now + d / s.spell('P', 'KayleEnrageConeMisUpgrade').missile.speed, () => {
    const crit = 1 + s.critChance() * (s.stat('critDamage') - 1);
    s.hit('P', 'Fire wave', s.calc('P', 'PassiveWaveDamage') * crit, { target, launchDistance: d });
  });
}

export const Kayle: Kit = {
  alias: 'Kayle', priority: ['R', 'Q', 'E', 'W', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['AOE'], basis, note: 'Fire wave: area spell damage in the cast instance of the attack. It can crit.' },
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'E:passive': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    'E:active': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    R: { damageType: 'magic', tags: ['AOE'], basis },
  },
  preview(slot, bonusAS, dv) {
    if (slot === 'Q') return { range: 900, cast: 0.19355 / (0.625 + 0.667 * bonusAS) };
    if (slot === 'W') return { range: 0, cast: 0.25 };
    if (slot === 'E') return { range: 525, cast: 0 };
    if (slot === 'R') return { range: dv('AoERadius'), cast: 0.5 };
  },
  ui: {
    area: ['Q', 'R'], instant: ['E'],
    hints: {
      Q: 'The cast time equals the attack windup. Reduces armor and magic resistance by 15% for 4 s after its damage.',
      W: 'Heals Kayle. The cast does not stop movement but delays attacks.',
      E: 'Resets the attack timer. The next attack deals missing-health magic damage. Passive: on-hit magic damage.',
      R: 'The swords fall 2.5 s after the cast starts. Kayle cannot attack during the 0.5 s cast.',
    },
  },
  notModeled: ['Fire waves and the level 11 Starfire explosion hit only the attacked target. Exalted movement speed, Celestial Blessing on allies and the invulnerability of Divine Judgment are not modeled.'],
  start(s) {
    const n = Math.min(maxZeal(s), Number(s.state[card]?.zeal ?? 0));
    if (n > 0 && !level(s, 3)) {
      state(s).zeal = n;
      s.buff(card, 'Exalted', n >= maxZeal(s));
      setZeal(s, n);
    }
    if (level(s, 3)) s.buff(card, 'Exalted', true);
  },
  onEvent(s, ev) {
    if (!ev.tags.includes('BasicAttack')) return;
    const b = state(s);
    if (ev.point === 'attack') {
      if (!level(s, 3)) setZeal(s, Math.min(maxZeal(s), b.zeal + 1));
      // The attack that reaches the fifth stack already launches a wave (📖 wiki Notes).
      if (level(s, 2) && exalted(s)) wave(s, ev.target ?? s.target);
      return;
    }
    if (ev.point !== 'hit' || !ev.target || !s.rank('E')) return;
    s.hit('E:passive', 'Starfire Spellblade · passive', s.calc('E', 'EPassiveTotalDamage') * ev.effectiveness, { target: ev.target });
    if (!b.live || ev.attack !== undefined) return;
    b.live = false;
    const target = ev.target;
    const raw = s.calc('E', 'ActiveTotalExecuteDamage') * (target.maxHp - currentHp(target));
    s.hit('E:active', 'Starfire Spellblade', target.champion ? raw : Math.min(raw, s.dv('E', 'MaxExecuteVsMonsters')), { target });
  },
  actions: {
    AA(s) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      const ranged = level(s, 1);
      const armed = () => b.spellblade > s.now;
      let empowered = false;
      const far = s.distance > (armed() && !ranged ? E_MELEE : MELEE);
      s.basicAttack({
        dynamicRange: () => armed() && !ranged ? s.dv('P', 'UpgradedAttackRange') : s.stat('attackRange'),
        // Attacks in melee range have no projectile even after Arisen (📖 wiki Notes).
        missileSpeed: far && (ranged || armed()) ? s.spell('E', 'KayleEAttack').missile.speed : 0,
        beforeAttack() { empowered = armed(); },
        onLaunch() {
          if (!empowered) return;
          b.spellblade = 0;
          b.live = true;
          // 🎮 KY1: the cooldown starts when the empowered attack is made.
          s.cooldownUntil.E = s.now + s.cooldownOf('E');
          s.buff(card, 'Starfire Spellblade', false);
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Radiant Blast', 'Q', s.spell('Q').castRange[s.rank('Q')]);
      s.spendMana('Q');
      const d = s.distance;
      const release = s.busyUntil = t + attackTiming(s.champion, s.stat('attackSpeed')).windupTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
      });
      // The portal stays where the cast started.
      s.at(t + Q_LAUNCH + d / s.spell('Q', 'KayleQMis').missile.speed, () => {
        const shred = s.dv('Q', 'ShredPercent') / 100;
        for (const target of s.targetsHit(a.targets)) {
          s.hit('Q', 'Radiant Blast', s.calc('Q', 'TotalDamage'), { target, cc: s.dv('Q', 'SlowDuration'), launchDistance: d });
          // Sundered applies after the damage (📖 wiki Notes). A second sword only refreshes it.
          const r = target.reduction as typeof target.reduction & { sundered?: number };
          const end = s.now + s.dv('Q', 'ShredDuration');
          if (!r.sundered) {
            r.armorPercent = 1 - (1 - r.armorPercent) * (1 - shred);
            r.mrPercent = 1 - (1 - r.mrPercent) * (1 - shred);
          }
          r.sundered = end;
          s.at(end, () => {
            if (r.sundered !== end) return;
            r.sundered = 0;
            r.armorPercent = 1 - (1 - r.armorPercent) / (1 - shred);
            r.mrPercent = 1 - (1 - r.mrPercent) / (1 - shred);
          }, 'expiry');
        }
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Celestial Blessing', 'W');
      s.spendMana('W');
      // The heal applies at the start of the cast (📖 wiki Notes).
      s.heal(card, 'Celestial Blessing', s.calc('W', 'TotalHeal'));
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Starfire Spellblade', 'E');
      const b = state(s);
      // 🎮 KY1: this timer is replaced when the empowered attack is made or the buff runs out.
      s.startCooldown('E', t);
      s.castDone('E');
      s.nextAttackAt = Math.min(s.nextAttackAt, t);
      const end = b.spellblade = t + s.dv('E', 'BuffDuration');
      s.buff(card, 'Starfire Spellblade', true);
      s.at(end, () => {
        if (b.spellblade !== end) return;
        b.spellblade = 0;
        s.cooldownUntil.E = s.now + s.cooldownOf('E');
        s.buff(card, 'Starfire Spellblade', false);
      }, 'expiry');
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Divine Judgment', 'R', s.dv('R', 'AoERadius'));
      const b = state(s);
      s.spendMana('R');
      // Zeal is refreshed so it does not run out during the cast (📖 wiki Notes).
      if (b.zeal) setZeal(s, b.zeal);
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
      });
      s.at(t + s.dv('R', 'InvulnDuration'), () => {
        for (const target of s.targetsHit(a.targets)) s.hit('R', 'Divine Judgment', s.calc('R', 'TotalDamage'), { target });
      });
    },
  },
};
