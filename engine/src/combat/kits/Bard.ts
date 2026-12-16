import type { Sim, Kit } from '../sim.ts';
import { Stock, ammo } from '../charges.ts';
import { projectile } from '../abilities.ts';

const card = 'champion:Bard';
const basis = 'PBE Bard and League Wiki, mechanics/champions/Bard.md';
const states = new WeakMap<Sim, { chimes: number; meeps: Stock; shrines: Stock; buffs: Map<number, number>; speed: boolean }>();
function state(s: Sim) {
  if (!states.has(s)) {
    const chimes = Math.max(0, Math.floor(Number(s.state[card]?.chimes ?? 0)));
    const reached = (steps: number[]) => steps.filter(n => n <= chimes).length;
    const capacity = 1 + reached([10, 30, 50, 65, 80, 90, 95, 100]);
    const interval = s.dv('P', 'BaseMeepSpawnCD') - reached([20, 40, 55, 70]);
    const meeps = new Stock(s, 'Meeps', capacity, () => interval);
    const recent = Math.min(chimes, s.dv('P', 'MaxSpeedStacks'), Math.floor(Number(s.state[card]?.recent ?? 0)));
    if (Number(s.state[card]?.recent ?? 0) > chimes) s.warn('Recent Chimes capped at total Chimes collected');
    states.set(s, { chimes, meeps, shrines: ammo(s, 'W', 'W charges'), buffs: new Map(), speed: recent > 0 });
    if (recent > 0) {
      s.setState(card, 'chimeSpeed', (s.dv('P', 'TooltipMSPerStack') + 14 * (recent - 1)) / 100);
      s.buff(card, 'Ancient Chimes', true);
      s.at(s.now + s.dv('P', 'SpeedStackDuration'), () => endSpeed(s));
    }
  }
  return states.get(s)!;
}
function endSpeed(s: Sim) {
  const b = state(s);
  if (!b.speed) return;
  b.speed = false;
  s.setState(card, 'chimeSpeed', 0);
  s.buff(card, 'Ancient Chimes', false);
}

export const Bard: Kit = {
  alias: 'Bard', priority: ['Q', 'AA'],
  start(s) { state(s); },
  onEvent(s, ev) {
    // Let the first attack and its Meep (or both Q targets) resolve together.
    if (ev.point === 'damage' && state(s).speed) s.at(s.now, () => endSpeed(s), 'expiry');
  },
  hits: {
    P: { damageType: 'magic', cc: 'slow', basis },
    'P:splash': { damageType: 'magic', tags: ['AOE'], cc: 'slow', basis },
    Q: { damageType: 'magic', cc: 'slow', basis },
    'Q:stun': { damageType: 'magic', cc: 'stun', basis },
  },
  preview(slot) {
    if (slot === 'Q') return { range: 850 };
    if (slot === 'W') return { range: 800 };
  },
  ui: {
    area: ['AA', 'Q', 'R'],
    params: {
      Q: [{ id: 'stun', label: 'Stun against terrain', type: 'toggle', default: false }],
      W: [{ id: 'ally', label: 'Heal an ally', type: 'toggle', default: false },
          { id: 'age', label: 'Pickup after (s)', type: 'number', min: 0, max: 5, step: 0.25, hint: '0' }],
      E: [{ id: 'travel', label: 'Travel through portal (units)', type: 'number', min: 0, max: 900, step: 25, hint: '0' }],
    },
    hints: {
      AA: 'One Meep per attack while available. Splash starts at 15 Chimes.',
      Q: 'A second target also stuns both enemies. Up to two hits.',
      W: 'Immediate by default. At 5 seconds the shrine is fully charged.',
      R: 'Waits for the enemy to leave stasis before continuing the rotation.',
    },
  },
  notModeled: ['No terrain or chime collection during combat. R waits through stasis. W pickup time is specified manually.'],
  actions: {
    AA(s, a) {
      const b = state(s);
      let meep = false;
      s.basicAttack({
        onLaunch() {
          if (!b.meeps.value) return;
          b.meeps.spend();
          meep = true;
        },
        onImpact() {
          if (!meep) return;
          s.newInstance();
          const raw = s.calc('P', 'MeepDamageNoChime') + Math.floor(b.chimes / s.dv('P', 'TooltipChimeDamageCheckpoint')) * s.dv('P', 'DamagePerCheckpoint');
          const cc = b.chimes >= s.calc('P', 'ChimesForSlowUpgrade') ? s.dv('P', 'SlowDuration') : 0;
          const splash = b.chimes >= s.calc('P', 'ChimesForSplashDamageUpgrade');
          for (const target of s.targetsHit(splash ? a.targets : 1)) {
            s.hit(target === s.target ? 'P' : 'P:splash', 'Meep', raw, { target, cc });
          }
        },
      });
    },
    Q: projectile({ slot: 'Q', label: 'Q Cosmic Binding', range: 850, missile: 'BardQMissile',
      impact(s, a) {
        const targets = s.targetsHit(Math.min(2, a.targets ?? 1));
        const stun = a.stun || targets.length === 2;
        for (const target of targets) s.hit(stun ? 'Q:stun' : 'Q', 'Cosmic Binding', s.calc('Q', 'TotalDamage'),
          { target, cc: s.dv('Q', stun ? 'StunDuration' : 'SlowDuration') });
      } }),
    W(s, a) {
      if (!s.learned('W')) return;
      const b = state(s);
      const t = s.begin("W Caretaker's Shrine", 'W');
      s.spendMana('W');
      const end = s.busyUntil = t + s.spell('W').spellCastTime;
      const duration = s.dv('W', 'ChargeupTime');
      const age = Math.max(0, Math.min(duration, a.age ?? 0));
      s.at(end, () => {
        s.startCooldown('W', end);
        b.shrines.spend();
        s.castDone('W');
        const id = s.instance;
        s.at(end + age, () => {
          const base = s.calc('W', 'InitialHeal');
          const amount = base + (s.calc('W', 'MaxHeal') - base) * age / duration;
          s.heal(card, "Caretaker's Shrine", amount, !!a.ally);
          if (a.ally) return;
          const speed = s.calc('W', 'Calc_MoveSpeed');
          for (let i = 0; i <= 10; i++) s.at(s.now + i * s.dv('W', 'MoveSpeed_Duration') / 10, () => {
            if (i === 10) b.buffs.delete(id);
            else b.buffs.set(id, speed * (1 - i / 10));
            s.setState(card, 'shrine', [...b.buffs.values()].reduce((sum, v) => sum + v, 0));
          });
        });
      });
    },
    E(s, a) {
      if (!s.learned('E')) return;
      const t = s.begin('E Magical Journey', 'E');
      s.spendMana('E');
      const release = t + s.spell('E').mCastTime;
      const travel = Math.min(900, Math.max(0, a.travel ?? 0));
      const end = s.busyUntil = release + travel / (s.dv('E', 'BaseTravelSpeed') * (1 + s.dv('E', 'FriendlyMovementBonusPercentage') / 100));
      s.at(release, () => { s.startCooldown('E', release); s.castDone('E'); });
      if (travel) s.at(end, () => s.moved('dash', card, travel, true, true));
    },
    R(s, a) {
      if (!s.learned('R')) return;
      const t = s.begin('R Tempered Fate', 'R', 3400);
      s.spendMana('R');
      const release = t + s.spell('R').mCastTime;
      const impact = release + s.distance / s.spell('R', 'BardRMissileRange1').missile.speed;
      const duration = s.dv('R', 'RStasisDuration');
      s.busyUntil = impact + duration;
      s.at(release, () => { s.startCooldown('R', release); s.castDone('R'); });
      s.at(impact, () => {
        for (const target of s.targetsHit(a.targets)) s.applyCC('stasis', duration, target);
        s.buff(card, 'Tempered Fate', true);
        s.at(impact + duration, () => s.buff(card, 'Tempered Fate', false));
      });
    },
  },
};
