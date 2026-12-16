// Stormsurge (4646), Stormraider: dealing DamageThreshold (25%) of the target's max HP within WindowDuration (2.5 s)
// applies Squall, which deals SquallDamage after DelayDuration (2 s). Damage and cooldown (Cooldown, 30 s) per target.

import type { ProcScript } from './index.ts';

export const stormsurge: ProcScript = (pc) => {
  const { sim, src, trigger, target } = pc;
  if (!trigger.damage) return;
  const env = pc.env();
  const window = env.data('WindowDuration');
  const key = `${src.key}:stormraider@${target.id}`;
  const recent = ((pc.procs.memory.get(key) as { t: number; v: number }[] | undefined) ?? []).filter((h) => sim.now - h.t <= window + 1e-9);
  recent.push({ t: sim.now, v: trigger.damage.final });
  pc.procs.memory.set(key, recent);
  const dealt = recent.reduce((s, h) => s + h.v, 0);
  if (dealt < env.data('DamageThreshold') * target.maxHp || !sim.icd.ready(key, sim.now)) return;
  sim.icd.claim(key, sim.now, env.data('Cooldown'));
  sim.entry('proc', `${src.name}: Stormraider (Squall applied)`, src.key); // a big dot on the timeline; Squall's damage 2 s later
  sim.at(sim.now + env.data('DelayDuration'), () => {
    sim.damage({ key: src.key, label: `${src.name}: Squall`, type: 'magic', raw: pc.env().calc('SquallDamage'), tags: ['Proc', 'Item', 'ActiveSpell'], target }); // counts as ability damage (✔ Practice Tool: refreshes Liandry's)
  });
};
