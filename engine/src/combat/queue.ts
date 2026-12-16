// Event queue of the combat engine. Times are kept in whole microseconds, so equal times compare exactly.
// Order at one time: phase, then scheduling order. A buff granted by a hit therefore never runs before the hit,
// and expiries at a time run after everything else at that time (a stack is still active at its deadline).

export type Phase = 'normal' | 'expiry';
const PHASE_ORDER: Record<Phase, number> = { normal: 0, expiry: 1 };

/** Seconds -> whole microseconds. */
export const toUs = (t: number) => Math.round(t * 1e6);

export interface QueuedEvent {
  t: number;
  phase: Phase;
  seq: number;
  /** Timeline action that caused this event (for attribution), -1 = none. */
  activation: number;
  fn: () => void;
  cancelled?: boolean;
}

export class EventQueue {
  private items: QueuedEvent[] = [];
  private seq = 0;

  get size() {
    return this.items.length;
  }

  peekTime(): number {
    return this.items.length ? this.items[0].t / 1e6 : Infinity;
  }

  push(t: number, fn: () => void, activation: number, phase: Phase = 'normal'): QueuedEvent {
    const ev: QueuedEvent = { t: toUs(t), phase, seq: this.seq++, activation, fn };
    // sorted insert (queues are small: a few hundred events)
    let i = this.items.length;
    while (i > 0 && this.before(ev, this.items[i - 1])) i--;
    this.items.splice(i, 0, ev);
    return ev;
  }

  /** Next event due at or before time t (seconds), skipping cancelled ones. */
  popUntil(t: number): QueuedEvent | undefined {
    const limit = toUs(t);
    while (this.items.length && this.items[0].t <= limit) {
      const ev = this.items.shift()!;
      if (!ev.cancelled) return ev;
    }
    return undefined;
  }

  private before(a: QueuedEvent, b: QueuedEvent): boolean {
    if (a.t !== b.t) return a.t < b.t;
    if (a.phase !== b.phase) return PHASE_ORDER[a.phase] < PHASE_ORDER[b.phase];
    return a.seq < b.seq;
  }
}
