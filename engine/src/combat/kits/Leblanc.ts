// LeBlanc: Sigil marks detonated by other abilities, Distortion with its return pad, the delayed root of Ethereal
// Chains and Mimic copying the most recent basic ability.
// Sources, assumptions and open questions: mechanics/champions/Leblanc.md.
import type { Sim, Kit, Action } from '../sim.ts';
import type { Target } from '../damage.ts';

const card = 'champion:Leblanc';
const basis = 'PBE Leblanc and League Wiki Notes, mechanics/champions/Leblanc.md';
/** 📖 wiki: Distortion dashes at 1450 and damages within 240 of the landing point. Chains reach 950. */
const DASH_SPEED = 1450;
const CHAINS_RANGE = 950;
type Basic = 'Q' | 'W' | 'E';
const NAMES: Record<Basic, string> = { Q: 'Sigil of Malice', W: 'Distortion', E: 'Ethereal Chains' };

interface Pad { from: number; until: number; length: number }
interface State { last: Basic; marks: Map<Target, { Q?: number; R?: number }>; pads: { W?: Pad; R?: Pad } }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { last: 'Q', marks: new Map(), pads: {} });
  return states.get(s)!;
}

function showMarks(s: Sim) {
  const m = state(s).marks.get(s.target);
  s.buff(card, 'Sigil of Malice', !!m && [m.Q, m.R].some(end => end !== undefined && end > s.now));
}

/** Ability damage: detonates the Sigils already on the target, then leaves its own mark. */
function strike(s: Sim, id: string, label: string, raw: number, target: Target, cc?: number, leaves?: 'Q' | 'R') {
  const b = state(s);
  const marks = b.marks.get(target) ?? {};
  const live = (['Q', 'R'] as const).filter(k => (marks[k] ?? 0) > s.now);
  s.hit(id, label, raw, { target, cc });
  for (const k of live) {
    delete marks[k];
    if (k === 'Q') s.hit('Q:mark', 'Sigil of Malice · mark', s.calc('Q', 'MarkDamage'), { target });
    else s.hit('R:sigilmark', 'Mimic: Sigil of Malice · mark', s.calc('R', 'RQ2Damage'), { target });
  }
  if (leaves) {
    const end = marks[leaves] = s.now + s.dv(leaves === 'Q' ? 'Q' : 'R', leaves === 'Q' ? 'MarkDuration' : 'RQMarkDuration');
    b.marks.set(target, marks);
    s.at(end, () => {
      if (marks[leaves] !== end) return;
      delete marks[leaves];
      if (target === s.target) showMarks(s);
    }, 'expiry');
  }
  if (target === s.target) showMarks(s);
}

/** Opens the action. Mimic costs nothing and uses its own cooldown. */
function open(s: Sim, spell: Basic, mimic: boolean, range: number) {
  const slot = mimic ? 'R' : spell;
  const label = mimic ? 'R Mimic: ' + NAMES[spell] : `${spell} ${NAMES[spell]}`;
  const t = s.begin(label, slot, range);
  if (!mimic) {
    s.spendMana(slot);
    state(s).last = spell;
  }
  return { t, slot, label: label.slice(2) };
}

function sigil(s: Sim, mimic: boolean) {
  const { t, slot, label } = open(s, 'Q', mimic, s.spell('Q').castRange[Math.max(1, s.rank('Q'))]);
  const release = s.busyUntil = t + s.spell('Q').spellCastTime;
  s.at(release, () => {
    s.startCooldown(slot, release);
    s.castDone(slot, label + ' cast');
    const target = s.target;
    // The sigil itself (not its mark) deals bonus damage to minions. 📖 wiki V13.5: the mimicked one too.
    const bonus = target.minion ? s.calc('Q', 'BonusMinionDamage') : 0;
    s.at(release + s.distance / s.spell('Q').missile.speed, () =>
      strike(s, mimic ? 'R:sigil' : 'Q', label, (mimic ? s.calc('R', 'RQ1Damage') : s.calc('Q', 'Damage')) + bonus, target, undefined, mimic ? 'R' : 'Q'));
  });
}

function distortion(s: Sim, a: Action, mimic: boolean) {
  const reach = s.spell('W').dataValues.SpellMaxRange[1];
  const { t, slot, label } = open(s, 'W', mimic, reach + 240);
  const b = state(s);
  s.startCooldown(slot, t);
  s.castDone(slot, label + ' cast');
  const length = Math.min(reach, s.distance);
  const land = s.busyUntil = t + length / DASH_SPEED;
  s.at(land, () => {
    s.moved('dash', card, length, true);
    for (const target of s.targetsHit(a.targets)) strike(s, mimic ? 'R:distortion' : 'W', label, mimic ? s.calc('R', 'RWDamage') : s.calc('W', 'TotalDamage'), target);
    const w = s.spell('W').dataValues;
    b.pads[mimic ? 'R' : 'W'] = { from: land + w.SnapbackDelay[1], until: land + w.SnapbackTimeAllowed[1], length };
  });
}

function chains(s: Sim, a: Action, mimic: boolean) {
  const { t, slot, label } = open(s, 'E', mimic, CHAINS_RANGE);
  const release = s.busyUntil = t + s.spell('E').spellCastTime;
  const e = s.spell('E').dataValues;
  s.at(release, () => {
    s.startCooldown(slot, release);
    s.castDone(slot, label + ' cast');
    const target = s.target;
    s.at(release + s.distance / s.spell('E', 'LeblancEMissile').missile.speed, () => {
      strike(s, mimic ? 'R:chains' : 'E', label, mimic ? s.calc('R', 'RE1Damage') : s.calc('E', 'InitialDamage'), target);
      if (a.tether === false) return;
      s.at(s.now + e.TetherDuration[1], () =>
        strike(s, mimic ? 'R:chainsroot' : 'E:root', label + ' · root', mimic ? s.calc('R', 'RE2Damage') : s.calc('E', 'DelayedDamage'), target, e.RootDuration[1]));
    });
  });
}

const tether = { id: 'tether', label: 'Tether holds (second hit and root)', type: 'toggle' as const, default: true };

export const Leblanc: Kit = {
  alias: 'Leblanc', priority: ['E', 'Q', 'R', 'W', 'AA'],
  hits: {
    Q: { damageType: 'magic', basis },
    'Q:mark': { damageType: 'magic', basis, note: 'Detonated by the next damaging ability.' },
    W: { damageType: 'magic', tags: ['AOE'], basis },
    E: { damageType: 'magic', basis },
    'E:root': { damageType: 'magic', cc: 'root', basis },
    'R:sigil': { damageType: 'magic', basis },
    'R:sigilmark': { damageType: 'magic', basis },
    'R:distortion': { damageType: 'magic', tags: ['AOE'], basis },
    'R:chains': { damageType: 'magic', basis },
    'R:chainsroot': { damageType: 'magic', cc: 'root', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 700, cast: 0.25 };
    if (slot === 'W') return { range: 840, cast: 0.4 };
    if (slot === 'E') return { range: CHAINS_RANGE, cast: 0.25 };
    if (slot === 'R') return { range: 700, cast: 0.25 };
  },
  ui: {
    area: ['W'],
    extra: [{ id: 'return', label: 'W return' }],
    params: {
      E: [tether],
      R: [{ id: 'spell', label: 'Mimicked ability', type: 'select', hint: 'most recent (Q at the start)', options: [
        { value: 'Q', label: 'Sigil of Malice' }, { value: 'W', label: 'Distortion' }, { value: 'E', label: 'Ethereal Chains' },
      ] }, tether],
    },
    hints: {
      Q: 'Marks the target for 3.5 s. The next damaging ability detonates the mark.',
      W: 'Dashes onto the target. "W return" blinks back to the pad within 4 s.',
      E: 'The tether damages again and roots after 1.5 s.',
      R: 'Repeats the most recent basic ability with its own damage. Costs no mana.',
    },
  },
  notModeled: ['Mirror Image and the mana and cooldown refund of Sigil of Malice on a kill are not modeled.'],
  actions: {
    Q(s) { if (s.learned('Q')) sigil(s, false); },
    W(s, a) { if (s.learned('W')) distortion(s, a, false); },
    E(s, a) { if (s.learned('E')) chains(s, a, false); },
    R(s, a) {
      if (!s.learned('R')) return;
      const spell = (['Q', 'W', 'E'] as const).find(x => x === a.spell) ?? state(s).last;
      if (spell === 'Q') sigil(s, true);
      else if (spell === 'W') distortion(s, a, true);
      else chains(s, a, true);
    },
    return(s) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      const key = (['W', 'R'] as const).find(k => b.pads[k] && b.pads[k]!.until > s.now);
      const pad = key && b.pads[key];
      if (!key || !pad) return s.warn('W return: no Distortion pad to return to');
      if (pad.from > s.now) s.runUntil(Math.min(s.deadline, pad.from));
      s.begin(key === 'R' ? 'Mimic: Distortion return' : 'Distortion return');
      delete b.pads[key];
      s.moved('blink', card, -pad.length);
    },
  },
};
