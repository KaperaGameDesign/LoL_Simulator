// Timed state of a fight: stacks with durations and internal cooldowns. Game-neutral; the simulation schedules expiries.

const EPS = 1e-9;

/**
 * How stacks expire:
 *  refresh      one shared timer, refreshed by every grant; all stacks drop together (Conqueror, Rageblade)
 *  independent  each stack has its own timer (stacks drop one by one)
 */
export type StackPolicy = 'refresh' | 'independent';

interface StackEntry {
  policy: StackPolicy;
  /** Expiry time of each stack (refresh: all the same). */
  expiries: number[];
}

export class StackStore {
  private map = new Map<string, StackEntry>();

  count(key: string): number {
    return this.map.get(key)?.expiries.length ?? 0;
  }

  /** Adds n stacks (up to max; negative n removes the oldest) lasting `duration` from `now`. Returns the expiry time to schedule. */
  add(key: string, n: number, max: number, duration: number, policy: StackPolicy, now: number): number {
    const e = this.map.get(key) ?? { policy, expiries: [] };
    this.map.set(key, e);
    const until = Math.round((now + duration) * 1e6) / 1e6;
    if (!Number.isFinite(n) || n > 100000 || !(max >= 0)) throw new Error(`Invalid stack count for ${key}`);
    for (let i = 0; i < n; i++) e.expiries.push(until);
    if (n < 0) e.expiries.splice(0, -n);
    if (policy === 'refresh') e.expiries = e.expiries.map(() => until);
    e.expiries.sort((a, b) => a - b);
    while (e.expiries.length > max) e.expiries.shift(); // the oldest stack makes room
    return until;
  }

  /** Removes stacks that expired at or before `now`. Returns true if the count changed. */
  expire(key: string, now: number): boolean {
    const e = this.map.get(key);
    if (!e) return false;
    const before = e.expiries.length;
    e.expiries = e.expiries.filter((t) => t > now + EPS);
    return e.expiries.length !== before;
  }

  clear(key: string): boolean {
    const had = this.count(key) > 0;
    this.map.delete(key);
    return had;
  }
}

/** Internal cooldowns (ICDs) by namespaced key, e.g. "spellblade", "rune:8112". */
export class Cooldowns {
  private until = new Map<string, number>();

  ready(key: string, now: number): boolean {
    return now >= (this.until.get(key) ?? -Infinity) - EPS;
  }

  claim(key: string, now: number, duration: number) {
    this.until.set(key, now + duration);
  }

  /** Lowers the remaining cooldown (e.g. Arcane Comet refunds). */
  reduce(key: string, seconds: number) {
    const t = this.until.get(key);
    if (t !== undefined) this.until.set(key, t - seconds);
  }

  readyTime(key: string): number {
    return this.until.get(key) ?? -Infinity;
  }

  remaining(key: string, now: number): number {
    return Math.max(0, (this.until.get(key) ?? -Infinity) - now);
  }
}
