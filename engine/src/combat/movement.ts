// One stationary group. Approach changes separation. Kiting follows an arc at constant radius.
export type MovementMode = 'approach' | 'kite' | 'stand' | 'legacy';
export interface Travel {
  start: number;
  end: number;
  from: number;
  to: number;
  units: number;
  kind: 'approach' | 'exitRing' | 'kite' | 'blink' | 'dash' | 'teleport';
}
export interface MovementReport {
  mode: MovementMode;
  reactionMs: number;
  initial: number;
  distance: number;
  walked: number;
  segments: Travel[];
  energy: { t: number; stacks: number }[];
}

export class Movement {
  readonly report: MovementReport;
  /** Only the movement command is delayed. Never extend the attack timer. */
  resume = 0;
  /** Stay at an intended pickup point between attacks. A required approach still takes precedence. */
  kiteAfter = 0;
  goal?: number;
  retreatTo?: number;

  constructor(mode: MovementMode, distance: number, reactionMs: number) {
    if (!['approach', 'kite', 'stand', 'legacy'].includes(mode)) throw new Error('Invalid movement mode');
    if (!Number.isFinite(distance) || distance < 0 || distance > 100000) throw new Error('Invalid starting distance');
    if (!Number.isFinite(reactionMs) || reactionMs < 0 || reactionMs > 2000) throw new Error('Invalid reaction delay');
    this.report = { mode, reactionMs, initial: distance, distance, walked: 0, segments: [], energy: [] };
  }

  get mode() { return this.report.mode; }
  get distance() { return this.report.distance; }

  /** Time continuously in range, including re-entry after a blink away. */
  nearbyFor(radius: number, now: number): number {
    if (this.distance > radius + 1e-6) return -Infinity;
    const crossing = this.report.segments.findLast(s => s.to <= radius + 1e-6 && s.from > radius + 1e-6);
    if (!crossing) return this.report.initial <= radius + 1e-6 ? now : 0;
    const { start, end, from, to } = crossing;
    return now - (start + (end - start) * (from - radius) / (from - to));
  }

  /** Ignore cleanup events scheduled beyond the measured fight. */
  through(until: number): MovementReport {
    const segments = this.report.segments.filter(s => s.start < until || (s.start === until && s.end === until)).map(s => {
      if (s.end <= until) return s;
      const ratio = (until - s.start) / (s.end - s.start);
      return { ...s, end: until, units: s.units * ratio, to: s.from + (s.to - s.from) * ratio };
    });
    return { ...this.report, segments, energy: this.report.energy.filter(p => p.t <= until + 1e-6),
      walked: segments.reduce((n, s) => n + s.units, 0), distance: segments.at(-1)?.to ?? this.report.initial };
  }

  relocate(t: number, distance: number, kind: 'blink' | 'dash' | 'teleport') {
    if (this.mode === 'legacy') return;
    this.report.segments.push({ start: t, end: t, from: this.distance, to: distance, units: 0, kind });
    this.report.distance = distance;
  }

  // Called before each stat change or action. Never walk while a cast or attack winds up.
  advance(now: number, until: number, busy: number, timer: number, speed: number): Travel | undefined {
    if (this.mode === 'legacy' || this.mode === 'stand' || speed <= 0) return;
    const from = this.distance;
    if (this.retreatTo !== undefined) {
      const start = Math.max(now, busy, this.resume);
      const units = Math.min((until - start) * speed, this.retreatTo - from);
      if (units <= 0) return;
      const segment: Travel = { start, end: start + units / speed, from, to: from + units, units, kind: 'exitRing' };
      this.report.walked += units;
      this.report.distance = segment.to;
      this.report.segments.push(segment);
      return segment;
    }
    const approaching = this.goal !== undefined && from > this.goal;
    const start = Math.max(now, busy, this.resume, approaching ? 0 : this.kiteAfter);
    const end = approaching ? until : Math.min(until, timer);
    if (end <= start || (!approaching && this.mode !== 'kite')) return;
    const units = Math.min((end - start) * speed, approaching ? from - this.goal! : Infinity);
    const to = approaching ? from - units : from;
    const segment: Travel = { start, end: start + units / speed, from, to, units, kind: approaching ? 'approach' : 'kite' };
    this.report.walked += units;
    this.report.distance = to;
    this.report.segments.push(segment);
    return segment;
  }
}
