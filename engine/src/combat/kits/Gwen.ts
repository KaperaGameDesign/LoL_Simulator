// Gwen: A Thousand Cuts on attacks, Snip Snip! centers and needles, Snippy stacks, three Needlework casts.
// Sources, assumptions and open questions: mechanics/champions/Gwen.md.
import type { Sim, Kit } from '../sim.ts';
import { currentHp, type Target } from '../damage.ts';
import { recastWindow } from '../abilities.ts';

const card = 'champion:Gwen';
const basis = 'PBE Gwen and League Wiki Notes, mechanics/champions/Gwen.md';
const MAX_SNIPPY = 4;
/** 📖 wiki Notes: the first snip, then one per stack, then the final snip at the end of the cast. */
const FIRST_SNIP = 0.1;
/** 🎮 GW1: the snip of the first stack comes last. The wiki lists each about 0.02 s later. */
const STACK_SNIPS = [0.44, 0.36, 0.3, 0.2];
const NEEDLES = [1, 3, 5];
/** 📖 wiki: recasts are available for 8 s. */
const R_WINDOW = 8;

interface State { snippy: number; snippyEnd: number; skip: number; refund: boolean; mist: number }
const states = new WeakMap<Sim, State>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { snippy: 0, snippyEnd: 0, skip: 0, refund: false, mist: 0 });
  return states.get(s)!;
}

function setSnippy(s: Sim, n: number) {
  const b = state(s);
  b.snippy = n;
  s.counter('Snippy', n);
  if (!n) return;
  const end = b.snippyEnd = s.now + s.dv('Q', 'BuffDuration');
  s.at(end, () => { if (b.snippyEnd === end && b.snippy) setSnippy(s, 0); }, 'expiry');
}

/** A Thousand Cuts: max health magic damage, healing for part of it against champions. */
function cuts(s: Sim, target: Target, scale = 1) {
  const raw = s.calc('P', 'PercentHealth1000Cuts') * target.maxHp * scale;
  // 📖 wiki: the cap is for monsters. A minion below 40% of its health takes a flat bonus (ExecuteDamage).
  const low = target.minion && currentHp(target) < s.dv('P', 'ExecuteThreshold') * target.maxHp;
  const uncapped = target.champion || target.minion;
  const hit = s.hit('P', 'A Thousand Cuts', uncapped ? raw + (low ? s.calc('P', 'ExecuteDamage') : 0) : Math.min(raw, s.calc('P', 'MonsterDamageCap')), { target });
  if (target.champion) s.heal(card, 'A Thousand Cuts', Math.min(hit.final * s.calc('P', 'HealingPercent'), s.calc('P', 'HealCap')));
}

export const Gwen: Kit = {
  alias: 'Gwen', priority: ['R', 'E', 'Q', 'W', 'AA'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    Q: { damageType: 'magic', tags: ['AOE'], basis },
    'Q:true': { damageType: 'true', tags: ['AOE'], basis, note: 'The center converts half of each snip.' },
    'E:onhit': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
  },
  freeRecast: (s, slot) => slot === 'R' && (s.nextStage.R ?? 1) > 1,
  preview(slot) {
    if (slot === 'Q') return { range: 450, cast: 0.5 };
    if (slot === 'W') return { range: 0, cast: 0 };
    if (slot === 'E') return { range: 350, cast: 0 };
    if (slot === 'R') return { range: 1300, cast: 0.25 };
  },
  ui: {
    area: ['Q', 'R'], instant: ['W', 'E'],
    stages: { R: ['Gwen_R', 'Gwen_R', 'Gwen_R'] },
    params: {
      Q: [{ id: 'center', label: 'Center hit (true damage and A Thousand Cuts)', type: 'toggle', default: true }],
      E: [{ id: 'toward', label: 'Dash toward the enemy', type: 'toggle', default: true }],
    },
    hints: {
      Q: 'Uses all Snippy stacks from attacks. Each stack adds a snip.',
      W: 'Armor and magic resistance while the mist lasts. Assumes Gwen stays inside.',
      E: 'Resets the attack timer. The cooldown runs from the cast and the first attack refunds part of it.',
      R: 'Three casts with 1, 3 and 5 needles. The cooldown runs from the first cast.',
    },
  },
  notModeled: ['Hallowed Mist untargetability and the Snip Snip! cone geometry are not modeled. Extra snips use the wiki timings in ascending order.'],
  start(s) {
    const n = Math.min(MAX_SNIPPY, Number(s.state[card]?.snippy ?? 0));
    if (n > 0 && s.rank('Q')) setSnippy(s, n);
  },
  onEvent(s, ev) {
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !ev.target) return;
    const b = state(s);
    cuts(s, ev.target, ev.effectiveness);
    if (b.skip > s.now) s.hit('E:onhit', "Skip 'n Slash", s.calc('E', 'OnHitDamage') * ev.effectiveness, { target: ev.target });
    if (ev.attack !== undefined) return;
    if (s.rank('Q')) setSnippy(s, Math.min(MAX_SNIPPY, b.snippy + 1));
    if (b.refund && b.skip > s.now) {
      b.refund = false;
      if (s.cooldownUntil.E > s.now) s.cooldownUntil.E = Math.max(s.now, s.cooldownUntil.E - s.cooldownOf('E') * s.dv('E', 'CDRefund'));
    }
  },
  actions: {
    Q(s, a) {
      if (!s.learned('Q')) return;
      const t = s.begin('Q Snip Snip!', 'Q', 450);
      const b = state(s);
      const center = a.center !== false;
      const stacks = b.snippy;
      setSnippy(s, 0);
      s.spendMana('Q');
      s.castDone('Q');
      const end = s.busyUntil = t + s.spell('Q').mCastTime;
      s.startCooldown('Q', end);
      const snip = (final: boolean) => () => {
        const label = final ? 'Snip Snip! · final snip' : 'Snip Snip!';
        for (const target of s.targetsHit(a.targets)) {
          // Minions take 80% of a snip, or ten times more than its damage below 20% of their health.
          const low = target.minion && currentHp(target) < s.dv('Q', 'ExecuteThreshold') * target.maxHp;
          const mod = !target.minion ? 1 : low ? 1 + s.dv('Q', 'ExecuteBonus') / 100 : s.dv('Q', 'MinionMod');
          const raw = s.calc('Q', final ? 'FinalSwipeDamage' : 'MiniSwipeDamage') * mod;
          const share = center ? s.dv('Q', 'TrueDamageConversion') : 0;
          s.hit('Q', label, raw * (1 - share), { target });
          if (!center) continue;
          s.hit('Q:true', label + ' (center)', raw * share, { target });
          cuts(s, target);
        }
      };
      for (const at of [FIRST_SNIP, ...STACK_SNIPS.slice(0, stacks)]) s.at(t + at, snip(false));
      s.at(end, snip(true));
    },
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Hallowed Mist', 'W');
      const b = state(s);
      s.spendMana('W');
      s.startCooldown('W', t);
      s.castDone('W');
      const end = b.mist = t + s.dv('W', 'ZoneDuration');
      s.setState(card, 'mist', true);
      s.buff(card, 'Hallowed Mist', true);
      s.at(end, () => {
        if (b.mist !== end) return;
        s.setState(card, 'mist', false);
        s.buff(card, 'Hallowed Mist', false);
      }, 'expiry');
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin("E Skip 'n Slash", 'E');
      const b = state(s);
      s.spendMana('E');
      s.startCooldown('E', t);
      s.castDone('E');
      const range = s.dv('E', 'DashRange');
      const length = a.toward === false ? -range : Math.min(range, Math.max(0, s.distance - 100));
      const land = t + Math.abs(length) / s.dv('E', 'DashSpeed');
      if (!s.concurrent) s.busyUntil = land;
      s.nextAttackAt = Math.min(s.nextAttackAt, land);
      const end = b.skip = t + s.dv('E', 'BuffDuration');
      b.refund = true;
      s.setState(card, 'skip', true);
      s.buff(card, "Skip 'n Slash", true);
      if (length) s.at(land, () => s.moved('dash', card, length, true));
      s.at(end, () => {
        if (b.skip !== end) return;
        s.setState(card, 'skip', false);
        s.buff(card, "Skip 'n Slash", false);
      }, 'expiry');
    },
    R(s, a) {
      if (!s.learned('R')) return;
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const t = s.begin('R Needlework', 'R', s.spell('R').castRange[s.rank('R')]);
      const n = s.nextStage.R ?? 1;
      const span = s.spans.at(-1)!;
      span.stage = n;
      span.name = 'R' + n + ' Needlework';
      const lock = t + s.dv('R', 'LockoutTime');
      if (n === 1) {
        s.spendMana('R');
        // The full cooldown runs from the first cast, behind the recast window.
        s.startCooldown('R', t);
        s.underlyingCooldown.R = s.cooldownUntil.R;
        recastWindow(s, 'R', 2, lock, t + R_WINDOW, s.underlyingCooldown.R);
      } else if (n === 2) {
        recastWindow(s, 'R', 3, lock, t + R_WINDOW, s.underlyingCooldown.R);
      } else {
        recastWindow(s, 'R', 0, 0, 0, s.underlyingCooldown.R);
        delete s.underlyingCooldown.R;
      }
      s.castDone('R', span.name);
      const cast = n === 1 ? s.spell('R').mCastTime : s.spell('R', 'GwenRRecast').mCastTime;
      s.busyUntil = t + cast;
      const speed = s.spell('R', 'GwenRMis').missile.speed;
      const count = NEEDLES[n - 1];
      const slowed = new Set<Target>();
      // Needles leave one by one during the cast time (📖 wiki Notes).
      for (let i = 1; i <= count; i++) s.at(t + cast * i / count, () => {
        const d = s.distance;
        s.at(s.now + d / speed, () => {
          for (const target of s.targetsHit(a.targets)) {
            s.hit('R', span.name, s.calc('R', 'TotalDamage'), { target, cc: slowed.has(target) ? 0 : s.dv('R', 'DebuffDuration'), launchDistance: d });
            slowed.add(target);
            cuts(s, target);
          }
        });
      });
    },
  },
};
