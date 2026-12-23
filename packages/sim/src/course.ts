import { idiv } from "./int.js";
import type { Params } from "./params.js";
import { Rng } from "./rng.js";

export const KIND = {
  SPIKES: 0,
  BOULDER: 1,
  OWL_LOW: 2,
  OWL_MID: 3,
  OWL_HIGH: 4,
  CREVASSE: 5,
} as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

/** Box in world units: x is the left edge, yBottom and yTop are heights above the trail. A crevasse has no height. */
export interface Obstacle {
  kind: Kind;
  x: number;
  w: number;
  yBottom: number;
  yTop: number;
}

/** A snowflake centred at (x, y). */
export interface Flake {
  x: number;
  y: number;
  golden: boolean;
}

/** One obstacle, the gap after it, and the snowflake in that gap (if any). */
export interface Entry {
  obstacle: Obstacle;
  gap: number;
  flake: Flake | null;
}

export function speedAt(x: number, p: Params): number {
  return Math.min(p.v0 + idiv(x, p.speedStep), p.vMax);
}

const ARC_LIMIT = 1_000;

/** Heights of a jump held as long as holding helps, one entry per airborne tick. */
export function jumpArc(p: Params): number[] {
  const arc: number[] = [];
  let y = 0;
  let rising = true;
  let vmag = p.jumpV;
  let hold = 0;
  while (arc.length < ARC_LIMIT) {
    if (rising) y += vmag;
    else if (vmag >= y) break;
    else y -= vmag;
    arc.push(y);
    let g = rising ? p.gravity : p.gravityFall;
    if (rising && hold < p.holdMax) {
      g = p.gravityHold;
      hold += 1;
    }
    if (rising) {
      if (vmag > g) vmag -= g;
      else {
        rising = false;
        vmag = g - vmag;
      }
    } else vmag += g;
  }
  return arc;
}

export function ticksAbove(arc: readonly number[], top: number): number {
  let n = 0;
  for (const y of arc) if (y >= top) n += 1;
  return n;
}

/**
 * The widest obstacle of this height a full jump clears at speed v with
 * `marginTicks` ticks to spare: Lofi must stay above `top` for every tick his
 * hitbox overlaps the obstacle, which takes about (w + lofiW) / v ticks.
 */
export function clearWidth(arc: readonly number[], top: number, v: number, p: Params): number {
  const n = ticksAbove(arc, top);
  if (n <= p.marginTicks) return 0;
  const span = (n - p.marginTicks) * v;
  return span > p.lofiW ? span - p.lofiW : 0;
}

/** What the step function needs from a course; tests use hand-built ones. */
export interface CourseSource {
  entry(index: number): Entry;
}

/** Lazily generated, deterministic course. Entries never change once generated. */
export class Course implements CourseSource {
  private readonly rng: Rng;
  private readonly arc: number[];
  private readonly entries: Entry[] = [];
  private nextX: number;

  constructor(
    seed: bigint,
    private readonly p: Params,
  ) {
    this.rng = new Rng(seed);
    this.arc = jumpArc(p);
    this.nextX = p.startX;
  }

  entry(index: number): Entry {
    while (this.entries.length <= index) this.entries.push(this.generate());
    return this.entries[index]!;
  }

  /** Entries generated so far (for drawing what lies ahead). */
  generated(): number {
    return this.entries.length;
  }

  private pickKind(xM: number): Kind {
    const p = this.p;
    const weights: [Kind, number][] = [
      [KIND.SPIKES, p.weightSpikes],
      [KIND.BOULDER, xM >= p.boulderFromM ? p.weightBoulder : 0],
      [KIND.OWL_LOW, xM >= p.owlFromM ? p.weightOwlLow : 0],
      [KIND.OWL_MID, xM >= p.owlFromM ? p.weightOwlMid : 0],
      [KIND.OWL_HIGH, xM >= p.owlHighFromM ? p.weightOwlHigh : 0],
      [KIND.CREVASSE, xM >= p.crevasseFromM ? p.weightCrevasse : 0],
    ];
    let total = 0;
    for (const [, weight] of weights) total += weight;
    let r = this.rng.nextRange(0, total);
    for (const [kind, weight] of weights) {
      if (r < weight) return kind;
      r -= weight;
    }
    return KIND.SPIKES;
  }

  private generate(): Entry {
    const p = this.p;
    const rng = this.rng;
    const x = this.nextX;
    const v = speedAt(x, p);
    let kind = this.pickKind(idiv(x, p.unitsPerM));
    if (kind === KIND.OWL_LOW && clearWidth(this.arc, p.owlLowTop, v, p) < p.owlW) kind = KIND.OWL_MID;

    let w = p.owlW;
    let yBottom = 0;
    let yTop = 0;
    if (kind === KIND.SPIKES) {
      yTop = rng.nextRange(p.spikeHMin, p.spikeHMax + 1);
      const raw = rng.nextRange(p.spikeWMin, p.spikeWMax + 1);
      w = Math.max(Math.min(raw, clearWidth(this.arc, yTop, v, p)), p.spikeWMin);
    } else if (kind === KIND.BOULDER) {
      let size = rng.nextRange(p.boulderSMin, p.boulderSMax + 1);
      while (size > p.boulderSMin && clearWidth(this.arc, size, v, p) < size) {
        size = size >= p.boulderSMin + p.boulderStep ? size - p.boulderStep : p.boulderSMin;
      }
      w = size;
      yTop = size;
    } else if (kind === KIND.OWL_LOW) {
      yBottom = p.owlLowBottom;
      yTop = p.owlLowTop;
    } else if (kind === KIND.OWL_MID) {
      yBottom = p.owlMidBottom;
      yTop = p.owlMidTop;
    } else if (kind === KIND.OWL_HIGH) {
      yBottom = p.owlHighBottom;
      yTop = p.owlHighTop;
    } else {
      w = rng.nextRange(p.crevasseWMin, p.crevasseWMax + 1);
    }

    const minGap = v * p.gapTicks;
    const gap = rng.nextRange(minGap, 2 * minGap);
    let flake: Flake | null = null;
    if (rng.nextRange(0, 100) < p.flakeChancePct) {
      const y = rng.nextRange(p.flakeYMin, p.flakeYMax + 1);
      const golden = rng.nextRange(0, p.goldenOneIn) === 0;
      flake = { x: x + w + idiv(gap, 2), y, golden };
    }
    this.nextX = x + w + gap;
    return { obstacle: { kind, x, w, yBottom, yTop }, gap, flake };
  }
}
