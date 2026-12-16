// Rakan: Fey Feathers shield, Gleaming Quill with its delayed heal, the Grand Entrance dash and knock-up,
// Battle Dance on an ally and The Quickness.
// Sources, assumptions and open questions: mechanics/champions/Rakan.md.
import type { Sim, Kit } from '../sim.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Rakan';
const basis = 'PBE Rakan and League Wiki Notes, mechanics/champions/Rakan.md';
/** 📖 wiki: Grand Entrance hits within 275 units of the landing point, Gleaming Quill flies 900 units. */
const ENTRANCE_RADIUS = 275;
const QUILL_RANGE = 900;
/** Assumed: the ally of Battle Dance stands this far away (the dash runs at the PBE dash speed + 80% movement speed). */
const ALLY_DISTANCE = 400;
/** 🎮 RA1: The Quickness has no cast time: an enemy in touch range is hit at once (the wiki says 0.5 s). */
const QUICKNESS_CAST = 0;
/** 🎮 RA1: Grand Entrance from the cast to the knock-up: 0.472 s in place, 0.701 s at the full 650 units. */
const ENTRANCE = { near: 0.472, far: 0.701, landing: 0.35 };
/** Rakan's own radius plus the target's, added to the touch radius. */
const BODIES = 130;

export const Rakan: Kit = {
  alias: 'Rakan', priority: ['W', 'R', 'Q', 'AA'],
  hits: {
    Q: { damageType: 'magic', basis },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'airborne', basis },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'charm', basis },
  },
  freeRecast: (s, slot) => slot === 'E' && s.nextStage.E === 2,
  // PBE keeps Battle Dance's cooldown in a data value.
  cooldownBase: (s, slot, base) => slot === 'E' ? s.dv('E', 'Cooldown') : base,
  preview(slot) {
    if (slot === 'Q') return { range: QUILL_RANGE, cast: 0.25 };
    if (slot === 'W') return { range: 650 + ENTRANCE_RADIUS, cast: 0 };
    if (slot === 'E') return { range: 0, cast: 0 };
    if (slot === 'R') return { range: 0, cast: QUICKNESS_CAST };
  },
  ui: {
    area: ['W', 'R'],
    stages: { E: ['Rakan_E', 'Rakan_E'] },
    stageLabels: { E: ['E', 'E recast'] },
    hints: {
      Q: 'Damages the first enemy hit. Hitting a champion or epic monster heals Rakan 3 s later.',
      W: 'Dashes to the target and knocks up 0.47 s after the cast in place, 0.70 s at full range.',
      E: 'Shields an ally and dashes to them: no damage. Can be recast once within 5 s at no cost.',
      R: 'No cast time. Runs at the target for 4 s: the first touch damages and charms each enemy once, at once if it is close enough.',
    },
  },
  notModeled: ['Fey Feathers is one shield at the start of the fight: its cooldown and the reduction from hits are not modeled. Battle Dance assumes an ally 400 units away and does not move Rakan relative to the enemy. The Quickness does not move Rakan: the touch comes after the time it takes to run to the target. Its movement speed and the ally-triggered early heal of Gleaming Quill are not modeled.'],
  start(s) {
    s.shield(card, 'Fey Feathers', s.calc('P', 'TotalShield'));
  },
  actions: {
    Q(s) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Gleaming Quill', 'Q', QUILL_RANGE);
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').mCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const d = s.distance;
        const target = s.target;
        s.at(release + d / s.spell('Q', 'RakanQMis').missile.speed, () => {
          s.hit('Q', 'Gleaming Quill', s.calc('Q', 'TotalDamage'), { target, launchDistance: d });
          if (target.champion || target.epic) s.at(s.now + s.dv('Q', 'HealDelay'), () => s.heal(card, 'Gleaming Quill', s.calc('Q', 'TotalHeal')));
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const reach = s.spell('W').castRange[s.rank('W')];
      const t = s.begin('W Grand Entrance', 'W', reach + ENTRANCE_RADIUS - 75);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      const length = Math.min(reach, Math.max(0, s.distance - 100));
      const up = s.busyUntil = t + ENTRANCE.near + (ENTRANCE.far - ENTRANCE.near) * length / reach;
      const land = Math.max(t, up - ENTRANCE.landing);
      s.at(land, () => s.moved('dash', card, length, true));
      s.at(up, () => {
        for (const target of s.targetsHit(a.targets)) s.hit('W', 'Grand Entrance', s.calc('W', 'TotalDamage'), { target, cc: s.dv('W', 'KnockupDuration') });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const again = s.nextStage.E === 2;
      const t = s.begin(again ? 'E Battle Dance (recast)' : 'E Battle Dance', 'E');
      s.spans.at(-1)!.stage = again ? 2 : 1;
      s.busyUntil = t + ALLY_DISTANCE / (s.dv('E', 'BonusDashSpeed') + 0.8 * s.stat('moveSpeed'));
      if (again) {
        recastWindow(s, 'E', 0, 0, 0, s.underlyingCooldown.E);
        delete s.underlyingCooldown.E;
      } else {
        s.spendMana('E');
        s.startCooldown('E', t);
        s.underlyingCooldown.E = s.cooldownUntil.E;
        recastWindow(s, 'E', 2, s.busyUntil, t + s.dv('E', 'RecastWindow'), s.underlyingCooldown.E);
      }
      // 📖 wiki Notes: the recast counts as an ability cast too.
      s.castDone('E', again ? 'Battle Dance recast' : undefined);
      s.shield(card, 'Battle Dance', s.calc('E', 'TotalShield'), { duration: s.dv('E', 'Duration'), ally: true });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R The Quickness', 'R');
      s.spendMana('R');
      const release = s.busyUntil = t + QUICKNESS_CAST;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        s.buff(card, 'The Quickness', true);
        const end = release + s.dv('R', 'Duration');
        s.at(end, () => s.buff(card, 'The Quickness', false), 'expiry');
        const run = Math.max(0, s.distance - s.dv('R', 'TouchRadius') - BODIES) / (s.stat('moveSpeed') * (1 + s.dv('R', 'InitialCastSpeed') / 100));
        if (release + run > end) return s.note('The Quickness: the target is too far to touch in time');
        s.at(release + run, () => {
          for (const target of s.targetsHit(a.targets)) s.hit('R', 'The Quickness', s.calc('R', 'TotalDamageTooltip'), { target, cc: s.dv('R', 'CharmDuration') });
        });
      });
    },
  },
};
