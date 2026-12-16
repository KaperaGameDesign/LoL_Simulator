import type { Sim } from './sim.ts';

// Charges replenish in sequence. Spending again never restarts a running recharge.
export class Stock {
  readonly sim: Sim;
  readonly label: string;
  readonly max: number;
  readonly cooldown: () => number;
  readonly slot?: string;
  value: number;
  private lock = 0;
  private generation = 0;
  private next = 0;

  constructor(sim: Sim, label: string, max: number, cooldown: () => number, slot?: string) {
    this.sim = sim;
    this.label = label;
    this.value = this.max = max;
    this.cooldown = cooldown;
    this.slot = slot;
    if (slot) sim.stocks[slot] = this;
    sim.counter(label, max);
  }
  private update() {
    this.sim.counter(this.label, this.value);
    if (this.slot) this.sim.cooldownUntil[this.slot] = Math.max(this.lock, this.value ? 0 : this.next);
  }
  private recharge(time = this.cooldown()) {
    const id = ++this.generation;
    this.next = this.sim.now + time;
    this.sim.at(this.next, () => {
      if (id !== this.generation) return;
      this.value++;
      if (this.value < this.max) this.recharge();
      this.update();
    });
  }
  /** Shortens the running recharge by a fraction of what is left (takedown refunds). */
  refund(fraction: number) {
    if (this.value >= this.max || this.next <= this.sim.now) return;
    this.recharge((this.next - this.sim.now) * (1 - fraction));
    this.update();
  }
  grant() {
    if (this.value >= this.max) return;
    if (++this.value === this.max) this.generation++;
    this.update();
  }
  spend(lock = 0) {
    if (this.value <= 0) throw new Error('Empty stock: ' + this.label);
    this.value--;
    if (this.value === this.max - 1) this.recharge();
    this.lock = this.sim.now + lock;
    this.update();
  }
}

export function ammo(s: Sim, slot: string, label: string) {
  const rank = Math.max(1, s.rank(slot));
  const spell = s.spell(slot);
  return new Stock(s, label, spell.mMaxAmmo[rank],
    () => spell.mAmmoRechargeTime[rank] * 100 / (100 + s.stat('basicAbilityHaste')), slot);
}
