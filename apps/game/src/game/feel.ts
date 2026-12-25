/**
 * Weight and motion you can see: landings, the camera, thrown snow and the
 * crash. Pure maths with no Phaser in it. Visual only: nothing here reads
 * input or changes the sim, so scores and replays never depend on it.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Fall speeds (sim units per tick) that read as no weight and as full weight. */
const SOFT_IMPACT = 24;
const FULL_IMPACT = 84;
/** From this weight up, Lofi comes down on one fist. */
export const HARD_LANDING = 0.5;

/** 0 (a hop) to 1 (a fast fall from the top) for the speed Lofi hits the snow at. */
export function landingWeight(impactSpeed: number): number {
  return clamp01((impactSpeed - SOFT_IMPACT) / (FULL_IMPACT - SOFT_IMPACT));
}

/** A critically damped spring: follows its target without ringing, and takes a kick. */
export class Spring {
  x = 0;
  v = 0;
  constructor(private readonly omega: number) {}

  step(target: number, dtMs: number): number {
    const dt = Math.max(0, Math.min(100, dtMs)) / 1000;
    const w = this.omega;
    const d = this.x - target;
    const k = (this.v + w * d) * dt;
    const e = Math.exp(-w * dt);
    this.x = target + (d + k) * e;
    this.v = (this.v - w * k) * e;
    return this.x;
  }

  kick(v: number): void {
    this.v += v;
  }

  reset(x = 0): void {
    this.x = x;
    this.v = 0;
  }
}

/** Share of a jump's height the camera climbs with Lofi. */
export const CAMERA_FOLLOW = 0.16;
/** Most of the screen width Lofi drops back by at top speed, to show more trail ahead. */
export const LOOK_AHEAD = 0.05;

/** 0 at the starting speed (12), 1 at top speed (22). */
export function speedShare(speed: number): number {
  return clamp01((speed - 12) / 10);
}

/**
 * Where a clump of thrown snow is after `age` ticks, from its launch point.
 * Air drag slows it sideways, gravity brings it down (y up), and the slope
 * carries it downhill (-x) a little faster the longer it flies.
 */
export function snowArc(age: number, vx: number, vy: number): { x: number; y: number } {
  const DRAG = 0.055;
  const G = 0.11;
  const t = Math.max(0, age);
  const s = (1 - Math.exp(-DRAG * t)) / DRAG;
  return { x: vx * s - 0.012 * t * t, y: vy * s - 0.5 * G * t * t };
}

export interface Chunk {
  /** Start, from the middle of the ball (px, y down), and radius. */
  x: number;
  y: number;
  r: number;
  /** Launch speed (px a tick, y up) and the tick it reaches the snow. */
  vx: number;
  vy: number;
  landsAt: number;
  turn: number;
  spin: number;
  /** Radius of each corner, as a share of r. */
  shape: readonly number[];
}

const chunkCache = new Map<number, readonly Chunk[]>();

/** A snowball `size` px wide broken into chunks: big ones low and slow, crumbs high and wide. */
export function ballChunks(size: number): readonly Chunk[] {
  const s = Math.max(1, Math.round(size));
  const known = chunkCache.get(s);
  if (known) return known;
  // Fixed pseudo-random draws, so every frame sees the same chunks.
  let seed = 41;
  const draw = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const N = 16;
  const chunks = Array.from({ length: N }, (_, i): Chunk => {
    const small = i / (N - 1);
    const a = draw() * Math.PI * 2;
    const out = Math.sqrt(draw()) * 0.34 * s;
    const x = Math.cos(a) * out;
    const y = Math.sin(a) * out;
    const r = s * (0.2 - 0.155 * small ** 0.7);
    const vx = ((x / s) * 4 + 0.35 + (draw() - 0.5) * (1 + 2 * small)) * (s / 50);
    const vy = (1 + 1.5 * small + draw() * 0.9 - (y / s) * 1.4) * (s / 50);
    let landsAt = 0;
    while (landsAt < 120 && y - snowArc(landsAt, vx, vy).y < s / 2 - r * 0.45) landsAt += 0.5;
    return { x, y, r, vx, vy, landsAt, turn: a, spin: (draw() - 0.5) * 0.25, shape: Array.from({ length: 7 }, () => 0.82 + draw() * 0.32) };
  });
  if (chunkCache.size > 32) chunkCache.clear();
  chunkCache.set(s, chunks);
  return chunks;
}

/** The crash, in real milliseconds after the hit (the sim has stopped by then). */
export const CRASH = { hold: 70, air: 330, bounce: 170, slide: 280 } as const;
export const CRASH_MS = CRASH.hold + CRASH.air + CRASH.bounce + CRASH.slide;

export interface CrashPoint {
  /** Distance thrown back down the slope so far, as a share of the whole throw (0..1). */
  back: number;
  /** Height above the snow as a share of the throw's peak (0..1). */
  up: number;
}

/** Lofi's path after a hit: a short freeze, a throw, one small bounce, then a slide to rest. */
export function crashAt(ms: number): CrashPoint {
  const t = ms - CRASH.hold;
  if (t <= 0) return { back: 0, up: 0 };
  const arc = (u: number) => 4 * u * (1 - u);
  if (t < CRASH.air) return { back: 0.62 * (t / CRASH.air), up: arc(t / CRASH.air) };
  const b = t - CRASH.air;
  if (b < CRASH.bounce) return { back: 0.62 + 0.2 * (b / CRASH.bounce), up: 0.16 * arc(b / CRASH.bounce) };
  const u = clamp01((b - CRASH.bounce) / CRASH.slide);
  return { back: 0.82 + 0.18 * (1 - (1 - u) ** 2), up: 0 };
}
