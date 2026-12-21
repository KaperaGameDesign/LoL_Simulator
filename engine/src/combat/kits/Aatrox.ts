import type { Sim, Kit } from '../sim.ts';
import { projectile, recastWindow } from '../abilities.ts';

const card = 'champion:Aatrox';
const ranges = [650, 500, 300];
const basis = 'PBE Aatrox and League Wiki, see mechanics/champions/Aatrox.md';
const states = new WeakMap<Sim, { passive: number; world: number; speed: number }>();
function state(s: Sim) {
  if (!states.has(s)) states.set(s, { passive: 0, world: 0, speed: 0 });
  return states.get(s)!;
}
function refund(s: Sim, n = 1) {
  state(s).passive -= n * s.dv('P', 'PChargeRate');
}
function world(s: Sim, seconds: number) {
  const b = state(s);
  const end = b.world = s.now + seconds;
  s.setState(card, 'world', true);
  s.buff(card, 'World Ender', true);
  const id = ++b.speed;
  s.setState(card, 'speed', 1);
  for (let i = 1; i <= 10; i++) s.at(s.now + i * s.dv('R', 'RSpeedMinDuration') / 10, () => {
    if (b.speed === id) s.setState(card, 'speed', 1 - i / 10);
  });
  s.at(end, () => {
    if (b.world !== end) return;
    s.setState(card, 'world', false);
    s.buff(card, 'World Ender', false);
  }, 'expiry');
}

export const Aatrox: Kit = {
  alias: 'Aatrox', priority: ['R', 'Q', 'E', 'W'],
  hits: {
    P: { damageType: 'magic', tags: ['Proc', 'OnHit'], spell: false, basis },
    Q: { damageType: 'physical', tags: ['AOE'], basis },
    'Q:edge': { damageType: 'physical', tags: ['AOE'], cc: 'airborne', basis },
    W: { damageType: 'physical', cc: 'slow', basis },
    'W:pull': { damageType: 'physical', cc: 'airborne', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: [300, 650], cast: 0.6 };
    if (slot === 'E') return { range: 300, cast: 0 };
    if (slot === 'R') return { range: 0, cast: 0.25 };
  },
  ui: {
    stages: { Q: ['Aatrox_Q', 'Aatrox_Q2', 'Aatrox_Q3'] },
    area: ['Q'], instant: ['E'],
    params: {
      Q: [{ id: 'sweet', label: 'Sweet spot (bonus damage and knockup)', type: 'toggle', default: true }],
      W: [{ id: 'pull', label: 'Target stays in the chain', type: 'toggle', default: true }],
      E: [{ id: 'dash', label: 'Dash distance', type: 'number', min: 75, max: 300, step: 5, hint: '300' },
          { id: 'away', label: 'Dash away', type: 'toggle', default: false }],
    },
    hints: { Q: 'Shift+click E to dash during this swing. Sweet spot assumes successful aiming.', E: 'Resets the attack timer. A forward dash stops at the target.' },
  },
  notModeled: ['Q range is approximate. Sweet spot geometry and W escape are manual. Dash path is one-dimensional.', 'R speed decays in steps. No fear of minions or monsters.'],
  start(s) {
    if (s.rank('R') && s.state[card]?.world) world(s, s.dv('R', 'RDuration'));
  },
  onEvent(s, ev) {
    if (ev.point === 'damage' && ev.damage && ev.target?.champion && s.rank('E') && !ev.tags.includes('Periodic')) {
      s.heal(card, 'Umbral Dash', ev.damage.final * s.calc('E', 'TotalEVamp'));
    }
    if (ev.point === 'takedown' && state(s).world > s.now) {
      world(s, Math.min(s.dv('R', 'RDuration'), state(s).world - s.now + s.dv('R', 'RExtension')));
    }
  },
  actions: {
    AA(s) {
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const b = state(s);
      const ready = b.passive <= Math.max(s.now, s.nextAttackAt);
      s.basicAttack({
        range: s.stat('attackRange') + (ready ? s.dv('P', 'PBonusAARange') : 0),
        onImpact() {
          // A lane minion takes the empowered attack too: it heals less and its hits do not shorten the cooldown.
          const minion = !!s.target.minion;
          if (!s.target.champion && !minion) return;
          if (!ready) return minion ? undefined : refund(s);
          b.passive = s.now + s.calc('P', 'PCooldown');
          const hit = s.hit('P', 'Deathbringer Stance', s.calc('P', 'PDamage') * s.target.maxHp);
          s.heal(card, 'Deathbringer Stance', hit.final * s.dv('P', 'PHealingRatio') * (minion ? s.dv('P', 'PHealingMinionMod') : 1));
        },
      });
    },
    Q(s, a) {
      if (!s.learned('Q')) return;
      s.runUntil(Math.min(s.deadline, Math.max(s.now, s.busyUntil)));
      const start = s.begin('Q The Darkin Blade', 'Q', ranges[(s.nextStage.Q ?? 1) - 1]);
      const n = s.nextStage.Q ?? 1;
      const span = s.spans.at(-1)!;
      span.stage = n;
      span.name = 'Q' + n + ' The Darkin Blade';
      const edge = a.sweet !== false;
      const end = s.busyUntil = start + s.spell('Q', 'AatroxQWrapperCast').mCastTime;
      // AT1: each swing restarts the full timer, which runs during the recast window.
      const expires = end + s.dv('Q', 'QExtensionTime');
      s.startCooldown('Q', end);
      if (n < 3) s.underlyingCooldown.Q = s.cooldownUntil.Q;
      else delete s.underlyingCooldown.Q;
      recastWindow(s, 'Q', n === 3 ? 0 : n + 1, start + 1, expires, s.cooldownUntil.Q);
      s.at(end, () => {
        s.castDone('Q', 'Q' + n + ' The Darkin Blade');
        if (s.motion.mode !== 'legacy' && s.distance > ranges[n - 1]) return s.warn('Q' + n + ' missed after moving out of range');
        const raw = s.calc('Q', edge ? 'QEdgeDamage' : 'QDamage') * (1 + (n - 1) * s.dv('Q', 'QRampBonus'));
        const targets = s.targetsHit(a.targets);
        // Minions take a share of the damage that grows with Aatrox's level (QMinionDamage).
        for (const target of targets) s.hit(edge ? 'Q:edge' : 'Q', 'Q' + n + (edge ? ' sweet spot' : ' blade'), raw * (target.minion ? s.calc('Q', 'QMinionDamage') : 1),
          { target, cc: edge ? s.dv('Q', 'QKnockupDuration') : undefined });
        if (targets.some(t => t.champion)) refund(s, edge ? 2 : 1);
      });
    },
    W: projectile({
      slot: 'W', label: 'W Infernal Chains', missile: 'AatroxW', range: 825,
      impact(s, a, launchDistance) {
        const duration = s.dv('W', 'WSlowDuration');
        // 📖 wiki: a minion takes double damage and is not chained, so there is no second hit.
        if (s.target.minion) return void s.hit('W', 'W Infernal Chains', 2 * s.calc('W', 'WDamage'), { cc: duration, launchDistance });
        s.hit('W', 'W Infernal Chains', s.calc('W', 'WDamage'), { cc: duration, launchDistance });
        refund(s);
        if (a.pull !== false) s.at(s.now + duration, () => {
          s.hit('W:pull', 'W chain pull', s.calc('W', 'WDamage'), { cc: 0.25 });
          refund(s);
        });
      },
    }),
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Umbral Dash', 'E');
      const max = s.dv('E', 'EMaxRange');
      const length = Math.max(s.dv('E', 'EMinRange'), Math.min(max, a.dash ?? max));
      const delta = a.away ? -length : Math.min(length, s.distance);
      s.startCooldown('E', t);
      s.nextAttackAt = t;
      s.castDone('E');
      s.moved('dash', card, delta, true);
    },
    R(s) {
      if (!s.learned('R')) return;
      const t = s.begin('R World Ender', 'R');
      const end = s.busyUntil = t + s.spell('R').mCastTime;
      s.at(end, () => {
        s.startCooldown('R', end);
        world(s, s.dv('R', 'RDuration'));
        s.castDone('R');
      });
    },
  },
};
