// Seraphine: Echo doubles every third basic ability, Notes ride the next attack, High Note grows with missing
// health, Beat Drop upgrades its slow to a root or a stun.
// Sources, assumptions and open questions: mechanics/champions/Seraphine.md.
import type { Sim, Kit } from '../sim.ts';
import { currentHp } from '../damage.ts';

const card = 'champion:Seraphine';
const basis = 'PBE Seraphine and League Wiki Notes, mechanics/champions/Seraphine.md';
const CAST = 0.25;
/** 🎮 SR2: the Echo cast starts 0.049 s after the first cast ends and has its own cast time: 0.299 s in total. */
const ECHO_DELAY = 0.299;
/**
 * 🎮 SR1: when the Notes land, relative to the attack's own damage: the first just before it, the others after.
 * Measured with two and with four Notes.
 */
const NOTE_OFFSETS = [-0.031, 0.035, 0.097, 0.132];
/** 📖 wiki: High Note reaches 350 units around the point, Beat Drop and Encore fly 1300 and 1200 units. */
const HIGH_NOTE_RANGE = 900;

interface State { echo: number; notes: number; notesEnd: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { echo: Math.max(0, Math.min(2, Number(s.state[card]?.echo ?? 2))), notes: 0, notesEnd: 0 });
  return states.get(s)!;
}
const notes = (s: Sim) => state(s).notesEnd > s.now + 1e-9 ? state(s).notes : 0;

/** Harmony: every ability cast, the Echo included (🎮 SR2), gives a Note for 6 s, up to 4. */
function note(s: Sim) {
  const b = state(s);
  b.notes = Math.min(s.dv('P', 'MaxNotes'), notes(s) + 1);
  const end = b.notesEnd = s.now + s.dv('P', 'NoteDuration');
  s.counter('Notes', b.notes);
  s.at(end, () => { if (b.notesEnd === end) { b.notes = 0; s.counter('Notes', 0); } }, 'expiry');
}

/**
 * A basic ability: the cast, then the effect, and with two Echo stacks the same effect again at no cost.
 * `lead` is the time from the cast's start to the effect (Surround Sound acts at once).
 */
function basic(s: Sim, slot: string, name: string, range: number, lead: number, effect: (echo: boolean) => void) {
  const b = state(s);
  const t = s.begin(name, slot, range);
  s.spendMana(slot);
  const twice = b.echo >= 2;
  const release = t + lead;
  s.busyUntil = t + CAST + (twice ? ECHO_DELAY : 0);
  s.at(release, () => {
    s.startCooldown(slot, release);
    s.castDone(slot);
    note(s);
    b.echo = twice ? 0 : b.echo + 1;
    s.counter('Echo', b.echo);
    effect(false);
    if (twice) s.at(release + ECHO_DELAY, () => {
      s.castDone(slot, name.slice(2) + ' echo');
      note(s);
      effect(true);
    });
  });
}

export const Seraphine: Kit = {
  alias: 'Seraphine', priority: ['Q', 'E', 'R', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis, note: 'One hit per Note carried by the attack.' },
    Q: { damageType: 'magic', tags: ['AOE'], basis, note: 'Up to 75% more against champions and monsters, by missing health (full bonus at 25% health).' },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'E:root': { damageType: 'magic', tags: ['AOE'], cc: 'root', basis, note: 'The target was slowed.' },
    'E:stun': { damageType: 'magic', tags: ['AOE'], cc: 'stun', basis, note: 'The target was immobilized.' },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'charm', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: HIGH_NOTE_RANGE, cast: CAST };
    if (slot === 'W') return { range: 0, cast: CAST };
    if (slot === 'E') return { range: 1300, cast: CAST };
    if (slot === 'R') return { range: 1200, cast: 0.5 };
  },
  ui: {
    area: ['Q', 'E', 'R'],
    hints: {
      AA: 'Fires every Note she holds as extra magic damage and gains 25 range per Note.',
      Q: 'More damage the lower the target\'s health. With two Echo stacks it is cast twice.',
      W: 'Shield for 2.5 s. If she is already shielded (always on the Echo cast), it heals 2.5 s later.',
      E: 'Slows. A slowed target is rooted instead, an immobilized one stunned: the Echo cast roots by itself.',
      R: 'Charms and gives a Note.',
    },
  },
  notModeled: ['Allies are not modeled: their Notes, their shields and heals from Surround Sound, and Encore\'s extension through them. Surround Sound\'s movement speed and Encore\'s growing slow are not modeled.'],
  start(s) { s.counter('Echo', state(s).echo); },
  actions: {
    AA(s) {
      s.basicAttack({
        dynamicRange: () => s.stat('attackRange') + s.dv('P', 'BonusAARange') * notes(s),
        // The attack takes every Note with it at launch.
        onLaunch() {
          const b = state(s);
          const count = notes(s);
          if (!count) return;
          b.notes = 0;
          b.notesEnd = 0;
          s.counter('Notes', 0);
          const target = s.target;
          const speed = s.attackMissileSpeed();
          const impact = s.now + (speed ? s.distance / speed : 0);
          for (let i = 0; i < count; i++) {
            s.at(Math.max(s.now, impact + NOTE_OFFSETS[i]), () => s.hit('P', 'Harmony Note', s.calc('P', 'AutoDamage'), { target }));
          }
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      basic(s, 'Q', 'Q High Note', HIGH_NOTE_RANGE, CAST, (echo) => {
        const d = s.distance;
        s.at(s.now + d / s.spell('Q', 'SeraphineQInitialMissile').missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) {
            const missing = 1 - currentHp(target) / target.maxHp;
            const amp = target.champion || target.epic ? s.dv('Q', 'DamageAmp') / 100 * Math.min(1, missing / (1 - s.dv('Q', 'ExecuteThreshold'))) : 0;
            s.hit('Q', echo ? 'High Note · echo' : 'High Note', s.calc('Q', 'ExplosionDamage') * (1 + amp), { target, launchDistance: d });
          }
        });
      });
    },
    W(s) {
      if (!s.learned('W')) return;
      basic(s, 'W', 'W Surround Sound', Infinity, 0, (echo) => {
        const shielded = echo || s.shields.some(x => x.end > s.now + 1e-9 && x.absorbed < x.amount - 1e-9);
        s.shield(card, 'Surround Sound', s.calc('W', 'TotalShieldStrength'), { duration: s.dv('W', 'ShieldDuration') });
        if (!shielded) return;
        s.at(s.now + s.dv('W', 'WHealSplitDelay'), () =>
          s.heal(card, 'Surround Sound', s.dv('W', 'WMissingHPBase') / 100 * Math.max(0, s.stat('hp') - s.hp)));
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      basic(s, 'E', 'E Beat Drop', s.spell('E').castRange[s.rank('E')], CAST, (echo) => {
        const d = s.distance;
        s.at(s.now + d / s.spell('E', 'SeraphineEMissile').missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) {
            const key = s.hasCC(target, 'immobilize') ? 'E:stun' : s.hasCC(target, 'slow') ? 'E:root' : 'E';
            const what = key === 'E:stun' ? ' · stun' : key === 'E:root' ? ' · root' : '';
            // Minions take 70% of the damage (MinionDamageMod).
            const raw = s.calc('E', 'FinalDamage') * (target.minion ? s.dv('E', 'MinionDamageMod') : 1);
            s.hit(key, (echo ? 'Beat Drop · echo' : 'Beat Drop') + what, raw, { target, cc: s.dv('E', 'SlowDuration'), launchDistance: d });
          }
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Encore', 'R', s.dv('R', 'RRange'));
      s.spendMana('R');
      const release = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        note(s);
        const d = s.distance;
        s.at(release + d / s.spell('R').missile.speed, () => {
          for (const target of s.targetsHit(a.targets)) s.hit('R', 'Encore', s.calc('R', 'R1TotalDamage'), { target, cc: s.dv('R', 'RChannelDuration'), launchDistance: d });
        });
      });
    },
  },
};
