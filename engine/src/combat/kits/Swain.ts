// Swain: Soul Fragments, Death's Hand by the number of bolts that hit, the delayed Vision of Empire, Nevermove with
// its pull, and Demonic Ascension running on Demonic Energy with Demonflare.
// Sources, assumptions and open questions: mechanics/champions/Swain.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Swain';
const basis = 'PBE Swain and League Wiki Notes, mechanics/champions/Swain.md';
/**
 * 🎮 SW3: one bolt only at the very edge (725), two from about 700 down to 525 (rarely three there), four at 235
 * (rarely three), five in melee. The count also depends on the aim, so the thresholds between are estimates.
 */
const BOLT_REACH = [725, 710, 500, 330, 190];
/** 🎮 SW1: Vision of Empire damages 1.5 s after the cast starts. */
const VISION_DELAY = 1.5;
/**
 * 🎮 SW2: from the cast's start to the returning wave's hit: 0.868 s at the full 850 units, 0.958 s at 525 and
 * 1.104 s at 235. Linear between the points, and the last slope goes on closer in.
 */
const WAVE = { range: 850, points: [[235, 1.104], [525, 0.958], [850, 0.868]] };
function waveTime(distance: number) {
  const p = WAVE.points;
  const d = Math.min(WAVE.range, distance);
  const i = d <= p[1][0] ? 0 : 1;
  return p[i][1] + (p[i + 1][1] - p[i][1]) * (d - p[i][0]) / (p[i + 1][0] - p[i][0]);
}
/** 📖 wiki: Demonic Ascension drains within 650 units (plus the target's size) and has a 0.5 s cast. */
const DRAIN_RANGE = 650 + 65;
const ASCENSION_CAST = 0.5;

interface Ascension { energy: number; start: number; full: number; flareAt: number; targets: Target[] }
interface State { fragments: number; ascension?: Ascension; rooted: Target[] }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { fragments: Math.max(0, Number(s.state[card]?.fragments ?? 0)), rooted: [] });
  return states.get(s)!;
}

/** A Soul Fragment: 15 maximum health for good and a heal of 6% of maximum health. */
function fragment(s: Sim, target: Target) {
  if (!target.champion) return;
  s.setState(card, 'fragments', ++state(s).fragments);
  s.heal(card, 'Soul Fragment', s.calc('P', 'PassiveHealCalculated'));
}

function pull(s: Sim) {
  const b = state(s);
  for (const target of b.rooted) fragment(s, target);
  b.rooted = [];
}

function flare(s: Sim, u: Ascension, auto: boolean) {
  const targets = u.targets;
  const land = s.now + (auto ? 0 : s.spell('R', 'SwainRSoulFlare').spellCastTime);
  u.flareAt = s.now + s.spell('R', 'SwainRSoulFlare').cooldown[1];
  if (state(s).ascension === u) s.cooldownUntil.R = u.flareAt;
  s.at(land, () => {
    if (!auto) s.castDone('R', 'Demonflare cast');
    if (s.distance > DRAIN_RANGE + 25) return s.note('Demonflare: the target is out of range');
    for (const target of targets) s.hit('R:flare', auto ? 'Demonflare (auto)' : 'Demonflare', s.calc('R', 'DemonflareDamageTotal'), { target, cc: s.dv('R', 'DemonflareSlowDuration') });
  });
}

function ascend(s: Sim, targets: Target[]) {
  const b = state(s);
  const interval = s.dv('R', 'TimeBetweenTicks');
  const u: Ascension = { energy: s.dv('R', 'DemonPowerMax'), start: s.now, full: s.cooldownUntil.R, flareAt: s.now + s.dv('R', 'DemonflareCastDelay'), targets };
  b.ascension = u;
  s.nextStage.R = 2;
  s.cooldownUntil.R = u.flareAt;
  s.buff(card, 'Demonic Ascension', true);
  s.counter('Demonic Energy', u.energy);
  const end = () => {
    b.ascension = undefined;
    s.nextStage.R = 1;
    s.cooldownUntil.R = u.full;
    s.buff(card, 'Demonic Ascension', false);
    s.counter('Demonic Energy', 0);
    // 📖 wiki: a Demonflare that is off cooldown casts by itself when the Ascension ends.
    if (s.now >= u.flareAt - 1e-9) flare(s, u, true);
  };
  const tick = () => {
    if (b.ascension !== u) return;
    // After the last planned action the drain goes on, but the energy no longer refills: the Ascension runs out
    // instead of lasting for ever.
    const refills = s.now <= (s.timelineEnd ?? Infinity) + 1e-6;
    let champion = false;
    if (s.distance <= DRAIN_RANGE) {
      for (const target of targets) {
        s.hit('R', 'Demonic Ascension', s.calc('R', 'DamageCalc') * interval, { target });
        s.heal(card, 'Demonic Ascension', s.calc('R', 'HealingCalc') * interval * (target.champion ? 1 : s.dv('R', 'MinionMonsterHealReduction')));
        champion ||= !!target.champion;
      }
    }
    // PBE: 10 energy a second drains away, 15 after 5 s; draining a champion gives 20 a second back.
    const drain = s.now - u.start > s.dv('R', 'AmpTime') + 1e-9 ? s.dv('R', 'DegenAmpAmount') : s.dv('R', 'DemonPowerDegen');
    u.energy = Math.min(s.dv('R', 'DemonPowerMax'), u.energy + (champion && refills ? s.dv('R', 'DemonPowerRegen') * interval : 0) - drain * interval);
    s.counter('Demonic Energy', Math.max(0, u.energy));
    if (u.energy <= 1e-9) return end();
    s.at(s.now + interval, tick);
  };
  s.at(s.now + interval, tick);
}

export const Swain: Kit = {
  alias: 'Swain', priority: ['R', 'E', 'W', 'Q', 'AA'],
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], basis, note: 'Each bolt after the first adds 25%.' },
    W: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    E: { damageType: 'magic', tags: ['AOE'], cc: 'root', basis, note: 'The returning wave detonates on the first enemy.' },
    R: { damageType: 'magic', tags: ['AOE', 'Periodic'], basis, note: 'Drains every 0.5 s.' },
    'R:flare': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis, note: 'Demonflare.' },
  },
  freeRecast: (s, slot) => (slot === 'R' || slot === 'E') && s.nextStage[slot] === 2,
  // The manual pull is the player's call; Demonflare is used whenever it is ready.
  sustainedReady: (s, slot) => slot === 'E' && s.nextStage.E === 2 ? Infinity : 0,
  preview(slot) {
    if (slot === 'Q') return { range: 725, cast: 0.25 };
    if (slot === 'W') return { range: 5500, cast: 0.25 };
    if (slot === 'E') return { range: WAVE.range, cast: 0.25 };
    if (slot === 'R') return { range: 650, cast: ASCENSION_CAST };
  },
  ui: {
    area: ['Q', 'W', 'E', 'R'],
    stages: { E: ['Swain_E', 'Swain_E'], R: ['Swain_R', 'Swain_R'] },
    stageLabels: { E: ['E', 'E pull'], R: ['R', 'R Demonflare'] },
    params: {
      Q: [{ id: 'bolts', label: 'Bolts that hit', type: 'number', min: 1, max: 5, step: 1, hint: 'auto (by distance)' }],
      E: [{ id: 'recast', label: 'Pull as soon as the root lands', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'Five bolts in a cone: two hit at attack range, three from about 500 units, four from about 330, five in melee. The real count also depends on the aim: set it by hand to override.',
      W: 'Damages 1.5 s after the cast, slows, and takes a Soul Fragment from each champion hit.',
      E: 'The wave flies out and roots on its way back. The pull takes a Soul Fragment; turn it off to pull later with another E.',
      R: 'Drains every 0.5 s while Demonic Energy lasts: it refills while a champion is being drained. Cast again after 2 s for Demonflare (8 s cooldown).',
    },
  },
  notModeled: ['Nevermove\'s pull takes the Soul Fragment but does not move the target. Demonic Energy does not refill on takedowns. Soul Fragments from dying champions and the reveals are not modeled.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Death\'s Hand', 'Q', s.dv('Q', 'BoundaryCheckRange'));
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q');
        const auto = Math.max(1, BOLT_REACH.filter(reach => s.distance <= reach + 1e-9).length);
        const bolts = Math.max(1, Math.min(5, Math.round(Number(a.bolts ?? auto))));
        const raw = s.calc('Q', 'InitialDamage') * (1 + s.dv('Q', 'ExtraBoltRatio') * (bolts - 1));
        for (const target of s.targetsHit(a.targets)) s.hit('Q', `Death's Hand (${bolts} ${bolts === 1 ? 'bolt' : 'bolts'})`, raw, { target });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Vision of Empire', 'W', s.spell('W').castRange[s.rank('W')]);
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').spellCastTime;
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W');
      });
      s.at(t + VISION_DELAY, () => {
        for (const target of s.targetsHit(a.targets)) {
          s.hit('W', 'Vision of Empire', s.calc('W', target.champion || target.epic ? 'TotalDamage' : 'MinionDamage'), { target, cc: s.dv('W', 'SlowDuration') });
          fragment(s, target);
        }
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const b = state(s);
      // The stage is known only once the wave has come back.
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      if (s.nextStage.E === 2) {
        s.begin('E Nevermove (pull)', 'E');
        s.spans.at(-1)!.stage = 2;
        recastWindow(s, 'E', 0, 0, 0, s.underlyingCooldown.E);
        delete s.underlyingCooldown.E;
        s.castDone('E', 'Nevermove pull');
        pull(s);
        return;
      }
      const t = s.begin('E Nevermove', 'E', WAVE.range);
      s.spans.at(-1)!.stage = 1;
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').spellCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        const back = Math.max(release, t + waveTime(s.distance));
        s.at(back, () => {
          const hit = s.targetsHit(a.targets);
          const root = s.dv('E', 'RootDuration');
          for (const target of hit) s.hit('E', 'Nevermove', s.calc('E', 'SecondaryDamage'), { target, cc: root });
          b.rooted = hit.filter(x => x.champion);
          if (!b.rooted.length) return;
          if (a.recast !== false) {
            s.castDone('E', 'Nevermove pull');
            return pull(s);
          }
          s.underlyingCooldown.E = s.cooldownUntil.E;
          recastWindow(s, 'E', 2, back, back + root, s.underlyingCooldown.E);
        });
      });
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const b = state(s);
      // The stage is known only once the cast before it has finished.
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      if (b.ascension) {
        s.runUntil(Math.min(s.deadline, Math.max(s.now, s.cooldownUntil.R)));
        const u = b.ascension;
        if (!u) return s.skip('Demonflare: Demonic Ascension has ended');
        const t = s.begin('R Demonflare', 'R');
        s.spans.at(-1)!.stage = 2;
        s.busyUntil = t + s.spell('R', 'SwainRSoulFlare').spellCastTime;
        flare(s, u, false);
        return;
      }
      const t = s.begin('R Demonic Ascension', 'R', 600);
      s.spans.at(-1)!.stage = 1;
      s.spendMana('R');
      const release = s.busyUntil = t + ASCENSION_CAST;
      s.at(release, () => {
        s.startCooldown('R', release);
        s.castDone('R');
        ascend(s, s.targetsHit(a.targets));
      });
    },
  },
};
