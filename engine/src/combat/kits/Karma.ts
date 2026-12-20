// Karma: Mantra empowers the next basic ability, Gathering Fire shortens Mantra's cooldown per champion hit.
// Sources, assumptions and open questions: mechanics/champions/Karma.md.
import type { Sim, Kit } from '../sim.ts';
import type { Target } from '../damage.ts';

const card = 'champion:Karma';
const basis = 'PBE Karma and League Wiki Notes, mechanics/champions/Karma.md';
/** 📖 wiki: Mantra empowers the next basic ability within this time. */
const MANTRA_WINDOW = 8;

interface State { mantra: number; ultimate: boolean }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { mantra: 0, ultimate: false });
  return states.get(s)!;
}

/** Uses up Mantra for the ability being cast. */
function empowered(s: Sim) {
  const b = state(s);
  if (b.mantra <= s.now) return false;
  b.mantra = 0;
  s.buff(card, 'Mantra', false);
  return true;
}

/**
 * 📖 wiki Notes (Axiom Arcanist, Malignance): the Mantra-empowered abilities count as the ultimate for items and runes.
 * Their damage and the Defiance shield are announced with this set. The whole empowered ability is taken as the
 * ultimate's, not only what Mantra adds (assumption, KA2).
 */
function asUltimate<T>(s: Sim, on: boolean, run: () => T): T {
  const b = state(s);
  const before = b.ultimate;
  b.ultimate = on || before;
  try { return run(); } finally { b.ultimate = before; }
}

/** Gathering Fire: each enemy champion damaged by an ability takes time off Mantra's cooldown. */
function gatheringFire(s: Sim, targets: Target[]) {
  const n = targets.filter(t => t.champion).length;
  if (n && s.cooldownUntil.R > s.now) s.cooldownUntil.R = Math.max(s.now, s.cooldownUntil.R - n * s.calc('P', 'SpellMantraRefund'));
}

export const Karma: Kit = {
  alias: 'Karma', priority: ['R', 'Q', 'W', 'E', 'AA'],
  freeRanks: { R: 1 },
  ultimate: (s, trigger) => trigger.slot === 'R' || (state(s).ultimate && trigger.slot !== undefined),
  hits: {
    Q: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    'Q:field': { damageType: 'magic', tags: ['AOE'], basis, note: 'Soulflare field, 1.5 s after the impact.' },
    W: { damageType: 'magic', basis },
    'W:root': { damageType: 'magic', cc: 'root', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 950, cast: 0.25 };
    if (slot === 'W') return { range: 675, cast: 0.25 };
    if (slot === 'E') return { range: 0, cast: 0 };
    if (slot === 'R') return { range: 0, cast: 0 };
  },
  ui: {
    area: ['Q'], instant: ['E', 'R'],
    params: {
      Q: [{ id: 'field', label: 'Target stays in the Soulflare field (Mantra)', type: 'toggle', default: true }],
      W: [{ id: 'root', label: 'Tether holds (second hit and root)', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'After Mantra it becomes Soulflare: more impact damage and a field that erupts 1.5 s later.',
      W: 'The tether damages again and roots after 2 s. After Mantra it also heals Karma and roots longer.',
      E: 'Shields Karma. After Mantra the shield is larger.',
      R: 'Empowers the next Q, W or E cast within 8 s. Champions damaged by abilities shorten its cooldown.',
    },
  },
  notModeled: ['Inspire and Defiance on allies, movement speed and the slows of the Soulflare field are not modeled. Mantra\'s cooldown is assumed to start when it is cast. For items and runes the whole Mantra-empowered ability is the ultimate (Axiom Arcanist, Malignance), not only what Mantra adds.'],
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Inner Flame', 'Q', s.spell('Q', 'KarmaQMissile').castRange[s.rank('Q')]);
      const mantra = empowered(s);
      const span = s.spans.at(-1)!;
      if (mantra) span.name = 'Q Soulflare';
      s.spendMana('Q');
      const release = s.busyUntil = t + s.spell('Q').spellCastTime;
      s.at(release, () => {
        s.startCooldown('Q', release);
        s.castDone('Q', mantra ? 'Q Soulflare cast' : undefined);
        const d = s.distance;
        s.at(release + d / s.spell('Q', 'KarmaQMissile').missile.speed, () => {
          const targets = s.targetsHit(a.targets);
          const raw = s.calc('Q', 'TotalDamage') + (mantra ? s.calc('R', 'RQImpactDamage') : 0);
          asUltimate(s, mantra, () => { for (const target of targets) s.hit('Q', mantra ? 'Soulflare' : 'Inner Flame', raw, { target, cc: s.dv('Q', 'SlowDuration'), launchDistance: d }); });
          gatheringFire(s, targets);
          if (!mantra || a.field === false) return;
          s.at(s.now + s.dv('R', 'RQSlowDuration'), () => {
            asUltimate(s, true, () => { for (const target of targets) s.hit('Q:field', 'Soulflare · field', s.calc('R', 'RQFieldDamage'), { target }); });
            gatheringFire(s, targets);
          });
        });
      });
    },
    W(s, a) {
      if (!s.learned('W')) return;
      const t = s.begin('W Focused Resolve', 'W', s.spell('W').castRange[s.rank('W')]);
      const mantra = empowered(s);
      const span = s.spans.at(-1)!;
      if (mantra) span.name = 'W Renewal';
      s.spendMana('W');
      const release = s.busyUntil = t + s.spell('W').mCastTime;
      // Renewal heals for a share of missing health on the cast and again when the tether completes.
      const renew = () => s.heal(card, 'Renewal', s.calc('R', 'RWHealAmount') * (s.stat('hp') - s.hp));
      s.at(release, () => {
        s.startCooldown('W', release);
        s.castDone('W', mantra ? 'W Renewal cast' : undefined);
        const target = s.target;
        asUltimate(s, mantra, () => s.hit('W', mantra ? 'Renewal' : 'Focused Resolve', s.calc('W', 'InitialDamage'), { target }));
        gatheringFire(s, [target]);
        if (mantra) renew();
        if (a.root === false) return;
        s.at(release + s.dv('W', 'TetherDuration'), () => {
          const root = s.dv('W', 'RootDuration') + (mantra ? s.dv('R', 'RWBonusRoot') : 0);
          asUltimate(s, mantra, () => s.hit('W:root', (mantra ? 'Renewal' : 'Focused Resolve') + ' · root', s.calc('W', 'InitialDamage'), { target, cc: root }));
          gatheringFire(s, [target]);
          if (mantra) renew();
        });
      });
    },
    E(s) {
      if (!s.learned('E')) return;
      const t = s.begin('E Inspire', 'E');
      const mantra = empowered(s);
      const span = s.spans.at(-1)!;
      if (mantra) span.name = 'E Defiance';
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E', mantra ? 'E Defiance cast' : undefined);
      // The source names the ability so that heal and shield amplifiers can tell which one it is.
      asUltimate(s, mantra, () => s.shield(card + ':E', mantra ? 'Defiance' : 'Inspire', s.calc('E', 'TotalShield') + (mantra ? s.calc('R', 'REBonusShield') : 0), { duration: s.dv('E', 'ShieldDuration') }));
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R Mantra', 'R');
      const b = state(s);
      s.startCooldown('R', t);
      s.castDone('R');
      const end = b.mantra = t + MANTRA_WINDOW;
      s.buff(card, 'Mantra', true);
      s.at(end, () => {
        if (b.mantra !== end) return;
        b.mantra = 0;
        s.buff(card, 'Mantra', false);
      }, 'expiry');
    },
  },
};
