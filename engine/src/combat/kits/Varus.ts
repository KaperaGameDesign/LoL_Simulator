import { projectile } from '../abilities.ts';
import { currentHp, type Target } from '../damage.ts';
import type { Kit, Sim } from '../sim.ts';

const card = 'champion:Varus';
const basis = 'Varus PBE scripts and League Wiki Notes (mechanics/champions/Varus.md)';
const full = 1.25;
interface State {
  marks: Map<Target, { n: number; end: number }>;
  unit: number;
  champion: number;
  armed: number;
  pending: number;
  charging?: number;
}
const states = new WeakMap<Sim, State>();
function state(s: Sim): State {
  if (!states.has(s)) states.set(s, { marks: new Map(), unit: 0, champion: 0, armed: 0, pending: 0 });
  return states.get(s)!;
}

function vengeance(s: Sim, champion: boolean) {
  const b = state(s);
  // A minion kill during empowerment can leave a shorter normal buff afterwards.
  const refresh = () => {
    const next = b.champion > s.now ? 2 : b.unit > s.now ? 1 : 0;
    s.setState(card, 'vengeance', next);
    s.buff(card, 'Living Vengeance', next > 0);
  };
  const end = s.now + s.calc('P', 'ASDuration');
  b[champion ? 'champion' : 'unit'] = end;
  refresh();
  s.at(end, refresh, 'expiry');
}

function mark(s: Sim, target: Target) {
  const b = state(s);
  const n = Math.min(s.dv('W', 'MaxStacks'), (b.marks.get(target)?.n ?? 0) + 1);
  const end = s.now + s.dv('W', 'DebuffDuration');
  b.marks.set(target, { n, end });
  if (target === s.target) s.counter('Blight', n);
  s.at(end, () => {
    if (b.marks.get(target)?.end !== end) return;
    b.marks.delete(target);
    if (target === s.target) s.counter('Blight', 0);
  }, 'expiry');
}

function detonate(s: Sim, target: Target, amp = 1) {
  const b = state(s), stacks = b.marks.get(target);
  if (!stacks) return;
  b.marks.delete(target);
  if (target === s.target) s.counter('Blight', 0);
  if (target.champion || target.epic) {
    const refund = stacks.n * amp * s.dv('W', 'CDRPerBlightStack');
    for (const slot of ['Q', 'W', 'E']) {
      if (s.cooldownUntil[slot] > s.now && !(slot === 'W' && b.armed))
        s.cooldownUntil[slot] = Math.max(s.now, s.cooldownUntil[slot] - refund * s.cooldownOf(slot));
    }
  }
  // An unlearned W still detonates R marks at rank one's base percentage.
  const pct = s.rank('W') ? s.calc('W', 'PercentHPPerStack')
    : s.spell('W').dataValues.BasePercentHPPerStack[1] + 0.00014 * s.stat('ap');
  const cap = target.champion || target.minion ? Infinity : s.dv('W', 'MaxMonsterDamage');
  s.hit('W:blight', 'Blight', Math.min(cap, pct * target.maxHp) * stacks.n * amp, { target });
}

function disarm(s: Sim, fired: boolean) {
  state(s).armed = 0;
  s.buff(card, 'Blighted Quiver', false);
  s.cooldownUntil.W = s.now + (fired ? s.cooldownOf('W') : 1);
}

export const Varus: Kit = {
  alias: 'Varus', priority: ['W', 'Q', 'E', 'AA'],
  hits: {
    Q: { damageType: 'physical', tags: ['AOE'], basis },
    'W:onhit': { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    'W:blight': { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    'W:active': { damageType: 'magic', tags: ['Proc'], spell: false, basis },
    E: { damageType: 'physical', tags: ['AOE'], cc: 'slow', basis },
    R: { damageType: 'magic', tags: ['AOE'], cc: 'root', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: [895, 1595], cast: 0 };
    if (slot === 'W') return { cast: 0 };
    if (slot === 'E') return { range: 925, cast: 0.2419 };
    if (slot === 'R') return { range: 1370, cast: 0.2419 };
  },
  ui: {
    area: ['Q', 'E', 'R'], instant: ['W'],
    params: {
      Q: [
        { id: 'charge', label: 'Charge (s)', type: 'number', min: 0, max: 4, step: 0.05, hint: 'minimum to reach target' },
        { id: 'pierced', label: 'Units before first target', type: 'number', min: 0, max: 7, step: 1, hint: '0' },
      ],
    },
    hints: {
      Q: 'Full damage at 1.25 s. Holding for 4 s cancels the shot. Each earlier unit reduces arrow damage by 15%.',
      W: 'Empower the next Q within 5.5 s. Cast again after 1 s to cancel. Attacks apply up to three stacks of Blight.',
      E: 'Checks for new Blight stacks again 0.3 s after impact.',
      R: 'The first champion spreads the root to other selected champions after 2 s.',
    },
  },
  notModeled: [
    'Q assumes aligned targets and ignores the self slow. W can overlap Q at charge start. Item lockout during Q is not enforced.',
    'R assumes all additional champions stay in the first spread. Tenacity, cleanses and further spread waves are omitted.',
    'E applies a slow for the full zone duration. Enemy healing reduction is not simulated.',
  ],
  start(s) {
    const initial = Number(s.state[card]?.vengeance ?? 0);
    if (initial) vengeance(s, initial === 2);
  },
  onEvent(s, ev) {
    if (ev.point === 'takedown') vengeance(s, true);
    if (ev.point === 'damage' && ev.target && !ev.target.champion && (ev.targetHp ?? 0) > 0 && ev.damage && ev.damage.hpAfter <= 0)
      vengeance(s, false);
    if (ev.point !== 'hit' || !ev.tags.includes('BasicAttack') || !s.rank('W')) return;
    // A repeat generated at attack launch can have no explicit target.
    const target = ev.target ?? s.target;
    mark(s, target);
    s.hit('W:onhit', 'Blighted Quiver', s.calc('W', 'OnHitDamage') * ev.effectiveness, { target });
  },
  sustainedReady(s, slot, priority) {
    if (slot === 'R') return 0;
    const b = state(s);
    if (slot === 'W') return b.armed || !priority?.includes('Q') ? Infinity : s.cooldownUntil.Q ?? 0;
    if (s.rank('W') && priority?.includes('AA')) {
      if ((b.marks.get(s.target)?.n ?? 0) < 3) return Infinity;
      return b.pending;
    }
    return 0;
  },
  actions: {
    W(s) {
      if (!s.learned('W')) return;
      const t = s.begin('W Blighted Quiver', 'W');
      const b = state(s);
      if (b.charging != null && t - b.charging > 0.85) s.skip('W: too late in Q charge');
      if (b.armed) return disarm(s, false);
      s.startCooldown('W', t);
      s.cooldownUntil.W = t + 1;
      b.armed = t + 5.5;
      s.buff(card, 'Blighted Quiver', true);
      s.at(b.armed, () => {
        if (b.armed === s.now && b.charging == null) disarm(s, false);
      }, 'expiry');
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      const needed = Math.min(5, Math.max(0, Math.ceil((s.distance - 895) / 140))) * 0.25;
      const max = s.dv('Q', 'MaxChannelDuration');
      const hold = Math.max(0, Math.min(max, a.charge ?? needed));
      const range = 895 + 140 * Math.min(5, Math.floor(hold / 0.25));
      const t = s.begin('Q Piercing Arrow', 'Q', range);
      const b = state(s);
      b.charging = t;
      s.spendMana('Q');
      const release = s.busyUntil = t + hold;
      s.at(release, () => {
        b.charging = undefined;
        s.startCooldown('Q', release);
        const empowered = !!b.armed;
        if (empowered) disarm(s, true);
        if (hold >= max) {
          s.restoreMana(s.manaCost('Q') * s.dv('Q', 'ManaRefund'));
          s.note('Piercing Arrow cancelled');
          return;
        }
        s.castDone('Q');
        if (a.miss) return;
        const amp = 1 + s.dv('Q', 'MaxChannelAmp') * Math.min(1, hold / full);
        const distance = s.distance;
        const impact = release + distance / s.spell('Q', 'VarusQMissile').missile.speed;
        b.pending = impact;
        s.at(impact, () => {
          const damage = s.calc('Q', 'TotalDamageMin') * amp;
          const prior = Math.max(0, Math.floor(a.pierced ?? 0));
          s.targetsHit(a.targets).forEach((target, i) => {
            // VA2: each unit removes 15% of the remaining arrow damage.
            const falloff = Math.max(s.dv('Q', 'MinDamagePercent'), (1 - s.dv('Q', 'FalloffPercent')) ** (prior + i));
            s.hit('Q', 'Piercing Arrow', damage * falloff, { target, launchDistance: distance });
            detonate(s, target, amp);
            if (empowered) {
              const raw = (target.maxHp - currentHp(target)) * s.calc('W', 'QEmpowerPercentHP') * amp;
              const cap = target.champion || target.minion ? Infinity : s.dv('W', 'QEmpowerMonsterCap');
              s.hit('W:active', 'Empowered arrow', Math.min(cap, raw), { target });
            }
          });
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Hail of Arrows', 'E', 925);
      s.spendMana('E');
      const release = s.busyUntil = t + s.spell('E').mCastTime;
      s.at(release, () => {
        s.startCooldown('E', release);
        s.castDone('E');
        if (a.miss) return;
        const impact = release + s.spell('E', 'VarusEMissile').missile.travelTime;
        state(s).pending = impact;
        s.at(impact, () => {
          for (const target of s.targetsHit(a.targets)) {
            s.hit('E', 'Hail of Arrows', s.calc('E', 'TotalDamage'), { target, cc: s.dv('E', 'GroundDuration') });
            detonate(s, target);
            s.at(s.now + 0.3, () => detonate(s, target));
          }
        });
      });
    },
    R: projectile({
      slot: 'R', label: 'R Chain of Corruption', missile: 'VarusRMissile', range: 1370,
      impact(s, a, launchDistance) {
        const infect = (target: Target) => {
          s.hit('R', 'Chain of Corruption', s.calc('R', 'TotalDamage'), { target, cc: s.dv('R', 'RootDuration'), launchDistance });
          detonate(s, target);
          for (const delay of [0.65, 1.2, 1.75]) s.at(s.now + delay, () => mark(s, target));
        };
        const targets = s.targetsHit(a.targets).filter(t => t.champion);
        if (!targets.length) return;
        infect(targets[0]);
        for (const target of targets.slice(1)) s.at(s.now + 2, () => infect(target));
      },
    }),
  },
};
