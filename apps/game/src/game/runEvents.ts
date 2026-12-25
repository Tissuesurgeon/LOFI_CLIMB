/**
 * Moments in a run worth a sound, a buzz or a pop. Found by comparing the
 * sim state before and after one tick, so the sim itself stays untouched.
 */
import { speedAt, type Params, type State } from "@lofi/sim";

export type ClearKind = "small" | "big" | "owl";

export type RunEvent =
  | { type: "jump" }
  | { type: "land" }
  | { type: "nearMiss"; combo: number; points: number }
  | { type: "flake"; golden: boolean; points: number }
  | { type: "clear"; kind: ClearKind; points: number; smashed?: boolean }
  /** Lofi ran through a snowball with the ice star's power. Its points come with the clear. */
  | { type: "smash" }
  /** The ice star's power ran out. */
  | { type: "powerEnd" }
  | { type: "milestone"; m: number }
  | { type: "speedUp" }
  | { type: "crash" };

/** The few state fields needed to spot an event. Cheap to take every tick. */
export interface Probe {
  airborne: boolean;
  alive: boolean;
  x: number;
  spikes: number;
  boulders: number;
  owls: number;
  crevasses: number;
  nearMisses: number;
  snowflakes: number;
  golden: number;
  smashed: boolean;
  powered: boolean;
}

/** Ticks of the ice star's power still to run. */
export function powerLeft(s: State): number {
  return s.alive ? Math.max(0, s.powerUntil - s.tick) : 0;
}

export function probeOf(s: State): Probe {
  const c = s.counters;
  return {
    airborne: s.airborne,
    alive: s.alive,
    x: s.x,
    spikes: c.spikes,
    boulders: c.boulders,
    owls: c.owls,
    crevasses: c.crevasses,
    nearMisses: c.nearMisses,
    snowflakes: c.snowflakes,
    golden: c.golden,
    smashed: s.smashed,
    powered: powerLeft(s) > 0,
  };
}

export const MILESTONE_M = 100;

export function diffEvents(prev: Probe, next: State, p: Params): RunEvent[] {
  const out: RunEvent[] = [];
  const c = next.counters;
  if (!prev.airborne && next.airborne) out.push({ type: "jump" });
  if (prev.airborne && !next.airborne && next.alive) out.push({ type: "land" });
  if (!prev.smashed && next.smashed) out.push({ type: "smash" });
  const smashed = prev.smashed ? { smashed: true } : {};
  if (c.spikes > prev.spikes || c.crevasses > prev.crevasses) {
    out.push({ type: "clear", kind: "small", points: c.spikes > prev.spikes ? p.pointsSpikes : p.pointsCrevasse, ...smashed });
  }
  if (c.boulders > prev.boulders) out.push({ type: "clear", kind: "big", points: p.pointsBoulder, ...smashed });
  if (c.owls > prev.owls) out.push({ type: "clear", kind: "owl", points: p.pointsOwl });
  if (c.nearMisses > prev.nearMisses) {
    const combo = Math.min(next.nearStreak, p.comboMax);
    out.push({ type: "nearMiss", combo, points: p.pointsNearMiss * combo });
  }
  if (c.snowflakes > prev.snowflakes) {
    const golden = c.golden > prev.golden;
    out.push({ type: "flake", golden, points: golden ? p.pointsGolden : p.pointsFlake });
  }
  const unit = p.unitsPerM * MILESTONE_M;
  const before = Math.floor(prev.x / unit);
  const after = Math.floor(next.x / unit);
  if (after > before && after > 0) out.push({ type: "milestone", m: after * MILESTONE_M });
  if (next.alive && speedAt(next.x, p) > speedAt(prev.x, p) && speedAt(prev.x, p) > p.v0) {
    out.push({ type: "speedUp" });
  }
  if (prev.powered && next.alive && powerLeft(next) === 0) out.push({ type: "powerEnd" });
  if (prev.alive && !next.alive) out.push({ type: "crash" });
  return out;
}

/** Short text for a floating pop, or null when the event should not show one. */
export function popText(e: RunEvent): string | null {
  switch (e.type) {
    case "clear":
      return e.smashed ? `+${e.points} smash!` : `+${e.points}`;
    case "nearMiss":
      return e.combo > 1 ? `+${e.points} near miss x${e.combo}` : `+${e.points} near miss`;
    case "flake":
      return e.golden ? `+${e.points} ice star!` : `+${e.points}`;
    case "milestone":
      return `${e.m.toLocaleString()} m`;
    default:
      return null;
  }
}
